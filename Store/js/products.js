/*
 * Elderos store — product cards, the category view and the product details window.
 * Text from the API is always set with textContent.
 */
const Products = (() => {
    'use strict';

    const BADGES = ['HOT', 'NEW', 'BEST', 'SALE', 'LIMITED'];
    const $ = (id) => document.getElementById(id);
    let current = null;      // product shown in the details window
    let qty = 1;
    let lastFocus = null;

    function limitedInfo(p) {
        if (!StoreModel.isLimited(p)) return null;
        const live = Store.state.limited && Array.isArray(Store.state.limited.products)
            ? Store.state.limited.products.find((x) => x.id === p.id) : null;
        const l = (live && live.limited) || p.limited || {};
        const total = Number(l.totalStock) || 0;
        return {
            total,
            remaining: l.remainingStock !== undefined ? Number(l.remainingStock) || 0 : total,
            max: Number(l.maxPerPerson) || 0,
            owned: Number(l.userPurchased) || 0,
        };
    }

    function maxAddable(p) {
        const inCart = Carts.items.quantity(p.id);
        let room = StoreModel.MAX_QUANTITY - inCart;
        const info = limitedInfo(p);
        if (info) {
            room = Math.min(room, info.remaining - inCart);
            if (info.max > 0) room = Math.min(room, info.max - info.owned - inCart);
        }
        return Math.max(0, room);
    }

    function buttonState(p) {
        const info = limitedInfo(p);
        const inCart = Carts.items.quantity(p.id);
        if (info && info.remaining <= 0 && inCart === 0) return { label: 'Sold out', disabled: true, kind: 'soldout' };
        if (info && info.max > 0 && info.owned >= info.max) return { label: `Owned (${info.owned}/${info.max})`, disabled: true, kind: 'owned' };
        if (inCart > 0) return { label: `In cart ×${inCart}`, disabled: maxAddable(p) === 0, kind: 'incart' };
        return { label: 'Add to cart', disabled: maxAddable(p) === 0, kind: 'add' };
    }

    function priceBlock(p) {
        const wrap = Store.el('div', 'price');
        const sale = StoreModel.salePrice(p);
        if (sale !== StoreModel.basePrice(p)) {
            wrap.appendChild(Store.el('s', 'price-old', StoreModel.formatCoins(StoreModel.basePrice(p))));
        }
        const coin = Store.el('img', 'coin-icon');
        coin.src = '/assets/coin.png';
        coin.alt = '';
        wrap.appendChild(coin);
        wrap.appendChild(Store.el('span', 'price-now', StoreModel.formatCoins(sale)));
        return wrap;
    }

    function image(src, className) {
        const img = Store.el('img', className);
        img.alt = '';
        img.loading = 'lazy';
        if (typeof src === 'string' && src) img.src = src;
        img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
        return img;
    }

    function card(p) {
        const el = Store.el('article', 'product-card');
        el.dataset.productId = p.id;
        el.tabIndex = 0;
        el.style.setProperty('--glow', StoreModel.safeColor(p.productColor, '#3b82f6'));
        el.setAttribute('aria-label', p.name || 'Product');

        const top = Store.el('div', 'card-badges');
        const badge = String(p.badge || '').toUpperCase();
        if (BADGES.includes(badge)) top.appendChild(Store.el('span', `badge badge-${badge.toLowerCase()}`, badge));
        const info = limitedInfo(p);
        if (info && info.max > 0) top.appendChild(Store.el('span', 'badge badge-max', `MAX ${info.max}`));
        if (Number(p.bonusAmount) > 0) top.appendChild(Store.el('span', 'badge badge-bonus', `+${StoreModel.formatCoins(p.bonusAmount)} bonus`));
        el.appendChild(top);

        const media = Store.el('div', 'card-media');
        media.appendChild(Store.el('div', 'card-glow'));
        media.appendChild(image(p.imageUrl, 'card-icon'));
        el.appendChild(media);

        el.appendChild(Store.el('h3', 'card-name', p.name || ''));
        if (info) {
            const level = StoreModel.stockLevel(info.remaining, info.total);
            const stock = Store.el('div', `stock stock-${level}`);
            const bar = Store.el('div', 'stock-bar');
            const fill = Store.el('span');
            fill.style.width = `${info.total > 0 ? Math.round(info.remaining / info.total * 100) : 0}%`;
            bar.appendChild(fill);
            stock.appendChild(bar);
            stock.appendChild(Store.el('span', 'stock-text', level === 'low' ? `Only ${info.remaining} left!` : `${info.remaining} left`));
            el.appendChild(stock);
        }
        el.appendChild(priceBlock(p));

        const btn = Store.el('button', 'btn card-btn');
        btn.type = 'button';
        applyButton(btn, p);
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (maxAddable(p) > 0) Carts.items.add(p.id, 1);
        });
        el.appendChild(btn);

        el.addEventListener('click', () => openDetails(p));
        el.addEventListener('keydown', (e) => {
            if ((e.key === 'Enter' || e.key === ' ') && e.target === el) {
                e.preventDefault();
                openDetails(p);
            }
        });
        return el;
    }

    function applyButton(btn, p) {
        const s = buttonState(p);
        btn.textContent = s.label;
        btn.disabled = s.disabled;
        btn.dataset.kind = s.kind;
    }

    function mini(p) {
        const row = Store.el('button', 'mini-item');
        row.type = 'button';
        row.appendChild(image(p.imageUrl, 'mini-icon'));
        row.appendChild(Store.el('span', 'mini-name', p.name || ''));
        row.appendChild(priceBlock(p));
        row.addEventListener('click', () => openDetails(p));
        return row;
    }

    function updateButtons() {
        document.querySelectorAll('.product-card').forEach((cardEl) => {
            const p = Store.productById(cardEl.dataset.productId);
            const btn = cardEl.querySelector('.card-btn');
            if (p && btn) applyButton(btn, p);
        });
        if (current && !$('product-modal').hidden) renderDetails();
    }

    // --- Category view ---
    function showCategory(slug) {
        const grid = $('category-grid');
        const opts = {
            category: slug,
            search: $('filter-search').value,
            world: $('filter-world').value,
            sort: $('filter-sort').value,
        };
        const list = StoreModel.filterProducts(Store.state.products, opts);
        grid.replaceChildren(...list.map(card));
        $('filter-count').textContent = `${list.length} item${list.length === 1 ? '' : 's'}`;
        $('category-empty').hidden = list.length > 0;
    }

    function bindFilters() {
        const rerender = () => {
            if (Store.state.tab && !['featured', 'limited', 'eldercoins'].includes(Store.state.tab)) showCategory(Store.state.tab);
        };
        $('filter-search').addEventListener('input', rerender);
        $('filter-world').addEventListener('change', rerender);
        $('filter-sort').addEventListener('change', rerender);
    }

    // --- Details window ---
    function openDetails(p) {
        current = p;
        qty = 1;
        lastFocus = document.activeElement;
        renderDetails();
        $('product-modal').hidden = false;
        $('pm-close').focus();
    }

    function closeDetails() {
        $('product-modal').hidden = true;
        current = null;
        if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    }

    function renderDetails() {
        const p = current;
        if (!p) return;
        const room = maxAddable(p);
        qty = Math.max(1, Math.min(qty, Math.max(room, 1)));
        const modal = $('product-modal');
        modal.style.setProperty('--glow', StoreModel.safeColor(p.productColor, '#3b82f6'));
        const img = $('pm-image');
        if (typeof p.imageUrl === 'string' && p.imageUrl) img.src = p.imageUrl;
        else img.removeAttribute('src');
        const d = Number(p.discountPercent) || 0;
        $('pm-discount').hidden = d <= 0;
        $('pm-discount').textContent = `${d}% OFF`;
        $('pm-name').textContent = p.name || '';
        $('pm-description').textContent = p.description || '';
        $('pm-category').textContent = StoreModel.categoryLabel(p.category || '');
        $('pm-world').textContent = StoreModel.worldLabel(p);
        $('pm-price').replaceChildren(priceBlock(p));
        $('pm-qty').textContent = String(qty);
        $('pm-qty-minus').disabled = qty <= 1;
        $('pm-qty-plus').disabled = qty >= room;
        const info = limitedInfo(p);
        const note = $('pm-limit-note');
        if (info && info.max > 0) {
            note.textContent = `Limit ${info.max} per person · you own ${info.owned}`;
            note.hidden = false;
        } else {
            note.hidden = true;
        }
        const total = StoreModel.salePrice(p) * qty;
        $('pm-total').textContent = `${StoreModel.formatCoins(total)} Eldercoins`;
        const balance = Store.state.balance;
        const cartTotal = cartItemsTotal() + total;
        const short = balance !== null && cartTotal > balance;
        $('pm-short').hidden = !short;
        if (short) $('pm-short-text').textContent = `You need ${StoreModel.formatCoins(cartTotal - balance)} more Eldercoins.`;
        const s = buttonState(p);
        $('pm-add').disabled = room === 0;
        $('pm-buy').disabled = room === 0;
        $('pm-add').textContent = s.kind === 'soldout' || s.kind === 'owned' ? s.label : 'Add to cart';
    }

    function cartItemsTotal() {
        return Carts.items.lines().reduce((sum, l) => {
            const p = Store.productById(l.productId);
            return sum + (p ? StoreModel.salePrice(p) * l.quantity : 0);
        }, 0);
    }

    function bindDetails() {
        $('pm-close').addEventListener('click', closeDetails);
        $('product-modal').addEventListener('click', (e) => {
            if (e.target === $('product-modal')) closeDetails();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !$('product-modal').hidden) closeDetails();
        });
        $('pm-qty-minus').addEventListener('click', () => { qty -= 1; renderDetails(); });
        $('pm-qty-plus').addEventListener('click', () => { qty += 1; renderDetails(); });
        $('pm-add').addEventListener('click', () => {
            if (!current || maxAddable(current) === 0) return;
            Carts.items.add(current.id, qty);
            closeDetails();
        });
        $('pm-buy').addEventListener('click', () => {
            if (!current || maxAddable(current) === 0) return;
            Carts.items.add(current.id, qty);
            closeDetails();
            if (typeof Checkout !== 'undefined') Checkout.openItems();
        });
        $('pm-getcoins').addEventListener('click', () => {
            closeDetails();
            Store.go('eldercoins');
        });
    }

    function init() {
        bindFilters();
        bindDetails();
    }

    return { init, card, mini, showCategory, updateButtons, openDetails, limitedInfo, maxAddable, cartItemsTotal };
})();
