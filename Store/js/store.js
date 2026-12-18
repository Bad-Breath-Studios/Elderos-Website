/*
 * Elderos store — page start-up, data loading, tabs (hash routes) and the header.
 * Loaded last. Feature modules (Featured, Limited, Eldercoins, CartPanels, Checkout) are optional
 * globals so this file works before every task has landed. They are top-level consts, which are
 * global but NOT properties of window, so each is checked with typeof directly.
 */
const Store = (() => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const FIXED_TABS = ['featured', 'limited', 'eldercoins'];
    const state = {
        products: [], banners: [], packages: [], eventConfig: null, limited: null,
        balance: null, tabs: ['featured'], tab: null,
    };
    let loaded = false;

    function el(tag, className, text) {
        const n = document.createElement(tag);
        if (className) n.className = className;
        if (text !== undefined && text !== null) n.textContent = String(text);
        return n;
    }

    function productById(id) {
        return state.products.find((p) => p.id === id) || null;
    }

    function packageById(id) {
        return state.packages.find((p) => p.id === id) || null;
    }

    function note(text) {
        const n = $('cart-note');
        n.textContent = text;
        n.hidden = !text;
    }

    async function refreshBalance() {
        if (!Auth.isLoggedIn()) {
            state.balance = null;
        } else {
            try {
                const data = await StoreApi.balance();
                state.balance = Number(data.eldercoins_balance) || 0;
            } catch (e) {
                if (e.code === 'session_expired') throw e;
                // keep the last known balance
            }
        }
        renderHeader();
    }

    function setBalance(n) {
        state.balance = Number(n) || 0;
        renderHeader();
    }

    async function loadLimited() {
        state.limited = null;
        if (!StoreModel.isEventActive(state.eventConfig, Date.now())) return;
        try {
            const data = await StoreApi.limitedEvent();
            state.limited = data.event || null;
        } catch (e) {
            if (e.code === 'session_expired') throw e;
            state.limited = null;
        }
    }

    function pruneCarts() {
        const removedItems = Carts.items.prune(new Set(state.products.map((p) => p.id)));
        const removedCoins = Carts.coins.prune(new Set(state.packages.map((p) => p.id)));
        const removed = removedItems.length + removedCoins.length;
        if (removed > 0) note(`${removed} item${removed === 1 ? ' is' : 's are'} no longer sold and ${removed === 1 ? 'was' : 'were'} removed from your cart.`);
    }

    async function reload(options) {
        const quiet = !!(options && options.quiet);
        if (!quiet) {
            $('store-loading').hidden = false;
            $('store-error').hidden = true;
            document.querySelectorAll('.store-view').forEach((v) => { v.hidden = true; });
        }
        try {
            const data = await StoreApi.config();
            const c = data.config || {};
            state.products = Array.isArray(c.products) ? c.products.filter((p) => p && typeof p.id === 'string') : [];
            state.banners = Array.isArray(c.banners) ? c.banners : [];
            state.packages = Array.isArray(c.tokenPackages) ? c.tokenPackages.filter((p) => p && Number.isInteger(p.id) && p.active !== false) : [];
            state.eventConfig = c.limited_event || null;
            await loadLimited();
            await refreshBalance();
            pruneCarts();
            buildTabs();
            loaded = true;
            $('store-loading').hidden = true;
            route();
            if (typeof CartPanels !== 'undefined') CartPanels.render();
        } catch (e) {
            if (e.code === 'session_expired') return;
            $('store-loading').hidden = true;
            if (!quiet || !loaded) {
                $('store-error-text').textContent = e.message || "Couldn't load the store.";
                $('store-error').hidden = false;
            }
        }
    }

    async function reloadLimited() {
        try {
            await loadLimited();
        } catch (e) {
            return;
        }
        if (state.tab === 'limited' && typeof Limited !== 'undefined') Limited.show();
        Products.updateButtons();
    }

    function buildTabs() {
        const tabs = ['featured'];
        if (state.limited) tabs.push('limited');
        StoreModel.categories(state.products).forEach((slug) => {
            if (!FIXED_TABS.includes(slug)) tabs.push(slug);
        });
        tabs.push('eldercoins');
        state.tabs = tabs;

        const nav = $('store-tabs');
        nav.replaceChildren(...tabs.map((slug) => {
            const b = el('button', 'store-tab');
            b.type = 'button';
            b.setAttribute('role', 'tab');
            b.dataset.tab = slug;
            const label = slug === 'featured' ? 'Featured' : slug === 'limited' ? 'Limited'
                : slug === 'eldercoins' ? 'Eldercoins' : StoreModel.categoryLabel(slug);
            b.appendChild(el('span', null, label));
            if (slug === 'limited') b.appendChild(el('span', 'tab-dot'));
            b.addEventListener('click', () => go(slug));
            return b;
        }));
    }

    function go(tab) {
        if (location.hash === '#' + tab) route();
        else location.hash = tab;
    }

    function route() {
        if (!loaded) return;
        const tab = StoreModel.parseTab(location.hash, state.tabs);
        const previous = state.tab;
        state.tab = tab;
        document.querySelectorAll('.store-tab').forEach((b) => {
            const on = b.dataset.tab === tab;
            b.setAttribute('aria-selected', on ? 'true' : 'false');
            b.classList.toggle('active', on);
        });
        if (previous === 'featured' && tab !== 'featured' && typeof Featured !== 'undefined') Featured.hide();
        if (previous === 'limited' && tab !== 'limited' && typeof Limited !== 'undefined') Limited.hide();

        $('view-featured').hidden = tab !== 'featured';
        $('view-limited').hidden = tab !== 'limited';
        $('view-eldercoins').hidden = tab !== 'eldercoins';
        $('view-category').hidden = FIXED_TABS.includes(tab);

        if (tab === 'featured' && typeof Featured !== 'undefined') Featured.show();
        else if (tab === 'limited' && typeof Limited !== 'undefined') Limited.show();
        else if (tab === 'eldercoins' && typeof Eldercoins !== 'undefined') Eldercoins.show();
        else if (!FIXED_TABS.includes(tab)) Products.showCategory(tab);
        renderHeader();
    }

    function renderHeader() {
        const pill = $('balance-pill');
        pill.hidden = state.balance === null;
        $('balance-amount').textContent = StoreModel.formatCoins(state.balance || 0);
        $('balance-label').textContent = state.tab === 'eldercoins' ? 'Buy more' : state.balance === 0 ? 'Get coins' : 'Eldercoins';

        const items = Carts.items.count();
        const itemsBadge = $('items-cart-count');
        itemsBadge.hidden = items === 0;
        itemsBadge.textContent = items > 99 ? '99+' : String(items);

        const coins = Carts.coins.count();
        const coinsBadge = $('coins-cart-count');
        coinsBadge.hidden = coins === 0;
        coinsBadge.textContent = coins > 99 ? '99+' : String(coins);
        $('coins-cart-btn').hidden = coins === 0 && state.tab !== 'eldercoins';
    }

    function onCartsChanged() {
        renderHeader();
        Products.updateButtons();
        if (typeof Eldercoins !== 'undefined') Eldercoins.updateButtons();
        if (typeof CartPanels !== 'undefined') CartPanels.render();
    }

    function init() {
        if (StoreApi.takeSessionExpiredFlag()) $('session-banner').hidden = false;
        if (!Auth.isLoggedIn()) {
            // the store is for logged-in players only: show the login card and load nothing
            $('store-gate').hidden = false;
            $('gate-login').addEventListener('click', () => StoreApi.openLogin());
            return;
        }
        $('store-app').hidden = false;
        Products.init();
        if (typeof CartPanels !== 'undefined') CartPanels.init();
        if (typeof Checkout !== 'undefined') Checkout.init();
        $('balance-pill').addEventListener('click', () => go('eldercoins'));
        $('store-retry').addEventListener('click', () => reload());
        window.addEventListener('hashchange', route);
        Carts.onChange(onCartsChanged);
        window.addEventListener('storage', (e) => {
            if (e.key === 'elderos_store_items' || e.key === 'elderos_store_coins') Carts.notify();
        });
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && loaded) refreshBalance().catch(() => undefined);
        });
        reload();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    return {
        state, el, productById, packageById, go, reload, reloadLimited, refreshBalance, setBalance, note,
    };
})();
