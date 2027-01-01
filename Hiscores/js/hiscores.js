/* ================================================================
   Elderos Hiscores — Application Logic
   ================================================================ */
(function () {
    'use strict';

    // === Config ===
    const API_BASE = window.location.hostname === 'localhost'
        ? 'http://localhost:8084/api/v1'
        : 'https://api.elderos.io/api/v1';

    // Skill icon = /shared/sprites/skills/{filename}.png
    const SKILLS = [
        { id: -1, key: 'overall',       name: 'Overall',       icon: '/shared/sprites/skills/overall.png' },
        { id: 0,  key: 'attack',        name: 'Attack',        icon: '/shared/sprites/skills/attack.png' },
        { id: 1,  key: 'defence',       name: 'Defence',       icon: '/shared/sprites/skills/defence.png' },
        { id: 2,  key: 'strength',      name: 'Strength',      icon: '/shared/sprites/skills/strength.png' },
        { id: 3,  key: 'hitpoints',     name: 'Hitpoints',     icon: '/shared/sprites/skills/constitution.png' },
        { id: 4,  key: 'ranged',        name: 'Ranged',        icon: '/shared/sprites/skills/range.png' },
        { id: 5,  key: 'prayer',        name: 'Prayer',        icon: '/shared/sprites/skills/prayer.png' },
        { id: 6,  key: 'magic',         name: 'Magic',         icon: '/shared/sprites/skills/magic.png' },
        { id: 7,  key: 'cooking',       name: 'Cooking',       icon: '/shared/sprites/skills/cooking.png' },
        { id: 8,  key: 'woodcutting',   name: 'Woodcutting',   icon: '/shared/sprites/skills/woodcutting.png' },
        { id: 9,  key: 'fletching',     name: 'Fletching',     icon: '/shared/sprites/skills/fletching.png' },
        { id: 10, key: 'fishing',       name: 'Fishing',       icon: '/shared/sprites/skills/fishing.png' },
        { id: 11, key: 'firemaking',    name: 'Firemaking',    icon: '/shared/sprites/skills/firemaking.png' },
        { id: 12, key: 'crafting',      name: 'Crafting',      icon: '/shared/sprites/skills/crafting.png' },
        { id: 13, key: 'smithing',      name: 'Smithing',      icon: '/shared/sprites/skills/smithing.png' },
        { id: 14, key: 'mining',        name: 'Mining',        icon: '/shared/sprites/skills/mining.png' },
        { id: 15, key: 'herblore',      name: 'Herblore',      icon: '/shared/sprites/skills/herblore.png' },
        { id: 16, key: 'agility',       name: 'Agility',       icon: '/shared/sprites/skills/agility.png' },
        { id: 17, key: 'thieving',      name: 'Thieving',      icon: '/shared/sprites/skills/thieving.png' },
        { id: 18, key: 'slayer',        name: 'Slayer',        icon: '/shared/sprites/skills/slayer.png' },
        { id: 19, key: 'farming',       name: 'Farming',       icon: '/shared/sprites/skills/farming.png' },
        { id: 20, key: 'runecraft',     name: 'Runecraft',     icon: '/shared/sprites/skills/runecrafting.png' },
        { id: 21, key: 'hunter',        name: 'Hunter',        icon: '/shared/sprites/skills/hunter.png' },
        // The Hub still knows Artifice by its old name
        { id: 22, key: 'artifice',      name: 'Artifice',      icon: '/shared/sprites/skills/artifice.png', api: 'augmentation' },
        { id: 23, key: 'taming',        name: 'Taming',        icon: '/shared/sprites/skills/taming.png' },
    ];

    // The Hub's boss boards, in the game's order: the keys are ProfileBosses.boards() there. Keep them in step.
    const BOSSES = [
        { key: 'king_black_dragon',   name: 'King Black Dragon',   icon: '/shared/sprites/bosses/king_black_dragon.png' },
        { key: 'zulrah',              name: 'Zulrah',              icon: '/shared/sprites/bosses/zulrah.png' },
        { key: 'vorkath',             name: 'Vorkath',             icon: '/shared/sprites/bosses/vorkath.png' },
        { key: 'the_hueycoatl',       name: 'The Hueycoatl',       icon: '/shared/sprites/bosses/the_hueycoatl.png' },
        { key: 'general_graardor',    name: 'General Graardor',    icon: '/shared/sprites/bosses/general_graador.png' },
        { key: 'commander_zilyana',   name: 'Commander Zilyana',   icon: '/shared/sprites/bosses/commander_zilyana.png' },
        { key: 'kreearra',            name: "Kree'arra",           icon: '/shared/sprites/bosses/kree_arra.png' },
        { key: 'kril_tsutsaroth',     name: "K'ril Tsutsaroth",    icon: '/shared/sprites/bosses/kril_tsutsaroth.png' },
        { key: 'callisto',            name: 'Callisto',            icon: '/shared/sprites/bosses/callisto.png' },
        { key: 'venenatis',           name: 'Venenatis',           icon: '/shared/sprites/bosses/venenatis.png' },
        { key: 'vetion',              name: "Vet'ion",             icon: '/shared/sprites/bosses/vetion.png' },
        { key: 'scorpia',             name: 'Scorpia',             icon: '/shared/sprites/bosses/scorpia.png' },
        { key: 'chaos_elemental',     name: 'Chaos Elemental',     icon: '/shared/sprites/bosses/chaos_elemental.png' },
        { key: 'chaos_fanatic',       name: 'Chaos Fanatic',       icon: '/shared/sprites/bosses/chaos_fanatic.png' },
        { key: 'crazy_archaeologist', name: 'Crazy Archaeologist', icon: '/shared/sprites/bosses/crazy_archaeologist.png' },
        { key: 'cerberus',            name: 'Cerberus',            icon: '/shared/sprites/bosses/cerberus.png' },
        { key: 'corporeal_beast',     name: 'Corporeal Beast',     icon: '/shared/sprites/bosses/corporeal_beast.png' },
        { key: 'dagannoth_rex',       name: 'Dagannoth Rex',       icon: '/shared/sprites/bosses/dagannoth_rex.png' },
        { key: 'dagannoth_prime',     name: 'Dagannoth Prime',     icon: '/shared/sprites/bosses/dagannoth_prime.png' },
        { key: 'dagannoth_supreme',   name: 'Dagannoth Supreme',   icon: '/shared/sprites/bosses/dagannoth_supreme.png' },
        { key: 'giant_mole',          name: 'Giant Mole',          icon: '/shared/sprites/bosses/giant_mole.png' },
        { key: 'kalphite_queen',      name: 'Kalphite Queen',      icon: '/shared/sprites/bosses/kalphite_queen.png' },
        { key: 'kraken',              name: 'Kraken',              icon: '/shared/sprites/bosses/kraken.png' },
        { key: 'phantom_muspah',      name: 'Phantom Muspah',      icon: '/shared/sprites/bosses/phantom_muspah.png' },
        { key: 'duke_sucellus',       name: 'Duke Sucellus',       icon: '/shared/sprites/bosses/duke_sucellus.png' },
        { key: 'the_leviathan',       name: 'The Leviathan',       icon: '/shared/sprites/bosses/the_leviathan.png' },
        { key: 'vardorvis',           name: 'Vardorvis',           icon: '/shared/sprites/bosses/vardorvis.png' },
        { key: 'the_whisperer',       name: 'The Whisperer',       icon: '/shared/sprites/bosses/the_whisperer.png' },
        { key: 'yama',                name: 'Yama',                icon: '/shared/sprites/bosses/yama.png' },
        { key: 'doom_of_mokhaiotl',   name: 'Doom of Mokhaiotl',   icon: '/shared/sprites/bosses/doom_of_mokhaiotl.png' },
        { key: 'nex',                 name: 'Nex',                 icon: '/shared/sprites/bosses/nex.png' },
    ];

    // The Hub's activity boards (ScoreBoards.ACTIVITIES there); `unit` heads the score column
    const ACTIVITIES = [
        { key: 'tournament',     name: 'PvP Tournament',     icon: '/shared/sprites/minigames/tournament.png' },
        { key: 'clues',          name: 'Clue Scrolls (all)', icon: '/shared/sprites/activities/clues.png',        unit: 'Clues' },
        { key: 'clues_beginner', name: 'Clues (beginner)',   icon: '/shared/sprites/activities/clues.png',        unit: 'Clues' },
        { key: 'clues_easy',     name: 'Clues (easy)',       icon: '/shared/sprites/activities/clues.png',        unit: 'Clues' },
        { key: 'clues_medium',   name: 'Clues (medium)',     icon: '/shared/sprites/activities/clues.png',        unit: 'Clues' },
        { key: 'clues_hard',     name: 'Clues (hard)',       icon: '/shared/sprites/activities/clues.png',        unit: 'Clues' },
        { key: 'clues_elite',    name: 'Clues (elite)',      icon: '/shared/sprites/activities/clues.png',        unit: 'Clues' },
        { key: 'clues_master',   name: 'Clues (master)',     icon: '/shared/sprites/activities/clues.png',        unit: 'Clues' },
        { key: 'collection_log', name: 'Collection Log',     icon: '/shared/sprites/activities/collection.png',   unit: 'Items' },
        { key: 'achievements',   name: 'Achievement Points', icon: '/shared/sprites/activities/achievements.png', unit: 'Points' },
        { key: 'slayer_tasks',   name: 'Slayer Tasks',       icon: '/shared/sprites/skills/slayer.png',           unit: 'Tasks' },
        { key: 'region_tasks',   name: 'Region Tasks',       icon: '/shared/sprites/activities/region_tasks.png', unit: 'Tasks' },
        { key: 'pets',           name: 'Pets',               icon: '/shared/sprites/activities/pets.png',         unit: 'Pets' },
    ];

    const MODES = [
        { key: 'all',       label: 'All',       icon: '/shared/sprites/game-ranks/ADVENTURER.png?v=2' },
        { key: 'normal',    label: 'Normal',    icon: '/shared/sprites/game-ranks/ADVENTURER.png?v=2' },
        { key: 'ironman',   label: 'Ironman',   icon: '/shared/sprites/game-ranks/IRONMAN.png?v=2' },
        { key: 'hardcore',  label: 'Hardcore',  icon: '/shared/sprites/game-ranks/HARDCORE_IRONMAN.png?v=2' },
        { key: 'ultimate',  label: 'Ultimate',  icon: '/shared/sprites/game-ranks/ULTIMATE_IRONMAN.png?v=2' },
        { key: 'group',     label: 'Group',     icon: '/shared/sprites/game-ranks/GROUP_IRONMAN.png?v=2' },
        { key: 'perma',     label: 'Perma',     icon: '/shared/sprites/game-ranks/PERMA_IRONMAN.png?v=2' },
    ];

    const RATES = [
        { key: 'all',        label: 'All' },
        { key: 'standard',   label: 'Standard 25x', icon: '/shared/sprites/xp-rates/standard.png', crest: true },
        { key: 'adventurer', label: 'Adventurer 10x', icon: '/shared/sprites/xp-rates/adventurer.png', crest: true },
        { key: 'challenger', label: 'Challenger 3x', icon: '/shared/sprites/xp-rates/challenger.png', crest: true },
    ];

    // How many members a group has, on the group board
    const SIZES = [
        { key: 'all', label: 'All' },
        { key: '2',   label: '2 players' },
        { key: '3',   label: '3 players' },
        { key: '4',   label: '4 players' },
        { key: '5',   label: '5 players' },
    ];

    const DONATORS = [
        { key: 'all',         label: 'All',       icon: null },
        { key: 'sapphire',    label: 'Sapphire',  icon: '/shared/sprites/donator-ranks/SAPPHIRE.png?v=2' },
        { key: 'emerald',     label: 'Emerald',   icon: '/shared/sprites/donator-ranks/EMERALD.png?v=2' },
        { key: 'ruby',        label: 'Ruby',       icon: '/shared/sprites/donator-ranks/RUBY.png?v=2' },
        { key: 'diamond',     label: 'Diamond',    icon: '/shared/sprites/donator-ranks/DIAMOND.png?v=2' },
        { key: 'dragonstone', label: 'Dragonstone',   icon: '/shared/sprites/donator-ranks/DRAGONSTONE.png?v=2' },
        { key: 'onyx',        label: 'Onyx',       icon: '/shared/sprites/donator-ranks/ONYX.gif' },
        { key: 'zenyte',      label: 'Zenyte',     icon: '/shared/sprites/donator-ranks/ZENYTE.gif' },
        { key: 'eternal',     label: 'Eternal',    icon: '/shared/sprites/donator-ranks/ETERNAL.gif' },
        { key: 'ascendant',   label: 'Ascendant',  icon: '/shared/sprites/donator-ranks/ASCENDANT.gif' },
    ];

    const ROMAN = ['—', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

    // XP thresholds for grade tiers (0-10)
    const GRADE_THRESHOLDS = [
        0,            // 0 — Unranked
        50_000,       // I
        500_000,      // II
        2_000_000,    // III
        5_000_000,    // IV
        13_000_000,   // V
        30_000_000,   // VI
        50_000_000,   // VII
        100_000_000,  // VIII
        150_000_000,  // IX
        200_000_000,  // X — Max
    ];

    // Overall XP thresholds (much higher since it's sum of all skills)
    const OVERALL_GRADE_THRESHOLDS = [
        0,              // 0
        1_000_000,      // I
        10_000_000,     // II
        50_000_000,     // III
        150_000_000,    // IV
        400_000_000,    // V
        750_000_000,    // VI
        1_500_000_000,  // VII
        2_500_000_000,  // VIII
        3_500_000_000,  // IX
        4_600_000_000,  // X
    ];

    // Badge image maps
    const STAFF_BADGES = {
        OWNER:          '/shared/sprites/staff-ranks/OWNER.gif',
        CO_OWNER:       '/shared/sprites/staff-ranks/CO_OWNER.gif',
        DEVELOPER:      '/shared/sprites/staff-ranks/DEVELOPER.png?v=2',
        MANAGER:        '/shared/sprites/staff-ranks/MANAGER.png?v=2',
        ADMINISTRATOR:  '/shared/sprites/staff-ranks/ADMIN.png?v=2',
        HEAD_MODERATOR: '/shared/sprites/staff-ranks/HEAD_MOD.png?v=2',
        MODERATOR:      '/shared/sprites/staff-ranks/MOD.png?v=2',
        SUPPORT:        '/shared/sprites/staff-ranks/SUPPORT.png?v=2',
        YOUTUBER:       '/shared/sprites/staff-ranks/YOUTUBER.png?v=2',
    };

    const DONATOR_BADGES = {
        SAPPHIRE:    '/shared/sprites/donator-ranks/SAPPHIRE.png?v=2',
        EMERALD:     '/shared/sprites/donator-ranks/EMERALD.png?v=2',
        RUBY:        '/shared/sprites/donator-ranks/RUBY.png?v=2',
        DIAMOND:     '/shared/sprites/donator-ranks/DIAMOND.png?v=2',
        DRAGONSTONE: '/shared/sprites/donator-ranks/DRAGONSTONE.png?v=2',
        ONYX:        '/shared/sprites/donator-ranks/ONYX.gif',
        ZENYTE:      '/shared/sprites/donator-ranks/ZENYTE.gif',
        ETERNAL:     '/shared/sprites/donator-ranks/ETERNAL.gif',
        ASCENDANT:   '/shared/sprites/donator-ranks/ASCENDANT.gif',
    };

    const GAMEMODE_BADGES = {
        IRONMAN:          { name: 'Ironman',          src: '/shared/sprites/game-ranks/IRONMAN.png?v=2' },
        HARDCORE_IRONMAN: { name: 'Hardcore Ironman', src: '/shared/sprites/game-ranks/HARDCORE_IRONMAN.png?v=2' },
        ULTIMATE_IRONMAN: { name: 'Ultimate Ironman', src: '/shared/sprites/game-ranks/ULTIMATE_IRONMAN.png?v=2' },
        GROUP_IRONMAN:    { name: 'Group Ironman',    src: '/shared/sprites/game-ranks/GROUP_IRONMAN.png?v=2' },
        PERMA_IRONMAN:    { name: 'Perma Ironman',    src: '/shared/sprites/game-ranks/PERMA_IRONMAN.png?v=2' },
    };

    // === State ===
    const state = {
        skill: 'overall',
        category: 'skills',   // skills | bosses | activities
        tab: 'skills',        // the list the sidebar shows
        mode: 'all',
        rate: 'all',
        donator: 'all',
        size: 'all',
        sort: 'kills',        // a boss board's order: kills | time
        page: 1,
        limit: 15,
        totalPlayers: 0,
        players: [],
        loading: false,
    };

    // Client-side cache (60s TTL)
    const apiCache = new Map();
    const CACHE_TTL = 60_000;

    // Debounce timer
    let fetchTimer = null;

    // === DOM refs ===
    const $ = (sel) => document.querySelector(sel);
    const $$ = (sel) => document.querySelectorAll(sel);

    // What the Hub calls a skill
    const apiKey = skill => skill.api || skill.key;

    // Helper: build <img> tag for icons
    function iconImg(src, alt, cls) {
        return `<img src="${src}" alt="${escapeHtml(alt)}" class="${cls || 'icon-img'}" draggable="false">`;
    }

    // Adventurers profile base URL
    const ADVENTURERS_BASE = window.location.hostname === 'localhost'
        ? '/adventurers'
        : 'https://adventurers.elderos.io';

    // === Init ===
    document.addEventListener('DOMContentLoaded', () => {
        readUrl();

        // Backward compat: redirect ?player=X to adventurers profile
        if (new URLSearchParams(window.location.search).has('player')) {
            const name = new URLSearchParams(window.location.search).get('player');
            if (name) {
                window.location.href = `${ADVENTURERS_BASE}/${encodeURIComponent(name)}`;
                return;
            }
        }

        buildSidebar();
        buildModeTabs();
        buildRateChips();
        buildDonatorChips();
        bindEvents();
        fetchHiscores();
        routeCompare();
        window.addEventListener('popstate', routeCompare);
    });

    // === URL Sync ===
    function readUrl() {
        const p = new URLSearchParams(window.location.search);

        if (p.has('skill'))   state.skill   = p.get('skill');
        if (state.skill === 'augmentation') state.skill = 'artifice'; // links from before the rename
        if (state.skill.includes('-')) state.skill = state.skill.replace(/-/g, '_').replace('kree_arra', 'kreearra'); // old boss links
        state.sort = p.get('sort') === 'time' ? 'time' : 'kills';
        if (p.has('mode'))    state.mode    = p.get('mode');
        if (RATES.some(r => r.key === p.get('rate'))) state.rate = p.get('rate');
        if (p.has('donator')) state.donator = p.get('donator');
        if (SIZES.some(s => s.key === p.get('size'))) state.size = p.get('size');
        if (p.has('page'))    state.page    = parseInt(p.get('page'), 10) || 1;

        // Determine category from skill key
        if (BOSSES.some(b => b.key === state.skill)) {
            state.category = 'bosses';
        } else if (ACTIVITIES.some(a => a.key === state.skill)) {
            state.category = 'activities';
        } else {
            state.category = 'skills';
        }
        state.tab = state.category;
    }

    function updateUrl() {
        history.replaceState(null, '', boardUrl());
    }

    function boardUrl() {
        const p = new URLSearchParams();
        if (state.skill !== 'overall') p.set('skill', state.skill);
        if (state.mode !== 'all')      p.set('mode', state.mode);
        if (state.rate !== 'all')      p.set('rate', state.rate);
        if (state.donator !== 'all')   p.set('donator', state.donator);
        if (isBoss() && state.sort === 'time') p.set('sort', 'time');
        if (isGroups() && state.size !== 'all') p.set('size', state.size);
        if (state.page > 1)            p.set('page', state.page);
        const qs = p.toString();
        return window.location.pathname + (qs ? '?' + qs : '');
    }

    // === Build Sidebar ===
    // One list at a time, picked with the tabs on top. The open tab (state.tab) is only what the list shows:
    // the board on screen stays until an entry is clicked.
    const SIDEBAR_TABS = [
        { key: 'skills',     label: 'Skills',     icon: '/shared/sprites/skills/overall.png',       items: SKILLS },
        { key: 'bosses',     label: 'Bosses',     icon: '/shared/sprites/bosses/jad.png',           items: BOSSES },
        { key: 'activities', label: 'Activities', icon: '/shared/sprites/minigames/tournament.png', items: ACTIVITIES },
    ];

    function buildSidebar() {
        const sidebar = $('#sidebar');
        if (!sidebar) return;
        const open = SIDEBAR_TABS.find(t => t.key === state.tab) || SIDEBAR_TABS[0];

        let html = '<div class="sidebar-tabs" role="tablist" aria-label="Rankings">' +
            SIDEBAR_TABS.map(t =>
                `<button type="button" class="sidebar-tab${t === open ? ' active' : ''}${t.key === state.category ? ' current' : ''}" role="tab" aria-selected="${t === open}" data-tab="${t.key}">${iconImg(t.icon, '', 'sidebar-tab-icon')}<span>${t.label}</span></button>`
            ).join('') +
            '</div>';

        html += '<div class="sidebar-list" role="tabpanel">';
        for (const s of open.items) {
            const active = state.category === open.key && state.skill === s.key ? ' active' : '';
            html += `<div class="sidebar-item${active}" data-category="${open.key}" data-skill="${s.key}">
                ${iconImg(s.icon, s.name, 'sidebar-icon')}<span>${s.name}</span>
            </div>`;
        }
        html += '</div>';

        sidebar.innerHTML = html;
    }

    const isTournament = () => state.skill === 'tournament';
    const isBoss = () => state.category === 'bosses';
    // An activity board with one score per player (the tournament has its own columns)
    const isActivity = () => state.category === 'activities' && !isTournament();
    const boardEntry = () => (isBoss() ? BOSSES : ACTIVITIES).find(e => e.key === state.skill) || {};

    // Overall for Group Ironmen ranks whole groups; every other skill still ranks the players in them.
    const isGroups = () => state.category === 'skills' && state.skill === 'overall' && state.mode === 'group';

    // The columns of the table, and the filters: the tournament and group rankings have their own columns, the tournament no filters.
    function buildColumns() {
        const [third, fourth, fifth] = isTournament() ? ['Tier', 'Wins', 'Rating']
            : isBoss() ? ['', 'Best time', 'Kills']
            : isActivity() ? ['', '', boardEntry().unit || 'Score']
            : isGroups() ? ['Players', 'Avg. level', 'Avg. XP'] : ['Grade', 'Level', 'Experience'];
        const table = $('.hiscores-table');
        // A boss board has no grade column, an activity board no grade and no level column
        table.classList.toggle('no-grade', isBoss() || isActivity());
        table.classList.toggle('no-level', isActivity());
        table.classList.toggle('tournament', isTournament());       // keeps its Tier column on phones
        $('.hiscores-table .col-grade').textContent = third;
        // On a boss board the two headings pick the order: most kills or fastest kill
        const heading = (th, label, sort) => {
            th.classList.toggle('sortable', isBoss());
            th.classList.toggle('sorted', isBoss() && state.sort === sort);
            if (isBoss()) {
                th.dataset.sort = sort;
                th.title = sort === 'time' ? 'Order by fastest kill' : 'Order by most kills';
                th.innerHTML = `<button type="button" class="sort-btn">${label}</button>`;
            } else {
                delete th.dataset.sort;
                th.removeAttribute('title');
                th.textContent = label;
            }
        };
        heading($('.hiscores-table .col-level'), fourth, 'time');
        heading($('.hiscores-table .col-xp'), fifth, 'kills');
        $('.hiscores-table .col-grade').style.width = isTournament() ? '110px' : '70px';
        for (const id of ['#mode-tabs', '#rate-chips', '#donator-chips']) {
            const row = $(id);
            if (row) row.hidden = isTournament();
        }
        $('.hiscores-table th:nth-child(2)').textContent = isGroups() ? 'Group' : 'Player';
        buildDonatorChips();
    }

    // === Build Mode Tabs ===
    function buildModeTabs() {
        const container = $('#mode-tabs');
        if (!container) return;
        container.innerHTML = MODES.map(m =>
            `<button class="mode-tab${m.key === state.mode ? ' active' : ''}" data-mode="${m.key}">${m.icon ? iconImg(m.icon, m.label, 'tab-icon') : ''}${m.label}</button>`
        ).join('');
    }

    // === Filter dropdowns (XP rate, donator rank, group size) ===
    const CHEVRON = '<svg class="filter-dd-chevron" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const CHECK = '<svg class="filter-dd-check" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 6.5 5 9l4.5-5.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    // The picture in front of each filter's name
    const FILTER_ICONS = {
        rate:    '/shared/sprites/skills/overall.png',
        donator: '/shared/sprites/donator-ranks/ETERNAL.gif',
        size:    '/shared/sprites/game-ranks/GROUP_IRONMAN.png?v=2',
    };

    // kind is the data attribute the option carries: rate, donator or size
    function dropdownHtml(kind, label, options, current) {
        const picked = options.find(o => o.key === current) || options[0];
        const face = o => `${o.icon ? iconImg(o.icon, '', o.crest ? 'chip-icon chip-crest' : 'chip-icon') : ''}<span class="filter-dd-text">${o.label}</span>`;
        return `<div class="filter-dd${picked.key !== 'all' ? ' filtered' : ''}">` +
                `<button type="button" class="filter-dd-btn" aria-haspopup="listbox" aria-expanded="false">` +
                    `<span class="filter-label" id="dd-label-${kind}">${FILTER_ICONS[kind] ? iconImg(FILTER_ICONS[kind], '', 'chip-icon') : ''}${label}</span>` +
                    `<span class="filter-dd-value">${face(picked)}</span>${CHEVRON}` +
                `</button>` +
                `<div class="filter-dd-menu" role="listbox" aria-labelledby="dd-label-${kind}">` +
                    options.map(o =>
                        `<button type="button" class="filter-dd-option${o.key === picked.key ? ' active' : ''}" role="option" aria-selected="${o.key === picked.key}" data-${kind}="${o.key}">${face(o)}${CHECK}</button>`
                    ).join('') +
                `</div>` +
            `</div>`;
    }

    function closeDropdowns(except) {
        for (const dd of $$('.filter-dd.open')) {
            if (dd === except) continue;
            dd.classList.remove('open');
            dd.querySelector('.filter-dd-btn').setAttribute('aria-expanded', 'false');
        }
    }

    function buildRateChips() {
        const container = $('#rate-chips');
        if (!container) return;
        container.innerHTML = dropdownHtml('rate', 'XP rate', RATES, state.rate);
    }

    function buildDonatorChips() {
        const container = $('#donator-chips');
        if (!container) return;
        container.innerHTML = isGroups()
            ? dropdownHtml('size', 'Group size', SIZES, state.size)
            : dropdownHtml('donator', 'Donator', DONATORS, state.donator);
    }

    // === Bind Events ===
    let eventsBound = false;
    function bindEvents() {
        if (eventsBound) return;
        eventsBound = true;

        // Sidebar clicks
        document.addEventListener('click', (e) => {
            const tab = e.target.closest('.sidebar-tab');
            if (tab) {
                state.tab = tab.dataset.tab;
                buildSidebar();
                $(`.sidebar-tab[data-tab="${state.tab}"]`).focus();
                return;
            }
            const sort = e.target.closest('.hiscores-table th.sortable');
            if (sort && sort.dataset.sort && sort.dataset.sort !== state.sort) {
                state.sort = sort.dataset.sort;
                state.page = 1;
                updateUrl();
                debouncedFetch();
                return;
            }
            const item = e.target.closest('.sidebar-item');
            if (item) {
                closeCompare();
                state.category = item.dataset.category;
                state.skill = item.dataset.skill;
                state.sort = 'kills';
                state.page = 1;
                buildSidebar();
                buildModeTabs();
                buildDonatorChips();
                updateUrl();
                debouncedFetch();
            }
        });

        // Mode tab clicks
        document.addEventListener('click', (e) => {
            const tab = e.target.closest('.mode-tab');
            if (tab) {
                state.mode = tab.dataset.mode;
                state.page = 1;
                buildModeTabs();
                updateUrl();
                debouncedFetch();
            }
        });

        // Filter dropdowns: open and close, pick an option
        document.addEventListener('click', (e) => {
            const btn = e.target.closest('.filter-dd-btn');
            if (btn) {
                const dd = btn.parentElement;
                closeDropdowns(dd);
                const open = dd.classList.toggle('open');
                btn.setAttribute('aria-expanded', String(open));
                return;
            }
            const opt = e.target.closest('.filter-dd-option');
            if (!opt) {
                closeDropdowns();
                return;
            }
            if (opt.dataset.rate) state.rate = opt.dataset.rate;
            else if (opt.dataset.size) state.size = opt.dataset.size;
            else state.donator = opt.dataset.donator;
            const row = opt.closest('.filter-row');
            state.page = 1;
            buildRateChips();
            buildDonatorChips();
            if (row) row.querySelector('.filter-dd-btn').focus();
            updateUrl();
            debouncedFetch();
        });

        // Keyboard: Escape closes, the arrow keys move through the options
        document.addEventListener('keydown', (e) => {
            const dd = e.target.closest && e.target.closest('.filter-dd');
            if (!dd) return;
            const btn = dd.querySelector('.filter-dd-btn');
            if (e.key === 'Escape') {
                if (dd.classList.contains('open')) { closeDropdowns(); btn.focus(); }
                return;
            }
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
            e.preventDefault();
            const opts = [...dd.querySelectorAll('.filter-dd-option')];
            if (!dd.classList.contains('open')) {
                closeDropdowns();
                dd.classList.add('open');
                btn.setAttribute('aria-expanded', 'true');
                (dd.querySelector('.filter-dd-option.active') || opts[0]).focus();
                return;
            }
            const at = opts.indexOf(document.activeElement);
            const next = e.key === 'Home' ? 0 : e.key === 'End' ? opts.length - 1
                : at < 0 ? opts.findIndex(o => o.classList.contains('active'))
                : Math.max(0, Math.min(opts.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
            opts[Math.max(0, next)].focus();
        });

        // Leaving a dropdown with Tab closes it
        document.addEventListener('focusin', (e) => {
            const open = $('.filter-dd.open');
            if (open && !open.contains(e.target)) closeDropdowns();
        });

        // Pagination clicks
        document.addEventListener('click', (e) => {
            const btn = e.target.closest('.page-btn');
            if (btn && !btn.disabled) {
                const page = parseInt(btn.dataset.page, 10);
                if (!isNaN(page) && page !== state.page) {
                    state.page = page;
                    updateUrl();
                    fetchHiscores();
                    const tw = $('.table-wrapper');
                    if (tw) tw.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
            }
        });

        // Table row click → open adventurers profile
        document.addEventListener('click', (e) => {
            const link = e.target.closest('.player-link');
            if (link) { /* let normal navigation happen */ return; }
            const vs = e.target.closest('.row-compare');
            if (vs) { pickForCompare(vs.closest('tr').dataset.username); return; }
            const row = e.target.closest('tr[data-username]');
            if (row) window.location.href = `${ADVENTURERS_BASE}/${encodeURIComponent(row.dataset.username)}`;
        });

        // Player search → navigate to adventurers profile
        const searchBtn = $('#search-btn');
        const searchInput = $('#search-input');
        if (searchBtn) searchBtn.addEventListener('click', doPlayerSearch);
        if (searchInput) searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') doPlayerSearch();
        });

        // Mobile search
        const mSearchBtn = $('#m-search-btn');
        const mSearchInput = $('#m-search-input');
        if (mSearchBtn) mSearchBtn.addEventListener('click', doMobileSearch);
        if (mSearchInput) mSearchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') doMobileSearch();
        });

        // Jump to rank
        const jumpBtn = $('#jump-btn');
        const jumpInput = $('#jump-input');
        if (jumpBtn) jumpBtn.addEventListener('click', doJump);
        if (jumpInput) jumpInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') doJump();
        });

        // Compare: the form beside the board and the one in the view itself
        $$('.compare-form').forEach(form => form.addEventListener('submit', (e) => {
            e.preventDefault();
            startCompare(form.elements.a.value, form.elements.b.value);
        }));
        if (typeof NameSuggest !== 'undefined') {
            const url = `${API_BASE}/profile`;
            for (const input of [$('#search-input'), $('#m-search-input')]) NameSuggest.attach(input, { url, onPick: goToProfile });
            $$('.compare-form .search-input').forEach(input => NameSuggest.attach(input, { url }));
        }
        const mCompareBtn = $('#m-compare-btn');
        if (mCompareBtn) mCompareBtn.addEventListener('click', () => {
            showCompare('', '');
            $('.cmp-form').elements.a.focus();
        });
        const backBtn = $('#compare-back');
        if (backBtn) backBtn.addEventListener('click', () => {
            closeCompare();
            history.pushState(null, '', boardUrl());
        });
    }

    // === Compare two players ===
    let compareRun = 0; // only the newest comparison may draw
    let comparePick = null; // the first player picked with a row's "vs" button

    // A row's "vs" button: the first click remembers the player, the second compares the two
    function pickForCompare(name) {
        if (comparePick && comparePick.toLowerCase() !== name.toLowerCase()) {
            const first = comparePick;
            comparePick = null;
            startCompare(first, name);
            return;
        }
        comparePick = name;
        $$('.compare-form').forEach(form => { form.elements.a.value = name; form.elements.b.value = ''; });
        showToast(`Now press "vs" on the player to compare with ${name}.`);
    }

    // Opens or closes the comparison as the address says
    function routeCompare() {
        const p = new URLSearchParams(window.location.search);
        if (!p.has('compare')) { closeCompare(); return; }
        showCompare(CompareModel.clean(p.get('compare')), CompareModel.clean(p.get('vs')));
    }

    // From a form: checks the names, then puts the comparison in the address
    function startCompare(first, second) {
        const a = CompareModel.clean(first);
        const b = CompareModel.clean(second);
        const problem = CompareModel.problem(a, b);
        if (problem) {
            showToast(problem === 'same' ? 'Pick two different players.' : 'Enter two player names.');
            return;
        }
        history.pushState(null, '', window.location.pathname + CompareModel.query(a, b));
        showCompare(a, b);
    }

    function closeCompare() {
        compareRun++;
        $('.content-panel').classList.remove('comparing');
    }

    async function showCompare(a, b) {
        const run = ++compareRun;
        $('.content-panel').classList.add('comparing');
        $$('.compare-form').forEach(form => { form.elements.a.value = a; form.elements.b.value = b; });
        const body = $('#compare-body');

        const problem = CompareModel.problem(a, b);
        if (problem) {
            // One name comes from a profile's Compare button: ask for the other
            const one = a || b;
            body.innerHTML = compareMessage('Compare Players',
                problem === 'same' ? 'Pick two different players.'
                    : one ? `Enter a second player to compare with ${one}.`
                    : 'Enter two player names to see their skills side by side.');
            const form = [...$$('.compare-form')].find(f => f.offsetParent !== null);
            if (form && problem === 'missing') form.elements[a ? 'b' : 'a'].focus();
            return;
        }

        body.innerHTML = `<div class="table-wrapper"><div class="cmp-loading">${'<div class="skeleton-bone"></div>'.repeat(8)}</div></div>`;
        try {
            const [first, second] = await Promise.all([fetchPlayer(a), fetchPlayer(b)]);
            if (run !== compareRun) return;
            const unavailable = CompareModel.unavailable([[a, first], [b, second]]);
            if (unavailable) {
                body.innerHTML = compareMessage(unavailable.title, unavailable.text);
            } else if (first.accountId === second.accountId) {
                body.innerHTML = compareMessage('Compare Players', 'Pick two different players.');
            } else {
                body.innerHTML = renderCompare(first, second);
            }
        } catch (err) {
            if (run !== compareRun) return;
            console.error('Compare fetch failed:', err);
            body.innerHTML = compareMessage('Error', 'Unable to load these players. Please try again.', true);
            body.querySelector('.state-btn').addEventListener('click', () => showCompare(a, b));
        }
    }

    // A player's skills with their ranks; null when there is no such player, { hidden: true } for staff (on no board)
    async function fetchPlayer(name) {
        const cacheKey = `player:${name.toLowerCase()}`;
        const cached = apiCache.get(cacheKey);
        if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.data;
        const res = await fetch(`${API_BASE}/hiscores/player/${encodeURIComponent(name)}`);
        if (res.status !== 404 && !res.ok) throw new Error(`HTTP ${res.status}`);
        let data = await res.json().catch(() => null);
        if (res.status === 404) data = data && data.error === 'staff_hidden' ? { hidden: true } : null;
        apiCache.set(cacheKey, { data, ts: Date.now() });
        return data;
    }

    function compareMessage(title, text, retry) {
        return `<div class="table-wrapper"><div class="state-message">
            <div class="state-title">${escapeHtml(title)}</div>
            <div class="state-desc">${escapeHtml(text)}</div>
            ${retry ? '<button class="state-btn" type="button">Retry</button>' : ''}
        </div></div>`;
    }

    function renderCompare(a, b) {
        const { rows, ahead } = CompareModel.compare(a, b, SKILLS.map(apiKey));

        const head = (player, side, other) => {
            const overall = CompareModel.stat(player, 'overall');
            const wins = ahead[side];
            return `<div class="cmp-player${wins > ahead[other] ? ' cmp-leads' : ''}">
                <div class="player-cell">
                    <a href="${ADVENTURERS_BASE}/${encodeURIComponent(player.username)}" class="player-link">
                        ${renderBadges(player)}<span class="player-name">${escapeHtml(player.username)}</span>
                    </a>
                    ${renderTags(player)}
                </div>
                <div class="cmp-player-sub">${overall
                    ? `Total level ${formatNumber(overall.level)}${overall.rank ? ` · Rank #${formatNumber(overall.rank)}` : ''}`
                    : 'Has not played yet'}</div>
                <div class="cmp-wins"><span class="cmp-wins-count">${wins}</span> ${wins === 1 ? 'skill' : 'skills'} ahead</div>
            </div>`;
        };

        // One player's three cells of a row, mirrored for the right-hand player
        const cells = (stat, won, diff, mirrored) => {
            const cls = won ? ' cmp-win' : '';
            const list = [
                `<td class="cmp-rank${cls}">${stat && stat.rank ? '#' + formatNumber(stat.rank) : '—'}</td>`,
                `<td class="cmp-xp${cls}">${stat ? formatNumber(stat.xp) : '—'}${won && diff ? `<span class="cmp-diff">+${formatNumber(diff)}</span>` : ''}</td>`,
                `<td class="cmp-level${cls}">${stat ? formatNumber(stat.level) : '—'}</td>`,
            ];
            return (mirrored ? list.reverse() : list).join('');
        };

        const body = rows.map(row => {
            const skill = SKILLS.find(s => apiKey(s) === row.key);
            // Overall can be won on total level with less experience: no gap to show then
            const more = (row.a ? row.a.xp : 0) > (row.b ? row.b.xp : 0) ? 'a' : 'b';
            const gap = side => (side === more ? row.diff : 0);
            return `<tr class="${row.key === 'overall' ? 'cmp-overall' : ''}">
                ${cells(row.a, row.lead === 'a', gap('a'), false)}
                <td class="cmp-skill">${iconImg(skill.icon, '', 'sidebar-icon')}<span>${skill.name}</span></td>
                ${cells(row.b, row.lead === 'b', gap('b'), true)}
            </tr>`;
        }).join('');

        return `
            <div class="cmp-head">
                ${head(a, 'a', 'b')}
                <div class="cmp-vs">vs${ahead.tie ? `<span class="cmp-ties">${ahead.tie} tied</span>` : ''}</div>
                ${head(b, 'b', 'a')}
            </div>
            <div class="table-wrapper"><div class="table-container">
                <table class="hiscores-table cmp-table">
                    <thead><tr>
                        <th class="cmp-rank">Rank</th><th class="cmp-xp">Experience</th><th class="cmp-level">Level</th>
                        <th class="cmp-skill">Skill</th>
                        <th class="cmp-level">Level</th><th class="cmp-xp">Experience</th><th class="cmp-rank">Rank</th>
                    </tr></thead>
                    <tbody>${body}</tbody>
                </table>
            </div></div>${renderCompareBosses(a, b)}`;
    }

    // Boss kills side by side, for every boss either player has killed; nothing when neither has any
    function renderCompareBosses(a, b) {
        const rows = CompareModel.bosses(a, b);
        if (!rows.length) return '';
        const cells = (boss, won, diff, mirrored) => {
            const cls = won ? ' cmp-win' : '';
            const list = [
                `<td class="cmp-rank${cls}">${boss ? CompareModel.ticksToTime(boss.bestTicks) : '—'}</td>`,
                `<td class="cmp-xp${cls}">${boss ? formatNumber(boss.kills) : '—'}${won && diff ? `<span class="cmp-diff">+${formatNumber(diff)}</span>` : ''}</td>`,
            ];
            return (mirrored ? list.reverse() : list).join('');
        };
        const body = rows.map(row => {
            const known = BOSSES.find(e => e.key === row.key);
            return `<tr>
                ${cells(row.a, row.lead === 'a', row.diff, false)}
                <td class="cmp-skill">${known ? iconImg(known.icon, '', 'sidebar-icon') : ''}<span>${escapeHtml(row.name)}</span></td>
                ${cells(row.b, row.lead === 'b', row.diff, true)}
            </tr>`;
        }).join('');
        return `
            <div class="table-wrapper cmp-bosses"><div class="table-container">
                <table class="hiscores-table cmp-table">
                    <thead><tr>
                        <th class="cmp-rank">Best time</th><th class="cmp-xp">Kills</th>
                        <th class="cmp-skill">Boss</th>
                        <th class="cmp-xp">Kills</th><th class="cmp-rank">Best time</th>
                    </tr></thead>
                    <tbody>${body}</tbody>
                </table>
            </div></div>`;
    }

    function goToProfile(username) {
        window.location.href = `${ADVENTURERS_BASE}/${encodeURIComponent(username)}`;
    }

    function doPlayerSearch() {
        const input = $('#search-input');
        if (!input) return;
        const name = input.value.trim();
        if (name) goToProfile(name);
    }

    function doMobileSearch() {
        const input = $('#m-search-input');
        if (!input) return;
        const name = input.value.trim();
        if (name) goToProfile(name);
    }

    function doJump() {
        const input = $('#jump-input');
        if (!input) return;
        const rank = parseInt(input.value, 10);
        if (!rank || rank < 1) return;
        state.page = Math.ceil(rank / state.limit);
        updateUrl();
        fetchHiscores();
    }

    // === Debounced Fetch ===
    function debouncedFetch() {
        clearTimeout(fetchTimer);
        fetchTimer = setTimeout(fetchHiscores, 200);
    }

    // === API Calls ===
    async function fetchHiscores() {
        buildColumns();
        const scores = isBoss() || isActivity();
        const cacheKey = `${state.skill}:${isBoss() ? state.sort : ''}:${state.mode}:${state.rate}:${isGroups() ? 'size' + state.size : state.donator}:${state.page}:${state.limit}`;
        const cached = apiCache.get(cacheKey);
        if (cached && Date.now() - cached.ts < CACHE_TTL) {
            applyLeaderboardData(cached.data);
            return;
        }

        setLoading(true);

        const params = new URLSearchParams({
            skill: apiKey(SKILLS.find(s => s.key === state.skill) || { key: state.skill }),
            mode: state.mode,
            rate: state.rate,
            donator: state.donator,
            page: state.page,
            limit: state.limit,
        });

        try {
            if (scores) {
                params.delete('skill');
                params.set(isBoss() ? 'boss' : 'activity', state.skill);
                if (isBoss()) params.set('sort', state.sort);
            }
            const res = await fetch(isTournament()
                ? `${API_BASE}/hiscores/tournament?page=${state.page}&limit=${state.limit}`
                : scores
                ? `${API_BASE}/hiscores/${isBoss() ? 'bosses' : 'activities'}?${params}`
                : isGroups()
                ? `${API_BASE}/hiscores/groups?size=${state.size}&rate=${state.rate}&page=${state.page}&limit=${state.limit}`
                : `${API_BASE}/hiscores?${params}`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            apiCache.set(cacheKey, { data, ts: Date.now() });
            applyLeaderboardData(data);
        } catch (err) {
            console.error('Hiscores fetch failed:', err);
            renderErrorState('Unable to load hiscores. Please try again.', fetchHiscores);
        } finally {
            setLoading(false);
        }
    }

    function applyLeaderboardData(data) {
        // A Hub from before these boards answers "not available"
        if (data.available === false) {
            renderComingSoon();
            updatePlayerCount('—');
            return;
        }
        if (data.groups) {
            state.totalPlayers = data.totalGroups || 0;
            $('#player-unit').textContent = state.totalPlayers === 1 ? 'group' : 'groups';
            updatePlayerCount(state.totalPlayers.toLocaleString());
            renderGroups(data.groups);
            renderPagination(state.totalPlayers, state.page, state.limit, 'group');
            return;
        }
        $('#player-unit').textContent = 'adventurers';
        state.totalPlayers = data.totalPlayers || 0;
        state.players = data.players || [];
        updatePlayerCount(state.totalPlayers.toLocaleString());
        renderTable(state.players);
        renderPagination(state.totalPlayers, state.page, state.limit);
    }

    // === Rendering ===
    function renderTable(players) {
        const tbody = $('#table-body');
        if (!tbody) return;

        if (!players || players.length === 0) {
            renderEmptyState(isTournament() ? 'Nobody has a tournament rank yet. It takes 3 fights.'
                : (isBoss() || isActivity()) && !filtered() ? (isBoss()
                    ? (state.sort === 'time' ? `Nobody has a timed ${boardEntry().name} kill yet.` : `Nobody has killed ${boardEntry().name} yet.`)
                    : 'Nobody is on this board yet.')
                : 'No players found matching these filters.');
            return;
        }

        const isOverall = state.skill === 'overall';
        tbody.innerHTML = players.map(p => {
            const rowClass = getRowClass(p.rank);
            return `<tr class="${rowClass}${p.fallen ? ' fallen' : ''}" data-username="${escapeHtml(p.username)}">
                <td class="rank-cell">${renderRank(p.rank)}</td>
                <td>
                    <div class="player-cell">
                        <a href="${ADVENTURERS_BASE}/${encodeURIComponent(p.username)}" class="player-link">
                            ${renderBadges(p)}<span class="player-name">${escapeHtml(p.username)}</span>
                        </a>
                        ${renderTags(p)}
                        <button class="row-compare" type="button" title="Compare this player with another">vs</button>
                    </div>
                </td>
                ${isTournament() ? renderTournamentCells(p) : isBoss() || isActivity() ? renderScoreCells(p) : `<td class="grade-cell">${renderGrade(p.xp, isOverall)}</td>
                <td class="level-cell">${formatNumber(p.level)}</td>
                <td class="xp-cell">${formatNumber(p.xp)}</td>`}
            </tr>`;
        }).join('');
    }

    function renderGroups(groups) {
        const tbody = $('#table-body');
        if (!tbody) return;
        if (groups.length === 0) {
            renderEmptyState('No groups found. A group needs at least 2 players to be ranked.');
            return;
        }
        tbody.innerHTML = groups.map(g => `<tr class="${getRowClass(g.rank)} group-row">
                <td class="rank-cell">${renderRank(g.rank)}</td>
                <td>
                    <div class="player-cell">
                        ${renderBadges({ gameMode: 'GROUP_IRONMAN' })}<span class="player-name">${escapeHtml(g.name)}</span>
                        ${renderTags(g)}
                    </div>
                    <div class="group-members">${g.members.map(m =>
                        `<a href="${ADVENTURERS_BASE}/${encodeURIComponent(m)}" class="player-link">${escapeHtml(m)}</a>`).join('')}</div>
                </td>
                <td class="grade-cell">${g.members.length}</td>
                <td class="level-cell">${formatNumber(g.level)}</td>
                <td class="xp-cell">${formatNumber(g.xp)}</td>
            </tr>`).join('');
    }

    // A boss board's best time and kills; an activity board's one score
    function renderScoreCells(p) {
        return `<td class="grade-cell"></td>
                <td class="level-cell${isBoss() && state.sort === 'time' ? ' sorted-cell' : ''}">${isBoss() ? CompareModel.ticksToTime(p.bestTicks) : ''}</td>
                <td class="xp-cell${isBoss() && state.sort === 'time' ? '' : ' sorted-cell'}">${formatNumber(p.score)}</td>`;
    }

    const filtered = () => state.mode !== 'all' || state.rate !== 'all' || state.donator !== 'all';

    function renderTournamentCells(p) {
        const tier = escapeHtml(p.tier);
        const titles = p.titles > 0 ? ` title="${p.titles} tournament win${p.titles === 1 ? '' : 's'}"` : '';
        return `<td class="grade-cell"><span class="tier tier-${tier.toLowerCase()}"${titles}>${tier}</span></td>
                <td class="level-cell">${formatNumber(p.wins)} / ${formatNumber(p.fights)}</td>
                <td class="xp-cell" title="Best: ${formatNumber(p.best)}">${formatNumber(p.rating)}</td>`;
    }

    function renderSkeletons() {
        const tbody = $('#table-body');
        if (!tbody) return;
        tbody.innerHTML = Array.from({ length: state.limit }, () =>
            `<tr class="skeleton-row">
                <td><div class="skeleton-bone w-sm"></div></td>
                <td><div class="skeleton-bone w-lg"></div></td>
                <td><div class="skeleton-bone w-sm" style="margin:0 auto"></div></td>
                <td><div class="skeleton-bone w-xl" style="margin-left:auto"></div></td>
                <td><div class="skeleton-bone w-md" style="margin-left:auto"></div></td>
            </tr>`
        ).join('');
    }

    function renderEmptyState(message) {
        const tbody = $('#table-body');
        if (!tbody) return;
        tbody.innerHTML = `<tr><td colspan="5">
            <div class="state-message">
                <div class="state-title">No Results</div>
                <div class="state-desc">${escapeHtml(message)}</div>
                <button class="state-btn" type="button">Clear Filters</button>
            </div>
        </td></tr>`;
        // Listener attached here, not with onclick="", so it works under CSP script-src 'self'.
        tbody.querySelector('.state-btn').addEventListener('click', () => window.Hiscores.clearFilters());
        const pag = $('#pagination');
        if (pag) pag.innerHTML = '';
    }

    function renderErrorState(message, retryFn) {
        const tbody = $('#table-body');
        if (!tbody) return;
        tbody.innerHTML = `<tr><td colspan="5">
            <div class="state-message">
                <div class="state-title">Error</div>
                <div class="state-desc">${escapeHtml(message)}</div>
                <button class="state-btn" id="retry-btn">Retry</button>
            </div>
        </td></tr>`;
        const btn = document.getElementById('retry-btn');
        if (btn && retryFn) btn.addEventListener('click', retryFn);
    }

    function renderComingSoon() {
        const tbody = $('#table-body');
        if (!tbody) return;
        const label = state.category === 'bosses' ? 'Boss boards' : 'Activity boards';
        tbody.innerHTML = `<tr><td colspan="5">
            <div class="state-message">
                <div class="state-title">Coming Soon</div>
                <div class="state-desc">${label} arrive with the next update.</div>
            </div>
        </td></tr>`;
        const pag = $('#pagination');
        if (pag) pag.innerHTML = '';
    }

    function renderPagination(total, page, limit, unit = 'player') {
        const container = $('#pagination');
        if (!container) return;

        const totalPages = Math.max(1, Math.ceil(total / limit));

        if (totalPages <= 1) {
            container.innerHTML = `<div class="pagination-info">Showing ${total} ${unit}${total !== 1 ? 's' : ''}</div><div></div>`;
            return;
        }

        const start = (page - 1) * limit + 1;
        const end = Math.min(page * limit, total);

        let buttons = '';

        // Prev
        buttons += `<button class="page-btn nav-arrow" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>&#8249;</button>`;

        // Page numbers — show at most 7 buttons
        const pages = getPageNumbers(page, totalPages, 7);
        for (const p of pages) {
            if (p === '...') {
                buttons += `<span class="page-btn" style="cursor:default;border:none;opacity:0.5">&#8230;</span>`;
            } else {
                buttons += `<button class="page-btn${p === page ? ' active' : ''}" data-page="${p}">${p}</button>`;
            }
        }

        // Next
        buttons += `<button class="page-btn nav-arrow" data-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>&#8250;</button>`;

        container.innerHTML = `
            <div class="pagination-info">Showing ${start}–${end} of ${total.toLocaleString()}</div>
            <div class="pagination-buttons">${buttons}</div>
        `;
    }

    // === Helpers ===

    function getGrade(xp, isOverall) {
        const thresholds = isOverall ? OVERALL_GRADE_THRESHOLDS : GRADE_THRESHOLDS;
        let grade = 0;
        for (let i = thresholds.length - 1; i >= 0; i--) {
            if (xp >= thresholds[i]) { grade = i; break; }
        }
        return grade;
    }

    function renderGrade(xp, isOverall) {
        const grade = getGrade(xp, isOverall);
        return `<span class="grade-pill g${grade}"><span class="numeral">${ROMAN[grade]}</span></span>`;
    }

    function renderRank(rank) {
        if (rank === 1) return `<span class="rank-medal gold">1</span>`;
        if (rank === 2) return `<span class="rank-medal silver">2</span>`;
        if (rank === 3) return `<span class="rank-medal bronze">3</span>`;
        return rank.toLocaleString();
    }

    function getRowClass(rank) {
        if (rank === 1) return 'r1';
        if (rank === 2) return 'r2';
        if (rank === 3) return 'r3';
        return '';
    }

    // The icons in front of a name, in the game's order: staff rank, game mode, donator rank
    function renderBadges(player) {
        let html = '';

        // Staff badge (image)
        if (player.staffRole) {
            const src = STAFF_BADGES[player.staffRole.toUpperCase()];
            if (src) html += `<img src="${src}" alt="${player.staffRole}" class="badge-icon" title="${player.staffRole}">`;
        }

        // Game mode badge (image)
        if (player.gameMode) {
            const mode = GAMEMODE_BADGES[player.gameMode.toUpperCase()];
            if (mode) html += `<img src="${mode.src}" alt="${mode.name}" class="badge-icon" title="${mode.name}">`;
        }

        // Donator badge (image)
        if (player.donatorRank) {
            const src = DONATOR_BADGES[player.donatorRank.toUpperCase()];
            if (src) html += `<img src="${src}" alt="${player.donatorRank}" class="badge-icon" title="${player.donatorRank}">`;
        }

        return html ? `<span class="player-badges">${html}</span>` : '';
    }

    // After the name: the crest of a slower XP rate, and small text tags: a fallen Hardcore, a Perma Ironman's deaths
    function renderTags(player) {
        let html = '';
        if (player.xpRate === 'ADVENTURER') html += '<img src="/shared/sprites/xp-rates/adventurer.png" alt="Adventurer 10x" title="Adventurer XP rate (10x)" class="rate-crest" draggable="false">';
        if (player.xpRate === 'CHALLENGER') html += '<img src="/shared/sprites/xp-rates/challenger.png" alt="Challenger 3x" title="Challenger XP rate (3x)" class="rate-crest" draggable="false">';
        if (player.fallen) html += '<span class="tag tag-fallen" title="Lost their Hardcore status; shown as they were when they died">Fallen</span>';
        if (player.deaths != null) {
            const deaths = Number(player.deaths);
            html += deaths === 0
                ? '<span class="tag tag-deathless">Deathless</span>'
                : `<span class="tag">${formatNumber(deaths)} death${deaths === 1 ? '' : 's'}</span>`;
        }
        return html;
    }

    function formatNumber(n) {
        if (n == null) return '—';
        return Number(n).toLocaleString();
    }

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    function setLoading(isLoading) {
        state.loading = isLoading;
        const loader = $('#top-loader');
        if (loader) loader.classList.toggle('active', isLoading);
        const tw = $('.table-wrapper');
        if (tw) tw.classList.toggle('loading', isLoading);
        if (isLoading) renderSkeletons();
    }

    function updatePlayerCount(text) {
        const el = $('#player-count');
        if (el) el.textContent = text;
    }

    function getPageNumbers(current, total, maxButtons) {
        if (total <= maxButtons) {
            return Array.from({ length: total }, (_, i) => i + 1);
        }

        const pages = [];
        const half = Math.floor(maxButtons / 2);

        pages.push(1);

        let start = Math.max(2, current - half + 1);
        let end = Math.min(total - 1, current + half - 1);

        if (current <= half) {
            end = Math.min(total - 1, maxButtons - 2);
        }
        if (current > total - half) {
            start = Math.max(2, total - maxButtons + 3);
        }

        if (start > 2) pages.push('...');
        for (let i = start; i <= end; i++) pages.push(i);
        if (end < total - 1) pages.push('...');

        pages.push(total);
        return pages;
    }

    function showToast(message) {
        let toast = document.querySelector('.toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.className = 'toast';
            document.body.appendChild(toast);
        }
        toast.textContent = message;
        toast.classList.add('show');
        setTimeout(() => toast.classList.remove('show'), 3000);
    }

    // === Public API ===
    window.Hiscores = {
        clearFilters() {
            state.skill = 'overall';
            state.category = 'skills';
            state.tab = 'skills';
            state.mode = 'all';
            state.rate = 'all';
            state.donator = 'all';
            state.size = 'all';
            state.page = 1;
            buildSidebar();
            buildModeTabs();
            buildRateChips();
            buildDonatorChips();
            updateUrl();
            fetchHiscores();
        }
    };

})();
