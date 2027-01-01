/* ============================================================
   ELDEROS STAFF PANEL - TRADES
   Every finished player trade. Click a trade to see both sides.
   ============================================================ */
const TradeLogs = {
    _trades: [],
    _total: 0,
    _page: 1,
    _limit: 25,
    _filters: {},
    /** Only the answer to the newest request is shown. */
    _request: 0,

    init() {},

    onPageLoad() {
        this._page = 1;
        this._filters = {};
        const query = window.location.hash.split('?')[1];
        if (query) {
            const params = new URLSearchParams(query);
            for (const key of ['account_id', 'player', 'item', 'min_value', 'one_sided', 'world_id']) {
                if (params.get(key)) this._filters[key] = params.get(key);
            }
        }
        this.render();
        this.load();
    },

    onPageLeave() {
        this._request++;
    },

    render() {
        const container = document.getElementById('page-trade-logs');
        if (!container) return;
        const f = this._filters;
        const value = key => Utils.escapeHtml(String(f[key] ?? ''));

        container.innerHTML = `
            <div class="player-logs-page">
                <div class="player-logs-filters" id="tradeLogsFilters">
                    ${f.account_id ? `
                        <div class="trade-logs-account">
                            Only trades of account #${value('account_id')}
                            <button class="player-logs-filter-clear" id="tlAccountClear">Show everyone</button>
                        </div>` : ''}
                    <div class="player-logs-filter-row">
                        <div class="player-logs-filter-group">
                            <label for="tlPlayer">Player</label>
                            <input type="text" id="tlPlayer" class="player-logs-input" placeholder="Either player" value="${value('player')}">
                        </div>
                        <div class="player-logs-filter-group">
                            <label for="tlItem">Item</label>
                            <input type="text" id="tlItem" class="player-logs-input" placeholder="Name or ID" value="${value('item')}">
                        </div>
                        <div class="player-logs-filter-group">
                            <label for="tlMin">Worth at least</label>
                            <input type="text" id="tlMin" class="player-logs-input trade-logs-min" placeholder="e.g. 10m" value="${value('min_value')}">
                        </div>
                        <div class="player-logs-filter-group">
                            <label for="tlWorld">World</label>
                            <input type="number" min="1" id="tlWorld" class="player-logs-input player-logs-input-small" placeholder="ID" value="${value('world_id')}">
                        </div>
                        <div class="player-logs-filter-group">
                            <label for="tlStart">From</label>
                            <input type="date" id="tlStart" class="player-logs-input">
                        </div>
                        <div class="player-logs-filter-group">
                            <label for="tlEnd">To</label>
                            <input type="date" id="tlEnd" class="player-logs-input">
                        </div>
                        <label class="trade-logs-check">
                            <input type="checkbox" id="tlOneSided" ${f.one_sided ? 'checked' : ''}>
                            One-sided only
                        </label>
                        <div class="player-logs-filter-actions">
                            <button class="player-logs-filter-btn" id="tlApply">Apply</button>
                            <button class="player-logs-filter-clear" id="tlClear">Clear</button>
                        </div>
                    </div>
                </div>
                <div class="player-logs-table-wrapper">
                    <div class="player-logs-table" id="tradeLogsTable"></div>
                    <div class="player-logs-pagination" id="tradeLogsPagination"></div>
                </div>
            </div>
        `;

        const byId = id => document.getElementById(id);
        byId('tlApply').addEventListener('click', () => this._applyFilters());
        byId('tlClear').addEventListener('click', () => this._reset({}));
        byId('tlAccountClear')?.addEventListener('click', () => {
            const { account_id, ...rest } = this._filters;
            this._reset(rest);
        });
        container.querySelectorAll('.player-logs-input').forEach(input => {
            input.addEventListener('keydown', e => {
                if (e.key === 'Enter') this._applyFilters();
            });
        });
    },

    _reset(filters) {
        this._filters = filters;
        this._page = 1;
        this.render();
        this.load();
    },

    _applyFilters() {
        const read = id => document.getElementById(id).value.trim();
        const min = this.parseAmount(read('tlMin'));
        if (Number.isNaN(min)) {
            Toast.error('"Worth at least" must be an amount, such as 500k or 10m');
            return;
        }
        const filters = {};
        if (this._filters.account_id) filters.account_id = this._filters.account_id;
        if (read('tlPlayer')) filters.player = read('tlPlayer');
        if (read('tlItem')) filters.item = read('tlItem');
        if (min !== null) filters.min_value = min;
        if (read('tlWorld')) filters.world_id = read('tlWorld');
        if (read('tlStart')) filters.start_date = new Date(read('tlStart') + 'T00:00:00').getTime();
        if (read('tlEnd')) filters.end_date = new Date(read('tlEnd') + 'T23:59:59.999').getTime();
        if (document.getElementById('tlOneSided').checked) filters.one_sided = 1;
        this._filters = filters;
        this._page = 1;
        this.load();
    },

    /** "10m", "2.5k", "1,000": an amount; null for nothing, NaN for anything else. */
    parseAmount(text) {
        const clean = text.toLowerCase().replace(/[,\s]/g, '');
        if (!clean) return null;
        const match = /^(\d+(?:\.\d+)?)([kmb]?)$/.exec(clean);
        if (!match) return NaN;
        return Math.round(parseFloat(match[1]) * { '': 1, k: 1e3, m: 1e6, b: 1e9 }[match[2]]);
    },

    async load() {
        const request = ++this._request;
        const table = document.getElementById('tradeLogsTable');
        if (!table) return;
        table.innerHTML = '<div class="player-logs-loading">Loading...</div>';
        try {
            const data = await API.logs.getTradeLogs(this._page, this._limit, this._filters);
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
        table.innerHTML = `
            <table class="data-table player-logs-data-table">
                <thead>
                    <tr><th>Time</th><th>World</th><th>Player</th><th>Gave</th><th>Player</th><th>Gave</th><th></th></tr>
                </thead>
                <tbody>
                    ${this._trades.map((t, i) => `
                        <tr class="trade-logs-row" tabindex="0" data-index="${i}">
                            <td class="log-time">${this._time(t.createdAt)}</td>
                            <td><span class="log-detail-tag">W${t.worldId}</span></td>
                            <td>${this._player(t.a)}</td>
                            <td>${this._worth(t.a)}</td>
                            <td>${this._player(t.b)}</td>
                            <td>${this._worth(t.b)}</td>
                            <td>${t.oneSided ? '<span class="activity-badge danger">One-sided</span>' : ''}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
        table.querySelectorAll('.trade-logs-row').forEach(row => {
            const open = () => this._openTrade(this._trades[row.dataset.index]);
            row.addEventListener('click', open);
            row.addEventListener('keydown', e => {
                if (e.key === 'Enter' && e.target === row) open();
            });
        });
        this._bindPlayers(table);
    },

    _player(side) {
        return `<a href="#" class="log-player-link" data-account-id="${side.accountId}">${Utils.escapeHtml(side.name)}</a>`;
    },

    _worth(side) {
        const stacks = side.items.length;
        const what = stacks === 0 ? 'nothing' : stacks === 1 ? '1 item' : `${stacks} items`;
        return `${side.value.toLocaleString('en-US')} <span class="log-muted">(${what})</span>`;
    },

    _bindPlayers(el) {
        el.querySelectorAll('.log-player-link').forEach(link => {
            link.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                Popup.close();
                PlayerView.open(link.dataset.accountId);
            });
        });
    },

    _openTrade(trade) {
        const modal = Popup.elements.modal;
        if (!modal) return;
        modal.innerHTML = `
            <div class="modal-header">
                <span class="modal-title">Trade #${trade.id}</span>
                <button class="modal-close" aria-label="Close" data-on-click="Popup.close()">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                </button>
            </div>
            <div class="modal-body">
                <div class="trade-logs-meta">
                    ${new Date(trade.createdAt).toLocaleString('en-GB')} on World ${trade.worldId}
                    ${trade.oneSided ? '<span class="activity-badge danger">One-sided</span>' : ''}
                </div>
                <div class="trade-logs-sides">${this._side(trade.a)}${this._side(trade.b)}</div>
            </div>
        `;
        if (typeof ItemData !== 'undefined' && ItemData.isLoaded()) {
            modal.querySelectorAll('.trade-logs-icon').forEach(slot => {
                slot.appendChild(ItemData.createIcon(parseInt(slot.dataset.itemId), { size: 'sm' }));
            });
        }
        this._bindPlayers(modal);
        Popup.open();
    },

    _side(side) {
        const items = side.items.map(item => `
            <li>
                <span class="trade-logs-icon" data-item-id="${item.id}"></span>
                <span class="trade-logs-item" title="Item ${item.id}">${item.count.toLocaleString('en-US')} x ${Utils.escapeHtml(item.name)}</span>
                <span class="trade-logs-value">${item.value.toLocaleString('en-US')}</span>
            </li>
        `).join('');
        return `
            <section class="trade-logs-side">
                <h4>${this._player(side)} gave</h4>
                <ul>${items || '<li class="log-muted">Nothing</li>'}</ul>
                <div class="trade-logs-total">Total <span>${side.value.toLocaleString('en-US')} coins</span></div>
            </section>
        `;
    },

    _renderPagination() {
        const el = document.getElementById('tradeLogsPagination');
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
                this.load();
            });
        });
    },

    _time(ts) {
        const d = new Date(ts);
        const time = d.toLocaleTimeString('en-GB');
        if (d.toDateString() === new Date().toDateString()) return time;
        const year = d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric';
        return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year })} ${time}`;
    }
};

if (typeof module !== 'undefined' && module.exports) {
    module.exports = TradeLogs;
}
