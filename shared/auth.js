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
    // A page that opened this one must not get the yes for them: by moving the focus with a fragment (hence no
    // ids on the buttons), by a key already held down, or by closing its own window on the first click of a
    // double-click. So Continue only comes alive after this long in view and focused, without a break.
    const ARM_MS = 1000;

    /**
     * The "Sign in from the game?" box. `answer` resolves with true (Continue) or false. The box stays, and the
     * page behind it unseen and unusable, until close(), which also counts as "Not me" when nothing was chosen.
     * onOpen runs when the box appears. Styles in navbar.css; what it needs to be seen is set here too.
     */
    function askSignIn(name, onOpen) {
        let resolveAnswer;
        const answer = new Promise((resolve) => { resolveAnswer = resolve; });
        let decided = false;
        let stopListening = () => {};
        let remove = () => {};
        const decide = (yes) => {
            if (decided) return;
            decided = true;
            stopListening();
            resolveAnswer(yes);
        };
        const close = () => {
            decide(false);
            remove();
            remove = () => {};
        };

        const build = () => {
            const make = (tag, props, style) => {
                const node = Object.assign(document.createElement(tag), props);
                Object.assign(node.style, style);
                return node;
            };
            // random, so a fragment in the address cannot name anything in the box
            const id = 'signin-' + Math.random().toString(36).slice(2, 10);
            const overlay = make('div', { className: 'signin-overlay' }, {
                position: 'fixed', top: '0', right: '0', bottom: '0', left: '0', zIndex: '2147483647',
                display: 'flex', overflow: 'auto', visibility: 'visible', background: 'rgba(0, 0, 0, 0.7)',
            });
            const box = make('div', { className: 'signin-box' }, {
                margin: 'auto', maxWidth: '380px', background: 'var(--bg-card, #0e0e14)', color: 'var(--text, #e8e8ed)',
            });
            box.setAttribute('role', 'dialog');
            box.setAttribute('aria-modal', 'true');
            box.setAttribute('aria-labelledby', id + '-title');
            box.setAttribute('aria-describedby', id + '-account ' + id + '-warning');
            const title = make('h2', { id: id + '-title', textContent: 'Sign in from the game?' });
            // the name on its own line, quoted and with its spaces, so it cannot read as part of a sentence
            const account = make('p', { id: id + '-account', className: 'signin-account', textContent: `Account: "${name}"` }, { whiteSpace: 'pre-wrap' });
            const warning = make('p', {
                id: id + '-warning', className: 'signin-warning',
                textContent: 'Continue only if you just clicked this in the game and this is your account. If not, choose Not me.',
            });
            const row = make('div', { className: 'signin-actions' });
            const no = make('button', { type: 'button', className: 'signin-no', textContent: 'Not me' });
            const yes = make('button', { type: 'button', className: 'signin-yes', textContent: 'Continue', disabled: true });
            row.append(no, yes);
            box.append(title, account, warning, row);
            overlay.append(box);

            const root = document.documentElement;
            const behind = Array.from(document.body.children).filter((node) => !node.inert);
            remove = () => {
                overlay.remove();
                root.classList.remove('signin-asking');
                behind.forEach((node) => { node.inert = false; });
            };

            let wait;
            const inView = () => document.visibilityState === 'visible' && document.hasFocus();
            const restart = () => {
                clearTimeout(wait);
                yes.disabled = true;
                no.focus(); // Enter or Space pressed out of habit must not sign in
                if (inView()) {
                    wait = setTimeout(() => {
                        if (inView()) yes.disabled = false;
                        else restart();
                    }, ARM_MS);
                }
            };
            let repeating = false; // the last key press came from a key held down
            const onKey = (e) => {
                repeating = e.repeat;
                if (e.key === 'Escape') {
                    e.preventDefault();
                    decide(false);
                } else if (e.repeat && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                }
            };
            const onMouse = () => { repeating = false; };
            const limit = setTimeout(() => decide(false), DECIDE_MS);
            stopListening = () => {
                clearTimeout(wait);
                clearTimeout(limit);
                document.removeEventListener('keydown', onKey, true);
                document.removeEventListener('mousedown', onMouse, true);
                document.removeEventListener('visibilitychange', restart);
                window.removeEventListener('focus', restart);
                window.removeEventListener('blur', restart);
                no.disabled = true;
                yes.disabled = true;
            };
            no.addEventListener('click', () => decide(false));
            yes.addEventListener('click', (e) => {
                if (e.detail === 0 && repeating) return; // a click made by a held key
                decide(true);
            });
            document.addEventListener('keydown', onKey, true);
            document.addEventListener('mousedown', onMouse, true);
            document.addEventListener('visibilitychange', restart);
            window.addEventListener('focus', restart);
            window.addEventListener('blur', restart);

            behind.forEach((node) => { node.inert = true; });
            root.classList.add('signin-asking'); // hides everything but the box, whoever shows the page
            document.body.append(overlay);
            onOpen();
            restart();
        };
        const open = () => {
            if (decided) return; // closed before the page was ready for it
            try {
                build();
            } catch {
                close(); // no question, no sign-in
            }
        };
        // not before the whole page is there: what is parsed later would not be inert
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', open, { once: true });
        else open();
        return { answer, close };
    }

    // Set while a sign-in is under way: settles when it ends without one (a sign-in reloads the page).
    let settled = null;
    let settle = null;
    let attempt = null; // the link being handled

    /** The navbar waits for this before it sends anyone away from a page only staff may see. */
    function signInSettled() {
        return settled;
    }

    function signInFromGame() {
        const code = takeHandoff();
        // never inside a frame: the page around it could cover the box
        if (!code || window.top !== window.self || isLoggedIn()) return;
        if (attempt) {
            if (!attempt.box) return; // the Hub has not answered for the earlier link yet
            attempt.abandon(); // a new link while asked: "Not me" to the old one, and the navbar keeps waiting
        } else {
            settled = new Promise((resolve) => { settle = resolve; });
        }
        attempt = startAttempt(code);
    }

    function startAttempt(code) {
        // The page would draw itself logged out first: keep it hidden until the answer, 4 seconds at most for
        // the Hub. A page lockdown-check.js hid is left for navbar.js to show.
        const root = document.documentElement;
        const request = new AbortController();
        const current = { box: null };
        let timer;
        let held = false;
        let over = false;
        // lockdown-check.js shows a page it hid after 4 seconds, which must not happen while the visitor is
        // asked. It may run before or after this script, so look each time.
        const hold = () => {
            if (!window.__elderosPageHidden) return;
            clearTimeout(window.__lockdownRevealTimer);
            held = true;
        };
        const stop = () => {
            over = true;
            clearTimeout(timer);
            request.abort(); // a late answer must not arrive
            if (current.box) current.box.close();
        };
        const giveUp = () => {
            if (over) return;
            hold();
            stop();
            attempt = null;
            if (!window.__elderosPageHidden) {
                root.style.visibility = '';
            } else if (held) {
                window.__lockdownRevealTimer = setTimeout(() => {
                    window.__elderosPageHidden = false;
                    root.style.visibility = '';
                }, 4000);
            }
            settle();
        };
        current.abandon = stop;

        root.style.visibility = 'hidden';
        hold();
        timer = setTimeout(giveUp, 4000);
        swapHandoff(code, request.signal)
            .then(async (session) => {
                if (over) return;
                // someone may have logged in while the answer was on its way (every subdomain shares the cookie)
                if (!session || isLoggedIn()) return giveUp();
                clearTimeout(timer); // the limit was for the Hub, not for the visitor
                current.box = askSignIn(session.name, hold);
                const yes = await current.box.answer;
                if (over) return;
                if (!yes || isLoggedIn()) return giveUp();
                storeLogin(session.token, session.account);
                // the box stays until the new page; if the reload is blocked, the page must still show
                timer = setTimeout(giveUp, 4000);
                window.location.reload();
            })
            .catch(giveUp);
        return current;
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
