/*
 * Elderos store — Hub API client. Needs /shared/auth.js (Auth).
 * Every string from the API is shown with textContent by the callers; nothing is parsed as HTML.
 */
const StoreApi = (() => {
    'use strict';

    const NETWORK_MESSAGE = "Couldn't reach Elderos. Please try again.";
    const GENERIC_MESSAGE = 'Something went wrong. Please try again.';
    const EXPIRED_KEY = 'elderos_store_session_expired';

    class ApiError extends Error {
        constructor(status, code, message) {
            super(message);
            this.status = status;
            this.code = code;
        }
    }

    async function call(path, options) {
        const opts = options || {};
        const method = opts.method || 'GET';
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
            sessionStorage.setItem(EXPIRED_KEY, '1');
        } catch (e) {
            // storage disabled: the page still reloads logged out
        }
        Auth.logout(); // clears the shared cookie, then reloads this page
    }

    function takeSessionExpiredFlag() {
        try {
            const set = sessionStorage.getItem(EXPIRED_KEY) === '1';
            sessionStorage.removeItem(EXPIRED_KEY);
            return set;
        } catch (e) {
            return false;
        }
    }

    function openLogin() {
        const link = document.getElementById('nav-login-link');
        if (link) link.click();
    }

    return {
        ApiError,
        takeSessionExpiredFlag,
        openLogin,
        config: () => call('/api/store/config'),
        balance: () => call('/api/store/balance', { auth: true }),
        limitedEvent: () => call('/api/store/limited-event', { auth: Auth.isLoggedIn() }),
        limitedStats: () => call('/api/store/limited-event/stats', { auth: Auth.isLoggedIn() }),
        purchaseBatch: (items) => call('/api/store/purchase-batch', { method: 'POST', body: { items }, auth: true }),
        createCheckout: (items) => call('/api/stripe/create-checkout', {
            method: 'POST', body: { items, returnTo: 'web' }, auth: true,
        }),
        checkoutStatus: (sessionId) => call('/api/stripe/checkout-status?session_id=' + encodeURIComponent(sessionId), { auth: true }),
    };
})();
