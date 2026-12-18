/*
 * Elderos store — Limited tab: event header with countdown, live stats, products, your purchases.
 */
const Limited = (() => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    let tick = null;
    let poll = null;

    function stop() {
        if (tick) clearInterval(tick);
        if (poll) clearInterval(poll);
        tick = null;
        poll = null;
    }

    function renderStats(stats) {
        const s = stats || {};
        const items = [
            ['Items available', s.itemsAvailable],
            ['Stock left', s.totalStockLeft],
            ['Players shopping', s.playersCurrentlyShopping],
            ['Items purchased', s.itemsPurchased],
        ];
        $('event-stats').replaceChildren(...items.map(([label, value]) => {
            const box = Store.el('div', 'event-stat');
            box.appendChild(Store.el('strong', null, StoreModel.formatCoins(value)));
            box.appendChild(Store.el('span', null, label));
            return box;
        }));
    }

    function renderCountdown(ev) {
        const end = Number(ev.endTime) || 0;
        const left = end - Date.now();
        if (left <= 0) {
            stop();
            Store.reload({ quiet: true }); // the event ended: rebuild tabs without it
            return;
        }
        const c = StoreModel.countdownParts(left);
        const parts = [[c.days, 'Days'], [c.hours, 'Hrs'], [c.minutes, 'Min'], [c.seconds, 'Sec']];
        $('event-countdown').replaceChildren(...parts.map(([v, label]) => {
            const box = Store.el('div', 'cd-part');
            box.appendChild(Store.el('strong', null, StoreModel.pad2(v)));
            box.appendChild(Store.el('span', null, label));
            return box;
        }));
        const u = ev.urgency || {};
        const threshold = (Number(u.thresholdHours) || 48) * 3600 * 1000;
        const urgent = u.enabled !== false && left <= threshold;
        $('limited-urgency').hidden = !urgent;
        if (urgent) $('limited-urgency').textContent = u.message || 'EVENT ENDING SOON!';
    }

    function renderPurchases(list) {
        const wrap = $('event-purchases-wrap');
        const rows = Array.isArray(list) ? list.filter((x) => Number(x.quantityOwned) > 0) : [];
        wrap.hidden = rows.length === 0;
        $('event-purchases').replaceChildren(...rows.map((x) => {
            const li = Store.el('li', 'event-purchase');
            if (typeof x.productImage === 'string' && x.productImage) {
                const img = Store.el('img', 'mini-icon');
                img.alt = '';
                img.src = x.productImage;
                li.appendChild(img);
            }
            li.appendChild(Store.el('span', null, x.productName || x.productId));
            li.appendChild(Store.el('strong', null, Number(x.maxAllowed) > 0 ? `${x.quantityOwned}/${x.maxAllowed}` : String(x.quantityOwned)));
            return li;
        }));
    }

    function show() {
        stop();
        const ev = Store.state.limited;
        if (!ev) {
            Store.go('featured');
            return;
        }
        const view = $('view-limited');
        view.style.setProperty('--event-accent', StoreModel.safeColor(ev.theme && ev.theme.accentColor, '#a855f7'));
        const icon = $('event-icon');
        const iconUrl = ev.theme && ev.theme.icon;
        icon.hidden = !(typeof iconUrl === 'string' && iconUrl);
        if (!icon.hidden) icon.src = iconUrl;
        $('event-name').textContent = ev.name || 'Limited event';
        $('event-description').textContent = ev.description || '';
        renderStats(ev.stats);
        $('limited-grid').replaceChildren(...(Array.isArray(ev.products) ? ev.products : [])
            .map((p) => Store.productById(p.id) || p).map(Products.card));
        renderPurchases(ev.userPurchases);
        renderCountdown(ev);
        tick = setInterval(() => renderCountdown(ev), 1000);
        poll = setInterval(async () => {
            try {
                const data = await StoreApi.limitedStats();
                if (data.stats) renderStats(data.stats);
            } catch (e) {
                // keep the last stats; the next poll tries again
            }
        }, (window.STORE_CONFIG && window.STORE_CONFIG.STATS_POLL_MS) || 30000);
    }

    function hide() {
        stop();
    }

    return { show, hide };
})();
