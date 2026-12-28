/*
 * Elderos store — the cart panel (Items and Eldercoins tabs) opened from the header cart button.
 */
const CartPanels = (() => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const TABS = ['items', 'coins'];
    let current = 'items';

    function showTab(which) {
        current = which === 'coins' ? 'coins' : 'items';
        TABS.forEach((key) => {
            const on = key === current;
            const tab = $(`cart-tab-${key}`);
            tab.setAttribute('aria-selected', on ? 'true' : 'false');
            tab.tabIndex = on ? 0 : -1;
            $(`cart-pane-${key}`).hidden = !on;
        });
    }

    function open(which) {
        showTab(which || StoreModel.defaultCartTab(Store.state.tab, Carts.items.lines().length, Carts.coins.lines().length));
        $('cart-panel').hidden = false;
        $('cart-btn').setAttribute('aria-expanded', 'true');
        render();
    }

    function close() {
        $('cart-panel').hidden = true;
        $('cart-btn').setAttribute('aria-expanded', 'false');
    }

    function toggle() {
        if ($('cart-panel').hidden) open();
        else close();
    }

    function renderTabCounts() {
        [['items', Carts.items.count()], ['coins', Carts.coins.count()]].forEach(([key, n]) => {
            const badge = $(`cart-tab-${key}-count`);
            badge.hidden = n === 0;
            badge.textContent = n > 99 ? '99+' : String(n);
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
        $('items-checkout-btn').disabled = empty || short || balance === null;
        $('items-checkout-btn').textContent = 'Checkout';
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
        if (typeof Checkout !== 'undefined') Checkout.renderBuyer();
    }

    function render() {
        renderTabCounts();
        renderItems();
        if (typeof Eldercoins !== 'undefined') renderCoins();
    }

    function init() {
        $('cart-btn').addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
        TABS.forEach((key) => $(`cart-tab-${key}`).addEventListener('click', () => showTab(key)));
        document.querySelector('#cart-panel .cart-tabs').addEventListener('keydown', (e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const next = current === 'items' ? 'coins' : 'items';
            showTab(next);
            $(`cart-tab-${next}`).focus();
        });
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

    return { init, render, open, close, showTab };
})();
