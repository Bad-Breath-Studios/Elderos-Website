/* Adventurers: Marketplace tab, the player's open offers. Loaded when the tab is first opened. */
(function () {
    'use strict';

    const { escapeHtml, fetchPart, ONLY_YOU } = Profile;
    const { formatNumber } = ProfileModel;

    const MARKET_NAMES = { pvp: 'PvP', league: 'Leagues', custom: 'Custom' };

    function render(box) {
        box.innerHTML = '';
    }

    async function load(box, data) {
        const message = text => { box.innerHTML = `<div class="market-message">${escapeHtml(text)}</div>`; };
        if (!box.firstChild) message('Loading...');
        try {
            const [res] = await Promise.all([
                fetchPart(data, 'market'),
                ItemData.load(),
            ]);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            renderListings(box, message, data, await res.json());
            return true;
        } catch (err) {
            console.error('Marketplace listings failed:', err);
            message('Failed to load the listings. Please try again.');
            return false;
        }
    }

    function renderListings(box, message, data, listings) {
        if (!listings.visible) {
            message(`${data.username} keeps their Marketplace listings private.`);
            return;
        }
        const hidden = listings.public ? '' : ONLY_YOU;
        if (!listings.offers.length) {
            message(`${data.username} has no open offers right now.`);
            box.insertAdjacentHTML('afterbegin', hidden);
            return;
        }
        const group = (title, offers) => !offers.length ? '' : `
            <div class="section">
                <div class="section-head"><span class="section-title">${title}</span><span class="section-sub">${offers.length} ${offers.length === 1 ? 'offer' : 'offers'}</span></div>
                <div class="market-grid">${offers.map(listing).join('')}</div>
            </div>`;
        box.innerHTML = hidden
            + group('Selling', listings.offers.filter(o => o.selling))
            + group('Buying', listings.offers.filter(o => !o.selling));
        if (ItemData.isLoaded()) {
            box.querySelectorAll('.market-icon').forEach(slot => {
                slot.appendChild(ItemData.createIcon(Number(slot.dataset.itemId), { size: 'md' }));
            });
        }
    }

    function listing(o) {
        const world = MARKET_NAMES[o.market];
        return `
            <div class="market-row">
                <span class="market-icon" data-item-id="${Number(o.itemId)}"></span>
                <div class="market-info">
                    <div class="market-name">${escapeHtml(ItemData.getName(o.itemId) || `Item ${o.itemId}`)}${world ? ` <span class="market-world">${world}</span>` : ''}</div>
                    <div class="market-left">${formatNumber(o.left)} of ${formatNumber(o.amount)} left</div>
                </div>
                <div class="market-price">${formatNumber(o.price)}<span>each</span></div>
            </div>`;
    }

    Profile.tabs.market = { render, load };
})();
