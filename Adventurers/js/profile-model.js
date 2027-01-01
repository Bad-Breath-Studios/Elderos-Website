/*
 * Elderos Adventurers — pure profile helpers (no DOM, no network).
 * Unit-tested in tools/adventurers-e2e/unit.test.mjs.
 */
const ProfileModel = (() => {
    'use strict';

    const TABS = ['overview', 'skills', 'combat', 'progress', 'market', 'casino'];
    const NONE = '—';
    const DEFAULT_SLOTS = 3;

    // Hub boss key -> sprite file (some file names differ from the key)
    const BOSS_FILES = {
        callisto: 'callisto',
        cerberus: 'cerberus',
        chaos_elemental: 'chaos_elemental',
        commander_zilyana: 'commander_zilyana',
        corporeal_beast: 'corporeal_beast',
        general_graardor: 'general_graador',
        giant_mole: 'giant_mole',
        tztokjad: 'jad',
        kalphite_queen: 'kalphite_queen',
        king_black_dragon: 'king_black_dragon',
        kraken: 'kraken',
        kreearra: 'kree_arra',
        kril_tsutsaroth: 'kril_tsutsaroth',
        nex: 'nex',
        nightmare: 'nightmare',
        scorpia: 'scorpia',
        vorkath: 'vorkath',
        zulrah: 'zulrah',
        the_hueycoatl: 'the_hueycoatl',
        venenatis: 'venenatis',
        vetion: 'vetion',
        chaos_fanatic: 'chaos_fanatic',
        crazy_archaeologist: 'crazy_archaeologist',
        dagannoth_rex: 'dagannoth_rex',
        dagannoth_prime: 'dagannoth_prime',
        dagannoth_supreme: 'dagannoth_supreme',
        phantom_muspah: 'phantom_muspah',
        duke_sucellus: 'duke_sucellus',
        the_leviathan: 'the_leviathan',
        vardorvis: 'vardorvis',
        the_whisperer: 'the_whisperer',
        yama: 'yama',
        doom_of_mokhaiotl: 'doom_of_mokhaiotl',
    };

    // === Formatting ===
    function formatNumber(n) {
        if (n == null) return '0';
        return Number(n).toLocaleString();
    }

    function formatShort(n) {
        if (n == null) return '0';
        if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(1) + 'B';
        if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
        if (n >= 1_000) return (n / 1_000).toFixed(0) + 'K';
        return n.toString();
    }

    function formatPlaytime(minutes) {
        if (!minutes || minutes <= 0) return '0h';
        const hours = Math.floor(minutes / 60);
        const days = Math.floor(hours / 24);
        if (days > 0) return `${days}d ${hours % 24}h`;
        return `${hours}h ${minutes % 60}m`;
    }

    // Game ticks (0.6 s each) as m:ss.s; counted in tenths of a second to stay exact
    function ticksToTime(ticks) {
        if (!Number.isFinite(ticks) || ticks <= 0) return NONE;
        const tenths = Math.round(ticks * 6);
        const seconds = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
        return `${Math.floor(tenths / 600)}:${seconds}`;
    }

    // === Page ===
    function parseTab(hash) {
        const tab = String(hash || '').replace(/^#/, '');
        return TABS.includes(tab) ? tab : TABS[0];
    }

    function has(obj, key) {
        return !!obj && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function bossIcon(key) {
        return has(BOSS_FILES, key) ? `/shared/sprites/bosses/${BOSS_FILES[key]}.png` : null;
    }

    // === Style ===
    function presetClass(id) {
        if (typeof id !== 'string' || !/^[A-Za-z0-9_]+$/.test(id)) return null;
        return `ps-${id.replace(/_/g, '-')}`;
    }

    const STYLE_KINDS = ['banner', 'frame', 'theme', 'pattern', 'nameStyle', 'effect'];

    function bannerUrl(image) {
        const file = typeof image === 'string' && image.startsWith('/assets/banners/') ? image.slice('/assets/banners/'.length) : '';
        return /^[a-z0-9_]+\.(webp|jpg|png)$/.test(file) ? image : null;
    }

    // The catalogue's entry for what `style` picks of one kind; null when nothing usable is picked
    function chosenPreset(style, kind, catalogue) {
        const id = style && style[kind];
        const presets = catalogue && catalogue.presets;
        if (!presetClass(id) || !Array.isArray(presets)) return null;
        const preset = presets.find((p) => p && p.id === id && p.kind === kind);
        return preset && (kind !== 'banner' || bannerUrl(preset.image)) ? preset : null;
    }

    function styleClasses(style, catalogue) {
        return STYLE_KINDS.map((kind) => chosenPreset(style, kind, catalogue)).filter(Boolean).map((p) => presetClass(p.id));
    }

    function safeColour(value, fallback) {
        const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
        return typeof value === 'string' && hex.test(value) ? value : fallback;
    }

    // A rank as the catalogue writes it. The Hub sends an account's rank as it is stored, and "ruby" is as real as "RUBY"
    function rankKey(rank) {
        return String(rank || '').trim().toUpperCase();
    }

    // Position of a donator rank on the catalogue's ladder; an unknown or missing rank counts as NONE
    function rankIndex(rank, catalogue) {
        const ranks = (catalogue && catalogue.ranks) || [];
        return Math.max(ranks.indexOf(rankKey(rank)), 0);
    }

    function slotsFor(rank, catalogue) {
        const ranks = (catalogue && catalogue.ranks) || [];
        const slots = catalogue && catalogue.showcaseSlots;
        for (let i = rankIndex(rank, catalogue); i >= 0; i--) {
            if (has(slots, ranks[i])) return slots[ranks[i]];
        }
        return DEFAULT_SLOTS;
    }

    // A staff-only preset names the lowest staff role that may wear it (`staff`) and no donator rank
    function staffOnly(preset) {
        return !!preset && typeof preset.staff === 'string' && preset.staff !== '';
    }

    // Whether a staff member of `staffRole` (as the Hub sends it, or nothing for a player) holds at least `needed`
    function staffAtLeast(staffRole, needed, catalogue) {
        const roles = (catalogue && catalogue.staffRanks) || [];
        const want = roles.indexOf(rankKey(needed));
        return want >= 0 && roles.indexOf(rankKey(staffRole)) >= want;
    }

    // `staffRole` opens the staff-only presets; no donator rank does
    function unlocked(preset, rank, catalogue, staffRole) {
        if (staffOnly(preset)) return staffAtLeast(staffRole, preset.staff, catalogue);
        const ranks = (catalogue && catalogue.ranks) || [];
        const needed = preset ? ranks.indexOf(rankKey(preset.rank)) : -1;
        return needed >= 0 && rankIndex(rank, catalogue) >= needed;
    }

    // Whether the editor lists a preset at all. Staff-only presets are shown to the staff who can wear them
    // and to nobody else: a player is never teased with a look no rank can buy
    function offered(preset, staffRole, catalogue) {
        return usable(preset) && (!staffOnly(preset) || staffAtLeast(staffRole, preset.staff, catalogue));
    }

    // === Showcase ===
    function card(label, number, icon, format = formatNumber) {
        return Number.isFinite(number) ? { label, value: format(number), icon } : null;
    }

    function clueTotal(clues) {
        if (!Array.isArray(clues)) return undefined;
        return clues.reduce((sum, c) => sum + (Number(c && c.done) || 0), 0);
    }

    const SPRITES = '/shared/sprites';
    const OWN = '/assets/showcase'; // item sprites cut from the shared sheet

    const LABELS = {
        totalLevel: 'Total Level',
        combatLevel: 'Combat Level',
        renownPoints: 'Renown Points',
        pvpRating: 'PvP Rating',
        achievementPoints: 'Achievement Points',
        clueTotal: 'Clues Completed',
        slayerTasks: 'Slayer Tasks',
        collectionTotal: 'Collection Log',
        castleRating: 'Castle Royale',
        playtime: 'Playtime',
    };

    const FIXED_CARDS = {
        totalLevel: (eco) => card(LABELS.totalLevel, eco.totalLevel, `${SPRITES}/total-level.png`),
        combatLevel: (eco) => card(LABELS.combatLevel, eco.combatLevel, `${SPRITES}/combat-level.png`),
        renownPoints: (eco, sum) => card(LABELS.renownPoints, sum.renown?.points, `${OWN}/renown.png`),
        pvpRating: (eco) => card(LABELS.pvpRating, eco.pvp?.rating, `${OWN}/pvp.png`),
        achievementPoints: (eco, sum) => card(LABELS.achievementPoints, sum.achievements?.points, `${OWN}/achievements.png`),
        clueTotal: (eco, sum) => card(LABELS.clueTotal, clueTotal(sum.clues), `${OWN}/clues.png`),
        slayerTasks: (eco, sum) => card(LABELS.slayerTasks, sum.slayer?.tasks, `${SPRITES}/skills/slayer.png`),
        collectionTotal: (eco, sum) => card(LABELS.collectionTotal, sum.collection?.got, `${OWN}/collection.png`),
        castleRating: (eco, sum) => card(LABELS.castleRating, sum.castle?.rating, `${OWN}/castle.png`),
        playtime: (eco, sum, data) => card(LABELS.playtime, data.totalPlaytimeMinutes, `${OWN}/playtime.png`, formatPlaytime),
    };

    // The picks to show: never more than the profile has slots for
    function showcaseKeys(data) {
        const keys = data && data.style && data.style.showcase;
        return Array.isArray(keys) ? keys.slice(0, data.showcaseSlots ?? DEFAULT_SLOTS) : [];
    }

    // The name of a fixed showcase key; null for any other key
    function showcaseLabel(key) {
        return has(LABELS, key) ? LABELS[key] : null;
    }

    // A name for any key, also one that is on no list: "boss:king_black_dragon" is "King black dragon"
    function statName(key) {
        const name = key.split(':').pop().replace(/_/g, ' ');
        return showcaseLabel(key) || name.charAt(0).toUpperCase() + name.slice(1);
    }

    function showcase(key, data, skills) {
        if (typeof key !== 'string' || !data) return null;
        const eco = data.worlds?.eco || {};

        if (has(FIXED_CARDS, key)) return FIXED_CARDS[key](eco, eco.summary || {}, data);

        if (key.startsWith('skill:')) {
            const skill = (skills || []).find((s) => s.key === key.slice('skill:'.length));
            if (!skill || !has(eco.skills, skill.key)) return null;
            return card(skill.name, eco.skills[skill.key]?.level, skill.icon);
        }

        if (key.startsWith('boss:')) {
            const bossKey = key.slice('boss:'.length);
            const boss = (eco.bossKills || []).find((b) => b.key === bossKey);
            return boss ? card(boss.name, boss.kills, bossIcon(bossKey)) : null;
        }

        return null;
    }

    // === Customise editor ===
    // A preset the page could show
    function usable(preset) {
        return !!preset && !!presetClass(preset.id) && (preset.kind !== 'banner' || !!bannerUrl(preset.image));
    }

    // Without ranks or presets every saved choice would look lost, so then there is no editor
    function canCustomise(catalogue) {
        return !!catalogue && Array.isArray(catalogue.ranks) && catalogue.ranks.length > 0
            && Array.isArray(catalogue.presets) && catalogue.presets.some(usable);
    }

    function findPreset(id, kind, catalogue) {
        return ((catalogue && catalogue.presets) || []).find((p) => p && p.id === id && p.kind === kind);
    }

    function isStat(key, catalogue) {
        return typeof key === 'string' && (((catalogue && catalogue.showcaseKeys) || []).includes(key) || /^(skill|boss):\w+$/.test(key));
    }

    // What the player saved but the Hub took out of the style it sent, because their rank does not allow it now:
    // { names, returning }. `returning` counts those a higher rank would bring back; a preset the catalogue has lost never comes back
    function hiddenChoices(data, shown, catalogue) {
        const { presets, showcase: keys } = (data && data.styleHidden) || {};
        const list = (value) => (Array.isArray(value) ? value : []);
        const lost = list(presets).filter((p) => p && STYLE_KINDS.includes(p.kind) && presetClass(p.id));
        const found = lost.map((p) => findPreset(p.id, p.kind, catalogue));
        const stats = [...new Set(list(keys))].filter((key) => isStat(key, catalogue) && !shown.includes(key));
        return {
            names: [...lost.map((p, i) => (found[i] && found[i].name) || p.id), ...stats.map(statName)],
            returning: found.filter(Boolean).length + stats.length,
        };
    }

    // The saved style as something to edit: a preset id or null per kind, and one entry per showcase slot ('' = empty).
    // What the Hub would refuse now is left out, or nothing could be saved until the player finds and clears it;
    // `removed` names those choices, and the editor must show them: a save takes them away for good.
    // `returns` ('all', 'some', 'none') is how many of them come back with a higher rank, as long as nothing is saved.
    // `changes` is what the player has done since (changePreset, changeStat).
    function editorDraft(data, catalogue) {
        const style = (data && data.style) || {};
        const draft = {};
        const removed = [];
        for (const kind of STYLE_KINDS) {
            const preset = findPreset(style[kind], kind, catalogue);
            draft[kind] = preset && unlocked(preset, data.donatorRank, catalogue, data.staffRole) ? preset.id : null;
            if (style[kind] && !draft[kind]) removed.push((preset && preset.name) || String(style[kind]));
        }
        const count = (data && data.showcaseSlots) ?? DEFAULT_SLOTS;
        const keys = Array.isArray(style.showcase) ? style.showcase.filter((k) => k && typeof k === 'string') : [];
        const picks = [...new Set(keys)];
        removed.push(...picks.splice(count).map(statName));
        draft.slots = Array.from({ length: count }, (_, i) => picks[i] || '');
        const hidden = hiddenChoices(data, picks, catalogue);
        draft.removed = [...removed, ...hidden.names];
        draft.returns = !hidden.returning ? 'none' : hidden.returning === draft.removed.length ? 'all' : 'some';
        draft.changes = { kinds: {}, slots: {} };
        return draft;
    }

    function changePreset(draft, kind, id) {
        draft[kind] = id;
        draft.changes.kinds[kind] = id;
    }

    function changeStat(draft, index, key) {
        draft.slots[index] = key;
        draft.changes.slots[index] = key;
    }

    // Unsaved changes outlive the page reload that comes with logging in again: text for sessionStorage and back
    const DRAFT_LIFE = 30 * 60 * 1000;

    function packDraft(username, changes, now) {
        return JSON.stringify({ user: String(username).toLowerCase(), at: now, changes });
    }

    // The changes that were kept; null when they are too old, someone else's or not readable
    function unpackDraft(text, username, now) {
        try {
            const { user, at, changes } = JSON.parse(text);
            const readable = !!changes && !!changes.kinds && !!changes.slots;
            return readable && user === String(username).toLowerCase() && now - at < DRAFT_LIFE ? changes : null;
        } catch {
            return null;
        }
    }

    // Kept changes on top of the profile as it is now. Only what the player did is carried over, never what the editor
    // had left out by itself: that may be allowed again. A change that is not allowed any more is dropped
    function resumeDraft(changes, data, catalogue) {
        const draft = editorDraft(data, catalogue);
        for (const kind of STYLE_KINDS) {
            if (!has(changes.kinds, kind)) continue;
            const id = changes.kinds[kind];
            const preset = findPreset(id, kind, catalogue);
            if (id === null || (preset && unlocked(preset, data.donatorRank, catalogue, data.staffRole))) changePreset(draft, kind, id);
        }
        // A stat moved to a slot that is gone would vanish without a word, so then the saved showcase stays as it is
        const outside = Object.keys(changes.slots).some((i) => changes.slots[i] && Number(i) >= draft.slots.length);
        if (!outside) draft.slots.forEach((_, i) => {
            if (has(changes.slots, i) && (changes.slots[i] === '' || isStat(changes.slots[i], catalogue))) changeStat(draft, i, changes.slots[i]);
        });
        // A stat the player picked can be in a saved slot by now
        const picked = Object.values(draft.changes.slots);
        draft.slots = draft.slots.map((key, i) => (has(draft.changes.slots, i) || !picked.includes(key) ? key : ''));
        return draft;
    }

    // The whole style to save (the Hub replaces all of it); null when a stat is picked twice
    function styleBody(draft) {
        const body = {};
        for (const kind of STYLE_KINDS) body[kind] = draft[kind] || null;
        body.showcase = draft.slots.filter(Boolean);
        return new Set(body.showcase).size === body.showcase.length ? body : null;
    }

    // The lowest rank that has showcase slot `index` (from 0); null when no rank has it
    function slotRank(index, catalogue) {
        const ranks = (catalogue && catalogue.ranks) || [];
        return ranks.find((rank) => slotsFor(rank, catalogue) > index) || null;
    }

    return {
        TABS, STYLE_KINDS, parseTab, ticksToTime, bossIcon, presetClass, bannerUrl, chosenPreset, styleClasses, safeColour,
        slotsFor, unlocked, offered, staffOnly, showcaseKeys, showcase, showcaseLabel, statName, rankKey,
        editorDraft, styleBody, slotRank, changePreset, changeStat, packDraft, unpackDraft, resumeDraft,
        usable, canCustomise,
        formatNumber, formatShort, formatPlaytime,
    };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = ProfileModel;
