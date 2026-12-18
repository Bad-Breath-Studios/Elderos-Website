/*
 * Elderos account site — shared helpers (account.elderos.io).
 * Needs /shared/auth.js (Auth) and /js/config.js (ACCOUNT_CONFIG) loaded first.
 * Every string from the API or the user is written with textContent; nothing is parsed as HTML.
 */
const Account = (() => {
    'use strict';

    const SESSION_EXPIRED_KEY = 'elderos_account_session_expired';
    const NETWORK_MESSAGE = "Couldn't reach Elderos. Please try again.";
    const GENERIC_MESSAGE = 'Something went wrong. Please try again.';
    const USERNAME_RE = /^[a-zA-Z0-9_ ]+$/;

    class ApiError extends Error {
        constructor(status, code, message) {
            super(message);
            this.status = status;
            this.code = code;
        }
    }

    async function api(path, options) {
        const opts = options || {};
        const method = opts.method || 'POST';
        const headers = {};
        if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
        if (opts.auth) Object.assign(headers, Auth.getAuthHeader());

        let res;
        try {
            res = await fetch(Auth.API_BASE + path, {
                method,
                headers,
                body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
            });
        } catch (e) {
            throw new ApiError(0, 'network', NETWORK_MESSAGE);
        }

        let data = {};
        try {
            data = await res.json();
        } catch (e) {
            data = {};
        }

        // Only a bad/missing token means the session is gone. change-password answers 401
        // "invalid_password" for a wrong current password, which is a form error.
        if (res.status === 401 && opts.auth && (data.error === 'invalid_token' || data.error === 'missing_token')) {
            expireSession();
            throw new ApiError(401, 'session_expired', 'Your session expired. Please log in again.');
        }
        if (!res.ok || data.success === false) {
            throw new ApiError(res.status, data.error || 'error', data.message || GENERIC_MESSAGE);
        }
        return data;
    }

    function expireSession() {
        try {
            sessionStorage.setItem(SESSION_EXPIRED_KEY, '1');
        } catch (e) {
            // storage disabled: the page still reloads logged out
        }
        Auth.logout(); // clears the shared cookie and cached account, then reloads this page
    }

    function takeSessionExpiredFlag() {
        try {
            const set = sessionStorage.getItem(SESSION_EXPIRED_KEY) === '1';
            sessionStorage.removeItem(SESSION_EXPIRED_KEY);
            return set;
        } catch (e) {
            return false;
        }
    }

    async function refreshAccount() {
        const data = await api('/api/auth/me', { method: 'GET', auth: true });
        Auth.storeLogin(Auth.getToken(), data.account);
        return data.account;
    }

    function show(node, text) {
        if (!node) return;
        if (text !== undefined) node.textContent = text;
        node.hidden = false;
    }

    function hide(node) {
        if (node) node.hidden = true;
    }

    function errorMessage(ex) {
        return (ex && ex.message) || GENERIC_MESSAGE;
    }

    function bindForm(form, handler) {
        if (!form) return;
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const button = form.querySelector('button[type="submit"]');
            const error = form.querySelector('.form-error');
            const success = form.querySelector('.form-success');
            hide(error);
            hide(success);
            if (button) button.disabled = true;
            try {
                const message = await handler(form);
                if (message) show(success, message);
            } catch (ex) {
                if (!(ex && ex.code === 'session_expired')) show(error, errorMessage(ex));
            } finally {
                if (button) button.disabled = false;
            }
        });
    }

    async function runButton(button, errorEl, fn) {
        hide(errorEl);
        if (button) button.disabled = true;
        try {
            await fn();
        } catch (ex) {
            if (!(ex && ex.code === 'session_expired')) show(errorEl, errorMessage(ex));
        } finally {
            if (button) button.disabled = false;
        }
    }

    function value(form, name) {
        const field = form.elements.namedItem(name);
        return field ? String(field.value) : '';
    }

    function fail(message) {
        if (message) throw new ApiError(400, 'invalid_input', message);
    }

    function checkUsername(username) {
        const u = (username || '').trim();
        if (!u) return 'Username is required';
        if (u.length < 3) return 'Username must be at least 3 characters';
        if (u.length > 12) return 'Username must be at most 12 characters';
        if (!USERNAME_RE.test(u)) return 'Username can only contain letters, numbers, spaces, and underscores';
        return null;
    }

    function checkEmail(email) {
        const e = (email || '').trim();
        if (!e) return 'Email is required';
        if (!e.includes('@') || !e.includes('.')) return 'Please enter a valid email address';
        return null;
    }

    function checkNewPassword(password, confirm) {
        if (!password) return 'Password is required';
        if (password.length < 6) return 'Password must be at least 6 characters';
        if (password !== confirm) return 'Passwords do not match';
        return null;
    }

    function setupCaptcha(container) {
        const key = (window.ACCOUNT_CONFIG && window.ACCOUNT_CONFIG.TURNSTILE_SITE_KEY) || '';
        if (!key || !container) return () => undefined;
        let token;
        let widgetId;
        window.__accountTurnstileReady = () => {
            widgetId = window.turnstile.render(container, {
                sitekey: key,
                callback: (t) => { token = t; },
                'expired-callback': () => { token = undefined; },
                'error-callback': () => { token = undefined; },
            });
        };
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__accountTurnstileReady';
        script.async = true;
        document.head.appendChild(script);
        // Turnstile tokens are single-use: hand each one out once, then reset the widget
        // so a retry gets a fresh token.
        return () => {
            if (!token) fail('Please complete the security check.');
            const taken = token;
            token = undefined;
            if (window.turnstile && widgetId !== undefined) window.turnstile.reset(widgetId);
            return taken;
        };
    }

    function openLogin() {
        const link = document.getElementById('nav-login-link');
        if (link) link.click();
    }

    function onReady(fn) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', fn);
        } else {
            fn();
        }
    }

    function toDate(v) {
        if (v === null || v === undefined || v === '') return null;
        const d = new Date(typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v);
        return isNaN(d.getTime()) ? null : d;
    }

    function fmtDate(v) {
        const d = toDate(v);
        return d ? d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
    }

    function fmtNumber(v) {
        const n = Number(v);
        return Number.isFinite(n) ? n.toLocaleString() : '0';
    }

    return {
        ApiError,
        api,
        refreshAccount,
        takeSessionExpiredFlag,
        show,
        hide,
        bindForm,
        runButton,
        value,
        fail,
        checkUsername,
        checkEmail,
        checkNewPassword,
        setupCaptcha,
        openLogin,
        onReady,
        fmtDate,
        fmtNumber,
    };
})();
