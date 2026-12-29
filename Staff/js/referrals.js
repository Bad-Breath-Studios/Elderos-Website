/* ============================================================
   ELDEROS STAFF PANEL - REFERRALS
   Who referred whom ("Refer a friend"). Flagged ones wait here:
   approve lets them pay out, cancel ends them for good.
   ============================================================ */
const Referrals = {
    _rows: [],
    _total: 0,
    _flagged: 0,
    _milestones: 5,
    _page: 1,
    _limit: 25,
    _filters: {},
    /** Only the answer to the newest request is shown. */
    _request: 0,
    /** The referral whose Cancel button was pressed once and waits for the second press. */
    _confirming: null,

    STATUS: {
        active: ['Paying', 'success'],
        flagged: ['Flagged', 'danger'],
        approved: ['Approved', 'info'],
        void: ['Cancelled', 'neutral'],
    },

    init() {},

    onPageLoad() {
        this._page = 1;
        this._filters = {};
        this._confirming = null;
        this.render();
        this.load();
    },

    onPageLeave() {
        this._request++;
    },

    render() {
        const container = document.getElementById('page-referrals');
        if (!container) return;
        const f = this._filters;
        const option = (value, label) => `<option value="${value}" ${f.status === value ? 'selected' : ''}>${label}</option>`;

        container.innerHTML = `
            <div class="player-logs-page">
                <div class="player-logs-filters">
                    <div class="player-logs-filter-row">
                        <div class="player-logs-filter-group">
                            <label for="rfPlayer">Player</label>
                            <input type="text" id="rfPlayer" class="player-logs-input" placeholder="Either player" maxlength="12" value="${Utils.escapeHtml(String(f.player ?? ''))}">
                        </div>
                        <div class="player-logs-filter-group">
                            <label for="rfStatus">Status</label>
                            <select id="rfStatus" class="player-logs-input">
                                ${option('', 'All')}${option('flagged', 'Flagged')}${option('active', 'Paying')}${option('approved', 'Approved')}${option('void', 'Cancelled')}
                            </select>
                        </div>
                        <div class="player-logs-filter-actions">
                            <button class="player-logs-filter-btn" id="rfApply">Apply</button>
                            <button class="player-logs-filter-clear" id="rfClear">Clear</button>
                        </div>
                        <div class="referrals-flagged" id="rfFlagged"></div>
                    </div>
                </div>
                <div class="player-logs-table-wrapper">
                    <div class="player-logs-table" id="referralsTable"></div>
                    <div class="player-logs-pagination" id="referralsPagination"></div>
                </div>
            </div>
        `;

        const byId = id => document.getElementById(id);
        byId('rfApply').addEventListener('click', () => this._applyFilters());
        byId('rfClear').addEventListener('click', () => { this._filters = {}; this._page = 1; this.render(); this.load(); });
        byId('rfPlayer').addEventListener('keydown', e => { if (e.key === 'Enter') this._applyFilters(); });
        byId('rfStatus').addEventListener('change', () => this._applyFilters());
    },

    _applyFilters() {
        const filters = {};
        const player = document.getElementById('rfPlayer').value.trim();
        const status = document.getElementById('rfStatus').value;
        if (player) filters.player = player;
        if (status) filters.status = status;
        this._filters = filters;
        this._page = 1;
        this.load();
    },

    async load() {
        const request = ++this._request;
        const table = document.getElementById('referralsTable');
        if (!table) return;
        table.innerHTML = '<div class="player-logs-loading">Loading...</div>';
        try {
            const data = await API.referrals.list(this._page, this._limit, this._filters);
            if (request !== this._request) return;
            this._rows = data.referrals || [];
            this._total = data.total || 0;
            this._flagged = data.flagged || 0;
            this._milestones = data.milestones || 5;
            this._renderTable(table);
            this._renderPagination();
            this._renderFlagged();
        } catch (error) {
            if (request !== this._request) return;
            table.innerHTML = `<div class="player-logs-empty">Failed to load referrals: ${Utils.escapeHtml(error.message)}</div>`;
        }
    },

    _renderFlagged() {
        const el = document.getElementById('rfFlagged');
        if (!el) return;
        el.textContent = this._flagged === 0 ? 'Nothing waits for a decision'
            : this._flagged === 1 ? '1 referral waits for a decision' : `${this._flagged} referrals wait for a decision`;
        el.classList.toggle('waiting', this._flagged > 0);
    },

    canReview() {
        return Auth.hasPermission(CONFIG.PERMISSIONS.MODIFY_PLAYER_DATA);
    },

    _renderTable(table) {
        if (!this._rows.length) {
            table.innerHTML = '<div class="player-logs-empty">No referrals found</div>';
            return;
        }
        const showIp = this._rows.some(r => r.referredIp !== undefined);
        table.innerHTML = `
            <table class="data-table player-logs-data-table">
                <thead>
                    <tr><th>Joined</th><th>Friend</th><th>Referred by</th><th>Votes</th><th>Played</th><th>Paid to each</th>
                        ${showIp ? '<th>Sign-up address</th>' : ''}<th>Status</th><th></th></tr>
                </thead>
                <tbody>${this._rows.map((r, i) => this._row(r, i, showIp)).join('')}</tbody>
            </table>
        `;
        table.querySelectorAll('.log-player-link').forEach(link => {
            link.addEventListener('click', e => {
                e.preventDefault();
                PlayerView.open(link.dataset.accountId);
            });
        });
        table.querySelectorAll('[data-review]').forEach(btn => {
            btn.addEventListener('click', () => this._review(this._rows[btn.dataset.index], btn.dataset.review, btn));
        });
    },

    _row(r, i, showIp) {
        const [label, tone] = this.STATUS[r.status] || [r.status, 'neutral'];
        const player = (id, name) => `<a href="#" class="log-player-link" data-account-id="${Number(id)}">${Utils.escapeHtml(name)}</a>`;
        const note = r.status === 'flagged' && r.flagReason ? Utils.escapeHtml(r.flagReason)
            : r.reviewedBy ? `by ${Utils.escapeHtml(r.reviewedBy)}` : '';
        const buttons = [];
        if (this.canReview() && r.status !== 'void') {
            if (r.status === 'flagged') buttons.push(`<button class="referrals-btn approve" data-review="approve" data-index="${i}">Approve</button>`);
            const sure = this._confirming === r.referredId;
            buttons.push(`<button class="referrals-btn cancel${sure ? ' sure' : ''}" data-review="cancel" data-index="${i}">${sure ? 'Take back and cancel?' : 'Cancel'}</button>`);
        }
        return `
            <tr>
                <td class="log-time">${this._day(r.createdAt)}</td>
                <td>${player(r.referredId, r.referred)} <span class="log-muted">${r.source === 'name' ? 'typed the name' : 'used the link'}</span></td>
                <td>${player(r.referrerId, r.referrer)}</td>
                <td>${Number(r.votes).toLocaleString('en-US')}</td>
                <td>${Math.floor(Number(r.minutesPlayed) / 60)}h</td>
                <td>$${(Number(r.paidCents) / 100).toFixed(2)} <span class="log-muted">(${Number(r.milestonesPaid)} of ${this._milestones})</span></td>
                ${showIp ? `<td class="log-muted">${Utils.escapeHtml(r.referredIp || '')}</td>` : ''}
                <td><span class="activity-badge ${tone}">${label}</span> <span class="log-muted">${note}</span></td>
                <td class="referrals-actions">${buttons.join('')}</td>
            </tr>
        `;
    },

    async _review(row, action, button) {
        // Cancelling takes rewards back and cannot be undone: the first press only asks.
        if (action === 'cancel' && this._confirming !== row.referredId) {
            this._confirming = row.referredId;
            this._renderTable(document.getElementById('referralsTable'));
            return;
        }
        this._confirming = null;
        button.disabled = true;
        try {
            await API.referrals.review(row.referredId, action);
            Toast.success(action === 'approve'
                ? `${row.referred}'s referral now pays out`
                : `${row.referred}'s referral is cancelled and its rewards are taken back`);
        } catch (error) {
            Toast.error(error.message || 'Could not save the decision');
        }
        this.load();
    },

    _renderPagination() {
        const el = document.getElementById('referralsPagination');
        if (!el) return;
        const pages = Math.max(1, Math.ceil(this._total / this._limit));
        el.innerHTML = `
            <div class="player-logs-page-info">Showing ${this._rows.length} of ${this._total} referrals</div>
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

    _day(ts) {
        const d = new Date(ts);
        const year = d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric';
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year });
    }
};
