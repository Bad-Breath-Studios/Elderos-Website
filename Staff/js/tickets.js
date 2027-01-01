/* ============================================================
   ELDEROS STAFF PANEL - DISCORD TICKETS
   Support tickets with what was said, and what Eldric, the AI guide,
   may do in them.
   ============================================================ */
const Tickets = {
    MODES: {
        OFF: ['Off', 'Staff answer every ticket.'],
        DRAFT: ['Draft', 'Eldric writes an answer and staff press Send on Discord.'],
        LIVE: ['Live', 'Eldric answers by himself and passes on what he can\'t.']
    },
    STATES: { ELI: 'With Eldric', WAITING: 'Needs a person', TAKEN: 'Taken', CLOSED: 'Closed' },
    AUTHORS: { PLAYER: 'Player', ELI: 'Eldric', STAFF: 'Staff' },

    _tickets: [],
    _total: 0,
    _page: 1,
    _limit: 25,
    _closed: false,
    _data: null,
    /** Only the answer to the newest request is shown. */
    _request: 0,

    onPageLoad() {
        const page = document.getElementById('page-tickets');
        if (!page) return;
        if (!Auth.hasPermission(CONFIG.PERMISSIONS.VIEW_TICKETS)) {
            page.innerHTML = '<div class="player-logs-empty">Only Moderators and up can see this page.</div>';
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
            const data = await API.get('/tickets', params);
            if (request === this._request) show(data);
        } catch (error) {
            if (request !== this._request) return;
            const page = document.getElementById('page-tickets');
            if (page) page.innerHTML = `<div class="player-logs-empty">Failed to load: ${Utils.escapeHtml(error.message)}</div>`;
        }
    },

    _load() {
        return this._ask({ page: this._page, closed: this._closed }, data => this._show(data));
    },

    _show(data) {
        const page = document.getElementById('page-tickets');
        if (!page) return;
        if (!data.available) {
            page.innerHTML = '<div class="player-logs-empty">Not set up: database patch 042 is missing.</div>';
            return;
        }
        this._data = data;
        this._tickets = data.tickets || [];
        this._total = Number(data.total) || 0;
        const pages = Math.max(1, Math.ceil(this._total / this._limit));
        if (this._page > pages) {
            this._page = pages;
            this._load();
            return;
        }
        page.innerHTML = `
            ${this._settings(data)}
            <div class="switches-summary" id="discordParts"></div>
            <div class="switches-summary" id="discordModeration"></div>
            <div class="switches-summary" id="discordWelcome"></div>
            <div class="player-logs-filter-actions eli-actions">
                <button class="player-logs-filter-btn" id="ticketsToggle">${this._closed ? 'Show open tickets' : 'Show closed tickets'}</button>
            </div>
            ${this._table()}
            <div class="player-logs-pagination">
                <div class="player-logs-page-info">${this._total.toLocaleString('en-US')} ${this._total === 1 ? 'ticket' : 'tickets'}</div>
                <div class="player-logs-page-controls">
                    <button class="player-logs-page-btn" ${this._page <= 1 ? 'disabled' : ''} data-step="-1">Prev</button>
                    <span class="player-logs-page-label">Page ${this._page} of ${pages}</span>
                    <button class="player-logs-page-btn" ${this._page >= pages ? 'disabled' : ''} data-step="1">Next</button>
                </div>
            </div>`;
        DiscordParts.mount(document.getElementById('discordParts'));
        DiscordModeration.mount(document.getElementById('discordModeration'));
        DiscordWelcome.mount(document.getElementById('discordWelcome'));
        document.getElementById('ticketsToggle').addEventListener('click', () => {
            this._closed = !this._closed;
            this._page = 1;
            this._load();
        });
        page.querySelectorAll('.player-logs-page-btn').forEach(btn => btn.addEventListener('click', () => {
            this._page += Number(btn.dataset.step);
            this._load();
        }));
        page.querySelectorAll('[data-ticket]').forEach(btn => btn.addEventListener('click', () => this._open(btn.dataset.ticket)));
        const save = document.getElementById('ticketsSave');
        if (save) save.addEventListener('click', () => this._save(save));
    },

    _settings(data) {
        const [name, meaning] = this.MODES[data.mode] || this.MODES.OFF;
        const spent = `$${(Number(data.spentToday) / 1e6).toFixed(2)} of $${(Number(data.dayCents) / 100).toFixed(2)} used today.`;
        if (!Auth.hasPermission(CONFIG.PERMISSIONS.MANAGE_SWITCHES)) {
            return `<div class="switches-summary">Eldric is on ${Utils.escapeHtml(name.toLowerCase())}: ${Utils.escapeHtml(meaning)} ${spent}</div>`;
        }
        const options = Object.entries(this.MODES).map(([key, [title, text]]) =>
            `<option value="${key}" ${key === data.mode ? 'selected' : ''}>${Utils.escapeHtml(title)}: ${Utils.escapeHtml(text)}</option>`).join('');
        return `
            <div class="switches-summary">
                <div class="tickets-settings">
                    <label>Eldric <select id="ticketsMode">${options}</select></label>
                    <label>At most, a day ($) <input id="ticketsCap" type="number" min="0" max="100" step="0.5" value="${(Number(data.dayCents) / 100).toFixed(2)}"></label>
                    <button class="player-logs-filter-btn" id="ticketsSave">Save</button>
                    <span>${spent}</span>
                </div>
            </div>`;
    },

    _table() {
        if (!this._tickets.length) return `<div class="player-logs-empty">${this._closed ? 'No closed tickets yet' : 'No open tickets'}</div>`;
        return `
            <table class="data-table player-logs-data-table">
                <thead><tr><th>#</th><th>Topic</th><th>Player</th><th>State</th><th>Summary</th><th>Opened</th><th></th></tr></thead>
                <tbody>${this._tickets.map(t => `
                    <tr>
                        <td>${Number(t.id)}</td>
                        <td>${Utils.escapeHtml(t.topic)}</td>
                        <td>${Utils.escapeHtml(t.player)}</td>
                        <td>${Utils.escapeHtml(this._state(t))}</td>
                        <td class="tickets-summary">${Utils.escapeHtml(t.summary || '-')}</td>
                        <td class="log-time">${new Date(Number(t.openedAt)).toLocaleString()}</td>
                        <td class="referrals-actions"><button class="referrals-btn approve" data-ticket="${Number(t.id)}">Read</button></td>
                    </tr>`).join('')}</tbody>
            </table>`;
    },

    _state(ticket) {
        const name = this.STATES[ticket.state] || ticket.state;
        const who = ticket.state === 'TAKEN' ? ticket.takenBy : ticket.state === 'CLOSED' ? ticket.closedBy : null;
        return who ? `${name} (${who})` : name;
    },

    _open(id) {
        return this._ask({ id }, data => this._showOne(data.ticket));
    },

    _showOne(ticket) {
        const page = document.getElementById('page-tickets');
        if (!page) return;
        const lines = ticket.lines || [];
        page.innerHTML = `
            <div class="player-logs-filter-actions eli-actions"><button class="player-logs-filter-btn" id="ticketsBack">Back to the list</button></div>
            <h3 class="switches-title">#${Number(ticket.id)} ${Utils.escapeHtml(ticket.topic)}</h3>
            <div class="switches-summary">
                ${Utils.escapeHtml(this._state(ticket))}. Player on Discord: ${Utils.escapeHtml(ticket.player)}.
                Says their character is: ${Utils.escapeHtml(ticket.character || '-')}. Linked account: ${Utils.escapeHtml(ticket.linked || 'none')}.
                ${ticket.summary ? `<br>Eldric's summary: ${Utils.escapeHtml(ticket.summary)}` : ''}
            </div>
            <div class="tickets-talk">${lines.length ? lines.map(line => `
                <div class="tickets-line tickets-${Utils.escapeHtml(String(line.author).toLowerCase())}">
                    <div class="tickets-who">${Utils.escapeHtml(line.name)} <span>${Utils.escapeHtml(this.AUTHORS[line.author] || '')}, ${new Date(Number(line.at)).toLocaleString()}</span></div>
                    <div class="tickets-text">${Utils.escapeHtml(line.text)}</div>
                </div>`).join('') : '<div class="player-logs-empty">The text was deleted, 90 days after the ticket closed.</div>'}</div>`;
        document.getElementById('ticketsBack').addEventListener('click', () => this._load());
    },

    async _save(button) {
        const dayCents = Math.round(Number(document.getElementById('ticketsCap').value) * 100);
        button.disabled = true;
        try {
            await API.post('/tickets', { mode: document.getElementById('ticketsMode').value, dayCents });
            Toast.success('Saved');
            this._load();
        } catch (error) {
            button.disabled = false;
            Toast.error(error.message);
        }
    }
};
