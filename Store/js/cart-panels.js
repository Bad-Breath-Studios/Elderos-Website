/*
 * Elderos store — the Items and Coins cart panels opened from the header.
 */
const CartPanels = (() => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const PANELS = { items: ['items-cart', 'items-cart-btn'], coins: ['coins-cart', 'coins-cart-btn'] };

    function open(which) {
        Object.entries(PANELS).forEach(([key, [panelId, btnId]]) => {
            const on = key === which && $(panelId).hidden;
            $(panelId).hidden = !on;
            $(btnId).setAttribute('aria-expanded', on ? 'true' : 'false');
        });
        render();
    }

    function close() {
        Object.values(PANELS).forEach(([panelId, btnId]) => {
            $(panelId).hidden = true;
            $(btnId).setAttribute('aria-expanded', 'false');
        });
    }

    function stepper(quantity, onChange) {
        const wrap = Store.el('div', 'qty qty-small');
        const minus = Store.el('button', 'qty-btn', '−');
        minus.type = 'button';
        minus.setAttribute('aria-label', 'Fewer');
        minus.addEventListener('click', () => onChange(quantity - 1));
        const plus = Store.el('button', 'qty-btn', '+');
        plus.type = 'button';
        plus.setAttribute('aria-label', 'More');
        plus.disabled = quantity >= Carts.MAX;
        plus.addEventListener('click', () => onChange(quantity + 1));
        wrap.append(minus, Store.el('span', 'qty-value', String(quantity)), plus);
        return wrap;
    }

    function removeButton(onRemove) {
        const b = Store.el('button', 'icon-btn line-remove', '×');
        b.type = 'button';
        b.setAttribute('aria-label', 'Remove');
        b.addEventListener('click', onRemove);
        return b;
    }

    function renderItems() {
        const lines = Carts.items.lines().map((l) => ({ ...l, product: Store.productById(l.productId) })).filter((l) => l.product);
        $('items-cart-lines').replaceChildren(...lines.map((l) => {
            const li = Store.el('li', 'cart-line');
            const img = Store.el('img', 'mini-icon');
            img.alt = '';
            if (typeof l.product.imageUrl === 'string') img.src = l.product.imageUrl;
            li.appendChild(img);
            const info = Store.el('div', 'line-info');
            info.appendChild(Store.el('span', 'line-name', l.product.name || ''));
            info.appendChild(Store.el('span', 'line-price', `${StoreModel.formatCoins(StoreModel.salePrice(l.product) * l.quantity)} coins`));
            li.appendChild(info);
            li.appendChild(stepper(l.quantity, (q) => {
                const room = Products.maxAddable(l.product) + l.quantity;
                Carts.items.set(l.productId, Math.min(q, room));
            }));
            li.appendChild(removeButton(() => Carts.items.remove(l.productId)));
            return li;
        }));
        const empty = lines.length === 0;
        $('items-cart-empty').hidden = !empty;
        $('items-cart-summary').hidden = empty;
        const total = Products.cartItemsTotal();
        $('items-cart-total').textContent = `${StoreModel.formatCoins(total)} coins`;
        const balance = Store.state.balance;
        $('items-cart-after-row').hidden = balance === null;
        if (balance !== null) $('items-cart-after').textContent = `${StoreModel.formatCoins(balance - total)} coins`;
        const short = balance !== null && total > balance;
        $('items-cart-short').hidden = !short;
        if (short) $('items-cart-short-text').textContent = `You need ${StoreModel.formatCoins(total - balance)} more Eldercoins.`;
        $('items-checkout-btn').disabled = empty || short;
        $('items-checkout-btn').textContent = balance === null ? 'Log in to checkout' : 'Checkout';
    }

    function renderCoins() {
        const lines = Carts.coins.lines().map((l) => ({ ...l, pkg: Store.packageById(l.packageId) })).filter((l) => l.pkg);
        $('coins-cart-lines').replaceChildren(...lines.map((l) => {
            const li = Store.el('li', 'cart-line');
            const img = Eldercoins.packageImage(l.pkg);
            img.className = 'mini-icon';
            li.appendChild(img);
            const info = Store.el('div', 'line-info');
            info.appendChild(Store.el('span', 'line-name', l.pkg.name || 'Eldercoins'));
            info.appendChild(Store.el('span', 'line-price', StoreModel.formatDollars(l.pkg.priceCents * l.quantity)));
            li.appendChild(info);
            li.appendChild(stepper(l.quantity, (q) => Carts.coins.set(l.packageId, q)));
            li.appendChild(removeButton(() => Carts.coins.remove(l.packageId)));
            return li;
        }));
        const empty = lines.length === 0;
        $('coins-cart-empty').hidden = !empty;
        $('coins-cart-summary').hidden = empty;
        const cents = lines.reduce((s, l) => s + l.pkg.priceCents * l.quantity, 0);
        const coins = lines.reduce((s, l) => s + StoreModel.packageCoins(l.pkg) * l.quantity, 0);
        $('coins-cart-total').textContent = StoreModel.formatDollars(cents);
        $('coins-cart-coins').textContent = `${StoreModel.formatCoins(coins)} Eldercoins`;
        $('coins-pay-btn').disabled = empty;
        $('coins-pay-btn').textContent = Auth.isLoggedIn() ? 'Pay with card' : 'Log in to pay';
    }

    function render() {
        renderItems();
        if (typeof Eldercoins !== 'undefined') renderCoins();
    }

    function init() {
        $('items-cart-btn').addEventListener('click', (e) => { e.stopPropagation(); open('items'); });
        $('coins-cart-btn').addEventListener('click', (e) => { e.stopPropagation(); open('coins'); });
        document.querySelectorAll('[data-close-cart]').forEach((b) => b.addEventListener('click', close));
        document.addEventListener('click', (e) => {
            // composedPath, not target.closest: a stepper click re-renders and detaches its own button
            const inside = e.composedPath().some((n) => n.matches && n.matches('.cart-panel, .cart-btn, .modal'));
            if (!inside) close();
        });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
        $('items-cart-getcoins').addEventListener('click', () => { close(); Store.go('eldercoins'); });
        $('items-checkout-btn').addEventListener('click', () => {
            close();
            if (typeof Checkout !== 'undefined') Checkout.openItems();
        });
        $('coins-pay-btn').addEventListener('click', () => {
            if (typeof Checkout !== 'undefined') Checkout.payWithCard();
        });
    }

    return { init, render, close };
})();
