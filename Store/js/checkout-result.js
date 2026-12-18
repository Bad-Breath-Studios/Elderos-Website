/*
 * Elderos store — /checkout/success: waits until the Hub has credited the Stripe session.
 */
(() => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const cfg = window.STORE_CONFIG || {};
    const POLL_MS = cfg.CHECKOUT_POLL_MS || 2000;
    const TRIES = cfg.CHECKOUT_POLL_TRIES || 30;
    const SESSION_RE = /^[A-Za-z0-9_]{1,100}$/;

    function setText(title, text) {
        $('result-title').textContent = title;
        $('result-text').textContent = text;
    }

    function notFound() {
        setText("We couldn't find this payment", "We couldn't find this payment on your account. If you paid while logged in to a different account, log in to that one to see your coins.");
        $('result-actions').hidden = false;
        $('result-spend').hidden = true;
    }

    async function poll(sessionId) {
        for (let i = 0; i < TRIES; i++) {
            try {
                const data = await StoreApi.checkoutStatus(sessionId);
                if (data.credited) {
                    Carts.coins.clear();
                    setText('Eldercoins added!',
                        `+${StoreModel.formatCoins(data.tokensCredited)} Eldercoins added. New balance: ${StoreModel.formatCoins(data.balance)}.`);
                    $('result-actions').hidden = false;
                    return;
                }
            } catch (e) {
                if (e.code === 'session_expired') return;
                if (e.status === 400 || e.status === 404) {
                    notFound();
                    return;
                }
                // network or server hiccup: keep trying until the time runs out
            }
            await new Promise((r) => setTimeout(r, POLL_MS));
        }
        setText('Almost there',
            "Your payment went through, but the coins haven't arrived yet. They usually appear within a few minutes — refresh this page, or contact us with the reference below.");
        $('result-reference').textContent = `Reference: …${sessionId.slice(-8)}`;
        $('result-reference').hidden = false;
        $('result-actions').hidden = false;
        $('result-spend').hidden = true;
    }

    function init() {
        const sessionId = new URLSearchParams(location.search).get('session_id') || '';
        if (!SESSION_RE.test(sessionId)) {
            notFound();
            return;
        }
        if (!Auth.isLoggedIn()) {
            setText('Log in to see your coins', 'Your payment went through. Log in to the account you paid with to see your Eldercoins.');
            $('result-login').hidden = false;
            $('result-login').addEventListener('click', () => StoreApi.openLogin());
            return;
        }
        poll(sessionId);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
