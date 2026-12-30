/* ============================================================
   ELDEROS STAFF PANEL - PLAYER REPORTS
   Reported players, the facts the Hub gathered about each report
   and what the AI made of them. Staff decide.
   ============================================================ */
const Reports = {
    RULES: {
        HARASSMENT: 'Harassment or hate', SCAM: 'Scamming', BOT: 'Botting', BUG_ABUSE: 'Abusing a bug', REAL_MONEY: 'Real-money trading',
        IMPERSONATION: 'Pretending to be staff', ADVERTISING: 'Advertising', OTHER: 'Something else', NONE: 'No broken rule'
    },
    ADVICE: { NOTHING: 'Nothing to do', WARN: 'Warn', MUTE: 'Mute', LOOK: 'A person must look closer' },
    OUTCOMES: { DISMISS: 'Dismissed', WARN: 'Warned', MUTE: 'Muted', BAN: 'Banned' },
    LENGTHS: { 60: '1 hour', 1440: '1 day', 4320: '3 days', 10080: '7 days' },

    _page: 1,
    _limit: 25,
    _closed: false,
    /** The reported player whose reports are on screen, or null. */
    _player: null,
    /** Only the answer to the newest request is shown. */
    _request: 0,

    onPageLoad() {
        const page = document.getElementById('page-reports');
        if (!page) return;
        if (!Auth.hasPermission(CONFIG.PERMISSIONS.VIEW_REPORTS)) {
            page.innerHTML = '<div class="player-logs-empty">You do not have permission to see this page.</div>';
            return;
        }
        this._page = 1;
        this._closed = false;
        page.innerHTML = '<div class="player-logs-loading">Loading...</div>';
        this._load();
    },

    onPageLeave() {
        this._request++;
    },

    async _ask(params, show) {
        const request = ++this._request;
        try {
            const data = await API.get('/reports', params);
            if (request === this._request) show(data);
        } catch (error) {
            if (request !== this._request) return;
            const page = document.getElementById('page-reports');
            if (page) page.innerHTML = `<div class="player-logs-empty">Failed to load: ${Utils.escapeHtml(error.message)}</div>`;
        }
    },

    _load() {
        return this._ask({ page: this._page, closed: this._closed }, data => this._show(data));
    },

    _rule(key) {
        return this.RULES[key] || key || '-';
    },

    _advice(row) {
        if (!row.advice) return '-';
        const length = row.advice === 'MUTE' && row.muteMinutes ? ` for ${this.LENGTHS[row.muteMinutes] || `${Number(row.muteMinutes)} minutes`}` : '';
        return (this.ADVICE[row.advice] || row.advice) + length;
    },

    _time(at) {
        return new Date(Number(at)).toLocaleString();
    },

    // === The list ===

    _show(data) {
        const page = document.getElementById('page-reports');
        if (!page) return;
        if (!data.available) {
            page.innerHTML = '<div class="player-logs-empty">Not set up: database patch 043 is missing.</div>';
            return;
        }
        const rows = data.rows || [];
        const total = Number(data.total) || 0;
        const pages = Math.max(1, Math.ceil(total / this._limit));
        if (this._page > pages) {
            this._page = pages;
            this._load();
            return;
        }
        page.innerHTML = `
            ${this._settings(data)}
            <div class="player-logs-filter-actions eli-actions">
                <button class="player-logs-filter-btn" id="reportsToggle">${this._closed ? 'Show open reports' : 'Show closed reports'}</button>
            </div>
            ${rows.length ? (this._closed ? this._closedTable(rows) : this._openTable(rows))
                : `<div class="player-logs-empty">${this._closed ? 'No closed reports yet' : 'No open reports'}</div>`}
            <div class="player-logs-pagination">
                <div class="player-logs-page-info">${total.toLocaleString('en-US')} ${this._closed ? (total === 1 ? 'report' : 'reports') : (total === 1 ? 'player' : 'players')}</div>
                <div class="player-logs-page-controls">
                    <button class="player-logs-page-btn" ${this._page <= 1 ? 'disabled' : ''} data-step="-1">Prev</button>
                    <span class="player-logs-page-label">Page ${this._page} of ${pages}</span>
                    <button class="player-logs-page-btn" ${this._page >= pages ? 'disabled' : ''} data-step="1">Next</button>
                </div>
            </div>`;
        document.getElementById('reportsToggle').addEventListener('click', () => {
            this._closed = !this._closed;
            this._page = 1;
            this._load();
        });
        page.querySelectorAll('.player-logs-page-btn').forEach(btn => btn.addEventListener('click', () => {
            this._page += Number(btn.dataset.step);
            this._load();
        }));
        page.querySelectorAll('[data-player]').forEach(btn => btn.addEventListener('click', () =>
            this._open({ id: Number(btn.dataset.player), username: btn.dataset.name })));
        const save = document.getElementById('reportsSave');
        if (save) save.addEventListener('click', () => this._save(save));
    },

    _settings(data) {
        const spent = `$${(Number(data.spentToday) / 1e6).toFixed(2)} of $${(Number(data.dayCents) / 100).toFixed(2)} used today.`;
        const agreed = data.agreement && data.agreement.of
            ? `Staff agreed with the AI ${Math.round(100 * data.agreement.agreed / data.agreement.of)}% of the time (${Number(data.agreement.agreed)} of ${Number(data.agreement.of)}).`
            : 'No decisions to compare with the AI yet.';
        if (!Auth.hasPermission(CONFIG.PERMISSIONS.MANAGE_SWITCHES)) {
            return `<div class="switches-summary">AI summaries are ${data.on ? 'on' : 'off'}. ${agreed}</div>`;
        }
        return `
            <div class="switches-summary">
                <div class="tickets-settings">
                    <label>AI summaries <select id="reportsOn"><option value="1" ${data.on ? 'selected' : ''}>On</option><option value="0" ${data.on ? '' : 'selected'}>Off</option></select></label>
                    <label>At most, a day ($) <input id="reportsCap" type="number" min="0" max="100" step="0.5" value="${(Number(data.dayCents) / 100).toFixed(2)}"></label>
                    <button class="player-logs-filter-btn" id="reportsSave">Save</button>
                    <span>${spent}</span>
                </div>
                <div class="reports-agreed">${agreed}</div>
            </div>`;
    },

    _openTable(rows) {
        return `
            <table class="data-table player-logs-data-table">
                <thead><tr><th>Player</th><th>Reports</th><th>Rules</th><th>AI summary</th><th>AI advice</th><th>Newest</th><th></th></tr></thead>
                <tbody>${rows.map(r => `
                    <tr>
                        <td>${Utils.escapeHtml(r.player)}${r.serious ? ' <span class="reports-serious">Serious</span>' : ''}</td>
                        <td>${Number(r.reports)}</td>
                        <td>${Utils.escapeHtml(String(r.rules).split(',').map(rule => this._rule(rule)).join(', '))}</td>
                        <td class="tickets-summary">${Utils.escapeHtml((r.summary || "-").replace(/\bReported\b/g, () => r.player))}</td>
                        <td>${Utils.escapeHtml(this._advice(r))}</td>
                        <td class="log-time">${this._time(r.newest)}</td>
                        <td class="referrals-actions"><button class="referrals-btn approve" data-player="${Number(r.playerId)}" data-name="${Utils.escapeHtml(r.player)}">Open</button></td>
                    </tr>`).join('')}</tbody>
            </table>`;
    },

    _closedTable(rows) {
        return `
            <table class="data-table player-logs-data-table">
                <thead><tr><th>#</th><th>Player</th><th>Rule</th><th>AI summary</th><th>AI advice</th><th>Staff did</th><th>Note</th><th>Closed</th></tr></thead>
                <tbody>${rows.map(r => `
                    <tr>
                        <td>${Number(r.id)}</td>
                        <td>${Utils.escapeHtml(r.player)}</td>
                        <td>${Utils.escapeHtml(this._rule(r.rules))}</td>
                        <td class="tickets-summary">${Utils.escapeHtml((r.summary || "-").replace(/\bReported\b/g, () => r.player))}</td>
                        <td>${Utils.escapeHtml(this._advice(r))}</td>
                        <td>${Utils.escapeHtml(this.OUTCOMES[r.outcome] || r.outcome)}${r.by ? ` (${Utils.escapeHtml(r.by)})` : ''}</td>
                        <td class="tickets-summary">${Utils.escapeHtml(r.note || '-')}</td>
                        <td class="log-time">${this._time(r.at)}</td>
                    </tr>`).join('')}</tbody>
            </table>`;
    },

    // === The reports about one player ===

    _open(player) {
        this._player = player;
        return this._ask({ player: player.id }, data => this._showCases(data.reports || []));
    },

    _showCases(reports) {
        const page = document.getElementById('page-reports');
        if (!page) return;
        if (!reports.length) {
            this._load();
            return;
        }
        const first = reports[0];
        const buttons = [
            ['dismiss', 'Dismiss', CONFIG.PERMISSIONS.DISMISS_REPORT], ['warn', 'Warn', CONFIG.PERMISSIONS.ISSUE_WARNING],
            ['mute', 'Mute', CONFIG.PERMISSIONS.MUTE_PLAYER], ['ban', 'Ban', CONFIG.PERMISSIONS.TEMP_BAN]
        ].filter(([, , permission]) => Auth.hasPermission(permission))
            .map(([action, label]) => `<button class="referrals-btn ${action === 'dismiss' ? '' : 'approve'}" data-action="${action}">${label}</button>`).join('');
        page.innerHTML = `
            <div class="player-logs-filter-actions eli-actions">
                <button class="player-logs-filter-btn" id="reportsBack">Back to the list</button>
                <button class="player-logs-filter-btn" id="reportsPlayer">Open the player's page</button>
            </div>
            <h3 class="switches-title">${Utils.escapeHtml(this._player.username)}: ${reports.length} open ${reports.length === 1 ? 'report' : 'reports'}</h3>
            <div class="switches-summary">
                Account made ${new Date(Number(first.created)).toLocaleDateString()}, ${Math.floor(Number(first.playMinutes) / 60).toLocaleString('en-US')} hours played.
                ${this._past(first.past)}
                <div class="referrals-actions reports-actions">${buttons}</div>
                <div class="switches-note reports-hint">Your decision closes the ${reports.length === 1 ? 'report' : `${reports.length} reports`} on this page.</div>
            </div>
            ${reports.map(report => this._case(report)).join('')}`;
        document.getElementById('reportsBack').addEventListener('click', () => this._load());
        document.getElementById('reportsPlayer').addEventListener('click', () => PlayerView.open(this._player.id));
        page.querySelectorAll('[data-action]').forEach(btn => btn.addEventListener('click', () => this._decide(btn.dataset.action, reports)));
    },

    _past(past) {
        if (!past.length) return 'No earlier punishments.';
        return `<ul class="reports-past">${past.map(p => `<li>${Utils.escapeHtml(p.type)}${p.minutes ? ` (${Number(p.minutes)} minutes)` : ''},
            ${new Date(Number(p.at)).toLocaleDateString()}: ${Utils.escapeHtml(p.reason)}</li>`).join('')}</ul>`;
    },

    _case(report) {
        const trades = report.trades.map(t => `<li>${this._time(t.at)}: ${this._gave(t.a)}; ${this._gave(t.b)}</li>`).join('');
        return `
            <div class="reports-case">
                <div class="tickets-who">#${Number(report.id)} ${Utils.escapeHtml(this._rule(report.rule))}
                    <span>by ${Utils.escapeHtml(report.reporter)} on world ${Number(report.world)}, ${this._time(report.at)}.
                    Their earlier reports: ${Number(report.reporterUpheld)} acted on, ${Number(report.reporterDismissed)} dismissed.</span></div>
                <div class="tickets-text">${Utils.escapeHtml(report.note)}</div>
                ${this._found(report)}
                ${trades ? `<div class="tickets-who">Trades</div><ul class="reports-past">${trades}</ul>` : ''}
                <div class="reports-chat">${report.chat.length ? report.chat.map(line => `
                    <div class="reports-line reports-${Utils.escapeHtml(line.who)} ${line.evidence ? 'reports-evidence' : ''}">
                        <span class="log-time">${new Date(Number(line.at)).toLocaleTimeString()}</span>
                        <span class="reports-channel">${Utils.escapeHtml(String(line.channel).toLowerCase())}</span>
                        <b>${Utils.escapeHtml(line.name)}${line.channel === 'PRIVATE' && line.to ? ` to ${Utils.escapeHtml(line.to)}` : ''}:</b>
                        ${Utils.escapeHtml(line.text)}
                    </div>`).join('') : '<div class="player-logs-empty">Nothing was said around that time.</div>'}</div>
            </div>`;
    },

    _found(report) {
        if (!report.read) return '<div class="reports-ai">Being read: the summary is there in a minute or two.</div>';
        if (!report.summary) return '<div class="reports-ai">No AI summary for this one.</div>';
        return `
            <div class="reports-ai">
                <b>AI summary</b> ${report.urgent ? '<span class="reports-serious">Serious</span>' : ''}
                <div>${Utils.escapeHtml(this._names(report.summary, report))}</div>
                <div>Rule: ${Utils.escapeHtml(this._rule(report.foundRule))}. Advice: <b>${Utils.escapeHtml(this._advice(report))}</b>.${report.banMayFit ? ' A ban may fit.' : ''}</div>
            </div>`;
    },

    /** The AI was not told who is who. */
    _names(text, report) {
        return text.replace(/\bReported\b/g, () => this._player.username).replace(/\bReporter\b/g, () => report.reporter);
    },

    _gave(side) {
        return `${Utils.escapeHtml(side.name)} gave ${side.gave ? Utils.escapeHtml(side.gave) : 'nothing'} (${Number(side.value).toLocaleString('en-US')} gp)`;
    },

    // === Decisions ===

    _decide(action, reports) {
        const ids = reports.map(report => report.id);
        if (action === 'dismiss') {
            this._dismiss(ids);
            return;
        }
        const wanted = { warn: 'WARN', mute: 'MUTE' }[action];
        const advised = reports.find(report => report.advice === wanted);
        const rule = [advised, ...reports].map(report => report && (report.foundRule && report.foundRule !== 'NONE' ? report.foundRule : report.rule)).find(Boolean);
        Popup.punishFor(this._player, action, {
            reason: this._rule(rule),
            minutes: advised ? advised.muteMinutes : 0,
            reports: ids,
            done: () => this._load()
        });
    },

    async _dismiss(ids) {
        document.querySelectorAll('#page-reports [data-action]').forEach(btn => { btn.disabled = true; });
        try {
            await API.post('/reports', { playerId: this._player.id, reports: ids });
            Toast.success(ids.length === 1 ? 'Report dismissed' : 'Reports dismissed');
            this._load();
        } catch (error) {
            document.querySelectorAll('#page-reports [data-action]').forEach(btn => { btn.disabled = false; });
            Toast.error(error.message);
        }
    },

    async _save(button) {
        const dayCents = Math.round(Number(document.getElementById('reportsCap').value) * 100);
        button.disabled = true;
        try {
            await API.post('/reports', { on: document.getElementById('reportsOn').value === '1', dayCents });
            Toast.success('Saved');
            this._load();
        } catch (error) {
            button.disabled = false;
            Toast.error(error.message);
        }
    }
};
