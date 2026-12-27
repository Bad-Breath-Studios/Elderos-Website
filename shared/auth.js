/**
 * Elderos — Shared Authentication
 * Unified JWT auth used across all public pages (every site).
 * Token stored in a cookie (domain=.elderos.io) so login/logout is shared
 * across all subdomains. Account object cached in localStorage per-subdomain.
 */
const Auth = (() => {
    const TOKEN_KEY = 'elderos_token';
    const USER_KEY = 'elderos_user';
    const COOKIE_NAME = 'elderos_token';

    const API_BASE = (() => {
        const h = window.location.hostname;
        if (h === 'localhost' || h === '127.0.0.1' || h === '' || window.location.protocol === 'file:')
            return 'http://localhost:8084';
        return 'https://api.elderos.io';
    })();

    // True if running on a real elderos.io subdomain (not localhost/dev)
    const IS_PRODUCTION = window.location.hostname.endsWith('elderos.io');

    // === Cookie Helpers ===

    function setCookie(name, value, days) {
        let expires = '';
        if (days) {
            const d = new Date();
            d.setTime(d.getTime() + days * 24 * 60 * 60 * 1000);
            expires = '; expires=' + d.toUTCString();
        }
        let cookie = name + '=' + encodeURIComponent(value) + expires + '; path=/; SameSite=Lax';
        if (IS_PRODUCTION) {
            cookie += '; domain=.elderos.io; Secure';
        }
        document.cookie = cookie;
    }

    function getCookie(name) {
        const prefix = name + '=';
        const cookies = document.cookie.split(';');
        for (let i = 0; i < cookies.length; i++) {
            let c = cookies[i].trim();
            if (c.indexOf(prefix) === 0) {
                return decodeURIComponent(c.substring(prefix.length));
            }
        }
        return null;
    }

    function deleteCookie(name) {
        // Clear with domain for production
        if (IS_PRODUCTION) {
            document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=.elderos.io; Secure; SameSite=Lax';
        }
        // Also clear without domain (covers localhost and any stale cookies)
        document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax';
    }

    // === Migration: move token from localStorage to cookie on first load ===

    (function migrate() {
        // Migrate old vote key
        const OLD_VOTE_KEY = 'elderos_vote_token';
        const oldVote = localStorage.getItem(OLD_VOTE_KEY);
        if (oldVote) {
            localStorage.removeItem(OLD_VOTE_KEY);
        }

        // If token exists in localStorage but not in cookie, migrate it
        const lsToken = localStorage.getItem(TOKEN_KEY);
        const cookieToken = getCookie(COOKIE_NAME);
        if (lsToken && !cookieToken) {
            const payload = decodePayload(lsToken);
            if (payload && payload.exp * 1000 > Date.now()) {
                setCookie(COOKIE_NAME, lsToken, 7);
            }
        }
        // Clean up localStorage token (cookie is now the source of truth)
        if (lsToken) {
            localStorage.removeItem(TOKEN_KEY);
        }
    })();

    function decodePayload(token) {
        try {
            return JSON.parse(atob(token.split('.')[1]));
        } catch {
            return null;
        }
    }

    function getToken() {
        const token = getCookie(COOKIE_NAME);
        if (!token) {
            localStorage.removeItem(USER_KEY);
            return null;
        }
        const payload = decodePayload(token);
        if (!payload || payload.exp * 1000 <= Date.now()) {
            deleteCookie(COOKIE_NAME);
            localStorage.removeItem(USER_KEY);
            return null;
        }
        return token;
    }

    function getUser() {
        if (!getToken()) return null;
        try {
            const raw = localStorage.getItem(USER_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }

    function isLoggedIn() {
        return getToken() !== null;
    }

    /** True when this session was started from the game: the Hub then asks again before security changes. */
    function isGameSession() {
        const token = getToken();
        const payload = token ? decodePayload(token) : null;
        return !!payload && payload.origin === 'game';
    }

    function storeLogin(token, account) {
        setCookie(COOKIE_NAME, token, 7);
        if (account) localStorage.setItem(USER_KEY, JSON.stringify(account));
    }

    // === Sign-in from the game ===
    // A link opened by the game ends in #handoff=<one-time code>. The Hub swaps the code once, within
    // 60 seconds, for a session (POST /api/auth/handoff). The code leaves the address bar before anything
    // is sent, is used only when nobody is logged in here, and is never logged or stored.

    const HANDOFF_RE = /^#handoff=([A-Za-z0-9_-]{43})$/;

    /** The code in a fragment, or null. */
    function handoffCode(hash) {
        const m = HANDOFF_RE.exec(hash || '');
        return m ? m[1] : null;
    }

    /** Removes a handoff fragment from the address, well-formed or not, and returns its code if it has one. */
    function takeHandoff() {
        const hash = window.location.hash || '';
        if (hash.indexOf('#handoff=') !== 0) return null;
        try {
            history.replaceState(null, '', window.location.pathname + window.location.search);
        } catch {
            // no history entry may keep the code
            window.location.replace(window.location.pathname + window.location.search + '#');
        }
        return handoffCode(hash);
    }

    /** The session the Hub gives for a code, with the name to ask about. Nothing is stored here. */
    async function swapHandoff(code, signal) {
        const res = await fetch(`${API_BASE}/api/auth/handoff`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code }),
            referrerPolicy: 'no-referrer',
            signal,
        });
        const data = await res.json();
        if (!data.success || !data.token) return null;
        const claims = decodePayload(data.token);
        const name = [data.account && data.account.username, claims && claims.username]
            .find((n) => typeof n === 'string' && n.trim() !== '');
        return name ? { token: data.token, account: data.account, name } : null;
    }

    // Anyone can make a link for their own account and send it to someone else, who would then buy things for
    // it without noticing. So the visitor is asked first, and nothing is stored until they say yes.
    const DECIDE_MS = 2 * 60 * 1000;

    /**
     * Shows "Sign in as <name>?" (styles in navbar.css). Resolves with { yes, close }: the box stays, and
     * the page behind it unseen and unusable, until close() is called.
     */
    function askSignIn(name) {
        return new Promise((resolve) => {
            const open = () => {
                const make = (tag, props) => Object.assign(document.createElement(tag), props);
                const overlay = make('div', { className: 'signin-overlay' });
                const box = make('div', { className: 'signin-box' });
                box.setAttribute('role', 'dialog');
                box.setAttribute('aria-modal', 'true');
                box.setAttribute('aria-labelledby', 'signin-title');
                const title = make('h2', { id: 'signin-title', textContent: `Sign in as ${name}?` });
                const text = make('p', { textContent: 'This link was opened from the Elderos game. Continue only if this is your account.' });
                const row = make('div', { className: 'signin-actions' });
                const no = make('button', { type: 'button', id: 'signin-cancel', className: 'signin-no', textContent: 'Not me' });
                const yes = make('button', { type: 'button', id: 'signin-continue', className: 'signin-yes', textContent: 'Continue' });
                row.append(no, yes);
                box.append(title, text, row);
                overlay.append(box);

                const root = document.documentElement;
                const behind = Array.from(document.body.children).filter((node) => !node.inert);
                const close = () => {
                    overlay.remove();
                    root.classList.remove('signin-asking');
                    behind.forEach((node) => { node.inert = false; });
                };
                let decided = false;
                const decide = (answer) => {
                    if (decided) return;
                    decided = true;
                    clearTimeout(timer);
                    document.removeEventListener('keydown', onKey, true);
                    no.disabled = true;
                    yes.disabled = true;
                    resolve({ yes: answer, close });
                };
                const onKey = (e) => {
                    if (e.key !== 'Escape') return;
                    e.preventDefault();
                    decide(false);
                };
                const timer = setTimeout(() => decide(false), DECIDE_MS);
                no.addEventListener('click', () => decide(false));
                yes.addEventListener('click', () => decide(true));
                document.addEventListener('keydown', onKey, true);

                behind.forEach((node) => { node.inert = true; });
                root.classList.add('signin-asking'); // hides everything but the box, whoever shows the page
                document.body.append(overlay);
                no.focus(); // Enter or Space pressed out of habit must not sign in
            };
            // not before the whole page is there: what is parsed later would not be inert
            if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', open, { once: true });
            else open();
        });
    }

    // Set once a code is being swapped: settles when that ends without a sign-in (a sign-in reloads the page).
    let settled = null;
    let signingIn = false;

    /** The navbar waits for this before it sends anyone away from a page only staff may see. */
    function signInSettled() {
        return settled;
    }

    function signInFromGame() {
        const code = takeHandoff();
        if (!code || signingIn || isLoggedIn()) return;
        signingIn = true;
        // The page would draw itself logged out first: keep it hidden until the answer, 4 seconds at most for
        // the Hub. A page lockdown-check.js hid is left for navbar.js to show, and that script's own 4-second
        // timer is held: it would show the page while the visitor is still being asked.
        const root = document.documentElement;
        root.style.visibility = 'hidden';
        const held = !!window.__elderosPageHidden;
        if (held) clearTimeout(window.__lockdownRevealTimer);
        settled = new Promise((resolve) => {
            const request = new AbortController();
            let timer;
            let over = false;
            const giveUp = () => {
                if (over) return;
                over = true;
                signingIn = false;
                clearTimeout(timer);
                request.abort(); // a late answer must not arrive
                if (!window.__elderosPageHidden) {
                    root.style.visibility = '';
                } else if (held) {
                    window.__lockdownRevealTimer = setTimeout(() => {
                        window.__elderosPageHidden = false;
                        root.style.visibility = '';
                    }, 4000);
                }
                resolve();
            };
            timer = setTimeout(giveUp, 4000);
            swapHandoff(code, request.signal)
                .then(async (session) => {
                    // someone may have logged in while the answer was on its way (every subdomain shares the cookie)
                    if (!session || isLoggedIn()) return giveUp();
                    clearTimeout(timer); // the limit was for the Hub, not for the visitor
                    const { yes, close } = await askSignIn(session.name);
                    if (!yes || isLoggedIn()) {
                        close();
                        return giveUp();
                    }
                    storeLogin(session.token, session.account);
                    // the box stays until the new page; if the reload is blocked, the page must still show
                    timer = setTimeout(() => {
                        close();
                        giveUp();
                    }, 4000);
                    window.location.reload();
                })
                .catch(giveUp);
        });
    }

    signInFromGame();
    // A window that already shows this page gets only a new fragment: nothing reloads.
    if (window.addEventListener) window.addEventListener('hashchange', signInFromGame);

    function logout() {
        deleteCookie(COOKIE_NAME);
        localStorage.removeItem(USER_KEY);
        window.location.reload();
    }

    function getAuthHeader() {
        const token = getToken();
        return token ? { Authorization: 'Bearer ' + token } : {};
    }

    function getUsername() {
        const user = getUser();
        if (user && user.username) return user.username;
        const token = getToken();
        if (!token) return null;
        const payload = decodePayload(token);
        return payload ? (payload.username || payload.sub || null) : null;
    }

    // Temp state for 2FA flow
    let _tempToken = null;

    async function login(username, password) {
        const res = await fetch(`${API_BASE}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password }),
        });
        const data = await res.json();

        if (data.success && data.token) {
            storeLogin(data.token, data.account);
            return { success: true };
        }

        if (data.requires2FA && data.tempToken) {
            _tempToken = data.tempToken;
            return { success: false, requires2FA: true };
        }

        if (data.locked) {
            return { success: false, message: data.message || 'Account locked. Try again later.' };
        }

        return { success: false, message: data.message || 'Invalid credentials' };
    }

    async function verify2FA(code) {
        if (!_tempToken) {
            return { success: false, message: 'No pending 2FA session. Please log in again.' };
        }

        const res = await fetch(`${API_BASE}/api/auth/2fa/verify`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tempToken: _tempToken, code }),
        });
        const data = await res.json();

        if (data.success && data.token) {
            storeLogin(data.token, data.account);
            _tempToken = null;
            return { success: true };
        }

        return { success: false, message: data.message || 'Invalid 2FA code' };
    }

    function reset2FA() {
        _tempToken = null;
    }

    return {
        TOKEN_KEY,
        USER_KEY,
        API_BASE,
        getToken,
        getUser,
        isLoggedIn,
        storeLogin,
        logout,
        getAuthHeader,
        getUsername,
        login,
        verify2FA,
        reset2FA,
        decodePayload,
        handoffCode,
        isGameSession,
        signInSettled,
    };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Auth;
