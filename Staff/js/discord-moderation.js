/* ============================================================
   ELDEROS STAFF PANEL - DISCORD MODERATION
   Staff commands, automatic protection, blocked words and saved
   answers of the bot. Shown on the Tickets page.
   ============================================================ */
const DiscordModeration = {
    PARTS: {
        commands: ['Staff commands', '/warn, /timeout, /kick, /ban, /lookup and the others. Staff need a linked Discord.'],
        automod: ['Automatic protection', 'Removes invites, scam links, spam, mass mentions and blocked words. It never bans.'],
        modlog: ['Staff log', 'Punishments and deleted or edited messages, in the staff channel.']
    },

    _answers: [],

    async mount(box) {
        if (!box) return;
        try {
            this._show(box, await API.get('/discord/moderation'));
        } catch (error) {
            box.textContent = `Discord moderation: failed to load (${error.message})`;
        }
    },

    _show(box, data) {
        if (!data.available) {
            box.textContent = 'Discord moderation: not set up, database patch 051 is missing.';
            return;
        }
        const may = Auth.hasPermission(CONFIG.PERMISSIONS.MANAGE_SWITCHES);
        const words = data.words || [];
        this._answers = (data.answers || []).map(answer => ({ name: answer.name, text: answer.text }));
        box.innerHTML = `
            <div class="tickets-settings">
                <strong>Discord moderation</strong>
                ${Object.entries(this.PARTS).map(([key, [title, text]]) =>
                    `<label title="${Utils.escapeHtml(text)}"><input type="checkbox" data-part="${key}" ${data[key] === true ? 'checked' : ''} ${may ? '' : 'disabled'}> ${Utils.escapeHtml(title)}</label>`).join('')}
                ${data.setUp ? '' : '<span>The log channel is not filled in yet (Hub Config: discord.moderation.log_channel).</span>'}
                ${may ? `
                    <button class="player-logs-filter-btn" id="modWordsEdit">Blocked words (${words.length})</button>
                    <button class="player-logs-filter-btn" id="modAnswersEdit">Saved answers (${this._answers.length})</button>` : ''}
            </div>
            ${may ? `
            <div class="welcome-form" id="modWords" hidden>
                <label>One word or phrase per line <textarea id="modWordsText" rows="8"></textarea></label>
                <p class="switches-note">Only whole words count, in capitals or not.</p>
                <button class="player-logs-filter-btn" id="modWordsSave">Save</button>
            </div>
            <div class="welcome-form" id="modAnswers" hidden>
                <div id="modAnswersList"></div>
                <p class="switches-note">Staff post one with /answer and its name, like how-to-join.</p>
                <button class="player-logs-filter-btn" id="modAnswersAdd">Add an answer</button>
                <button class="player-logs-filter-btn" id="modAnswersSave">Save</button>
            </div>` : ''}`;
        box.querySelectorAll('[data-part]').forEach(input => input.addEventListener('change', () =>
            this._send(box, input, { part: input.dataset.part, on: input.checked }, `${this.PARTS[input.dataset.part][0]}: ${input.checked ? 'on' : 'off'}`)));
        if (!may) return;

        const wordsForm = box.querySelector('#modWords');
        const answersForm = box.querySelector('#modAnswers');
        box.querySelector('#modWordsText').value = words.join('\n');
        box.querySelector('#modWordsEdit').addEventListener('click', () => { wordsForm.hidden = !wordsForm.hidden; });
        box.querySelector('#modAnswersEdit').addEventListener('click', () => { answersForm.hidden = !answersForm.hidden; });
        const saveWords = box.querySelector('#modWordsSave');
        saveWords.addEventListener('click', () => this._send(box, saveWords, { words: box.querySelector('#modWordsText').value.split('\n') }, 'Blocked words saved'));
        this._list(box);
        box.querySelector('#modAnswersAdd').addEventListener('click', () => {
            this._keep(box);
            this._answers.push({ name: '', text: '' });
            this._list(box);
        });
        const saveAnswers = box.querySelector('#modAnswersSave');
        saveAnswers.addEventListener('click', () => {
            this._keep(box);
            const answers = this._answers.filter(answer => answer.name.trim() || answer.text.trim());
            this._send(box, saveAnswers, { answers }, 'Saved answers saved');
        });
    },

    /** What was typed so far. */
    _keep(box) {
        this._answers = [...box.querySelectorAll('[data-answer]')].map(row => ({
            name: row.querySelector('input').value,
            text: row.querySelector('textarea').value
        }));
    },

    _list(box) {
        const list = box.querySelector('#modAnswersList');
        list.innerHTML = this._answers.map((_, i) => `
            <div data-answer>
                <label>Name <input type="text" maxlength="32"></label>
                <label>Text <textarea rows="4" maxlength="1800"></textarea></label>
                <button class="player-logs-filter-btn" data-remove="${i}">Remove</button>
            </div>`).join('');
        // Set here and not in the markup: a quote would end the attribute.
        list.querySelectorAll('[data-answer]').forEach((row, i) => {
            row.querySelector('input').value = this._answers[i].name;
            row.querySelector('textarea').value = this._answers[i].text;
        });
        list.querySelectorAll('[data-remove]').forEach(button => button.addEventListener('click', () => {
            this._keep(box);
            this._answers.splice(Number(button.dataset.remove), 1);
            this._list(box);
        }));
    },

    async _send(box, control, body, done) {
        control.disabled = true;
        try {
            const data = await API.post('/discord/moderation', body);
            Toast.success(done);
            this._show(box, data);
        } catch (error) {
            // What was typed stays.
            control.disabled = false;
            if (control.type === 'checkbox') control.checked = !control.checked;
            Toast.error(error.message);
        }
    }
};
