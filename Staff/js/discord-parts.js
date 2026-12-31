/* ============================================================
   ELDEROS STAFF PANEL - DISCORD BOT PARTS
   Switches for the bot's feed, pings and roles. Shown on the
   Tickets page.
   ============================================================ */
const DiscordParts = {
    PARTS: {
        feed: ['Feed', 'Pets, level 99s and other milestones.'],
        drops: ['Drops in the feed', 'Rare drops too. Needs the feed.'],
        pings: ['Event pings', 'World bosses, skill events, boosts and tournaments.'],
        roles: ['Account roles', 'Donator rank, game mode and Maxed for linked players.'],
        lookups: ['Lookups', '/profile, /compare, /price and /events.'],
        sales: ['Offer sold messages', 'Private messages for linked players who ask for them.']
    },

    async mount(box) {
        if (!box) return;
        try {
            this._show(box, await API.get('/discord'));
        } catch (error) {
            box.textContent = `Discord bot: failed to load (${error.message})`;
        }
    },

    _show(box, data) {
        if (!data.available) {
            box.textContent = 'Discord feed, pings and roles: not set up, database patch 044 is missing.';
            return;
        }
        const may = Auth.hasPermission(CONFIG.PERMISSIONS.MANAGE_SWITCHES);
        box.innerHTML = `<div class="tickets-settings"><strong>Discord bot</strong>${Object.entries(this.PARTS).map(([key, [title, text]]) =>
            `<label title="${Utils.escapeHtml(text)}"><input type="checkbox" data-part="${key}" ${data[key] === true ? 'checked' : ''} ${may ? '' : 'disabled'}> ${Utils.escapeHtml(title)}</label>`).join('')}</div>`;
        box.querySelectorAll('[data-part]').forEach(input => input.addEventListener('change', () => this._set(box, input)));
    },

    async _set(box, input) {
        input.disabled = true;
        try {
            await API.post('/discord', { part: input.dataset.part, on: input.checked });
            Toast.success(`${this.PARTS[input.dataset.part][0]}: ${input.checked ? 'on' : 'off'}`);
        } catch (error) {
            Toast.error(error.message);
        }
        this.mount(box);
    }
};
