/* ============================================================
   ELDEROS STAFF PANEL - MARKETPLACE
   Tax collected, the switch that closes a market, and every trade.
   ============================================================ */
const Market = {
    LABELS: { economy: 'Economy worlds', pvp: 'PvP worlds', league: 'League worlds', custom: 'Custom worlds' },
    /** The Hub takes at most this many item ids in one search. */
    MAX_ITEMS: 500,

    _market: 'economy',
    _markets: [],
    _days: [],
    _trades: [],
    _total: 0,
    _page: 1,
    _limit: 25,
    _filters: {},
    _itemText: '',
    /** Only the answer to the newest request is shown. */
    _request: 0,

    async onPageLoad() {
        this._page = 1;
        this._filters = {};
        this._itemText = '';
        const query = window.location.hash.split('?')[1];
        const params = new URLSearchParams(query || '');
        for (const key of ['account_id', 'player']) {
            if (params.get(key)) this._filters[key] = params.get(key);
        }
        this.render();
        const request = this._request;
        if (typeof ItemData !== 'undefined') await ItemData.load(); // names for the table
        if (request === this._request) this._reload();
    },

    onPageLeave() {
        this._request++;
    },

    render() {
        const container = document.getElementById('page-market');
        if (!container) return;
        const value = key => Utils.escapeHtml(String(this._filters[key] ?? ''));

        container.innerHTML = `
            <div class="player-logs-page">
                <div id="marketSummary"><div class="player-logs-loading">Loading...</div></div>
                <div class="player-logs-filters">
                    ${this._filters.account_id ? `
                        <div class="trade-logs-account">
                            Only trades of account #${value('account_id')}
                            <button class="player-logs-filter-clear" id="mkAccountClear">Show everyone</button>
                        </div>` : ''}
                    <div class="player-logs-filter-row">
                        <div class="player-logs-filter-group">
                            <label for="mkMarket">Market</label>
                            <select id="mkMarket" class="player-logs-select">
                                ${Object.entries(this.LABELS).map(([key, label]) =>
                                    `<option value="${key}" ${key === this._market ? 'selected' : ''}>${label}</option>`).join('')}
                            </select>
                        </div>
                        <div class="player-logs-filter-group">
                            <label for="mkPlayer">Player</label>
                            <input type="text" id="mkPlayer" class="player-logs-input" placeholder="Buyer or seller" value="${value('player')}">
                        </div>
                        <div class="player-logs-filter-group">
                            <label for="mkItem">Item</label>
                            <input type="text" id="mkItem" class="player-logs-input" placeholder="Name or ID" value="${Utils.escapeHtml(this._itemText)}">
                        </div>
                        <div class="player-logs-filter-group">
                            <label for="mkMin">Worth at least</label>
                            <input type="text" id="mkMin" class="player-logs-input trade-logs-min" placeholder="e.g. 10m" value="${value('min_value')}">
                        </div>
                        <div class="player-logs-filter-group">
                            <label for="mkStart">From</label>
                            <input type="date" id="mkStart" class="player-logs-input">
                        </div>
                        <div class="player-logs-filter-group">
                            <label for="mkEnd">To</label>
                            <input type="date" id="mkEnd" class="player-logs-input">
                        </div>
                        <div class="player-logs-filter-actions">
                            <button class="player-logs-filter-btn" id="mkApply">Apply</button>
                            <button class="player-logs-filter-clear" id="mkClear">Clear</button>
                        </div>
                    </div>
                </div>
                <div class="player-logs-table-wrapper">
                    <div class="player-logs-table" id="marketTable"></div>
                    <div class="player-logs-pagination" id="marketPagination"></div>
                </div>
            </div>
        `;

        const byId = id => document.getElementById(id);
        byId('mkApply').addEventListener('click', () => this._applyFilters());
        byId('mkClear').addEventListener('click', () => this._reset({}));
        byId('mkAccountClear')?.addEventListener('click', () => {
            const { account_id, ...rest } = this._filters;
            this._reset(rest);
        });
        byId('mkMarket').addEventListener('change', e => {
            this._market = e.target.value;
            this._page = 1;
            this._reload();
        });
        container.querySelectorAll('.player-logs-input').forEach(input => {
            input.addEventListener('keydown', e => {
                if (e.key === 'Enter') this._applyFilters();
            });
        });
    },

    _reset(filters) {
        this._filters = filters;
        if (!filters.items) this._itemText = '';
        this._page = 1;
        this.render();
        this._reload();
    },

    _applyFilters() {
        const read = id => document.getElementById(id).value.trim();
        const min = TradeLogs.parseAmount(read('mkMin'));
        if (Number.isNaN(min)) {
            Toast.error('"Worth at least" must be an amount, such as 500k or 10m');
            return;
        }
        const items = this.itemIds(read('mkItem'));
        if (items && !items.length) {
            Toast.error('No item has that name');
            return;
        }
        if (items && items.length > this.MAX_ITEMS) {
            Toast.error('Too many items have that in their name. Type more of it.');
            return;
        }
        const filters = {};
        if (this._filters.account_id) filters.account_id = this._filters.account_id;
        if (read('mkPlayer')) filters.player = read('mkPlayer');
        if (items) filters.items = items.join(',');
        if (min !== null) filters.min_value = min;
        if (read('mkStart')) filters.start_date = new Date(read('mkStart') + 'T00:00:00').getTime();
        if (read('mkEnd')) filters.end_date = new Date(read('mkEnd') + 'T23:59:59.999').getTime();
        this._itemText = read('mkItem');
        this._filters = filters;
        this._page = 1;
        this._loadTrades();
    },

    /** The ids of the items called [text] (the market trades no notes); null for no text. */
    itemIds(text) {
        if (!text) return null;
        if (/^\d{1,9}$/.test(text)) return [Number(text)];
        if (typeof ItemData === 'undefined' || !ItemData.isLoaded()) return [];
        return ItemData.search(text, Infinity).map(r => r.id ?? r).filter(id => !ItemData.isNoted(id));
    },

    _reload() {
        this._loadSummary();
        this._loadTrades();
    },

    async _loadSummary() {
        const market = this._market;
        try {
            const data = await API.get('/market', { market });
            if (market === this._market) this._showSummary(data);
        } catch (error) {
            const el = document.getElementById('marketSummary');
            if (el) el.innerHTML = `<div class="player-logs-empty">Failed to load the Marketplace: ${Utils.escapeHtml(error.message)}</div>`;
        }
    },

    _showSummary(data) {
        this._markets = data.markets || [];
        this._days = data.days || [];
        const el = document.getElementById('marketSummary');
        const m = this._markets.find(x => x.market === this._market);
        if (!el || !m) return;
        const today = this._days.find(d => d.day === new Date().toISOString().slice(0, 10));
        const coins = amount => Number(amount || 0).toLocaleString('en-US');
        const tile = (label, amount) =>
            `<div class="market-tile"><span>${label}</span><strong>${coins(amount)}</strong></div>`;
        const mayManage = Auth.hasPermission(CONFIG.PERMISSIONS.MANAGE_MARKET);
        el.innerHTML = `
            <div class="market-tiles">
                ${tile('Tax collected', m.tax)}
                ${tile('Tax today (UTC)', today?.tax)}
                ${tile('Coins traded', m.coins)}
                ${tile('Trades', m.trades)}
                ${tile('Open offers', m.openOffers)}
                <div class="market-tile">
                    <span>Status</span>
                    <div class="market-status">
                        <span class="activity-badge ${m.enabled ? 'success' : 'danger'}">${m.enabled ? 'Open' : 'Closed'}</span>
                        ${mayManage ? `<button class="player-logs-filter-clear" id="mkSwitch">${m.enabled ? 'Close' : 'Open'}</button>` : ''}
                    </div>
                </div>
            </div>
        `;
        document.getElementById('mkSwitch')?.addEventListener('click', () => this._switch(m));
    },

    async _switch(m) {
        const label = this.LABELS[m.market] || m.market;
        const question = m.enabled
            ? `Close the Marketplace on ${label}? No new offers and no trades until it opens again. Players can still cancel and collect.`
            : `Open the Marketplace on ${label}? Waiting offers can trade again straight away.`;
        const sure = await ConfirmDialog.ask(question, {
            title: m.enabled ? 'Close the Marketplace' : 'Open the Marketplace',
            confirmText: m.enabled ? 'Close it' : 'Open it',
            danger: m.enabled
        });
        if (!sure) return;
        try {
            const data = await API.post('/market', { market: m.market, enabled: !m.enabled });
            Toast.success(m.enabled ? 'Marketplace closed' : 'Marketplace opened');
            if (m.market === this._market) this._showSummary(data);
        } catch (error) {
            Toast.error(error.message);
        }
    },

    async _loadTrades() {
        const request = ++this._request;
        const table = document.getElementById('marketTable');
        if (!table) return;
        table.innerHTML = '<div class="player-logs-loading">Loading...</div>';
        try {
            const data = await API.logs.getMarketTrades(this._page, this._limit, { market: this._market, ...this._filters });
            if (request !== this._request) return;
            this._trades = data.trades || [];
            this._total = data.total || 0;
            this._renderTable(table);
            this._renderPagination();
        } catch (error) {
            if (request !== this._request) return;
            table.innerHTML = `<div class="player-logs-empty">Failed to load trades: ${Utils.escapeHtml(error.message)}</div>`;
        }
    },

    _renderTable(table) {
        if (!this._trades.length) {
            table.innerHTML = '<div class="player-logs-empty">No trades found</div>';
            return;
        }
        const n = amount => amount.toLocaleString('en-US');
        const player = (id, name) =>
            `<a href="#" class="log-player-link" data-account-id="${id}">${Utils.escapeHtml(name)}</a>`;
        table.innerHTML = `
            <table class="data-table player-logs-data-table">
                <thead>
                    <tr><th>Time</th><th>Item</th><th>Price each</th><th>Total</th><th>Tax</th><th>Buyer</th><th>Seller</th></tr>
                </thead>
                <tbody>
                    ${this._trades.map(t => `
                        <tr>
                            <td class="log-time">${TradeLogs._time(t.createdAt)}</td>
                            <td>
                                <div class="market-item" title="Item ${t.itemId}">
                                    <span class="trade-logs-icon" data-item-id="${t.itemId}"></span>
                                    ${n(t.amount)} x ${Utils.escapeHtml(this._itemName(t.itemId))}
                                </div>
                            </td>
                            <td>${n(t.price)}</td>
                            <td>${n(t.amount * t.price)}</td>
                            <td>${n(t.tax)}</td>
                            <td>${player(t.buyerId, t.buyer)}</td>
                            <td>${player(t.sellerId, t.seller)}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
        if (typeof ItemData !== 'undefined' && ItemData.isLoaded()) {
            table.querySelectorAll('.trade-logs-icon').forEach(slot => {
                slot.appendChild(ItemData.createIcon(parseInt(slot.dataset.itemId), { size: 'sm' }));
            });
        }
        TradeLogs._bindPlayers(table);
    },

    _itemName(id) {
        return (typeof ItemData !== 'undefined' && ItemData.getName(id)) || `Item ${id}`;
    },

    _renderPagination() {
        const el = document.getElementById('marketPagination');
        if (!el) return;
        const pages = Math.max(1, Math.ceil(this._total / this._limit));
        el.innerHTML = `
            <div class="player-logs-page-info">Showing ${this._trades.length} of ${this._total} trades</div>
            <div class="player-logs-page-controls">
                <button class="player-logs-page-btn" ${this._page <= 1 ? 'disabled' : ''} data-step="-1">Prev</button>
                <span class="player-logs-page-label">Page ${this._page} of ${pages}</span>
                <button class="player-logs-page-btn" ${this._page >= pages ? 'disabled' : ''} data-step="1">Next</button>
            </div>
        `;
        el.querySelectorAll('.player-logs-page-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                this._page += Number(btn.dataset.step);
                this._loadTrades();
            });
        });
    }
};

if (typeof module !== 'undefined' && module.exports) {
    module.exports = Market;
}
