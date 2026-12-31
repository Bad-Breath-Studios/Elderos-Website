/* ============================================================
   ELDEROS STAFF PANEL - ADVERT LINKS
   One link per toplist, advert or forum thread
   (elderos.io/?ref=<name>), and what the players it brought did.
   ============================================================ */
const AdSources = {
    _sources: [],
    _other: null,
    _showArchived: false,
    /** The link name being edited, '' while adding a new one, null when the form is closed. */
    _editing: null,
    /** Only the answer to the newest request is shown. */
    _request: 0,

    onPageLoad() {
        const page = document.getElementById('page-ad-sources');
        if (!page) return;
        if (!Auth.hasPermission(CONFIG.PERMISSIONS.MANAGE_AD_SOURCES)) {
            page.innerHTML = '<div class="player-logs-empty">Only Co-owners and up can see this page.</div>';
            return;
        }
        this._editing = null;
        this._showArchived = false;
        page.innerHTML = '<div class="player-logs-loading">Loading...</div>';
        this._load();
    },

    onPageLeave() {
        this._request++;
    },

    async _load() {
        const request = ++this._request;
        try {
            const data = await API.sources.list();
            if (request === this._request) this._take(data);
        } catch (error) {
            if (request !== this._request) return;
            const page = document.getElementById('page-ad-sources');
            if (page) page.innerHTML = `<div class="player-logs-empty">Failed to load: ${Utils.escapeHtml(error.message)}</div>`;
        }
    },

    _take(data) {
        if (!data.available) {
            document.getElementById('page-ad-sources').innerHTML = '<div class="player-logs-empty">Not set up: database patch 047 is missing.</div>';
            return;
        }
        this._sources = data.sources || [];
        this._other = data.other || null;
        this._render();
    },

    link(slug) {
        return `https://elderos.io/?ref=${slug}`;
    },

    _render() {
        const page = document.getElementById('page-ad-sources');
        if (!page) return;
        const archived = this._sources.filter(s => s.archived).length;
        const rows = this._sources.filter(s => this._showArchived || !s.archived);
        page.innerHTML = `
            <div class="switches-summary">Give every toplist, advert and forum thread its own link. Players who register within 30 days of clicking it are counted here.</div>
            <div class="player-logs-filter-actions ads-actions">
                <button class="player-logs-filter-btn" id="adsNew">New link</button>
                ${archived ? `<button class="player-logs-filter-clear" id="adsArchived">${this._showArchived ? 'Hide' : 'Show'} archived (${archived})</button>` : ''}
            </div>
            ${this._editing !== null ? this._form() : ''}
            <div class="player-logs-table-wrapper ads-table">${rows.length || this._other ? this._table(rows) : '<div class="player-logs-empty">No links yet. Make one for each place you advertise.</div>'}</div>`;

        document.getElementById('adsNew').addEventListener('click', () => this._open(''));
        document.getElementById('adsArchived')?.addEventListener('click', () => { this._showArchived = !this._showArchived; this._render(); });
        page.querySelectorAll('[data-act]').forEach(btn => btn.addEventListener('click', () => this._act(btn.dataset.act, rows[btn.dataset.index], btn)));
        const form = document.getElementById('adsForm');
        if (form) {
            form.addEventListener('submit', e => { e.preventDefault(); this._save(form); });
            document.getElementById('adsCancel').addEventListener('click', () => this._open(null));
        }
    },

    _open(slug) {
        this._editing = slug;
        this._render();
        document.getElementById('adsName')?.focus();
    },

    _form() {
        const s = this._sources.find(x => x.slug === this._editing);
        const value = text => Utils.escapeHtml(String(text));
        return `
            <form class="player-logs-filters ads-form" id="adsForm" autocomplete="off">
                <div class="player-logs-filter-row">
                    <div class="player-logs-filter-group">
                        <label for="adsName">Name</label>
                        <input type="text" id="adsName" name="name" class="player-logs-input" maxlength="60" placeholder="RSPS List, January" required value="${s ? value(s.name) : ''}">
                    </div>
                    <div class="player-logs-filter-group">
                        <label for="adsSlug">Link name</label>
                        <input type="text" id="adsSlug" name="slug" class="player-logs-input" maxlength="32" pattern="[A-Za-z0-9][A-Za-z0-9_\\-]*" title="Letters, numbers, - and _" placeholder="rsps-list" required ${s ? 'disabled' : ''} value="${s ? value(s.slug) : ''}">
                    </div>
                    <div class="player-logs-filter-group">
                        <label for="adsCost">Paid so far ($)</label>
                        <input type="number" id="adsCost" name="cost" class="player-logs-input" min="0" max="1000000" step="0.01" placeholder="0.00" value="${s && s.costCents ? (s.costCents / 100).toFixed(2) : ''}">
                    </div>
                    <div class="player-logs-filter-actions">
                        <button type="submit" class="player-logs-filter-btn">${s ? 'Save' : 'Make link'}</button>
                        <button type="button" class="player-logs-filter-clear" id="adsCancel">Cancel</button>
                    </div>
                </div>
            </form>`;
    },

    _table(rows) {
        return `
            <table class="data-table player-logs-data-table">
                <thead><tr>
                    <th>Source</th><th class="ads-num">Clicks</th><th class="ads-num">Registered</th>
                    <th class="ads-num" title="Played an hour or more">Played 1h+</th>
                    <th class="ads-num" title="Of the players who registered at least 7 days ago: how many were in the game 7 days later or after">Stayed 7 days</th>
                    <th class="ads-num" title="What these players spent in the store">Spent</th>
                    <th class="ads-num">Paid</th>
                    <th class="ads-num" title="What you paid, per registered player">Per player</th>
                    <th class="ads-num" title="What you paid, per player who stayed 7 days">Per stayer</th><th></th>
                </tr></thead>
                <tbody>
                    ${rows.map((s, i) => this._row(s, i)).join('')}
                    ${this._other ? this._otherRow() : ''}
                </tbody>
            </table>`;
    },

    _count(n) {
        return Number(n).toLocaleString('en-US');
    },

    _money(cents) {
        return '$' + (Number(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    },

    /** A count with its share of another count below it. */
    _share(n, of) {
        return `${this._count(n)}${Number(of) > 0 ? ` <span class="log-muted">${Math.round(100 * n / of)}%</span>` : ''}`;
    },

    /** "-" where there is nothing to divide by: no cost, or no such player yet. */
    _per(cents, players) {
        return cents > 0 && players > 0 ? this._money(cents / players) : '<span class="log-muted">-</span>';
    },

    _players(p) {
        return `
            <td class="ads-num">${this._share(p.played, p.registered)}</td>
            <td class="ads-num">${Number(p.weekOld) > 0 ? `${this._count(p.stayed)} <span class="log-muted">of ${this._count(p.weekOld)}</span>` : '<span class="log-muted">too soon</span>'}</td>
            <td class="ads-num">${this._money(p.spentCents)}</td>`;
    },

    _row(s, i) {
        const button = (act, label, tone) => `<button class="referrals-btn ${tone}" data-act="${act}" data-index="${i}">${label}</button>`;
        return `
            <tr class="${s.archived ? 'ads-archived' : ''}">
                <td><div>${Utils.escapeHtml(s.name)}${s.archived ? ' <span class="activity-badge neutral">Archived</span>' : ''}</div><div class="log-muted ads-link">elderos.io/?ref=${Utils.escapeHtml(s.slug)}</div></td>
                <td class="ads-num">${this._count(s.clicks)}</td>
                <td class="ads-num">${this._share(s.registered, s.clicks)}</td>
                ${this._players(s)}
                <td class="ads-num">${s.costCents ? this._money(s.costCents) : '<span class="log-muted">free</span>'}</td>
                <td class="ads-num">${this._per(s.costCents, s.registered)}</td>
                <td class="ads-num">${this._per(s.costCents, s.stayed)}</td>
                <td class="referrals-actions">${s.archived ? button('restore', 'Restore', '') : button('copy', 'Copy link', '') + button('edit', 'Edit', '') + button('archive', 'Archive', '')}</td>
            </tr>`;
    },

    _otherRow() {
        const none = '<td class="ads-num"><span class="log-muted">-</span></td>';
        return `
            <tr class="ads-other">
                <td><div>No link</div><div class="log-muted">Everyone else since your first link</div></td>
                ${none}<td class="ads-num">${this._count(this._other.registered)}</td>
                ${this._players(this._other)}
                ${none}${none}${none}<td></td>
            </tr>`;
    },

    async _act(act, source, button) {
        if (act === 'edit') {
            this._open(source.slug);
            return;
        }
        if (act === 'copy') {
            try {
                await navigator.clipboard.writeText(this.link(source.slug));
                Toast.success(`Copied ${this.link(source.slug)}`);
            } catch {
                Toast.error(`Could not copy. The link is ${this.link(source.slug)}`);
            }
            return;
        }
        button.disabled = true;
        await this._change({ action: act, slug: source.slug }, act === 'archive'
            ? `${source.name} no longer counts clicks. Its numbers stay.` : `${source.name} counts clicks again`);
        button.disabled = false;
    },

    async _save(form) {
        const adding = this._editing === '';
        const slug = adding ? form.slug.value.trim().toLowerCase() : this._editing;
        const name = form.name.value.trim();
        const costCents = Math.round(Number(form.cost.value || 0) * 100);
        const submit = form.querySelector('[type=submit]');
        submit.disabled = true;
        await this._change({ action: adding ? 'add' : 'edit', slug, name, costCents }, adding ? `Link made: ${this.link(slug)}` : 'Saved', true);
        submit.disabled = false;
    },

    /** Saves a change; the answer is the new list. What was typed stays when it fails. */
    async _change(change, done, closesForm = false) {
        const request = ++this._request;
        try {
            const data = await API.sources.change(change);
            Toast.success(done);
            if (request !== this._request) return;
            if (closesForm) this._editing = null;
            this._take(data);
        } catch (error) {
            Toast.error(error.message || 'Could not save');
        }
    }
};
