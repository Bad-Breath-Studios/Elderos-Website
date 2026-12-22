/* ============================================================
   ELDEROS STAFF PANEL - GROUPS
   Group Ironman groups: members, shared storage and its history.
   ============================================================ */
const Groups = {
    RATES: { STANDARD: 'Standard 25x', ADVENTURER: 'Adventurer 10x', CHALLENGER: 'Challenger 3x' },

    _search: '',
    _page: 1,
    /** The open group's id, or null for the list. */
    _open: null,
    /** Only the answer to the newest request is shown. */
    _request: 0,

    onPageLoad() {
        const params = new URLSearchParams(window.location.hash.split('?')[1] || '');
        this._search = params.get('search') || '';
        this._page = 1;
        this._open = null;
        this._load();
    },

    onPageLeave() {
        this._request++;
        this._close();
    },

    async _load() {
        const page = document.getElementById('page-groups');
        if (!page) return;
        const request = ++this._request;
        if (!page.innerHTML.trim()) page.innerHTML = '<div class="player-logs-loading">Loading...</div>';
        const query = this._open
            ? `id=${this._open}&page=${this._page}`
            : `search=${encodeURIComponent(this._search)}&page=${this._page}`;
        try {
            const data = await API.get(`/groups?${query}`);
            if (request !== this._request) return;
            if (!data.available) page.innerHTML = '<div class="player-logs-empty">Not set up: database patch 022 is missing.</div>';
            else if (this._open) this._showGroup(page, data);
            else this._showList(page, data);
        } catch (error) {
            if (request !== this._request) return;
            page.innerHTML = `<div class="player-logs-empty">Failed to load the groups: ${this._esc(error.message)}</div>`;
        }
    },

    _esc(text) {
        return Utils.escapeHtml(String(text ?? ''));
    },

    _rate(rate) {
        return this._esc(this.RATES[rate] || rate);
    },

    _state(g) {
        return g.endedAt ? `<span class="activity-badge danger">Ended ${new Date(g.endedAt).toLocaleDateString('en-GB')}</span>` : '';
    },

    _showList(page, data) {
        const rows = data.groups.map(g => `
            <tr class="groups-row" tabindex="0" data-id="${g.id}">
                <td><strong>${this._esc(g.name)}</strong> ${this._state(g)}</td>
                <td>${this._esc(g.members) || '<span class="log-muted">Nobody</span>'}</td>
                <td>${g.size} / 5</td>
                <td>${this._rate(g.xpRate)}</td>
                <td>${g.items} / 80</td>
                <td>${this._esc(g.kind)}</td>
                <td class="log-time">${new Date(g.createdAt).toLocaleDateString('en-GB')}</td>
            </tr>`).join('');
        page.innerHTML = `
            <div class="player-logs-page">
                <form class="player-logs-filters groups-search" id="groupsSearch">
                    <div class="player-logs-filter-group">
                        <label for="groupsText">Group or player</label>
                        <input type="text" id="groupsText" class="player-logs-input" maxlength="32" autocomplete="off" value="${this._esc(this._search)}">
                    </div>
                    <button class="player-logs-filter-btn">Search</button>
                </form>
                <div class="player-logs-table-wrapper">
                    <div class="player-logs-table">${rows ? `
                        <table class="data-table player-logs-data-table">
                            <thead><tr><th>Group</th><th>Members</th><th>Size</th><th>XP rate</th><th>Storage</th><th>Worlds</th><th>Started</th></tr></thead>
                            <tbody>${rows}</tbody>
                        </table>` : '<div class="player-logs-empty">No groups found</div>'}
                    </div>
                    ${this._pages(data.total, data.page, data.limit, 'groups')}
                </div>
            </div>`;
        page.querySelector('#groupsSearch').addEventListener('submit', e => {
            e.preventDefault();
            this._search = page.querySelector('#groupsText').value.trim();
            this._go(null);
        });
        page.querySelectorAll('.groups-row').forEach(row => {
            row.addEventListener('click', () => this._go(Number(row.dataset.id)));
            row.addEventListener('keydown', e => { if (e.key === 'Enter') this._go(Number(row.dataset.id)); });
        });
        this._bindPages(page);
    },

    _go(id) {
        this._open = id;
        this._page = 1;
        this._load();
    },

    _showGroup(page, g) {
        const now = Date.now();
        const number = n => Number(n).toLocaleString('en-US');
        const online = m => m.world != null && now - m.lastSeen < 3 * 60000;
        const canRename = !g.endedAt && Auth.hasPermission(CONFIG.PERMISSIONS.RENAME_GROUPS);
        page.innerHTML = `
            <div class="player-logs-page">
                <div class="groups-head">
                    <button class="btn btn-secondary" id="groupsBack">Back</button>
                    <div>
                        <div class="groups-name">${this._esc(g.name)} ${this._state(g)}</div>
                        <div class="log-muted">${this._rate(g.xpRate)}, ${this._esc(g.kind)} worlds, started ${new Date(g.createdAt).toLocaleDateString('en-GB')}</div>
                    </div>
                    ${canRename ? '<button class="btn btn-primary" id="groupsRename">Rename</button>' : ''}
                </div>
                <h3 class="switches-title">Members (${g.members.length} / 5)</h3>
                <div class="player-logs-table-wrapper"><div class="player-logs-table">${g.members.length ? `
                    <table class="data-table player-logs-data-table">
                        <thead><tr><th>Player</th><th>Last seen</th><th>Total level</th><th>XP shared</th><th>Joined</th></tr></thead>
                        <tbody>${g.members.map(m => `
                            <tr>
                                <td>${TradeLogs._player(m)} ${m.founder ? '<span class="log-detail-tag">Founder</span>' : ''}</td>
                                <td>${online(m) ? `<span class="activity-badge success">World ${m.world}</span>` : new Date(m.lastSeen).toLocaleString('en-GB')}</td>
                                <td>${number(m.totalLevel)}</td>
                                <td>${number(m.sharedXp)}</td>
                                <td class="log-time">${new Date(m.joinedAt).toLocaleDateString('en-GB')}</td>
                            </tr>`).join('')}
                        </tbody>
                    </table>` : '<div class="player-logs-empty">Nobody is left in this group</div>'}
                </div></div>
                <h3 class="switches-title">Storage (${g.items.length} / 80)</h3>
                <div class="groups-items">${g.items.map(i => `
                    <div class="groups-item" title="Item ${i.itemId}">
                        <span class="groups-icon" data-item-id="${i.itemId}"></span>
                        <span>${this._esc(this._itemName(i.itemId))}</span>
                        <strong>${number(i.count)}</strong>
                    </div>`).join('') || '<div class="player-logs-empty">The storage is empty</div>'}
                </div>
                <h3 class="switches-title">Storage history</h3>
                <div class="player-logs-table-wrapper">
                    <div class="player-logs-table">${g.history.length ? `
                        <table class="data-table player-logs-data-table">
                            <thead><tr><th>Time</th><th>Player</th><th>Item</th><th>Amount</th></tr></thead>
                            <tbody>${g.history.map(h => `
                                <tr>
                                    <td class="log-time">${new Date(h.at).toLocaleString('en-GB')}</td>
                                    <td>${this._esc(h.name)}</td>
                                    <td title="Item ${h.itemId}">${this._esc(h.item)}</td>
                                    <td class="${h.change > 0 ? 'groups-in' : 'groups-out'}">${h.change > 0 ? '+' : ''}${number(h.change)}</td>
                                </tr>`).join('')}
                            </tbody>
                        </table>` : '<div class="player-logs-empty">Nothing was put in or taken out yet</div>'}
                    </div>
                    ${this._pages(g.historyTotal, g.page, g.limit, 'changes')}
                </div>
            </div>`;
        page.querySelector('#groupsBack').addEventListener('click', () => this._go(null));
        page.querySelector('#groupsRename')?.addEventListener('click', () => this._askName(g));
        if (typeof ItemData !== 'undefined' && ItemData.isLoaded()) {
            page.querySelectorAll('.groups-icon').forEach(slot => {
                slot.appendChild(ItemData.createIcon(Number(slot.dataset.itemId), { size: 'sm' }));
            });
        }
        TradeLogs._bindPlayers(page);
        this._bindPages(page);
    },

    _itemName(id) {
        return (typeof ItemData !== 'undefined' && ItemData.getName(id)) || `Item ${id}`;
    },

    _pages(total, page, limit, what) {
        const pages = Math.max(1, Math.ceil(total / limit));
        return `
            <div class="player-logs-pagination">
                <div class="player-logs-page-info">${total} ${what}</div>
                <div class="player-logs-page-controls">
                    <button class="player-logs-page-btn" ${page <= 1 ? 'disabled' : ''} data-step="-1">Prev</button>
                    <span class="player-logs-page-label">Page ${page} of ${pages}</span>
                    <button class="player-logs-page-btn" ${page >= pages ? 'disabled' : ''} data-step="1">Next</button>
                </div>
            </div>`;
    },

    _bindPages(el) {
        el.querySelectorAll('.player-logs-page-btn').forEach(btn => btn.addEventListener('click', () => {
            this._page += Number(btn.dataset.step);
            this._load();
        }));
    },

    _close() {
        document.getElementById('groupModal')?.remove();
    },

    _askName(g) {
        this._close();
        const overlay = document.createElement('div');
        overlay.className = 'events-modal-overlay';
        overlay.id = 'groupModal';
        overlay.innerHTML = `
            <form class="events-modal">
                <div class="events-modal-header">
                    <div class="events-modal-title">Rename ${this._esc(g.name)}</div>
                    <button type="button" class="events-modal-close" data-close aria-label="Close">&times;</button>
                </div>
                <div class="events-modal-body">
                    <div class="evt-form-group">
                        <label class="evt-form-label" for="groupName">New name</label>
                        <input class="evt-form-input" id="groupName" maxlength="16" autocomplete="off" value="${this._esc(g.name)}">
                    </div>
                    <div class="evt-form-group">
                        <label class="evt-form-label" for="groupReason">Reason</label>
                        <input class="evt-form-input" id="groupReason" maxlength="200" autocomplete="off">
                    </div>
                </div>
                <div class="events-modal-footer">
                    <button type="button" class="btn btn-secondary" data-close>Cancel</button>
                    <button class="btn btn-primary" id="groupSave">Rename</button>
                </div>
            </form>`;
        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('visible'));
        overlay.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', () => this._close()));
        const name = document.getElementById('groupName');
        const reason = document.getElementById('groupReason');
        const save = document.getElementById('groupSave');
        name.select();
        overlay.querySelector('form').addEventListener('submit', async e => {
            e.preventDefault();
            if (!reason.value.trim()) {
                Toast.error('Say why');
                reason.focus();
                return;
            }
            save.disabled = true;
            try {
                await API.post('/groups', { id: g.id, name: name.value.trim(), reason: reason.value.trim() });
                this._close();
                Toast.success('Renamed. Players see it within about 10 seconds');
                this._load();
            } catch (error) {
                save.disabled = false;
                Toast.error(error.message);
            }
        });
    }
};

if (typeof module !== 'undefined' && module.exports) {
    module.exports = Groups;
}
