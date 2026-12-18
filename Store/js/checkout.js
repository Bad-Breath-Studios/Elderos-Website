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

    function show(node, text) {
        node.textContent = text;
        node.hidden = false;
    }

    function renderItems() {
        const lines = Carts.items.lines().map((l) => ({ ...l, product: Store.productById(l.productId) })).filter((l) => l.product);
        $('checkout-lines').replaceChildren(...lines.map((l) => {
            const li = Store.el('li', 'checkout-line');
            li.appendChild(Store.el('span', null, `${l.product.name} ×${l.quantity}`));
            li.appendChild(Store.el('strong', null, StoreModel.formatCoins(StoreModel.salePrice(l.product) * l.quantity)));
            return li;
        }));
        const total = Products.cartItemsTotal();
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
        const lines = renderItems();
        if (lines.length === 0) return;
        $('checkout-modal').hidden = false;
        $('checkout-confirm').focus();
    }

    function close() {
        $('checkout-modal').hidden = true;
    }

    async function confirm() {
        if (busy) return;
        busy = true;
        const button = $('checkout-confirm');
        button.disabled = true;
        $('checkout-error').hidden = true;
        try {
            const items = Carts.items.lines();
            const data = await StoreApi.purchaseBatch(items);
            Carts.items.clear();
            Store.setBalance(data.newBalance);
            $('checkout-form').hidden = true;
            $('checkout-done').hidden = false;
            $('checkout-done-close').focus();
            Store.reloadLimited();
        } catch (e) {
            if (e.code === 'session_expired') return;
            show($('checkout-error'), e.message);
            Store.reload({ quiet: true }).then(renderItems);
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
    }

    return { init, openItems, payWithCard };
})();
