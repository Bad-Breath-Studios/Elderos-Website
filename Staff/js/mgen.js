/* ============================================================
   ELDEROS STAFF PANEL - MGEN ACCESS
   Which staff may open the map editor, and who signed in to it.
   ============================================================ */
const Mgen = {
    OUTCOMES: {
        OK: ['success', 'Signed in'],
        WRONG: ['danger', 'Wrong password or code'],
        NO_2FA: ['warning', 'No 2FA on the account'],
        NO_ACCESS: ['warning', 'Not switched on']
    },
    /** Only the answer to the newest request is shown. */
    _request: 0,

    onPageLoad() {
        const page = document.getElementById('page-mgen');
        if (!page) return;
        if (!Auth.hasPermission(CONFIG.PERMISSIONS.MANAGE_STAFF)) {
            page.innerHTML = '<div class="player-logs-empty">Only co-owners and up can see this page.</div>';
            return;
        }
        page.innerHTML = '<div class="player-logs-loading">Loading...</div>';
        this._load();
    },

    onPageLeave() {
        this._request++;
    },

    async _load() {
        const request = ++this._request;
        try {
            const data = await API.get('/mgen');
            if (request === this._request) this._show(data);
        } catch (error) {
            const page = document.getElementById('page-mgen');
            if (page && request === this._request) page.innerHTML = `<div class="player-logs-empty">Failed to load: ${Utils.escapeHtml(error.message)}</div>`;
        }
    },

    _show(data) {
        const page = document.getElementById('page-mgen');
        if (!page) return;
        if (!data.available) {
            page.innerHTML = '<div class="player-logs-empty">Not set up: database patch 045 is missing.</div>';
            return;
        }
        const esc = text => Utils.escapeHtml(String(text ?? ''));
        const staff = data.staff || [];
        const signIns = data.signIns || [];
        const card = s => `
            <button class="switch-card mgen-card ${s.on ? '' : 'off'}" data-account="${esc(s.accountId)}" role="switch" aria-checked="${!!s.on}">
                <span class="switch-name">${esc(s.name)}</span>
                <span class="switch-knob" aria-hidden="true"></span>
                <span class="switch-state">${esc(s.role)}: ${s.on ? 'can open MGEN' : 'no access'}</span>
                ${s.changedBy ? `<span class="switch-why"><em>Set by ${esc(s.changedBy)}, ${new Date(Number(s.changedAt)).toLocaleString()}</em></span>` : ''}
            </button>`;
        page.innerHTML = `
            <div class="switches-summary">Staff you switch on can sign in to their copy of MGEN, the map editor. Switching someone off counts from the next time they start it.</div>
            <h3 class="switches-title">Staff</h3>
            <div class="switches-grid">${staff.map(card).join('')}</div>
            <h3 class="switches-title">Last sign-ins</h3>
            ${signIns.length ? `
            <div class="mgen-table"><table class="data-table player-logs-data-table">
                <thead><tr><th>Staff</th><th>Result</th><th>IP address</th><th>When</th></tr></thead>
                <tbody>${signIns.map(s => {
                    const [colour, text] = this.OUTCOMES[s.outcome] || ['neutral', s.outcome];
                    return `
                    <tr>
                        <td>${esc(s.name)}</td>
                        <td><span class="activity-badge ${colour}">${esc(text)}</span></td>
                        <td>${esc(s.ip)}</td>
                        <td class="log-time">${new Date(Number(s.at)).toLocaleString()}</td>
                    </tr>`;
                }).join('')}</tbody>
            </table></div>` : '<div class="player-logs-empty">Nobody has signed in yet</div>'}`;
        page.querySelectorAll('.mgen-card').forEach(el => el.addEventListener('click', () => {
            this._set(staff.find(s => String(s.accountId) === el.dataset.account), el);
        }));
    },

    async _set(member, button) {
        button.disabled = true;
        const request = ++this._request;
        try {
            const data = await API.post('/mgen', { accountId: member.accountId, on: !member.on });
            Toast.success(`${member.name} ${member.on ? 'can no longer open MGEN' : 'can open MGEN now'}`);
            if (request === this._request) this._show(data);
        } catch (error) {
            button.disabled = false;
            Toast.error(error.message);
        }
    }
};

if (typeof module !== 'undefined' && module.exports) {
    module.exports = Mgen;
}
