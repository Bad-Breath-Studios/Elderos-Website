/* ================================================================
   Elderos Adventurers — profile page core
   Shared helpers (window.Profile), landing page, 404, header, tab bar.
   Each tab lives in its own tab-<name>.js and registers itself in Profile.tabs.
   ================================================================ */
(function () {
    'use strict';

    const { formatNumber, formatShort, formatPlaytime } = ProfileModel;

    // === Config ===
    const API_BASE = (() => {
        const h = window.location.hostname;
        if (h === 'localhost' || h === '127.0.0.1') {
            // Tests only: ?api=http://127.0.0.1:<port> points the page at a stub. Never read on the real site.
            const api = new URLSearchParams(window.location.search).get('api');
            if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(api || '')) return api;
        }
        if (h === 'localhost' || h === '127.0.0.1' || h === '' || window.location.protocol === 'file:')
            return 'http://localhost:8084';
        return 'https://api.elderos.io';
    })();

    // OSRS skill display order (3-column grid, reads left→right, top→bottom)
    const SKILLS = [
        { key: 'attack',       name: 'Attack',        icon: '/shared/sprites/skills/attack.png' },
        { key: 'hitpoints',    name: 'Hitpoints',     icon: '/shared/sprites/skills/constitution.png' },
        { key: 'mining',       name: 'Mining',        icon: '/shared/sprites/skills/mining.png' },
        { key: 'strength',     name: 'Strength',      icon: '/shared/sprites/skills/strength.png' },
        { key: 'agility',      name: 'Agility',       icon: '/shared/sprites/skills/agility.png' },
        { key: 'smithing',     name: 'Smithing',      icon: '/shared/sprites/skills/smithing.png' },
        { key: 'defence',      name: 'Defence',       icon: '/shared/sprites/skills/defence.png' },
        { key: 'herblore',     name: 'Herblore',      icon: '/shared/sprites/skills/herblore.png' },
        { key: 'fishing',      name: 'Fishing',       icon: '/shared/sprites/skills/fishing.png' },
        { key: 'ranged',       name: 'Ranged',        icon: '/shared/sprites/skills/range.png' },
        { key: 'thieving',     name: 'Thieving',      icon: '/shared/sprites/skills/thieving.png' },
        { key: 'cooking',      name: 'Cooking',       icon: '/shared/sprites/skills/cooking.png' },
        { key: 'prayer',       name: 'Prayer',        icon: '/shared/sprites/skills/prayer.png' },
        { key: 'crafting',     name: 'Crafting',      icon: '/shared/sprites/skills/crafting.png' },
        { key: 'firemaking',   name: 'Firemaking',    icon: '/shared/sprites/skills/firemaking.png' },
        { key: 'magic',        name: 'Magic',         icon: '/shared/sprites/skills/magic.png' },
        { key: 'fletching',    name: 'Fletching',     icon: '/shared/sprites/skills/fletching.png' },
        { key: 'woodcutting',  name: 'Woodcutting',   icon: '/shared/sprites/skills/woodcutting.png' },
        { key: 'runecraft',    name: 'Runecraft',     icon: '/shared/sprites/skills/runecrafting.png' },
        { key: 'slayer',       name: 'Slayer',        icon: '/shared/sprites/skills/slayer.png' },
        { key: 'farming',      name: 'Farming',       icon: '/shared/sprites/skills/farming.png' },
        { key: 'augmentation', name: 'Artifice',      icon: '/shared/sprites/skills/artifice.png' },
        { key: 'hunter',       name: 'Hunter',        icon: '/shared/sprites/skills/hunter.png' },
        { key: 'taming',       name: 'Taming',        icon: '/shared/sprites/skills/taming.png' },
    ];

    // Every skill at 99
    const MAX_TOTAL = 2376;

    const STAFF_MAP = {
        OWNER: 'Owner', CO_OWNER: 'Co-owner', DEVELOPER: 'Developer', MANAGER: 'Manager',
        ADMINISTRATOR: 'Admin', HEAD_MODERATOR: 'Head Mod',
        MODERATOR: 'Moderator', SUPPORT: 'Support', YOUTUBER: 'YouTuber',
    };

    const STAFF_ICONS = {
        OWNER: '/shared/sprites/staff-ranks/OWNER.gif',
        CO_OWNER: '/shared/sprites/staff-ranks/CO_OWNER.gif',
        DEVELOPER: '/shared/sprites/staff-ranks/DEVELOPER.png?v=2',
        MANAGER: '/shared/sprites/staff-ranks/MANAGER.png?v=2',
        ADMINISTRATOR: '/shared/sprites/staff-ranks/ADMIN.png?v=2',
        HEAD_MODERATOR: '/shared/sprites/staff-ranks/HEAD_MOD.png?v=2',
        MODERATOR: '/shared/sprites/staff-ranks/MOD.png?v=2',
        SUPPORT: '/shared/sprites/staff-ranks/SUPPORT.png?v=2',
        YOUTUBER: '/shared/sprites/staff-ranks/YOUTUBER.png?v=2',
    };

    const DONATOR_ICONS = {
        SAPPHIRE: '/shared/sprites/donator-ranks/SAPPHIRE.png?v=2',
        EMERALD: '/shared/sprites/donator-ranks/EMERALD.png?v=2',
        RUBY: '/shared/sprites/donator-ranks/RUBY.png?v=2',
        DIAMOND: '/shared/sprites/donator-ranks/DIAMOND.png?v=2',
        DRAGONSTONE: '/shared/sprites/donator-ranks/DRAGONSTONE.png?v=2',
        ONYX: '/shared/sprites/donator-ranks/ONYX.gif',
        ZENYTE: '/shared/sprites/donator-ranks/ZENYTE.gif',
        ETERNAL: '/shared/sprites/donator-ranks/ETERNAL.gif',
        ASCENDANT: '/shared/sprites/donator-ranks/ASCENDANT.gif',
    };

    const GAMEMODE_ICONS = {
        IRONMAN: '/shared/sprites/game-ranks/IRONMAN.png?v=2',
        HARDCORE_IRONMAN: '/shared/sprites/game-ranks/HARDCORE_IRONMAN.png?v=2',
        ULTIMATE_IRONMAN: '/shared/sprites/game-ranks/ULTIMATE_IRONMAN.png?v=2',
        GROUP_IRONMAN: '/shared/sprites/game-ranks/GROUP_IRONMAN.png?v=2',
        PERMA_IRONMAN: '/shared/sprites/game-ranks/PERMA_IRONMAN.png?v=2',
    };

    const GAMEMODE_NAMES = {
        IRONMAN: 'Ironman', HARDCORE_IRONMAN: 'Hardcore Ironman', ULTIMATE_IRONMAN: 'Ultimate Ironman',
        GROUP_IRONMAN: 'Group Ironman', PERMA_IRONMAN: 'Perma Ironman',
    };

    const RATE_NAMES = { ADVENTURER: 'Adventurer 10x', CHALLENGER: 'Challenger 3x' };

    // Donator ranks that get the name shimmer effect
    const SHIMMER_RANKS = new Set(['ONYX', 'ZENYTE', 'ETERNAL', 'ASCENDANT']);

    const ROMAN = ['—', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

    // === Helpers ===
    // Safe in text and in quoted attributes
    const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    function escapeHtml(str) {
        return str == null ? '' : String(str).replace(/[&<>"']/g, c => HTML_ENTITIES[c]);
    }

    function timeAgo(timestamp) {
        if (!timestamp) return 'Unknown';
        const diff = Date.now() - timestamp;
        const mins = Math.floor(diff / 60000);
        if (mins < 1) return 'Just now';
        if (mins < 60) return `${mins}m ago`;
        const hours = Math.floor(mins / 60);
        if (hours < 24) return `${hours}h ago`;
        const days = Math.floor(hours / 24);
        if (days < 30) return `${days}d ago`;
        return `${Math.floor(days / 30)}mo ago`;
    }

    function formatDate(timestamp) {
        if (!timestamp) return 'Unknown';
        return new Date(timestamp).toLocaleDateString('en-US', {
            year: 'numeric', month: 'short', day: 'numeric'
        });
    }

    // === Rank Theming ===
    function applyRankTheme(donatorRank) {
        const rank = (donatorRank || 'none').toLowerCase();
        // Remove any existing rank classes
        document.body.className = document.body.className.replace(/\brank-\w+/g, '').trim();
        document.body.classList.add(`rank-${rank}`);
    }

    // === Grade badge HTML (0-10 → Roman numerals) ===
    function gradeBadge(grade, small) {
        const g = typeof grade === 'number' ? grade : 0;
        const cls = small ? 'grade-pill-sm' : 'grade-pill';
        return `<span class="${cls} g${g}"><span class="numeral">${ROMAN[g] || '—'}</span></span>`;
    }

    // === Shared by the tabs ===
    function isOwner(data) {
        return typeof Auth !== 'undefined' && Auth.isLoggedIn()
            && !!Auth.getUsername() && Auth.getUsername().toLowerCase() === data.username.toLowerCase();
    }

    // Part of a profile that its player can keep private; they still see their own, so it asks as whoever is logged in
    function fetchPart(data, part) {
        const headers = {};
        if (typeof Auth !== 'undefined' && Auth.isLoggedIn() && Auth.getToken()) {
            headers['Authorization'] = `Bearer ${Auth.getToken()}`;
        }
        return fetch(`${API_BASE}/api/v1/profile/${encodeURIComponent(data.username)}/${part}`, { headers });
    }

    const ONLY_YOU = `
            <div class="market-private">Only you can see this. <a href="https://account.elderos.io/">Change it in your account settings</a></div>`;

    // The economy world's data, {} when the player has none
    function eco(data) {
        return (data.worlds && data.worlds.eco) || {};
    }

    function hasEco(data) {
        return !!(data.worlds && data.worlds.eco);
    }

    // A skill's entry in SKILLS from its display name, or undefined
    function skillByName(name) {
        const key = String(name || '').toLowerCase();
        return SKILLS.find(s => s.name.toLowerCase() === key);
    }

    // `sub` and `body` are HTML
    function section(title, body, sub = '') {
        return `
            <div class="section">
                <div class="section-head"><span class="section-title">${escapeHtml(title)}</span>${sub ? `<span class="section-sub pf-sub">${sub}</span>` : ''}</div>
                ${body}
            </div>`;
    }

    function empty(text = 'Nothing yet') {
        return `<div class="pf-empty">${escapeHtml(text)}</div>`;
    }

    // One stat box; `value` is HTML
    function tile(value, label, icon) {
        return `
            <div class="quick-stat">
                <div class="quick-stat-value">${value}</div>
                <div class="quick-stat-label">${icon ? `<img src="${escapeHtml(icon)}" class="qs-icon" alt="">` : ''}${escapeHtml(label)}</div>
            </div>`;
    }

    function tiles(items, columns) {
        return `<div class="quick-stats pf-tiles pf-tiles-${columns}">${items.join('')}</div>`;
    }

    // Labelled progress bar; `extra` is HTML shown under the bar
    function bar(label, got, total, extra = '') {
        const pct = total > 0 ? Math.min(100, Math.max(0, got / total * 100)) : 0;
        return `
            <div class="progress-item">
                <div class="progress-top">
                    <span class="progress-label">${escapeHtml(label)}</span>
                    <span class="progress-count">${formatNumber(got)} / ${formatNumber(total)}</span>
                </div>
                <div class="progress-bar-track"><div class="progress-bar-fill" style="width:${pct.toFixed(1)}%"></div></div>
                ${extra}
            </div>`;
    }

    // One boss line; the best time only when asked for
    function bossRow(boss, withTime) {
        const icon = ProfileModel.bossIcon(boss.key);
        return `
            <div class="kc-row pf-boss">
                ${icon ? `<img class="pf-boss-icon" src="${icon}" alt="">`
                    : `<span class="pf-boss-icon pf-boss-none" aria-hidden="true">${escapeHtml(String(boss.name || '?').charAt(0))}</span>`}
                <span class="kc-name pf-bright">${escapeHtml(boss.name)}</span>
                ${withTime ? `<span class="pf-time" title="Best time">${ProfileModel.ticksToTime(boss.bestTicks)}</span>` : ''}
                <span class="kc-value" title="Kills">${formatNumber(boss.kills)}</span>
            </div>`;
    }

    const NO_ECO = 'No economy data yet.';
    const NO_SUMMARY = 'Updates the next time this player logs in.';

    // When the game server last wrote the summary, or why there is none
    function summaryNote(ecoData) {
        if (!ecoData.summary) return `<div class="pf-note">${NO_SUMMARY}</div>`;
        if (!ecoData.summaryUpdatedAt) return '';
        return `<div class="pf-updated">Updated ${longAgo(ecoData.summaryUpdatedAt)}</div>`;
    }

    function longAgo(timestamp) {
        const minutes = Math.floor((Date.now() - timestamp) / 60000);
        const say = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
        if (minutes < 1) return 'just now';
        if (minutes < 60) return say(minutes, 'minute');
        if (minutes < 1440) return say(Math.floor(minutes / 60), 'hour');
        return say(Math.floor(minutes / 1440), 'day');
    }

    // === Init ===
    async function init() {
        const root = document.getElementById('profile-root');
        if (!root) return;

        const pathParts = window.location.pathname.split('/').filter(Boolean);
        const username = pathParts.length > 0 ? decodeURIComponent(pathParts[0]) : null;

        if (!username) {
            renderSearch(root);
        } else {
            renderLoading(root);
            getCatalogue(); // asked for now, so it is there soon after the profile
            await fetchProfile(username, root);
        }
    }

    // === Loading ===
    function renderLoading(root) {
        root.innerHTML = `
            <div class="profile-skeleton">
                <div class="skeleton-bar w-xl"></div>
                <div class="skeleton-bar w-lg"></div>
                <div class="skeleton-bar w-md"></div>
                <div class="skeleton-bar h-lg"></div>
            </div>`;
    }

    // === Search / Landing ===
    // Avatar rank → CSS class
    function rankClass(donatorRank) {
        if (!donatorRank) return 'none';
        const r = donatorRank.toUpperCase();
        if (['ZENYTE','ASCENDANT','ETERNAL'].includes(r)) return 'zenyte';
        if (r === 'ONYX') return 'onyx';
        if (['DIAMOND','DRAGONSTONE'].includes(r)) return 'diamond';
        if (r === 'RUBY') return 'ruby';
        if (['EMERALD','SAPPHIRE'].includes(r)) return 'emerald';
        return 'none';
    }

    // The icons in front of a name, in the game's order: staff rank, game mode, donator rank
    function nameIcons(p) {
        const icon = (src, title) => src
            ? `<img src="${src}" class="name-icon" alt="${escapeHtml(title)}" title="${escapeHtml(title)}" draggable="false">` : '';
        const key = value => String(value || '').toUpperCase();
        const donator = key(p.donatorRank);
        return icon(STAFF_ICONS[key(p.staffRole)], STAFF_MAP[key(p.staffRole)])
            + icon(GAMEMODE_ICONS[key(p.gameMode)], GAMEMODE_NAMES[key(p.gameMode)])
            + icon(DONATOR_ICONS[donator], donator.charAt(0) + donator.slice(1).toLowerCase());
    }

    // After a name: the crest of a slower XP rate
    function rateCrest(p) {
        const name = RATE_NAMES[p.xpRate];
        return name
            ? `<img src="/shared/sprites/xp-rates/${p.xpRate.toLowerCase()}.png" class="name-crest" alt="${name}" title="${name} XP rate" draggable="false">` : '';
    }

    // A name in a list, with its icons
    function listName(p) {
        return `${nameIcons(p)}<span class="name-text">${escapeHtml(p.username)}</span>${rateCrest(p)}`;
    }

    function profileHref(username) {
        return '/' + encodeURIComponent(username);
    }

    async function renderSearch(root) {
        // Render the shell immediately (hero + skeleton placeholders)
        root.innerHTML = `
            <div class="landing-page">
                <div class="search-hero">
                    <div class="search-title">
                        <span class="search-title-white">Elderos </span><span class="search-title-accent">Adventurers</span>
                    </div>
                    <div class="search-sub">Look up any player to see their skills, stats, and rank.</div>
                    <div class="search-bar">
                        <input class="search-input" type="text" id="landing-search" placeholder="Enter username..." autofocus>
                        <button class="search-btn" id="landing-search-btn">Search</button>
                    </div>
                </div>
                <div class="landing-body" id="landing-body">
                    <div class="landing-loading">
                        <div class="skeleton-bar w-xl"></div>
                        <div class="skeleton-bar w-lg"></div>
                    </div>
                </div>
            </div>`;

        // Bind search
        const input = document.getElementById('landing-search');
        const btn = document.getElementById('landing-search-btn');
        function go() {
            const name = input.value.trim();
            if (name) window.location.href = '/' + encodeURIComponent(name);
        }
        btn.addEventListener('click', go);
        input.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
        suggestNames(input, go);

        // Fetch landing data
        try {
            const res = await fetch(`${API_BASE}/api/v1/profile`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            renderLandingBody(data);
        } catch (err) {
            console.error('Landing data fetch failed:', err);
            document.getElementById('landing-body').innerHTML = '';
        }
    }

    function renderLandingBody(data) {
        const body = document.getElementById('landing-body');
        if (!body) return;

        let html = '';

        // Two-column: Most Liked + Recently Active
        html += '<div class="landing-two-col">';

        // ── Most Liked ──
        html += '<div>';
        html += `<div class="section-divider"><span class="section-divider-label">❤️ Most Liked</span><div class="section-divider-line"></div></div>`;
        html += '<div class="liked-list">';
        if (data.mostLiked && data.mostLiked.length > 0) {
            data.mostLiked.forEach((p, i) => {
                const initial = (p.username || '?').charAt(0).toUpperCase();
                const rc = rankClass(p.donatorRank);
                html += `
                    <a href="${profileHref(p.username)}" class="liked-card">
                        <span class="liked-rank">${i + 1}</span>
                        <div class="liked-avatar ${rc}">${avatarInner(p.avatarUrl, initial)}</div>
                        <div class="liked-info">
                            <div class="liked-name">${listName(p)}</div>
                            <div class="liked-meta"><span>Total: ${formatNumber(p.totalLevel || 0)}</span></div>
                        </div>
                        <div class="liked-likes">
                            <span class="liked-heart">❤️</span>
                            <span class="liked-count">${formatNumber(p.likes)}</span>
                        </div>
                    </a>`;
            });
        } else {
            html += '<div class="landing-empty">No liked profiles yet.</div>';
        }
        html += '</div></div>';

        // ── Recently Active ──
        html += '<div>';
        html += `<div class="section-divider"><span class="section-divider-label">🕒 Recently Active</span><div class="section-divider-line"></div></div>`;
        html += '<div class="online-list">';
        if (data.recentlyActive && data.recentlyActive.length > 0) {
            data.recentlyActive.forEach(p => {
                const initial = (p.username || '?').charAt(0).toUpperCase();
                const rc = rankClass(p.donatorRank);
                html += `
                    <a href="${profileHref(p.username)}" class="online-card">
                        <div class="online-avatar ${rc}">${avatarInner(p.avatarUrl, initial)}</div>
                        <div class="online-info">
                            <div class="online-name">${listName(p)}</div>
                            <div class="online-detail">Combat ${formatNumber(p.combatLevel || 3)} · Total ${formatNumber(p.totalLevel || 0)}</div>
                        </div>
                        ${p.lastSeen ? `<div class="online-status"><span class="online-world" title="Last logged in">${timeAgo(p.lastSeen)}</span></div>` : ''}
                    </a>`;
            });
        } else {
            html += '<div class="landing-empty">No recent activity.</div>';
        }
        html += '</div></div>';

        html += '</div>'; // close landing-two-col

        // ── Newest Adventurers ──
        if (data.newest && data.newest.length > 0) {
            html += '<div class="newest-section">';
            html += `<div class="section-divider"><span class="section-divider-label">🆕 Newest Adventurers</span><div class="section-divider-line"></div></div>`;
            html += '<div class="newest-grid">';
            data.newest.forEach(p => {
                const initial = (p.username || '?').charAt(0).toUpperCase();
                const rc = rankClass(p.donatorRank);
                html += `
                    <a href="${profileHref(p.username)}" class="newest-card">
                        <div class="newest-avatar ${rc}">${avatarInner(p.avatarUrl, initial)}</div>
                        <div class="newest-name">${listName(p)}</div>
                        <div class="newest-date">${joinedAgo(p.createdAt)}</div>
                    </a>`;
            });
            html += '</div></div>';
        }

        body.innerHTML = html;
        bindAvatarFallback(body);
    }

    /** Build avatar inner HTML — Discord image with initial fallback, or just initial */
    function avatarInner(avatarUrl, initial) {
        if (avatarUrl) {
            const letter = escapeHtml(initial);
            return `<img src="${escapeHtml(avatarUrl)}" alt="${letter}"><span style="display:none;align-items:center;justify-content:center;width:100%;height:100%">${letter}</span>`;
        }
        return escapeHtml(initial);
    }

    // Picture failed to load: show the initial behind it (listeners, not onerror="", so the CSP can refuse inline scripts)
    function bindAvatarFallback(box) {
        box.querySelectorAll('.liked-avatar img, .online-avatar img, .newest-avatar img').forEach(img => {
            img.addEventListener('error', () => {
                img.style.display = 'none';
                img.nextElementSibling.style.display = 'flex';
            });
        });
    }

    function joinedAgo(timestamp) {
        if (!timestamp) return '';
        const diff = Date.now() - timestamp;
        const days = Math.floor(diff / 86400000);
        if (days === 0) return 'Joined today';
        if (days === 1) return 'Joined yesterday';
        if (days < 30) return `${days} days ago`;
        if (days < 365) return `${Math.floor(days / 30)}mo ago`;
        return `${Math.floor(days / 365)}y ago`;
    }

    // === 404 ===
    function render404(root, username) {
        root.innerHTML = `
            <div class="profile-not-found">
                <h2>Adventurer Not Found</h2>
                <p>Could not find a player named "${escapeHtml(username)}".</p>
                <div class="profile-search-box">
                    <input type="text" class="profile-search-input" id="retry-search" placeholder="Try another name..." value="${escapeHtml(username)}">
                    <button class="profile-search-btn" id="retry-search-btn">Search</button>
                </div>
                <p><a href="https://hiscores.elderos.io">Browse Hiscores</a></p>
            </div>`;

        const input = document.getElementById('retry-search');
        const btn = document.getElementById('retry-search-btn');
        function go() {
            const name = input.value.trim();
            if (name) window.location.href = '/' + encodeURIComponent(name);
        }
        btn.addEventListener('click', go);
        input.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
        suggestNames(input, go);
    }

    // Player names under a search box as you type; picking one opens that profile
    function suggestNames(input, go) {
        if (typeof NameSuggest !== 'undefined') NameSuggest.attach(input, { url: `${API_BASE}/api/v1/profile`, onPick: go });
    }

    // === Preset catalogue ===
    let catalogue = null;

    // Asked for once per page; null when it could not be loaded
    function getCatalogue() {
        catalogue ??= fetch(`${API_BASE}/api/v1/profile/presets`)
            .then(res => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.json();
            })
            .catch(err => {
                console.warn('Preset catalogue fetch failed:', err);
                return null;
            });
        return catalogue;
    }

    // === Fetch Profile ===
    async function fetchProfile(username, root) {
        try {
            const headers = {};
            if (typeof Auth !== 'undefined' && Auth.isLoggedIn() && Auth.getToken()) {
                headers['Authorization'] = `Bearer ${Auth.getToken()}`;
            }

            const res = await fetch(`${API_BASE}/api/v1/profile/${encodeURIComponent(username)}`, { headers });
            if (res.status === 404) { render404(root, username); return; }
            if (!res.ok) throw new Error(`HTTP ${res.status}`);

            const data = await res.json();

            applyRankTheme(data.donatorRank);

            document.title = `${data.username} — Elderos Adventurers`;

            renderProfile(root, data);

        } catch (err) {
            console.error('Profile fetch failed:', err);
            root.innerHTML = `
                <div class="profile-not-found">
                    <h2>Error</h2>
                    <p>Failed to load profile. Please try again.</p>
                    <p><a href="/">Back to search</a></p>
                </div>`;
        }
    }

    // === Render Full Profile ===
    let current = null; // the profile on the page

    function renderProfile(root, data) {
        current = data;
        Profile.styleUnavailable = data.styleUnavailable === true;
        const worlds = availableWorlds(data);
        root.innerHTML = `
            <div class="page-content">
                ${renderHeader(data)}
                ${renderWorldSwitch(worlds)}
                <div id="world-eco">
                    ${renderTabBar()}
                    ${ProfileModel.TABS.map(t => `<div id="tab-${t}" class="pf-panel ${t}-content" hidden></div>`).join('')}
                </div>
                <div id="world-pvp" hidden></div>
                <div id="world-leagues" hidden></div>
            </div>`;

        bindHeaderAvatar(root);
        bindWorldSwitch(data);
        bindBioEditor(data);
        bindLikeButton(data);
        window.addEventListener('hashchange', openTabFromHash);
        openTabFromHash();
        getCatalogue().then(presets => {
            ProfileStyleView.apply(data.style, presets);
            ProfileEditor.init(data, presets);
            root.dataset.ready = 'true'; // the page is complete (tests wait for it)
        });
    }

    // === Tabs ===
    const TAB_NAMES = {
        overview: 'Overview', skills: 'Skills', combat: 'Combat',
        progress: 'Progress', market: 'Marketplace', casino: 'Casino',
    };

    const rendered = new Set();
    const loaded = new Set();

    function renderTabBar() {
        const links = ProfileModel.TABS.map(t => `<a class="world-tab" href="#${t}" data-tab="${t}">${TAB_NAMES[t]}</a>`);
        return `<nav class="world-tabs pf-tabs" id="profile-tabs" aria-label="Profile sections">${links.join('')}</nav>`;
    }

    function openTabFromHash() {
        openTab(ProfileModel.parseTab(window.location.hash));
    }

    function openTab(name) {
        ProfileModel.TABS.forEach(t => { document.getElementById(`tab-${t}`).hidden = t !== name; });

        const nav = document.getElementById('profile-tabs');
        nav.querySelectorAll('.world-tab').forEach(link => {
            const active = link.dataset.tab === name;
            link.classList.toggle('active', active);
            link.classList.toggle(link.dataset.tab, active);
            if (active) {
                link.setAttribute('aria-current', 'page');
                // Phones: the bar scrolls sideways, keep the open tab in view
                nav.scrollLeft = link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2;
            } else {
                link.removeAttribute('aria-current');
            }
        });

        if (!rendered.has(name)) refresh(name);
        loadTab(name);
    }

    // Draws a tab again from the profile data (does nothing before the profile has loaded)
    function refresh(name) {
        if (!current) return;
        const box = document.getElementById(`tab-${name}`);
        try {
            Profile.tabs[name].render(box, current);
            rendered.add(name);
        } catch (err) {
            console.error(`Tab ${name} failed:`, err);
            box.innerHTML = empty('This section could not be shown.');
        }
    }

    // Runs a tab's load() once; one that failed (false) runs again the next time the tab is opened
    async function loadTab(name) {
        const tab = Profile.tabs[name];
        if (!tab.load || loaded.has(name)) return;
        loaded.add(name);
        const ok = await tab.load(document.getElementById(`tab-${name}`), current);
        if (ok === false) loaded.delete(name);
    }

    // === Worlds ===
    const WORLD_NAMES = { eco: 'Economy', pvp: 'PvP', leagues: 'Leagues' };

    function availableWorlds(data) {
        return Object.keys(WORLD_NAMES).filter(w => data.worlds && data.worlds[w]);
    }

    // Only shown when there is something to switch to
    function renderWorldSwitch(worlds) {
        if (worlds.length < 2) return '';
        const buttons = worlds.map(w => `<button class="world-tab" data-world="${w}">${WORLD_NAMES[w]}</button>`);
        return `<div class="world-tabs" id="world-switch">${buttons.join('')}</div>`;
    }

    function bindWorldSwitch(data) {
        const buttons = document.querySelectorAll('#world-switch .world-tab');
        if (!buttons.length) return;
        document.getElementById('world-pvp').innerHTML = renderPvpView(data.worlds.pvp);
        document.getElementById('world-leagues').innerHTML = empty('Leagues coming soon.');
        const show = world => {
            Object.keys(WORLD_NAMES).forEach(w => { document.getElementById(`world-${w}`).hidden = w !== world; });
            buttons.forEach(b => {
                b.classList.toggle('active', b.dataset.world === world);
                b.classList.toggle(b.dataset.world, b.dataset.world === world);
            });
        };
        buttons.forEach(b => b.addEventListener('click', () => show(b.dataset.world)));
        show(buttons[0].dataset.world);
    }

    // === PVP View ===
    function renderPvpView(pvp) {
        if (!pvp) return '';

        let html = '';

        // Stat cards
        html += '<div class="pvp-stats-grid">';
        html += pvpStatCard(formatNumber(pvp.kills), 'Total Kills', true, pvp.rank ? `#${pvp.rank} overall` : '');
        html += pvpStatCard(formatNumber(pvp.deaths), 'Deaths', false, '');
        html += pvpStatCard(pvp.kdr ? pvp.kdr.toFixed(2) : '0.00', 'K/D Ratio', true, '');
        html += pvpStatCard(formatNumber(pvp.highRiskKills), 'High-Risk Kills', false, '');
        html += pvpStatCard(formatNumber(pvp.bestKillstreak), 'Best Killstreak', true, '');
        html += pvpStatCard(formatNumber(pvp.elo), 'Elo Rating', false, pvp.eloTier || '');
        html += '</div>';

        // KDR bar
        const kills = pvp.kills || 0;
        const deaths = pvp.deaths || 0;
        const total = kills + deaths;
        const killPct = total > 0 ? ((kills / total) * 100).toFixed(1) : 50;
        const deathPct = total > 0 ? ((deaths / total) * 100).toFixed(1) : 50;

        html += '<div class="section">';
        html += '<div class="section-head"><span class="section-title">Kill / Death Ratio</span></div>';
        html += `<div class="pvp-kdr-bar">
            <div class="pvp-kdr-kills" style="width:${killPct}%"></div>
            <div class="pvp-kdr-deaths" style="width:${deathPct}%"></div>
        </div>`;
        html += `<div class="pvp-kdr-labels">
            <span>${formatNumber(kills)} kills (${Math.round(killPct)}%)</span>
            <span>${formatNumber(deaths)} deaths (${Math.round(deathPct)}%)</span>
        </div>`;
        html += '</div>';

        // Records
        html += '<div class="section">';
        html += '<div class="section-head"><span class="section-title">Records & Stats</span></div>';
        html += '<div class="pvp-records">';
        html += pvpRecord('Highest Kill Streak', formatNumber(pvp.bestKillstreak), 'green');
        html += pvpRecord('Current Streak', formatNumber(pvp.currentStreak), 'green');
        html += pvpRecord('Highest Risk Kill', formatShort(pvp.highestRiskKillValue || 0) + ' GP', '');
        html += pvpRecord('Total GP Earned', formatShort(pvp.totalGpEarned || 0), 'green');
        html += pvpRecord('Total GP Lost', formatShort(pvp.totalGpLost || 0), 'red');

        const netProfit = (pvp.totalGpEarned || 0) - (pvp.totalGpLost || 0);
        html += pvpRecord('Net Profit', (netProfit >= 0 ? '+' : '') + formatShort(Math.abs(netProfit)), netProfit >= 0 ? 'green' : 'red');

        html += pvpRecord('Wilderness Kills', formatNumber(pvp.wildernessKills), '');
        html += pvpRecord('PvP Arena Wins', formatNumber(pvp.pvpArenaWins), '');
        html += '</div>';
        html += '</div>';

        return html;
    }

    function pvpStatCard(value, label, highlight, sub) {
        return `<div class="pvp-stat-card ${highlight ? 'highlight' : ''}">
            <div class="pvp-stat-value">${value}</div>
            <div class="pvp-stat-label">${label}</div>
            ${sub ? `<div class="pvp-stat-sub">${escapeHtml(sub)}</div>` : ''}
        </div>`;
    }

    function pvpRecord(label, value, color) {
        return `<div class="pvp-record">
            <span class="pvp-record-label">${label}</span>
            <span class="pvp-record-value ${color}">${value}</span>
        </div>`;
    }

    // === Header ===
    function renderHeader(data) {
        const initial = (data.username || '?').charAt(0).toUpperCase();
        let avatarContent;
        if (data.discordAvatarUrl) {
            avatarContent = `<img src="${escapeHtml(data.discordAvatarUrl)}" alt="${escapeHtml(initial)}">`;
        } else {
            avatarContent = escapeHtml(initial);
        }

        // Badges (with rank icons)
        let badges = '';
        if (data.staffRole && STAFF_MAP[data.staffRole.toUpperCase()]) {
            const staffIcon = STAFF_ICONS[data.staffRole.toUpperCase()];
            const iconHtml = staffIcon ? `<img src="${staffIcon}" class="badge-icon" alt="">` : '';
            badges += `<span class="badge badge-staff">${iconHtml}${STAFF_MAP[data.staffRole.toUpperCase()]}</span>`;
        }
        if (data.donatorRank) {
            const rankKey = data.donatorRank.toUpperCase();
            const donatorIcon = DONATOR_ICONS[rankKey];
            const iconHtml = donatorIcon ? `<img src="${donatorIcon}" class="badge-icon" alt="">` : '';
            const rank = data.donatorRank.charAt(0).toUpperCase() + data.donatorRank.slice(1).toLowerCase();
            badges += `<span class="badge badge-donator">${iconHtml}${escapeHtml(rank)}</span>`;
        }
        if (data.gameMode && data.gameMode !== 'NORMAL') {
            const gmIcon = GAMEMODE_ICONS[data.gameMode.toUpperCase()];
            const iconHtml = gmIcon ? `<img src="${gmIcon}" class="badge-icon" alt="">` : '';
            badges += `<span class="badge badge-gamemode">${iconHtml}${escapeHtml(GAMEMODE_NAMES[data.gameMode.toUpperCase()] || data.gameMode)}</span>`;
        }
        if (RATE_NAMES[data.xpRate]) {
            badges += `<span class="badge badge-gamemode">${RATE_NAMES[data.xpRate]}</span>`;
        }

        // Active in-game title, before or after the name
        const { title } = eco(data).summary || {};
        const titleHtml = title && title.text
            ? `<span class="profile-title" style="color:${ProfileModel.safeColour(title.colour, 'inherit')}">${escapeHtml(title.text)}</span>` : '';

        // Online status
        let statusHtml;
        if (data.online) {
            statusHtml = `<div class="status-dot online"></div>
                <span class="status-text">Online</span>
                ${data.world ? `<span class="status-world">&middot; ${escapeHtml(data.world)}</span>` : ''}`;
        } else {
            statusHtml = `<div class="status-dot offline"></div>
                <span class="status-text">Last seen ${timeAgo(data.lastSeen)}</span>`;
        }

        // Bio
        const isOwnProfile = isOwner(data);

        let bioHtml = '';
        if (data.bio) {
            bioHtml = `<div class="profile-bio" id="bio-text">${escapeHtml(data.bio)}</div>`;
        } else if (isOwnProfile) {
            bioHtml = `<div class="profile-bio profile-bio-empty" id="bio-text">No bio set.</div>`;
        }

        let bioEditBtn = '';
        if (isOwnProfile) {
            bioEditBtn = `<button class="bio-edit-btn" id="bio-edit-btn">Edit</button>`;
        }

        // Like button
        const liked = data.likedByViewer ? 'liked' : '';
        const likeCount = formatNumber(data.likes);

        return `
            <div class="profile-header">
                <div class="profile-header-glow"></div>
                <div class="profile-header-inner">
                    <div class="profile-avatar-frame"><span class="ps-frame-art" aria-hidden="true"></span><div class="profile-avatar">${avatarContent}</div></div>
                    <div class="profile-info">
                        <div class="profile-name-row">
                            <div class="profile-name">
                                ${title && title.before ? titleHtml : ''}
                                <span class="profile-username${data.donatorRank && SHIMMER_RANKS.has(data.donatorRank.toUpperCase()) ? ' shimmer' : ''}">${escapeHtml(data.username)}</span>
                                ${title && !title.before ? titleHtml : ''}
                            </div>
                            <div class="profile-badges">${badges}</div>
                        </div>
                        <div class="profile-row-2">
                            <div class="profile-status">${statusHtml}</div>
                            ${renderClan(data, isOwnProfile)}
                        </div>
                        <div class="bio-edit-row">
                            ${bioHtml}
                            ${bioEditBtn}
                        </div>
                        <div class="bio-editor" id="bio-editor" style="display:none"></div>
                        <div class="profile-meta">
                            <span>Joined ${formatDate(data.createdAt)}</span>
                            <span class="profile-meta-sep"></span>
                            <span>Playtime: ${formatPlaytime(data.totalPlaytimeMinutes)}</span>
                        </div>
                    </div>
                    <div class="profile-social">
                        <div class="profile-views" title="Profile views">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                            <span class="views-count">${formatNumber(data.views || 0)}</span>
                        </div>
                        <a class="profile-compare-btn" href="https://hiscores.elderos.io/?compare=${encodeURIComponent(data.username)}" title="Compare this player's skills with another player's">Compare</a>
                        <div class="profile-like-btn ${liked}" id="like-btn" title="${isOwnProfile ? 'You cannot like your own profile' : 'Like this profile'}">
                            <span class="like-heart">${data.likedByViewer ? '❤️' : '🤍'}</span>
                            <span class="like-count" id="like-count">${likeCount}</span>
                        </div>
                    </div>
                </div>
            </div>`;
    }

    // `clan` is null when there is none or this viewer may not see it, so then nothing is said about it
    function renderClan({ clan, clanPublic }, isOwnProfile) {
        if (!clan) return '';
        return `
                            <div class="profile-clan">
                                <span class="profile-clan-chip" title="Clan">
                                    <strong>${escapeHtml(clan.name)}</strong>
                                    ${clan.tag ? `<span class="profile-clan-tag">${escapeHtml(clan.tag)}</span>` : ''}
                                    ${clan.rank ? `<span class="profile-clan-rank">${escapeHtml(clan.rank)}</span>` : ''}
                                </span>
                                ${isOwnProfile && clanPublic === false ? '<span class="profile-clan-hidden">Hidden from others</span>' : ''}
                            </div>`;
    }

    // Picture failed to load: show the initial instead
    function bindHeaderAvatar(root) {
        const img = root.querySelector('.profile-avatar img');
        if (img) img.addEventListener('error', () => img.replaceWith(img.alt));
    }

    // === Like Button ===
    function bindLikeButton(data) {
        const btn = document.getElementById('like-btn');
        if (!btn) return;

        // Can't like own profile
        if (isOwner(data)) {
            btn.style.cursor = 'default';
            btn.style.opacity = '0.5';
            return;
        }

        btn.addEventListener('click', () => toggleLike(data.username));
    }

    async function toggleLike(username) {
        if (typeof Auth === 'undefined' || !Auth.isLoggedIn()) {
            showToast('Login to like profiles', 'error');
            return;
        }

        const btn = document.getElementById('like-btn');
        if (!btn) return;

        try {
            const res = await fetch(`${API_BASE}/api/v1/profile/${encodeURIComponent(username)}/like`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${Auth.getToken()}` }
            });

            const result = await res.json();
            if (!res.ok) {
                showToast(result.message || 'Failed to toggle like', 'error');
                return;
            }

            // Update UI
            btn.classList.toggle('liked', result.liked);
            btn.querySelector('.like-heart').textContent = result.liked ? '❤️' : '🤍';
            document.getElementById('like-count').textContent = result.likes;

        } catch (err) {
            console.error('Like toggle failed:', err);
            showToast('Failed to toggle like', 'error');
        }
    }

    // === Bio Editor ===
    function bindBioEditor(data) {
        const editBtn = document.getElementById('bio-edit-btn');
        if (!editBtn) return;
        editBtn.addEventListener('click', () => showBioEditor(data));
    }

    function showBioEditor(data) {
        const bioText = document.getElementById('bio-text');
        const editBtn = document.getElementById('bio-edit-btn');
        const editor = document.getElementById('bio-editor');
        if (!editor) return;

        if (bioText) bioText.style.display = 'none';
        if (editBtn) editBtn.style.display = 'none';

        const currentBio = data.bio || '';

        editor.style.display = '';
        editor.innerHTML = `
            <textarea id="bio-textarea" maxlength="200" placeholder="Write something about yourself...">${escapeHtml(currentBio)}</textarea>
            <div class="bio-editor-footer">
                <span class="bio-char-count" id="bio-char-count">${currentBio.length}/200</span>
                <div class="bio-editor-actions">
                    <button class="bio-cancel-btn" id="bio-cancel">Cancel</button>
                    <button class="bio-save-btn" id="bio-save">Save</button>
                </div>
            </div>`;

        const textarea = document.getElementById('bio-textarea');
        const charCount = document.getElementById('bio-char-count');
        const saveBtn = document.getElementById('bio-save');
        const cancelBtn = document.getElementById('bio-cancel');

        textarea.focus();
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);

        textarea.addEventListener('input', () => {
            const len = textarea.value.length;
            charCount.textContent = `${len}/200`;
            charCount.classList.toggle('over', len > 200);
            saveBtn.disabled = len > 200;
        });

        cancelBtn.addEventListener('click', () => hideBioEditor(data));

        saveBtn.addEventListener('click', async () => {
            const newBio = textarea.value.trim();
            saveBtn.disabled = true;
            saveBtn.textContent = 'Saving...';

            try {
                const res = await fetch(`${API_BASE}/api/v1/profile/bio`, {
                    method: 'PATCH',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${Auth.getToken()}`
                    },
                    body: JSON.stringify({ bio: newBio })
                });

                const result = await res.json();
                if (!res.ok || !result.success) {
                    showToast(result.message || 'Failed to update bio', 'error');
                    saveBtn.disabled = false;
                    saveBtn.textContent = 'Save';
                    return;
                }

                data.bio = result.bio;
                hideBioEditor(data);
                showToast('Bio updated!', 'success');

            } catch (err) {
                console.error('Bio update failed:', err);
                showToast('Failed to update bio', 'error');
                saveBtn.disabled = false;
                saveBtn.textContent = 'Save';
            }
        });
    }

    function hideBioEditor(data) {
        const bioText = document.getElementById('bio-text');
        const editBtn = document.getElementById('bio-edit-btn');
        const editor = document.getElementById('bio-editor');

        if (editor) { editor.style.display = 'none'; editor.innerHTML = ''; }

        if (bioText) {
            bioText.style.display = '';
            if (data.bio) {
                bioText.textContent = data.bio;
                bioText.classList.remove('profile-bio-empty');
            } else {
                bioText.textContent = 'No bio set.';
                bioText.classList.add('profile-bio-empty');
            }
        }

        if (editBtn) editBtn.style.display = '';
    }

    // === Toast ===
    function showToast(message, type) {
        let toast = document.querySelector('.profile-toast');
        if (!toast) {
            toast = document.createElement('div');
            toast.className = 'profile-toast';
            document.body.appendChild(toast);
        }
        toast.textContent = message;
        toast.className = 'profile-toast ' + (type || '');
        requestAnimationFrame(() => toast.classList.add('show'));
        setTimeout(() => toast.classList.remove('show'), 3000);
    }

    window.Profile = {
        API_BASE, SKILLS, ROMAN, MAX_TOTAL, ONLY_YOU, NO_SUMMARY, NO_ECO,
        escapeHtml, gradeBadge, showToast, isOwner, fetchPart, eco, hasEco, getCatalogue, skillByName,
        section, empty, tile, tiles, bar, bossRow, summaryNote,
        refresh,
        styleUnavailable: false, // true: `style` is empty because the Hub could not read it, so it must not be edited
        canCustomise: false, // set by editor.js, with Profile.openEditor
        tabs: {},
    };

    // The tab files load after this one, so wait for the whole document
    if (document.readyState === 'complete') {
        init();
    } else {
        document.addEventListener('DOMContentLoaded', init);
    }

})();
