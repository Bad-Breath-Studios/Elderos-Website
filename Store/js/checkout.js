/*
 * Elderos store — buying items with Eldercoins (purchase-batch) and paying for coin packages
 * by card (Stripe Checkout redirect). The coin cart is only cleared once the coins arrive
 * (see checkout-result.js).
 */
const Checkout = (() => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const UNAVAILABLE = "Card payments aren't available right now.";
    let busy = false;
    // The cart lines the open checkout window shows; confirm() sends exactly these
    let snapshot = [];

    function show(node, text) {
        node.textContent = text;
        node.hidden = false;
    }

    // Named where the player pays: the session may not be the account they think (a link from the game, a shared
    // computer). A session from the game also gets a way out right there.
    function renderBuyer() {
        const token = Auth.getToken();
        const claims = token ? Auth.decodePayload(token) : null;
        const name = token ? StoreModel.buyerName(Auth.getUsername(), claims && claims.username) : null;
        const fromGame = !!(Auth.isGameSession && Auth.isGameSession());
        document.querySelectorAll('[data-buying-as]').forEach((node) => {
            node.replaceChildren();
            node.hidden = !name;
            if (!name) return;
            node.append('Buying as ', Store.el('strong', null, name));
            if (!fromGame) return;
            const out = Store.el('button', 'text-link', 'Not you? Log out');
            out.type = 'button';
            out.addEventListener('click', () => Auth.logout());
            node.append(out);
        });
    }

    function takeSnapshot() {
        snapshot = Carts.items.lines().filter((l) => Store.productById(l.productId));
    }

    function renderItems() {
        const lines = snapshot.map((l) => ({ ...l, product: Store.productById(l.productId) })).filter((l) => l.product);
        $('checkout-lines').replaceChildren(...lines.map((l) => {
            const li = Store.el('li', 'checkout-line');
            li.appendChild(Store.el('span', null, `${l.product.name} ×${l.quantity}`));
            li.appendChild(Store.el('strong', null, StoreModel.formatCoins(StoreModel.salePrice(l.product) * l.quantity)));
            return li;
        }));
        const total = lines.reduce((sum, l) => sum + StoreModel.salePrice(l.product) * l.quantity, 0);
        const balance = Store.state.balance || 0;
        $('checkout-total').textContent = `${StoreModel.formatCoins(total)} coins`;
        $('checkout-balance').textContent = `${StoreModel.formatCoins(balance)} coins`;
        $('checkout-after').textContent = `${StoreModel.formatCoins(balance - total)} coins`;
        $('checkout-confirm').disabled = lines.length === 0 || total > balance;
        return lines;
    }

    function openItems() {
        if (!Auth.isLoggedIn()) {
            StoreApi.openLogin();
            return;
        }
        if (typeof CartPanels !== 'undefined') CartPanels.close();
        $('checkout-form').hidden = false;
        $('checkout-done').hidden = true;
        $('checkout-error').hidden = true;
        renderBuyer();
        takeSnapshot();
        const lines = renderItems();
        if (lines.length === 0) return;
        $('checkout-modal').hidden = false;
        $('checkout-confirm').focus();
    }

    function close() {
        $('checkout-modal').hidden = true;
    }

    // The cart changed (this tab, another tab, or a reload pruned it) while the window is open:
    // show, and later send, the new cart rather than the one the window was opened with
    function onCartChanged() {
        if ($('checkout-modal').hidden || $('checkout-form').hidden || busy) return;
        takeSnapshot();
        if (renderItems().length === 0) close();
    }

    async function confirm() {
        if (busy) return;
        busy = true;
        const button = $('checkout-confirm');
        button.disabled = true;
        $('checkout-error').hidden = true;
        try {
            const items = snapshot.map((l) => ({ productId: l.productId, quantity: l.quantity }));
            if (items.length === 0) return;
            const data = await StoreApi.purchaseBatch(items);
            Carts.items.subtract(items); // keeps anything added in another tab meanwhile
            Store.setBalance(data.newBalance);
            $('checkout-form').hidden = true;
            $('checkout-done').hidden = false;
            $('checkout-done-close').focus();
            Store.reloadLimited();
        } catch (e) {
            if (e.code === 'session_expired') return;
            show($('checkout-error'), e.message);
            Store.reload({ quiet: true }).then(() => { takeSnapshot(); renderItems(); });
        } finally {
            busy = false;
            if (!$('checkout-form').hidden) button.disabled = false;
        }
    }

    async function payWithCard() {
        if (!Auth.isLoggedIn()) {
            StoreApi.openLogin();
            return;
        }
        if (busy) return;
        const items = Carts.coins.lines();
        if (items.length === 0) return;
        busy = true;
        const button = $('coins-pay-btn');
        const error = $('coins-cart-error');
        button.disabled = true;
        error.hidden = true;
        try {
            const data = await StoreApi.createCheckout(items);
            const url = String(data.checkoutUrl || '');
            if (!url.startsWith('https://checkout.stripe.com/')) throw new StoreApi.ApiError(500, 'bad_url', UNAVAILABLE);
            Carts.pending.save(items); // the success page removes only these lines once credited
            window.location.assign(url); // the coin cart stays until the coins are credited
        } catch (e) {
            if (e.code === 'session_expired') return;
            const unavailable = e.status === 404 || e.code === 'stripe_not_configured' || e.code === 'web_checkout_not_configured';
            show(error, unavailable ? UNAVAILABLE : e.message);
            button.disabled = false;
        } finally {
            busy = false;
        }
    }

    function init() {
        $('checkout-confirm').addEventListener('click', confirm);
        $('checkout-cancel').addEventListener('click', close);
        $('checkout-close').addEventListener('click', close);
        $('checkout-done-close').addEventListener('click', close);
        $('checkout-modal').addEventListener('click', (e) => { if (e.target === $('checkout-modal')) close(); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('checkout-modal').hidden && !busy) close(); });
        Carts.onChange(onCartChanged);
        // another tab may have logged in as someone else meanwhile
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') renderBuyer(); });
        // Back from Stripe restores this page from the back/forward cache with the button still disabled
        window.addEventListener('pageshow', (e) => {
            if (!e.persisted) return;
            busy = false;
            if (typeof CartPanels !== 'undefined') CartPanels.render();
        });
    }

    return { init, openItems, payWithCard, renderBuyer };
})();
