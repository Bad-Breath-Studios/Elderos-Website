/*
 * Elderos — player name suggestions under a search box (Hiscores, Adventurers).
 * NameSuggest.attach(input, { url, onPick }): `url` is the Hub's profile feed (…/api/v1/profile); `onPick(name)` runs
 * after a suggestion is chosen, the name already in the box. A Hub that has no suggestions leaves the box as it was.
 * Styles: shared/name-suggest.css. Pure parts are unit-tested in tools/nav-e2e/suggest.test.mjs.
 */
const NameSuggest = (() => {
    'use strict';

    const MIN = 2, MAX = 12, WAIT_MS = 180;
    const STAFF = { ADMINISTRATOR: 'ADMIN', HEAD_MODERATOR: 'HEAD_MOD', MODERATOR: 'MOD' };
    const STAFF_RANKS = ['OWNER', 'CO_OWNER', 'DEVELOPER', 'MANAGER', 'ADMINISTRATOR', 'HEAD_MODERATOR', 'MODERATOR', 'SUPPORT', 'YOUTUBER'];
    const MODES = ['IRONMAN', 'HARDCORE_IRONMAN', 'ULTIMATE_IRONMAN', 'GROUP_IRONMAN', 'PERMA_IRONMAN'];
    const DONATORS = ['SAPPHIRE', 'EMERALD', 'RUBY', 'DIAMOND', 'DRAGONSTONE', 'ONYX', 'ZENYTE', 'ETERNAL', 'ASCENDANT'];

    // What to ask the Hub for; null when the text is too short, too long or no name
    function query(typed) {
        const text = String(typed == null ? '' : typed).trim().replace(/\s+/g, ' ').toLowerCase();
        return text.length >= MIN && text.length <= MAX && /^[a-z0-9 _-]+$/.test(text) ? text : null;
    }

    // The icons in front of a name, in the game's order: staff rank, game mode, donator rank
    function icons(player) {
        const key = (value) => String(value || '').toUpperCase();
        const staff = key(player.staffRole), mode = key(player.gameMode), donator = key(player.donatorRank);
        const list = [];
        if (STAFF_RANKS.includes(staff)) list.push(`/shared/sprites/staff-ranks/${STAFF[staff] || staff}.${['OWNER', 'CO_OWNER'].includes(staff) ? 'gif' : 'png'}?v=2`);
        if (MODES.includes(mode)) list.push(`/shared/sprites/game-ranks/${mode}.png?v=2`);
        if (DONATORS.includes(donator)) list.push(`/shared/sprites/donator-ranks/${donator}.${['ONYX', 'ZENYTE', 'ETERNAL', 'ASCENDANT'].includes(String(donator).toUpperCase()) ? 'gif' : 'png'}?v=2`);
        return list;
    }

    // The names of an answer; an answer of another shape (an older Hub) has none
    function players(answer) {
        const list = answer && Array.isArray(answer.players) ? answer.players : [];
        return list.filter((p) => p && typeof p.username === 'string' && p.username).slice(0, 8);
    }

    function attach(input, { url, onPick }) {
        if (!input || input.dataset.suggest) return;
        input.dataset.suggest = '1';
        input.setAttribute('autocomplete', 'off');

        const box = document.createElement('div');
        box.className = 'name-suggest';
        box.setAttribute('role', 'listbox');
        box.hidden = true;
        document.body.appendChild(box);

        let timer = 0, run = 0, list = [], active = -1;
        const known = new Map(); // what was typed -> its names, for this page view

        function close() {
            run++;
            clearTimeout(timer);
            box.hidden = true;
            list = [];
            active = -1;
        }

        function place() {
            const r = input.getBoundingClientRect();
            box.style.left = `${r.left}px`;
            box.style.top = `${r.bottom + 4}px`;
            box.style.width = `${Math.max(r.width, 200)}px`;
        }

        function mark(index) {
            active = index;
            [...box.children].forEach((row, i) => row.classList.toggle('active', i === active));
        }

        function show(found) {
            list = found;
            active = -1;
            box.textContent = '';
            if (!list.length || document.activeElement !== input) { box.hidden = true; return; }
            list.forEach((player, i) => {
                const row = document.createElement('div');
                row.className = 'name-suggest-row';
                row.setAttribute('role', 'option');
                for (const src of icons(player)) {
                    const img = document.createElement('img');
                    img.src = src;
                    img.alt = '';
                    row.appendChild(img);
                }
                const name = document.createElement('span');
                name.textContent = player.username;
                row.appendChild(name);
                // mousedown, not click: the box loses focus first and would close the list
                row.addEventListener('mousedown', (e) => { e.preventDefault(); pick(i); });
                row.addEventListener('mousemove', () => mark(i));
                box.appendChild(row);
            });
            place();
            box.hidden = false;
        }

        function pick(index) {
            const player = list[index];
            if (!player) return;
            input.value = player.username;
            close();
            if (onPick) onPick(player.username);
        }

        async function ask(text) {
            const mine = ++run;
            if (!known.has(text)) {
                try {
                    const res = await fetch(`${url}?search=${encodeURIComponent(text)}`);
                    if (!res.ok) return;
                    known.set(text, players(await res.json()));
                } catch { return; }
            }
            if (mine === run) show(known.get(text));
        }

        input.addEventListener('input', () => {
            clearTimeout(timer);
            const text = query(input.value);
            if (!text) { close(); return; }
            timer = setTimeout(() => ask(text), known.has(text) ? 0 : WAIT_MS);
        });
        // Runs before the page's own Enter handler only when a suggestion is marked
        input.addEventListener('keydown', (e) => {
            if (box.hidden) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const step = e.key === 'ArrowDown' ? 1 : -1;
                mark((active + step + list.length + (active < 0 && step < 0 ? 1 : 0)) % list.length);
            } else if (e.key === 'Enter' && active >= 0) {
                e.preventDefault();
                e.stopImmediatePropagation();
                pick(active);
            } else if (e.key === 'Escape') {
                close();
            }
        }, true);
        input.addEventListener('blur', close);
        window.addEventListener('scroll', () => { if (!box.hidden) place(); }, { passive: true });
        window.addEventListener('resize', close);
    }

    return { attach, query, icons, players };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = NameSuggest;
