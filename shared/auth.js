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
        // *.localhost: a subdomain site served on this machine (store.localhost), as the page tests do
        if (h === 'localhost' || h.endsWith('.localhost') || h === '127.0.0.1' || h === '' || window.location.protocol === 'file:')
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
    // is sent, is used only in the client's browser when nobody is logged in there, and is never logged or stored.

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
        // the whole address: a path on its own that starts with // is read as another site
        const clean = window.location.href.split('#')[0];
        try {
            history.replaceState(null, '', clean);
        } catch {
            try {
                // no history entry may keep the code
                window.location.replace(clean + '#');
            } catch {
                return null; // a code still in the address is never sent
            }
        }
        return handoffCode(hash);
    }

    async function swapHandoff(code, signal) {
        const res = await fetch(`${API_BASE}/api/auth/handoff`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code }),
            referrerPolicy: 'no-referrer',
            signal,
        });
        const data = await res.json();
        if (!data.success || !data.token) return false;
        // Someone may have logged in while the answer was on its way (every subdomain shares the cookie).
        if (isLoggedIn()) return false;
        storeLogin(data.token, data.account);
        return true;
    }

    // Anyone can make a link for their own account and send it to someone else, who would then buy things for it
    // without noticing. So only the Elderos client's own browser signs in: it says so in its user agent, which
    // whoever sends a link cannot change in the other person's browser.
    function inElderosClient() {
        return /(^|\s)ElderosClient\/\d+(\s|$)/.test(navigator.userAgent || '');
    }

    // Set while a code is being swapped: settles when that ends without a sign-in (a sign-in reloads the page).
    let settled = null;
    let signingIn = false;

    /** The navbar waits for this before it sends anyone away from a page only staff may see. */
    function signInSettled() {
        return settled;
    }

    function signInFromGame() {
        const code = takeHandoff();
        // otherwise the code is only removed: never sent, and the page carries on as without it
        if (!code || !inElderosClient() || window.top !== window.self || signingIn || isLoggedIn()) return;
        signingIn = true;
        // The page would draw itself logged out first: keep it hidden until the answer, 4 seconds at most.
        // A page lockdown-check.js hid is left for navbar.js to show.
        const root = document.documentElement;
        root.style.visibility = 'hidden';
        // lockdown-check.js shows a page it hid after 4 seconds, which must not happen while the code is being
        // swapped. It may run before or after this script, so look each time.
        let held = false;
        const hold = () => {
            if (!window.__elderosPageHidden) return;
            clearTimeout(window.__lockdownRevealTimer);
            held = true;
        };
        hold();
        settled = new Promise((resolve) => {
            const request = new AbortController();
            let over = false;
            const giveUp = () => {
                if (over) return;
                over = true;
                signingIn = false;
                clearTimeout(timer);
                request.abort(); // a late answer must not arrive
                hold();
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
            const timer = setTimeout(giveUp, 4000);
            swapHandoff(code, request.signal)
                .then((signedIn) => {
                    if (signedIn) {
                        hold();
                        // the timer stays: if the reload is blocked, the page must still show
                        window.location.reload();
                    } else {
                        giveUp();
                    }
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
        inElderosClient,
    };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Auth;
