/* ============================================================
   ELDEROS STAFF PANEL - DISCORD WELCOME MESSAGE
   What new people on our Discord read before they react for the
   Elderians role. Shown on the Tickets page.
   ============================================================ */
const DiscordWelcome = {
    LINKS: 5,

    async mount(box) {
        if (!box) return;
        if (!Auth.hasPermission(CONFIG.PERMISSIONS.MANAGE_SWITCHES)) {
            box.hidden = true;
            return;
        }
        try {
            this._show(box, await API.get('/discord/welcome'));
        } catch (error) {
            box.textContent = `Welcome message: failed to load (${error.message})`;
        }
    },

    _show(box, data) {
        if (!data.available) {
            box.textContent = 'Discord welcome message: not set up, database patch 050 is missing.';
            return;
        }
        const content = data.content || {};
        const links = content.links || [];
        const people = Number(data.welcomed) || 0;
        const state = data.posted ? `${people.toLocaleString('en-US')} ${people === 1 ? 'person' : 'people'} came in through it.` : 'Not posted yet.';
        box.innerHTML = `
            <div class="tickets-settings">
                <strong>Welcome message</strong>
                <label><input type="checkbox" id="welcomeOn" ${data.on === true ? 'checked' : ''}> On</label>
                <span>${state}</span>
                <button class="player-logs-filter-btn" id="welcomeEdit">Edit</button>
            </div>
            <div class="welcome-form" id="welcomeForm" hidden>
                <label>Title <input id="welcomeTitle" type="text" maxlength="200"></label>
                <label>Text <textarea id="welcomeText" rows="12" maxlength="3500"></textarea></label>
                <p class="switches-note">**bold**, {icon} is the Elderos emoji, &lt;@Discord id&gt; names a person.</p>
                ${Array.from({ length: this.LINKS }, (_, i) => `
                    <div class="welcome-link">
                        <input type="text" maxlength="60" placeholder="Button ${i + 1}" aria-label="Name of button ${i + 1}" data-label>
                        <input type="url" maxlength="500" placeholder="https://" aria-label="Address of button ${i + 1}" data-url>
                    </div>`).join('')}
                <button class="player-logs-filter-btn" id="welcomeSave">Save</button>
                <span class="switches-note">The message on Discord changes within a minute and keeps its reactions.</span>
            </div>`;
        // Set here and not in the markup: a quote would end the attribute.
        box.querySelector('#welcomeTitle').value = content.title || '';
        box.querySelector('#welcomeText').value = content.text || '';
        box.querySelectorAll('.welcome-link').forEach((row, i) => {
            row.querySelector('[data-label]').value = links[i]?.label || '';
            row.querySelector('[data-url]').value = links[i]?.url || '';
        });
        const form = box.querySelector('#welcomeForm');
        box.querySelector('#welcomeEdit').addEventListener('click', () => { form.hidden = !form.hidden; });
        const on = box.querySelector('#welcomeOn');
        on.addEventListener('change', () => this._send(box, on, { on: on.checked }, `Welcome message: ${on.checked ? 'on' : 'off'}`));
        const save = box.querySelector('#welcomeSave');
        save.addEventListener('click', () => this._send(box, save, {
            content: {
                title: box.querySelector('#welcomeTitle').value,
                text: box.querySelector('#welcomeText').value,
                links: [...box.querySelectorAll('.welcome-link')].map(row => ({
                    label: row.querySelector('[data-label]').value,
                    url: row.querySelector('[data-url]').value
                }))
            }
        }, 'Saved'));
    },

    async _send(box, control, body, done) {
        control.disabled = true;
        try {
            const data = await API.post('/discord/welcome', body);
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
