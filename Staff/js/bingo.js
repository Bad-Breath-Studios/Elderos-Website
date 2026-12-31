/* ============================================================
   ELDEROS STAFF PANEL - SERVER BINGO (a tab of the Events page)
   Admins make a board; the game worlds start, count, pay and
   end it. A change here reaches the game within ten seconds.
   ============================================================ */
const Bingo = {
    LEVELS: { easy: 'Easy', medium: 'Medium', hard: 'Hard' },
    LENGTHS: [[60, '1 hour'], [180, '3 hours'], [720, '12 hours'], [1440, '1 day'], [2880, '2 days'], [4320, '3 days'], [10080, '1 week'], [20160, '2 weeks'], [43200, '30 days']],
    STATUS: {
        LIVE: ['Running', 'active'], PAUSED: ['Paused', 'scheduled'], STOPPING: ['Paying out', 'active'], SCHEDULED: ['Planned', 'scheduled'],
        ENDED: ['Ended', 'ended'], CANCELLED: ['Cancelled', 'cancelled'], MISSED: ['Never started', 'cancelled']
    },
    /** How often each part of the list comes up in "Fill it for me". */
    MIX: ['Bosses', 'Gathering', 'Monsters', 'Making', 'Activities', 'Drops', 'Gathering', 'Bosses', 'Monsters', 'Making'],
    /** Of the players seen this week, the part that is expected to do its share of a tile everyone fills. */
    JOINING: 0.25,
    MOST_TASKS: 60,

    _data: null,
    _tasks: new Map(),
    /** The board being made, or null while the list shows. */
    _draft: null,
    /** Which tile the task list is open for: { slot } of the draft, or { board, slot } to swap one in the game. */
    _pick: null,
    _search: '',
    _category: '',
    _timer: null,
    /** Only the answer to the newest request is shown. */
    _request: 0,

    _root() { return document.getElementById('evtBingoContent'); },
    _esc(text) { return Utils.escapeHtml(String(text ?? '')); },
    _count(n) { return Number(n).toLocaleString('en-US'); },
    _manages() { return Auth.hasPermission(CONFIG.PERMISSIONS.CREATE_EVENT); },

    show() {
        this.hide();
        this._render();
        this._load();
        // Not under someone's hands: a form or an open task list stays as it is.
        this._timer = setInterval(() => { if (!this._draft && !this._pick) this._load(); }, 15000);
    },

    hide() {
        this._request++;
        if (this._timer) clearInterval(this._timer);
        this._timer = null;
    },

    async _load() {
        const request = ++this._request;
        try {
            const data = await API.bingo.get();
            if (request === this._request) this._take(data);
        } catch (error) {
            if (request === this._request && !this._data && this._root()) this._root().innerHTML = `<div class="player-logs-empty">Failed to load: ${this._esc(error.message)}</div>`;
        }
    },

    _take(data) {
        this._data = data;
        this._tasks = new Map((data.tasks || []).map(t => [t.task, t]));
        if (!this._draft && !this._pick) this._render();
    },

    /** Sends a change. The answer is the new list. */
    async _change(change, done) {
        const request = ++this._request;
        try {
            const data = await API.bingo.change(change);
            Toast.success(done);
            if (request === this._request) this._take(data);
            return true;
        } catch (error) {
            Toast.error(error.message || 'Could not save');
            return false;
        }
    },

    _render() {
        const root = this._root();
        if (!root) return;
        if (!this._data) { root.innerHTML = '<div class="player-logs-loading">Loading...</div>'; return; }
        if (!this._data.available) { root.innerHTML = '<div class="player-logs-empty">Not set up: database patch 049 is missing.</div>'; return; }
        root.innerHTML = this._draft ? this._maker() : this._list();
        this._icons(root);
        this._bind(root);
    },

    _icons(root) {
        const ready = typeof ItemData !== 'undefined' && ItemData.isLoaded();
        root.querySelectorAll('.bingo-icon[data-item]').forEach(slot => {
            if (ready) slot.replaceChildren(ItemData.createIcon(Number(slot.dataset.item), { size: slot.closest('.bingo-tile') ? 'md' : 'sm' }));
        });
    },

    _icon(id) { return `<span class="bingo-icon" data-item="${Number(id)}"></span>`; },

    // ── The list ──
    _list() {
        const boards = this._data.boards || [];
        const running = boards.find(b => ['LIVE', 'PAUSED', 'STOPPING'].includes(b.status));
        const others = boards.filter(b => b !== running);
        const saved = this._data.saved || [];
        return `
            ${this._manages() ? `
                <div class="bingo-bar">
                    <button class="btn btn-primary" data-do="new">+ New bingo</button>
                    ${saved.length ? `<span class="bingo-hint">Saved boards:</span>${saved.map(s => `
                        <span class="bingo-saved"><button data-do="use" data-id="${s.id}" title="Made by ${this._esc(s.createdBy)}">${this._esc(s.name)}</button><button data-do="forget" data-id="${s.id}" title="Delete" aria-label="Delete ${this._esc(s.name)}">&times;</button></span>`).join('')}` : ''}
                </div>` : ''}
            ${running ? this._running(running) : '<div class="player-logs-empty">No bingo is running.</div>'}
            ${others.length ? this._table(others) : ''}`;
    },

    _status(b) {
        const [label, css] = this.STATUS[b.status] || [b.status, 'ended'];
        return `<span class="evt-status ${css}"><span class="evt-status-dot ${css}"></span>${label}</span>`;
    },

    _kind(b) { return `${b.kind === 'SOLO' ? 'Solo' : 'Together'} ${b.size}x${b.size}`; },

    _items(items) { return (items || []).map(i => `${this._count(i.amount)} x ${this._esc(i.name)}`).join(', '); },

    _reward(points, items) {
        const parts = [];
        if (points) parts.push(`${this._count(points)} points`);
        if (items && items.length) parts.push(this._items(items));
        return parts.join(' + ') || 'nothing';
    },

    _when(ms) {
        return new Date(Number(ms)).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    },

    _length(ms) {
        const minutes = Math.max(1, Math.ceil(ms / 60000));
        const [d, h, m] = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24, minutes % 60];
        return [d && `${d}d`, h && `${h}h`, !d && m && `${m}m`].filter(Boolean).join(' ') || '1m';
    },

    _running(b) {
        const together = b.kind === 'TOGETHER';
        const swaps = this._manages() && b.status !== 'STOPPING';
        const picking = this._pick && this._pick.board === b.id ? this._pick.slot : -1;
        const fact = (label, value) => `<div class="bingo-fact"><span>${label}</span><b>${value}</b></div>`;
        const button = (act, label, tone = '') => `<button class="evt-action-btn ${tone}" data-do="${act}" data-id="${b.id}">${label}</button>`;
        const left = b.status === 'LIVE' ? this._length(b.endsAt - this._data.now) + ' left' : (this.STATUS[b.status] || [''])[0];
        return `
            <div class="bingo-running">
                <div class="bingo-head"><h3>${this._esc(b.name)}</h3>${this._status(b)}</div>
                <div class="bingo-split">
                    <div>
                        <div class="bingo-board size-${Number(b.size)}">
                            ${b.tiles.map(t => {
                                const share = together ? Math.min(100, Math.floor(100 * t.filled / t.amount)) : 0;
                                return `<button class="bingo-tile ${share >= 100 ? 'done' : ''} ${picking === t.slot ? 'picked' : ''}" ${swaps && share < 100 ? `data-do="swap" data-id="${b.id}" data-slot="${t.slot}" title="Put something else here"` : 'disabled'}>
                                    ${this._icon(t.icon)}<span class="bingo-label">${this._esc(t.label)}</span>
                                    <span class="bingo-amount">${together ? `${this._count(Math.min(t.filled, t.amount))} / ` : ''}${this._count(t.amount)}</span>
                                    ${together ? `<span class="bingo-progress"><i style="width:${share}%"></i></span>` : ''}</button>`;
                            }).join('')}
                        </div>
                        ${swaps && picking < 0 ? '<div class="bingo-hint">Click a tile to put something else on it. It then starts from zero.</div>' : ''}
                        ${picking >= 0 ? this._picker() : ''}
                    </div>
                    <div>
                        ${fact('Type', this._kind(b))}
                        ${fact('Time', left)}
                        ${fact('Ends', this._when(b.endsAt))}
                        ${fact('Players', this._count(b.players))}
                        ${together ? fact('Lines', `${b.lines} of ${b.size * 2 + 2}`) : fact('Paid so far', `${this._count(b.points)} points to ${this._count(b.paid)}`)}
                        ${fact('Each line', this._reward(b.linePoints, b.lineItems))}
                        ${fact('Full board', this._reward(b.fullPoints, b.fullItems))}
                        ${b.topPoints.length ? fact(together ? 'Top helpers' : 'First to finish', b.topPoints.map(n => this._count(n)).join(', ')) : ''}
                        ${fact('Made by', this._esc(b.createdBy))}
                        ${(b.helpers || []).length ? `<div class="bingo-helpers"><h4>${together ? 'Did the most' : 'Furthest'}</h4><ol>${b.helpers.map(h => `<li><span>${this._esc(h.name)}</span><b>${(h.score / 10000).toFixed(1)} tiles</b></li>`).join('')}</ol></div>` : ''}
                        ${swaps ? `<div class="evt-actions bingo-actions">
                            ${b.status === 'PAUSED' ? button('resume', 'Go on', 'start') : button('pause', 'Pause')}
                            ${button('stop', 'End and pay', 'stop')}
                            ${button('cancel', 'Cancel without paying', 'stop')}
                        </div>` : ''}
                    </div>
                </div>
            </div>`;
    },

    _table(boards) {
        return `
            <div class="player-logs-table-wrapper bingo-table">
                <table class="data-table player-logs-data-table">
                    <thead><tr><th>Bingo</th><th>Status</th><th>Starts</th><th>Length</th><th>Players</th><th>Points paid</th><th></th></tr></thead>
                    <tbody>${boards.map(b => `
                        <tr>
                            <td><div>${this._esc(b.name)}</div><div class="log-muted">${this._kind(b)}, by ${this._esc(b.createdBy)}</div></td>
                            <td>${this._status(b)}</td>
                            <td>${this._when(b.startsAt)}</td>
                            <td>${this._length((b.endedAt && b.status !== 'SCHEDULED' ? Math.max(b.endedAt, b.startsAt) : b.endsAt) - b.startsAt)}</td>
                            <td>${this._count(b.players)}</td>
                            <td>${b.points ? `${this._count(b.points)} <span class="log-muted">to ${this._count(b.paid)}</span>` : '<span class="log-muted">-</span>'}</td>
                            <td><div class="evt-actions">${this._manages() ? `
                                <button class="evt-action-btn" data-do="copy" data-id="${b.id}">Use again</button>
                                ${b.status === 'SCHEDULED' ? `<button class="evt-action-btn stop" data-do="cancel" data-id="${b.id}">Cancel</button>` : ''}` : ''}</div></td>
                        </tr>`).join('')}
                    </tbody>
                </table>
            </div>`;
    },

    // ── Making a board ──
    _fresh() {
        return {
            name: 'Server Bingo', kind: 'TOGETHER', size: 5, level: 'medium', tiles: Array(25).fill(null),
            startNow: false, startsAt: this._localTime(Date.now() + 3600000), minutes: 4320,
            linePoints: 10, fullPoints: 50, topPoints: '30, 20, 10', lineItems: [], fullItems: []
        };
    },

    /** For a datetime-local field, in the time of this computer. */
    _localTime(ms) {
        const d = new Date(ms);
        return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    },

    /** What is kept of a board to use it again: everything but its start. */
    _kept(d) {
        const { name, kind, size, level, tiles, minutes, linePoints, fullPoints, topPoints, lineItems, fullItems } = d;
        return { name, kind, size, level, tiles, minutes, linePoints, fullPoints, topPoints, lineItems, fullItems };
    },

    /** Opens the maker with a kept board. Tiles that are gone from the game are left empty. */
    _open(kept) {
        const d = { ...this._fresh(), ...kept };
        d.tiles = Array.from({ length: d.size * d.size }, (_, i) => {
            const tile = d.tiles[i];
            return tile && this._tasks.has(tile.task) ? { task: tile.task, amount: Number(tile.amount) || 1 } : null;
        });
        this._draft = d;
        this._pick = null;
        this._render();
    },

    /** A tile's amount: for one player, or for everybody who is likely to join in. */
    _suggest(task, kind, level) {
        const one = task[level];
        if (kind === 'SOLO') return one;
        // A rare drop is luck: far fewer of them.
        const all = one * (this._data.active || 0) * this.JOINING * (task.category === 'Drops' ? 0.1 : 1);
        if (all <= one) return one;
        const step = all >= 1000 ? 100 : all >= 100 ? 10 : 1;
        return Math.max(one, Math.round(all / step) * step);
    },

    _fill(level) {
        const d = this._draft;
        d.level = level;
        const parts = new Map();
        for (const task of this._shuffled([...this._tasks.values()])) parts.set(task.category, [...(parts.get(task.category) || []), task]);
        const chosen = [];
        for (let i = 0; chosen.length < d.tiles.length && [...parts.values()].some(list => list.length); i++) {
            const task = parts.get(this.MIX[i % this.MIX.length])?.pop() || (i >= 200 ? [...parts.values()].find(list => list.length).pop() : null);
            if (task) chosen.push(task);
        }
        d.tiles = this._shuffled(chosen).map(task => ({ task: task.task, amount: this._suggest(task, d.kind, level) }));
        while (d.tiles.length < d.size * d.size) d.tiles.push(null);
        this._pick = null;
    },

    _shuffled(list) {
        const out = [...list];
        for (let i = out.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [out[i], out[j]] = [out[j], out[i]];
        }
        return out;
    },

    _maker() {
        const d = this._draft;
        const chips = (key, options, now) => options.map(([value, label]) => `<button type="button" class="bingo-chip ${String(now) === String(value) ? 'on' : ''}" data-set="${key}" data-value="${value}">${label}</button>`).join('');
        const lengths = this.LENGTHS.some(([m]) => m === d.minutes) ? this.LENGTHS : [[d.minutes, this._length(d.minutes * 60000)], ...this.LENGTHS];
        const field = (label, inner, hint = '') => `<div class="evt-form-group"><label class="evt-form-label">${label}</label>${inner}${hint ? `<div class="bingo-hint">${hint}</div>` : ''}</div>`;
        return `
            <div class="bingo-split bingo-maker">
                <div>
                    <div class="bingo-bar">
                        <span class="bingo-hint">Fill it for me:</span>
                        ${Object.entries(this.LEVELS).map(([level, label]) => `<button type="button" class="evt-action-btn" data-do="fill" data-level="${level}">${label}</button>`).join('')}
                        <button type="button" class="evt-action-btn" data-do="clear">Clear</button>
                    </div>
                    <div class="bingo-board size-${d.size}">
                        ${d.tiles.map((tile, i) => {
                            const task = tile && this._tasks.get(tile.task);
                            return `<button type="button" class="bingo-tile ${task ? '' : 'empty'} ${this._pick?.slot === i ? 'picked' : ''}" data-do="tile" data-slot="${i}">
                                ${task ? `${this._icon(task.icon)}<span class="bingo-label">${this._esc(task.label)}</span><span class="bingo-amount">${this._count(tile.amount)}</span>` : '<span class="bingo-label">Choose</span>'}</button>`;
                        }).join('')}
                    </div>
                    ${this._pick ? this._picker() : '<div class="bingo-hint">Click a tile to choose what it asks for.</div>'}
                </div>
                <div>
                    ${field('Name', `<input class="evt-form-input" data-field="name" maxlength="40" value="${this._esc(d.name)}">`)}
                    ${field('Type', `<div class="bingo-chips">${chips('kind', [['TOGETHER', 'Together'], ['SOLO', 'Solo']], d.kind)}</div>`,
                        d.kind === 'SOLO' ? 'Everyone has their own board. Each line pays at once.' : 'The whole server fills one board. It pays when it is full or over, to everyone who helped.')}
                    ${field('Size', `<div class="bingo-chips">${chips('size', [[3, '3x3'], [4, '4x4'], [5, '5x5']], d.size)}</div>`)}
                    ${field('Start', `<div class="bingo-chips">${chips('startNow', [['true', 'Now'], ['false', 'Later']], d.startNow)}
                        ${d.startNow ? '' : `<input type="datetime-local" class="evt-form-input" data-field="startsAt" value="${this._esc(d.startsAt)}">`}</div>`, d.startNow ? '' : 'In your own time zone.')}
                    ${field('Length', `<select class="evt-form-input evt-form-select" data-field="minutes">${lengths.map(([m, label]) => `<option value="${m}" ${m === d.minutes ? 'selected' : ''}>${label}</option>`).join('')}</select>`)}
                    ${this._rewardField('Each line', 'line')}
                    ${this._rewardField('Full board', 'full')}
                    ${field(d.kind === 'SOLO' ? 'Extra for the first to finish' : 'Extra for the top helpers', `<input class="evt-form-input" data-field="topPoints" value="${this._esc(d.topPoints)}" placeholder="30, 20, 10">`, 'Points for place 1, 2, 3 and so on. Leave it empty for none.')}
                    <div class="bingo-total" id="bingoTotal">${this._total()}</div>
                    <div class="bingo-bar">
                        <button type="button" class="btn btn-primary" data-do="create">${d.startNow ? 'Start it now' : 'Schedule'}</button>
                        <button type="button" class="btn btn-secondary" data-do="save">Save this board</button>
                        <button type="button" class="btn btn-secondary" data-do="back">Back</button>
                    </div>
                </div>
            </div>`;
    },

    _rewardField(label, key) {
        const d = this._draft;
        const items = d[`${key}Items`];
        return `
            <div class="evt-form-group">
                <label class="evt-form-label">${label}</label>
                <div class="bingo-chips">
                    <input type="number" min="0" max="100000" class="evt-form-input bingo-points" data-field="${key}Points" value="${Number(d[`${key}Points`]) || 0}"><span class="bingo-hint">points</span>
                    ${items.length < 2 ? `<input class="evt-form-input bingo-find" data-find="${key}" placeholder="Add an item..." autocomplete="off">` : ''}
                </div>
                <div class="bingo-found" data-found="${key}"></div>
                ${items.map((item, i) => `<div class="bingo-item">${this._icon(item.id)}<span>${this._esc(item.name)}</span><input type="number" min="1" class="evt-form-input" data-item-amount="${key}" data-index="${i}" value="${Number(item.amount)}"><button type="button" class="evt-action-btn" data-do="drop-item" data-key="${key}" data-index="${i}">Remove</button></div>`).join('')}
            </div>`;
    },

    _top() { return String(this._draft.topPoints).split(/[\s,]+/).filter(Boolean).map(Number); },

    /** What one player and everyone together can win. */
    _worth() {
        const d = this._draft;
        const lines = d.size * 2 + 2;
        const each = lines * (Number(d.linePoints) || 0) + (Number(d.fullPoints) || 0);
        const top = this._top().filter(n => n > 0);
        return { lines, each, best: each + (top[0] || 0), extra: top.reduce((a, b) => a + b, 0) };
    },

    _total() {
        const d = this._draft;
        const w = this._worth();
        const active = this._data.active || 0;
        const items = [d.lineItems.length ? `${this._items(d.lineItems.map(i => ({ ...i, amount: i.amount * w.lines })))}` : '', this._items(d.fullItems)].filter(Boolean).join(', ');
        return `
            <div class="bingo-fact"><span>A full board pays a player</span><b>${this._count(w.each)} points</b></div>
            ${items ? `<div class="bingo-fact"><span>and these items</span><b>${items}</b></div>` : ''}
            <div class="bingo-fact"><span>Most one player can win</span><b class="${w.best > this._data.sureAbove ? 'bingo-warn' : ''}">${this._count(w.best)} points</b></div>
            <div class="bingo-fact"><span>If all ${this._count(active)} active players win it</span><b>${this._count(w.each * active + w.extra)} points</b></div>`;
    },

    // ── What a tile asks for ──
    _picker() {
        const draft = !this._pick.board;
        const tile = draft ? this._draft.tiles[this._pick.slot] : this._pick.tile;
        const categories = [...new Set([...this._tasks.values()].map(t => t.category))];
        return `
            <div class="bingo-picker">
                <div class="bingo-bar">
                    <input class="evt-form-input" id="bingoSearch" placeholder="Search: a boss, an item, a skill..." value="${this._esc(this._search)}" autocomplete="off">
                    ${tile ? `<label class="bingo-hint">Amount <input type="number" min="1" class="evt-form-input bingo-points" id="bingoAmount" value="${Number(tile.amount)}"></label>` : ''}
                    ${!draft && tile ? '<button type="button" class="evt-action-btn start" data-do="swap-now">Swap it</button>' : ''}
                    <button type="button" class="evt-action-btn" data-do="close-picker">Close</button>
                </div>
                <div class="bingo-chips">${['', ...categories].map(c => `<button type="button" class="bingo-chip ${this._category === c ? 'on' : ''}" data-do="category" data-category="${this._esc(c)}">${c ? this._esc(c) : 'All'}</button>`).join('')}</div>
                <div class="bingo-tasks" id="bingoTasks">${this._taskRows()}</div>
            </div>`;
    },

    /** Tasks that are on the board already. */
    _used() {
        const tiles = this._pick?.board ? this._data.boards.find(b => b.id === this._pick.board)?.tiles : this._draft?.tiles;
        return new Set((tiles || []).filter(Boolean).map(t => t.task));
    },

    _taskRows() {
        const words = this._search.toLowerCase().split(/\s+/).filter(Boolean);
        const used = this._used();
        const found = [...this._tasks.values()].filter(t => (!this._category || t.category === this._category) && words.every(w => `${t.label} ${t.category}`.toLowerCase().includes(w)));
        const mine = this._pick?.board ? this._pick.tile?.task : this._draft?.tiles[this._pick?.slot]?.task;
        const rows = found.slice(0, this.MOST_TASKS).map(t => `
            <button type="button" class="bingo-task ${t.task === mine ? 'on' : ''}" data-do="task" data-task="${this._esc(t.task)}" ${used.has(t.task) && t.task !== mine ? 'disabled title="On the board already"' : ''}>
                ${this._icon(t.icon)}<span>${this._esc(t.label)}</span><small>${this._count(t.easy)} / ${this._count(t.medium)} / ${this._count(t.hard)}</small></button>`).join('');
        return (rows || '<div class="player-logs-empty">Nothing found.</div>') + (found.length > this.MOST_TASKS ? `<div class="bingo-hint">${found.length - this.MOST_TASKS} more: search to find them.</div>` : '');
    },

    _kindOfPick() { return this._pick.board ? this._data.boards.find(b => b.id === this._pick.board)?.kind : this._draft.kind; },

    // ── Input ──
    _bind(root) {
        root.onclick = event => {
            const button = event.target.closest('[data-do],[data-set],[data-add]');
            if (!button || button.disabled) return;
            if (button.dataset.set) this._set(button.dataset.set, button.dataset.value);
            else if (button.dataset.add) this._addItem(button.dataset.add, Number(button.dataset.id), button.dataset.name);
            else this._do(button.dataset.do, button.dataset, button);
        };
        root.oninput = event => this._input(event.target);
    },

    _set(key, value) {
        const d = this._draft;
        if (key === 'startNow') d.startNow = value === 'true';
        if (key === 'kind' && d.kind !== value) {
            // Amounts nobody touched follow the type.
            for (const tile of d.tiles) {
                const task = tile && this._tasks.get(tile.task);
                if (task && tile.amount === this._suggest(task, d.kind, d.level)) tile.amount = this._suggest(task, value, d.level);
            }
            d.kind = value;
        }
        if (key === 'size') {
            d.size = Number(value);
            d.tiles = Array.from({ length: d.size * d.size }, (_, i) => d.tiles[i] || null);
            this._pick = null;
        }
        this._render();
    },

    _input(field) {
        const d = this._draft;
        if (field.id === 'bingoSearch') {
            this._search = field.value;
            const list = document.getElementById('bingoTasks');
            list.innerHTML = this._taskRows();
            this._icons(list);
        } else if (field.id === 'bingoAmount') {
            const amount = Math.max(1, Math.floor(Number(field.value) || 1));
            if (this._pick.board) this._pick.tile.amount = amount;
            else {
                d.tiles[this._pick.slot].amount = amount;
                this._root().querySelector('.bingo-tile.picked .bingo-amount').textContent = this._count(amount);
            }
        } else if (field.dataset.find) {
            this._find(field.dataset.find, field.value.trim());
        } else if (field.dataset.itemAmount) {
            d[`${field.dataset.itemAmount}Items`][field.dataset.index].amount = Math.max(1, Math.floor(Number(field.value) || 1));
            document.getElementById('bingoTotal').innerHTML = this._total();
        } else if (field.dataset.field) {
            const key = field.dataset.field;
            d[key] = ['minutes', 'linePoints', 'fullPoints'].includes(key) ? Math.max(0, Math.floor(Number(field.value) || 0)) : field.value;
            document.getElementById('bingoTotal').innerHTML = this._total();
        }
    },

    _findTimer: null,
    _find(key, text) {
        clearTimeout(this._findTimer);
        const box = () => this._root()?.querySelector(`[data-found="${key}"]`);
        if (text.length < 2) { if (box()) box().innerHTML = ''; return; }
        this._findTimer = setTimeout(async () => {
            try {
                const { suggestions } = await API.search.itemSuggest(text, 12, true);
                const field = this._root()?.querySelector(`[data-find="${key}"]`);
                if (!box() || field?.value.trim() !== text) return;
                box().innerHTML = suggestions.map(i => `<button type="button" class="bingo-task" data-add="${key}" data-id="${Number(i.id)}" data-name="${this._esc(i.name)}">${this._icon(i.id)}<span>${this._esc(i.name)}</span><small>${Number(i.id)}</small></button>`).join('') || '<div class="bingo-hint">No such item.</div>';
                this._icons(box());
            } catch (error) { Toast.error(error.message || 'Could not search'); }
        }, 250);
    },

    _addItem(key, id, name) {
        const items = this._draft[`${key}Items`];
        if (items.some(i => i.id === id)) { Toast.error('That item is there already. Raise its amount.'); return; }
        items.push({ id, name, amount: 1 });
        this._render();
    },

    async _do(act, data, button) {
        const d = this._draft;
        const id = Number(data.id);
        const board = (this._data.boards || []).find(b => b.id === id);
        switch (act) {
            case 'new': this._open(this._fresh()); return;
            case 'copy': this._open(this._copyable(board)); return;
            case 'use': this._open(this._data.saved.find(s => s.id === id).board); return;
            case 'back': this._draft = null; this._pick = null; this._render(); this._load(); return;
            case 'fill': this._fill(data.level); this._render(); return;
            case 'clear': d.tiles = d.tiles.map(() => null); this._pick = null; this._render(); return;
            case 'tile': this._pick = { slot: Number(data.slot) }; break;
            case 'swap': this._pick = { board: id, slot: Number(data.slot), tile: null }; break;
            case 'close-picker': this._pick = null; this._render(); return;
            case 'category': this._category = data.category; break;
            case 'task': {
                const task = this._tasks.get(data.task);
                const level = d ? d.level : 'medium';
                const tile = { task: task.task, amount: this._suggest(task, this._kindOfPick(), level) };
                if (this._pick.board) this._pick.tile = tile;
                else d.tiles[this._pick.slot] = tile;
                break;
            }
            case 'drop-item': d[`${data.key}Items`].splice(Number(data.index), 1); this._render(); return;
            default: button.disabled = true; await this._send(act, id, board); button.disabled = false; return;
        }
        // The task list stays where it was scrolled to.
        const scrolled = document.getElementById('bingoTasks')?.scrollTop || 0;
        this._render();
        const list = document.getElementById('bingoTasks');
        if (list && act === 'task') list.scrollTop = scrolled;
        if (act === 'tile' || act === 'swap') document.getElementById('bingoSearch')?.focus({ preventScroll: true });
    },

    _copyable(b) {
        return {
            name: b.name, kind: b.kind, size: b.size, tiles: b.tiles.map(t => ({ task: t.task, amount: t.amount })), minutes: Math.max(10, Math.round((b.endsAt - b.startsAt) / 60000)),
            linePoints: b.linePoints, fullPoints: b.fullPoints, topPoints: b.topPoints.join(', '), lineItems: b.lineItems.map(i => ({ ...i })), fullItems: b.fullItems.map(i => ({ ...i }))
        };
    },

    /** What asks first or goes to the Hub. */
    async _send(act, id, board) {
        const ask = (text, title, confirmText, danger = false) => ConfirmDialog.ask(text, { title, confirmText, danger });
        if (act === 'create') return this._create(ask);
        if (act === 'save') {
            if (await this._change({ action: 'save', name: this._draft.name, board: this._kept(this._draft) }, `Saved as "${this._draft.name.trim()}"`)) this._render();
            return;
        }
        if (act === 'forget') {
            const saved = this._data.saved.find(s => s.id === id);
            if (await ask(`Delete the saved board "${saved.name}"?`, 'Delete saved board', 'Delete', true)) await this._change({ action: act, id }, 'Deleted');
        }
        if (act === 'pause') await this._change({ action: act, id }, 'Paused. Nothing counts until it goes on.');
        if (act === 'resume') await this._change({ action: act, id }, 'It goes on, with the lost time added.');
        if (act === 'stop' && await ask(board.kind === 'SOLO' ? `End "${board.name}" now? What players finished is paid already.` : `End "${board.name}" now? Everyone who helped is paid for the finished lines (${board.lines}).`, 'End this bingo', 'End and pay', true)) {
            await this._change({ action: act, id }, 'It ends in a few seconds');
        }
        if (act === 'cancel' && await ask(board.status === 'SCHEDULED' ? `Cancel "${board.name}"? It will not start.` : `Cancel "${board.name}"? Nobody is paid for it${board.kind === 'SOLO' ? ' any more, but what players won already stays theirs' : ''}.`, 'Cancel this bingo', 'Cancel it', true)) {
            await this._change({ action: act, id }, 'Cancelled');
        }
        if (act === 'swap-now') {
            const { board: on, slot, tile } = this._pick;
            const label = this._tasks.get(tile.task).label;
            if (!await ask(`Put "${label}" (${this._count(tile.amount)}) on this tile? What players did for the old one no longer counts.`, 'Swap a tile', 'Swap it', true)) return;
            const pick = this._pick;
            this._pick = null;
            if (!await this._change({ action: 'swap', id: on, slot, task: tile.task, amount: tile.amount, level: 'medium' }, 'Swapped')) { this._pick = pick; this._render(); }
        }
    },

    async _create(ask) {
        const d = this._draft;
        if (d.tiles.some(t => !t)) { Toast.error('Fill every tile first.'); return; }
        const top = this._top();
        if (top.some(n => !Number.isInteger(n) || n <= 0)) { Toast.error('The extra points are numbers with commas between them.'); return; }
        const startsAt = new Date(d.startsAt).getTime();
        if (!d.startNow && !(startsAt > Date.now())) { Toast.error('The start must be in the future.'); return; }
        const w = this._worth();
        const sure = w.best > this._data.sureAbove;
        const start = d.startNow ? 'It starts now' : `It starts ${this._when(startsAt)}`;
        if (!await ask(`${start} and runs for ${this._length(d.minutes * 60000)}. One player can win up to ${this._count(w.best)} points${d.lineItems.length || d.fullItems.length ? ' and the items you chose' : ''}.${sure ? ' That is more than usual: are you sure?' : ''}`,
            d.startNow ? 'Start this bingo' : 'Schedule this bingo', d.startNow ? 'Start it' : 'Schedule it', sure)) return;
        const change = {
            action: 'create', name: d.name, kind: d.kind, size: d.size, level: d.level, tiles: d.tiles, startNow: d.startNow, startsAt: d.startNow ? 0 : startsAt, minutes: d.minutes,
            linePoints: d.linePoints, fullPoints: d.fullPoints, topPoints: top, sure,
            lineItems: d.lineItems.map(({ id, amount }) => ({ id, amount })), fullItems: d.fullItems.map(({ id, amount }) => ({ id, amount }))
        };
        this._draft = null;
        this._pick = null;
        if (!await this._change(change, d.startNow ? 'It starts within ten seconds' : 'Scheduled')) { this._draft = d; this._render(); }
    }
};
