/* ============================================================
   ELDEROS STAFF PANEL - ELI'S QUESTIONS
   What players asked in the global chat that the wiki has no answer
   to, which answers in his window (::ai) players marked as bad, and
   what his answers cost each day.
   ============================================================ */
const Eli = {
    _questions: [],
    _days: [],
    _total: 0,
    _page: 1,
    _limit: 25,
    _done: false,
    /** Only the answer to the newest request is shown. */
    _request: 0,

    onPageLoad() {
        const page = document.getElementById('page-eli');
        if (!page) return;
        if (!Auth.hasPermission(CONFIG.PERMISSIONS.MANAGE_SWITCHES)) {
            page.innerHTML = '<div class="player-logs-empty">Only Administrators and up can see this page.</div>';
            return;
        }
        this._page = 1;
        this._done = false;
        page.innerHTML = '<div class="player-logs-loading">Loading...</div>';
        this._load();
    },

    onPageLeave() {
        this._request++;
    },

    async _load() {
        const request = ++this._request;
        try {
            const data = await API.get('/eli', { page: this._page, done: this._done });
            if (request !== this._request) return;
            this._show(data);
        } catch (error) {
            if (request !== this._request) return;
            const page = document.getElementById('page-eli');
            if (page) page.innerHTML = `<div class="player-logs-empty">Failed to load: ${Utils.escapeHtml(error.message)}</div>`;
        }
    },

    _show(data) {
        const page = document.getElementById('page-eli');
        if (!page) return;
        if (!data.available) {
            page.innerHTML = '<div class="player-logs-empty">Not set up: database patch 041 is missing.</div>';
            return;
        }
        this._questions = data.questions || [];
        this._days = data.days || [];
        this._total = Number(data.total) || 0;
        const pages = Math.max(1, Math.ceil(this._total / this._limit));
        if (this._page > pages) {
            this._page = pages;
            this._load();
            return;
        }
        page.innerHTML = `
            <div class="switches-summary">${this._done ? 'Questions staff dealt with.' : "Players asked these in the global chat and the wiki had no answer. Write the page, then mark the question as done."}</div>
            <div class="player-logs-filter-actions eli-actions">
                <button class="player-logs-filter-btn" id="eliToggle">${this._done ? 'Show open questions' : 'Show done questions'}</button>
            </div>
            ${this._questionTable()}
            <div class="player-logs-pagination">
                <div class="player-logs-page-info">${this._total.toLocaleString('en-US')} ${this._total === 1 ? 'question' : 'questions'}</div>
                <div class="player-logs-page-controls">
                    <button class="player-logs-page-btn" ${this._page <= 1 ? 'disabled' : ''} data-step="-1">Prev</button>
                    <span class="player-logs-page-label">Page ${this._page} of ${pages}</span>
                    <button class="player-logs-page-btn" ${this._page >= pages ? 'disabled' : ''} data-step="1">Next</button>
                </div>
            </div>
            <h3 class="switches-title">What Eldric cost in the global chat</h3>
            ${this._dayTable()}
            ${this._window(data.window)}`;
        document.getElementById('eliToggle').addEventListener('click', () => {
            this._done = !this._done;
            this._page = 1;
            this._load();
        });
        page.querySelectorAll('.player-logs-page-btn').forEach(btn => btn.addEventListener('click', () => {
            this._page += Number(btn.dataset.step);
            this._load();
        }));
        page.querySelectorAll('[data-mark]').forEach(btn => btn.addEventListener('click', () => this._mark(this._questions[btn.dataset.mark], btn)));
    },

    _questionTable() {
        if (!this._questions.length) return `<div class="player-logs-empty">${this._done ? 'Nothing here yet' : 'No open questions'}</div>`;
        return `
            <table class="data-table player-logs-data-table">
                <thead><tr><th>Question</th><th>Asked</th><th>Last asked</th><th></th></tr></thead>
                <tbody>${this._questions.map((q, i) => `
                    <tr>
                        <td>${Utils.escapeHtml(q.question)}</td>
                        <td>${Number(q.times).toLocaleString('en-US')}x</td>
                        <td class="log-time">${new Date(Number(q.lastAt)).toLocaleString()}</td>
                        <td class="referrals-actions"><button class="referrals-btn approve" data-mark="${i}">${this._done ? 'Open again' : 'Done'}</button></td>
                    </tr>`).join('')}</tbody>
            </table>`;
    },

    _dayTable() {
        if (!this._days.length) return '<div class="player-logs-empty">Nothing yet</div>';
        const count = value => Number(value).toLocaleString('en-US');
        return `
            <table class="data-table player-logs-data-table">
                <thead><tr><th>Day (UTC)</th><th>Cost</th><th>Lines checked</th><th>New answers</th><th>Saved answers used</th></tr></thead>
                <tbody>${this._days.map(d => `
                    <tr>
                        <td>${Utils.escapeHtml(d.day)}</td>
                        <td>$${(Number(d.microDollars) / 1e6).toFixed(2)}</td>
                        <td>${count(d.checks)}</td>
                        <td>${count(d.answers)}</td>
                        <td>${count(d.reused)}</td>
                    </tr>`).join('')}</tbody>
            </table>`;
    },

    /** His window in the game. Missing until database patch 046 is in. */
    _window(data) {
        if (!data) return '';
        const count = value => Number(value).toLocaleString('en-US');
        const bad = data.bad || [];
        const days = data.days || [];
        return `
            <h3 class="switches-title">Answers players marked as bad in the game (::ai)</h3>
            <div class="switches-summary">${count(data.good)} marked good, ${count(data.badTotal)} marked bad. If an answer here is wrong, correct the wiki page behind it.</div>
            ${bad.length ? `
            <table class="data-table player-logs-data-table">
                <thead><tr><th>Question</th><th>Eldric's answer</th><th>When</th></tr></thead>
                <tbody>${bad.map(b => `
                    <tr>
                        <td>${Utils.escapeHtml(b.question)}</td>
                        <td class="eli-answer">${Utils.escapeHtml(b.answer)}</td>
                        <td class="log-time">${new Date(Number(b.at)).toLocaleString()}</td>
                    </tr>`).join('')}</tbody>
            </table>` : '<div class="player-logs-empty">Nothing yet</div>'}
            <h3 class="switches-title">What the window cost</h3>
            ${days.length ? `
            <table class="data-table player-logs-data-table">
                <thead><tr><th>Day (UTC)</th><th>Cost</th><th>Questions</th></tr></thead>
                <tbody>${days.map(d => `
                    <tr>
                        <td>${Utils.escapeHtml(d.day)}</td>
                        <td>$${(Number(d.microDollars) / 1e6).toFixed(2)}</td>
                        <td>${count(d.questions)}</td>
                    </tr>`).join('')}</tbody>
            </table>` : '<div class="player-logs-empty">Nothing yet</div>'}`;
    },

    async _mark(question, button) {
        button.disabled = true;
        try {
            await API.post('/eli', { question: question.question, done: !this._done });
            this._load();
        } catch (error) {
            button.disabled = false;
            Toast.error(error.message);
        }
    }
};
