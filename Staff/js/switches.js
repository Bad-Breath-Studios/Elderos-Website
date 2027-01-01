/* ============================================================
   ELDEROS STAFF PANEL - SWITCHES
   Turns parts of the game off and on, on every world.
   ============================================================ */
const Switches = {
    CATEGORIES: { economy: 'Items and trading', pvp: 'PvP', minigame: 'Minigames', raid: 'Raids', boss: 'Bosses', curio: 'Merged curios' },
    /** What happens to what is going on. */
    NOTES: {
        curio: 'This merged curio stops working. Players who made it get their 50 points back; their two tier 5 curios stay.',
        trading: 'Open trades are cancelled and everyone keeps their items. Group Ironman storages are closed too.',
        marketplace: 'No new offers and no trades. Players can still cancel and collect.',
        stores: 'Open stores are closed.',
        drops: "Players can't drop items, or pick up what belongs to someone else.",
        gear_presets: 'Presets can\'t be opened or loaded.',
        loot_opener: 'Loot goes straight to the inventory instead.',
        tournaments: 'Sign-ups are cancelled. A tournament that is being fought is finished.',
        minigame: 'Nobody new gets in. Players inside can finish.',
        raid: 'Parties can\'t start it. Runs going on are finished.',
        boss: 'Current fights can be finished. No new ones start.',
        eli_chat: 'Eldric stops answering in the global chat. His own window (::ai) goes on.',
        web_sign_in: 'Links opened from the game no longer sign the player in on the website. The pages still open.',
    },
    TIMES: [['', 'Until staff turn it on'], [15, '15 minutes'], [60, '1 hour'], [180, '3 hours'], [720, '12 hours'], [1440, '1 day'], [10080, '7 days']],

    _data: null,
    _timer: null,

    onPageLoad() {
        const page = document.getElementById('page-switches');
        if (!page) return;
        if (!Auth.hasPermission(CONFIG.PERMISSIONS.MANAGE_SWITCHES)) {
            page.innerHTML = '<div class="player-logs-empty">Only Administrators and up can use the switches.</div>';
            return;
        }
        if (!this._data) page.innerHTML = '<div class="player-logs-loading">Loading...</div>';
        this._load();
        clearInterval(this._timer);
        this._timer = setInterval(() => this._load(), 15000);
    },

    onPageLeave() {
        clearInterval(this._timer);
        this._timer = null;
        this._close();
    },

    async _load() {
        try {
            this._show(await API.get('/switches'));
        } catch (error) {
            const page = document.getElementById('page-switches');
            if (page && !this._data) page.innerHTML = `<div class="player-logs-empty">Failed to load the switches: ${Utils.escapeHtml(error.message)}</div>`;
        }
    },

    /** "2h 5m" until [time]. */
    timeLeft(time, now = Date.now()) {
        const minutes = Math.max(1, Math.ceil((time - now) / 60000));
        const days = Math.floor(minutes / 1440), hours = Math.floor(minutes / 60) % 24;
        return [days && `${days}d`, hours && `${hours}h`, (minutes % 60 || !(days || hours)) && `${minutes % 60}m`].filter(Boolean).join(' ');
    },

    _show(data) {
        this._data = data;
        const page = document.getElementById('page-switches');
        if (!page) return;
        const esc = text => Utils.escapeHtml(String(text ?? ''));
        const list = data.switches || [];
        if (!data.available || !list.some(s => s.category === 'boss')) {
            page.innerHTML = `<div class="player-logs-empty">${data.available ? 'No switches yet: they appear once an updated world has started.' : 'Not set up: database patch 021 is missing.'}</div>`;
            return;
        }
        const off = list.filter(s => s.off).length;
        const card = s => `
            <button class="switch-card ${s.off ? 'off' : ''}" data-key="${esc(s.key)}">
                <span class="switch-name">${esc(s.name)}</span>
                <span class="switch-knob" aria-hidden="true"></span>
                <span class="switch-state">${s.off ? `Off${s.backAt ? `, back on in ${this.timeLeft(s.backAt)}` : ''}` : 'On'}</span>
                ${s.off ? `<span class="switch-why">${esc(s.reason)} <em>by ${esc(s.by)}${s.showReason ? ', shown to players' : ''}</em></span>` : ''}
            </button>`;
        page.innerHTML = `
            <div class="switches-summary ${off ? 'off' : ''}">${off ? `${off} turned off` : 'Everything is on'}. Every world follows within about 10 seconds.</div>
            ${Object.entries(this.CATEGORIES).map(([key, title]) => {
                const group = list.filter(s => s.category === key);
                return group.length ? `<h3 class="switches-title">${title}</h3><div class="switches-grid">${group.map(card).join('')}</div>` : '';
            }).join('')}
            <h3 class="switches-title">Last changes</h3>
            <div class="switches-history">
                ${(data.changes || []).map(c => `
                    <div class="switches-change">
                        <span class="activity-badge ${c.off ? 'danger' : 'success'}">${c.off ? 'Off' : 'On'}</span>
                        <strong>${esc(c.name)}</strong>
                        <span>${esc(c.reason)}</span>
                        <em>${esc(c.by)}${c.source === 'game' ? ' (in game)' : ''}, ${new Date(c.at).toLocaleString()}</em>
                    </div>`).join('') || '<div class="switches-change">Nothing has been changed yet.</div>'}
            </div>`;
        page.querySelectorAll('.switch-card').forEach(el => {
            el.addEventListener('click', () => this._ask(list.find(s => s.key === el.dataset.key)));
        });
    },

    _close() {
        document.getElementById('switchModal')?.remove();
    },

    _ask(s) {
        this._close();
        const esc = Utils.escapeHtml;
        const turnOff = !s.off;
        const overlay = document.createElement('div');
        overlay.className = 'events-modal-overlay';
        overlay.id = 'switchModal';
        overlay.innerHTML = `
            <div class="events-modal">
                <div class="events-modal-header">
                    <div class="events-modal-title">Turn ${turnOff ? 'off' : 'on'}: ${esc(s.name)}</div>
                    <button class="events-modal-close" data-close aria-label="Close">&times;</button>
                </div>
                <div class="events-modal-body">
                    ${turnOff ? `<p class="switches-note">${esc(this.NOTES[s.key] || this.NOTES[s.category] || '')}</p>` : ''}
                    <div class="evt-form-group">
                        <label class="evt-form-label" for="switchReason">Reason</label>
                        <input class="evt-form-input" id="switchReason" maxlength="200" autocomplete="off">
                    </div>
                    ${turnOff ? `
                        <div class="evt-form-group">
                            <label class="evt-form-label" for="switchTime">For how long</label>
                            <select class="evt-form-input evt-form-select" id="switchTime">
                                ${this.TIMES.map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}
                            </select>
                        </div>
                        <label class="switches-check"><input type="checkbox" id="switchShow"> Show the reason to players</label>` : ''}
                </div>
                <div class="events-modal-footer">
                    <button class="btn btn-secondary" data-close>Cancel</button>
                    <button class="btn ${turnOff ? 'btn-danger' : 'btn-primary'}" id="switchSave">Turn ${turnOff ? 'off' : 'on'}</button>
                </div>
            </div>`;
        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('visible'));
        overlay.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', () => this._close()));
        const reason = document.getElementById('switchReason');
        const save = document.getElementById('switchSave');
        reason.focus();
        reason.addEventListener('keydown', e => { if (e.key === 'Enter') save.click(); });
        save.addEventListener('click', async () => {
            if (!reason.value.trim()) {
                Toast.error('Say why');
                reason.focus();
                return;
            }
            save.disabled = true;
            const time = document.getElementById('switchTime')?.value;
            try {
                const data = await API.post('/switches', {
                    key: s.key,
                    off: turnOff,
                    reason: reason.value.trim(),
                    showReason: document.getElementById('switchShow')?.checked || false,
                    minutes: time ? Number(time) : null
                });
                this._close();
                this._show(data);
                Toast.success(`${s.name}: ${turnOff ? 'off' : 'on'}`);
            } catch (error) {
                save.disabled = false;
                Toast.error(error.message);
                this._load();
            }
        });
    }
};

if (typeof module !== 'undefined' && module.exports) {
    module.exports = Switches;
}
