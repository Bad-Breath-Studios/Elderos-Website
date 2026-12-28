/*
 * Elderos store — pure helpers (no DOM, no network). Unit-tested in tools/store-e2e/unit.test.mjs.
 * Sale price must match the Hub's YamlProduct.discountedPrice().
 */
const StoreModel = (() => {
    'use strict';

    const MAX_QUANTITY = 100;
    const CATEGORY_LABELS = { 'mystery-boxes': 'Mystery Boxes', cosmetics: 'Cosmetics', untradeables: 'Untradeables' };
    const WORLD_LABELS = { economy: 'Economy', pvp: 'PvP', league: 'League' };

    function basePrice(p) {
        const raw = p && (p.priceTokens !== undefined && p.priceTokens !== null ? p.priceTokens : p.price);
        const v = Number(raw);
        return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
    }

    function salePrice(p) {
        const price = basePrice(p);
        const d = Number(p && p.discountPercent) || 0;
        return d > 0 ? Math.ceil(price * (100 - d) / 100) : price;
    }

    function isLimited(p) {
        return !!(p && p.limited && Number(p.limited.totalStock) > 0);
    }

    function titleCase(slug) {
        return String(slug).split('-').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
    }

    function categoryLabel(slug) {
        return CATEGORY_LABELS[slug] || titleCase(slug);
    }

    function categories(products) {
        const out = [];
        for (const p of products) {
            if (!isLimited(p) && p.category && !out.includes(p.category)) out.push(p.category);
        }
        return out;
    }

    function worldsOf(p) {
        return Array.isArray(p && p.worlds) && p.worlds.length ? p.worlds : ['all'];
    }

    function worldLabel(p) {
        const w = worldsOf(p);
        if (w.includes('all')) return 'All worlds';
        return w.map((x) => WORLD_LABELS[x] || titleCase(x)).join(' · ');
    }

    function matchesWorld(p, world) {
        if (!world || world === 'all') return true;
        const w = worldsOf(p);
        return w.includes('all') || w.includes(world);
    }

    function filterProducts(products, opts) {
        const o = opts || {};
        const q = (o.search || '').trim().toLowerCase();
        let list = products.filter((p) => !isLimited(p)
            && (!o.category || p.category === o.category)
            && matchesWorld(p, o.world)
            && (!q || String(p.name || '').toLowerCase().includes(q) || String(p.description || '').toLowerCase().includes(q)));
        if (o.sort === 'price-asc') list = list.slice().sort((a, b) => salePrice(a) - salePrice(b));
        else if (o.sort === 'price-desc') list = list.slice().sort((a, b) => salePrice(b) - salePrice(a));
        else if (o.sort === 'best') list = list.slice().sort((a, b) => (Number(b.salesCount) || 0) - (Number(a.salesCount) || 0));
        return list;
    }

    function featured(products) {
        return products.filter((p) => p.featured && !isLimited(p));
    }

    function topSellers(products, n) {
        return products.filter((p) => !isLimited(p) && (Number(p.salesCount) || 0) > 0)
            .sort((a, b) => (Number(b.salesCount) || 0) - (Number(a.salesCount) || 0))
            .slice(0, n === undefined ? 5 : n);
    }

    function bonusPercent(pkg) {
        const t = Number(pkg && pkg.tokens) || 0;
        const b = Number(pkg && pkg.bonusTokens) || 0;
        return t > 0 && b > 0 ? Math.round(b / t * 100) : 0;
    }

    function packageCoins(pkg) {
        return (Number(pkg && pkg.tokens) || 0) + (Number(pkg && pkg.bonusTokens) || 0);
    }

    function toMs(value) {
        if (typeof value === 'number') return value;
        if (typeof value === 'string' && value) return Date.parse(value);
        return NaN;
    }

    function isEventActive(event, now) {
        if (!event) return false;
        const start = toMs(event.startTime);
        const end = toMs(event.endTime);
        return Number.isFinite(end) && now < end && (!Number.isFinite(start) || now >= start);
    }

    function countdownParts(ms) {
        const t = Math.max(0, Math.floor(ms / 1000));
        return { days: Math.floor(t / 86400), hours: Math.floor((t % 86400) / 3600), minutes: Math.floor((t % 3600) / 60), seconds: t % 60 };
    }

    function pad2(n) {
        return String(n).padStart(2, '0');
    }

    function stockLevel(remaining, total) {
        if (!(total > 0)) return 'none';
        const r = remaining / total;
        if (r > 0.5) return 'high';
        if (r >= 0.15) return 'mid';
        return 'low';
    }

    function formatCoins(n) {
        return (Number(n) || 0).toLocaleString('en-US');
    }

    function formatDollars(cents) {
        return '$' + ((Number(cents) || 0) / 100).toFixed(2);
    }

    function parseTab(hash, tabs) {
        const slug = String(hash || '').replace(/^#/, '');
        return tabs.includes(slug) ? slug : 'featured';
    }

    function safeColor(value, fallback) {
        return typeof value === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(value) ? value : fallback;
    }

    // Which cart tab opens from the header button: Eldercoins on the Eldercoins page,
    // or when only the coin cart has something in it; otherwise Items.
    function defaultCartTab(storeTab, itemLines, coinLines) {
        if (storeTab === 'eldercoins') return 'coins';
        if (itemLines === 0 && coinLines > 0) return 'coins';
        return 'items';
    }

    // Who a purchase goes to. The token is what the Hub reads; the cached account (kept per site) can be an older
    // login's, so it only supplies the spelling when both name the same account.
    function buyerName(cachedName, tokenName) {
        if (!tokenName) return cachedName || null;
        const same = cachedName && String(cachedName).toLowerCase() === String(tokenName).toLowerCase();
        return String(same ? cachedName : tokenName);
    }

    return {
        MAX_QUANTITY, basePrice, salePrice, isLimited, categoryLabel, categories, worldLabel, filterProducts,
        featured, topSellers, bonusPercent, packageCoins, toMs, isEventActive, countdownParts, pad2,
        stockLevel, formatCoins, formatDollars, parseTab, safeColor, defaultCartTab, buyerName,
    };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = StoreModel;
