/**
 * Elderos — Homepage Dynamic Content
 * Fetches news preview and live stats from the Hub API.
 */
(function () {
    'use strict';

    const API_BASE = (() => {
        const h = window.location.hostname;
        if (h === 'localhost' || h === '127.0.0.1' || h === '' || window.location.protocol === 'file:')
            return 'http://localhost:8084';
        return 'https://api.elderos.io';
    })();

    const CATEGORY_COLORS = {
        ANNOUNCEMENT: 'announcement',
        UPDATE: 'update',
        EVENT: 'event',
        PATCH: 'patch',
    };

    function formatDate(dateStr) {
        try {
            const d = new Date(dateStr);
            return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        } catch {
            return '';
        }
    }

    function stripMarkdown(text) {
        if (!text) return '';
        return text
            .replace(/#{1,6}\s/g, '')
            .replace(/\*\*(.*?)\*\*/g, '$1')
            .replace(/\*(.*?)\*/g, '$1')
            .replace(/!\[.*?\]\(.*?\)/g, '')
            .replace(/\[([^\]]*)\]\(.*?\)/g, '$1')
            .replace(/`{1,3}[^`]*`{1,3}/g, '')
            .replace(/>\s/g, '')
            .replace(/[-*+]\s/g, '')
            .replace(/\n{2,}/g, ' ')
            .replace(/\n/g, ' ')
            .trim();
    }

    // === News Preview ===

    async function loadNewsPreview() {
        const section = document.getElementById('news-preview');
        const grid = document.getElementById('news-preview-grid');
        if (!section || !grid) return;

        try {
            const res = await fetch(`${API_BASE}/api/news?limit=3`);
            if (!res.ok) return;

            const data = await res.json();
            const posts = data.posts || data.news || [];

            if (posts.length === 0) return;

            grid.innerHTML = '';

            for (const post of posts) {
                const card = document.createElement('a');
                card.className = 'news-card reveal';
                card.href = `https://news.elderos.io/?post=${post.id}`;

                const category = (post.category || 'update').toUpperCase();
                const badgeClass = CATEGORY_COLORS[category] || 'update';
                const excerpt = stripMarkdown(post.content || post.body || '');

                card.innerHTML = `
                    <span class="news-card-badge ${badgeClass}">${escapeHtml((post.category || 'Update').toLowerCase())}</span>
                    <div class="news-card-title">${escapeHtml(post.title)}</div>
                    <div class="news-card-excerpt">${escapeHtml(excerpt)}</div>
                    <div class="news-card-date">${formatDate(post.createdAt || post.publishedAt)}</div>
                `;

                grid.appendChild(card);
            }

            section.style.display = '';

            // Observe new reveal elements
            const observer = new IntersectionObserver((entries) => {
                entries.forEach((entry, i) => {
                    if (entry.isIntersecting) {
                        const siblings = entry.target.parentElement.querySelectorAll('.reveal');
                        const index = Array.from(siblings).indexOf(entry.target);
                        setTimeout(() => entry.target.classList.add('visible'), index * 80);
                        observer.unobserve(entry.target);
                    }
                });
            }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });

            grid.querySelectorAll('.reveal').forEach(el => observer.observe(el));
            section.querySelectorAll('.section-header .reveal').forEach(el => observer.observe(el));

        } catch (e) {
            // Silent fail — section stays hidden
        }
    }

    // === Live Stats ===

    // What the live strip in the hero is built from; each feed fills in its part when it answers
    const live = { playersOnline: 0, active: [], upcoming: [] };

    function renderStrip() {
        const strip = document.getElementById('hm-strip');
        if (!strip) return;
        const items = LiveModel.strip(live, Date.now());
        strip.hidden = items.length === 0;
        strip.innerHTML = items.map((item) => {
            if (item.kind === 'online') {
                return `<span class="hm-strip-item"><i class="hm-live-dot"></i><b>${item.count.toLocaleString()}</b> online</span>`;
            }
            const label = item.kind === 'live' ? '<i class="hm-live-dot"></i>Live' : 'Next';
            return `<a class="hm-strip-item hm-strip-${item.kind}" href="#hm-live">
                <span class="hm-strip-label">${label}</span>${eventIcon(item.type)}<b>${escapeHtml(item.name)}</b><span class="hm-strip-when">${escapeHtml(item.when)}</span>
            </a>`;
        }).join('');
    }

    async function loadLiveStats() {
        try {
            const res = await fetch(`${API_BASE}/api/stats/public`);
            if (!res.ok) return;

            const data = await res.json();
            live.playersOnline = data.playersOnline;
            renderStrip();

            const setStatValue = (id, value) => {
                const el = document.getElementById(id);
                if (el && value != null) el.textContent = value.toLocaleString();
            };

            setStatValue('stat-players-online', data.playersOnline);
            setStatValue('stat-total-accounts', data.totalAccounts);
            setStatValue('stat-worlds-online', data.worldsOnline);

        } catch (e) {
            // Silent fail — stats keep default "—" values
        }
    }

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    // === Game modes ===

    const MODES = [
        { key: 'normal', name: 'Normal', icon: 'ADVENTURER', line: 'Trade, team up, no limits', points: [
            'Trade with anyone and use the Marketplace',
            'Team up for bosses and share the loot',
            'The full game, with nothing held back',
        ] },
        { key: 'ironman', name: 'Ironman', icon: 'IRONMAN', line: 'Earn every item yourself', points: [
            'No trading and no Marketplace: everything is your own work',
            'Its own hiscores table',
            'Its own armour and title to show for it',
        ] },
        { key: 'hardcore', name: 'Hardcore', icon: 'HARDCORE_IRONMAN', line: 'Ironman with one life', points: [
            'Every Ironman rule applies',
            'You get one life: die, and your Hardcore status is gone',
            'The hiscores show who has fallen',
        ] },
        { key: 'ultimate', name: 'Ultimate', icon: 'ULTIMATE_IRONMAN', line: 'Ironman with no bank', points: [
            'Every Ironman rule applies',
            'No bank: what you own is what you carry',
            'For players who like to plan every trip',
        ] },
        { key: 'group', name: 'Group', icon: 'GROUP_IRONMAN', line: 'Ironman with your friends', points: [
            'A group of 2 to 5 players',
            'Start together and share what you earn within the group',
            'Groups are ranked together on their own hiscores',
        ] },
        { key: 'perma', name: 'Perma', icon: 'PERMA_IRONMAN', line: 'Death takes everything', points: [
            'Every Ironman rule applies',
            'Die, and you lose every tradeable item you own, bank included',
            'Your account and your levels live on',
        ] },
    ];

    function buildModes() {
        const row = document.getElementById('hm-modes');
        const box = document.getElementById('hm-mode-box');
        if (!row || !box) return;

        const show = (mode) => {
            row.querySelectorAll('.hm-mode').forEach(b => {
                const on = b.dataset.mode === mode.key;
                b.setAttribute('aria-selected', String(on));
                b.tabIndex = on ? 0 : -1;
            });
            box.innerHTML = `<h3 class="hm-box-title">${mode.name}</h3><ul>${mode.points.map(p => `<li>${escapeHtml(p)}</li>`).join('')}</ul>`;
        };

        row.innerHTML = MODES.map(m => `
            <button type="button" class="hm-mode" role="tab" data-mode="${m.key}">
                <img src="/shared/sprites/game-ranks/${m.icon}.png?v=2" alt="" draggable="false">
                <b>${m.name}</b><span>${m.line}</span>
            </button>`).join('');
        row.addEventListener('click', (e) => {
            const button = e.target.closest('.hm-mode');
            if (button) show(MODES.find(m => m.key === button.dataset.mode));
        });
        row.addEventListener('keydown', (e) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            const buttons = [...row.querySelectorAll('.hm-mode')];
            const at = buttons.indexOf(document.activeElement);
            if (at < 0) return;
            e.preventDefault();
            const next = buttons[(at + (e.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length];
            next.focus();
            next.click();
        });
        show(MODES[1]);
    }

    // === Right now: top players and events. The section stays hidden until the game has something to show ===

    const TOP_MIN_PLAYERS = 5; // a shorter list looks empty

    async function getJson(path) {
        const res = await fetch(`${API_BASE}${path}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
    }

    const timeLeft = LiveModel.timeLeft;

    async function loadTopPlayers() {
        const data = await getJson(`/api/v1/hiscores?skill=overall&mode=all&rate=all&donator=all&page=1&limit=${TOP_MIN_PLAYERS}`);
        const players = data.players || [];
        if (players.length < TOP_MIN_PLAYERS) return false;
        document.getElementById('hm-top-rows').innerHTML = players.map((p, i) => `
            <a class="hm-row" href="https://adventurers.elderos.io/${encodeURIComponent(p.username)}" data-page-link="adventurers">
                <span class="hm-row-n">${i + 1}</span>
                <span class="hm-row-main">${escapeHtml(p.username)}</span>
                <span class="hm-row-val">${Number(p.level || 0).toLocaleString()}</span>
            </a>`).join('');
        document.getElementById('hm-top').hidden = false;
        return true;
    }

    // One drawing per event type (the Hub's EventType); an unknown type gets the star
    const EVENT_ICONS = {
        XP_BOOST: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
        DROP_RATE: '<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M9 3 7 9l5 12 5-12-2-6"/>',
        BOSS_MASS: '<path d="M12 3a8 8 0 0 0-8 8c0 2.6 1.2 4.6 3 6v3h10v-3c1.8-1.4 3-3.4 3-6a8 8 0 0 0-8-8z"/><path d="M10 20v-2M14 20v-2"/><circle cx="9" cy="11.5" r="1.4" fill="currentColor"/><circle cx="15" cy="11.5" r="1.4" fill="currentColor"/>',
        PVP_TOURNAMENT: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4"/><path d="M9.5 17.5 21 6V3h-3L6.5 14.5M11 19l-6-6M8 16l-4 4"/>',
        SKILL_COMP: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3"/>',
        DOUBLE_VOTE: '<path d="m9 11 3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/>',
        COMMUNITY_GOAL: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
        CUSTOM: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    };

    function eventIcon(type) {
        const key = Object.hasOwn(EVENT_ICONS, type) ? type : 'CUSTOM';
        return `<span class="hm-ev-icon hm-ev-${key.toLowerCase().replace('_', '-')}" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${EVENT_ICONS[key]}</svg></span>`;
    }

    async function loadEvents() {
        const [active, upcoming] = await Promise.all([
            getJson('/api/v1/events/active').catch(() => ({})),
            getJson('/api/v1/events/upcoming?limit=3').catch(() => ({})),
        ]);
        live.active = active.events || [];
        live.upcoming = upcoming.events || [];
        renderStrip();
        const now = Date.now();
        const rows = [
            ...(active.events || []).map(e => ({ e, live: true, when: `Ends in ${timeLeft(e.endTime - now)}` })),
            ...(upcoming.events || []).map(e => ({ e, live: false, when: `In ${timeLeft(e.startTime - now)}` })),
        ].slice(0, 5);
        document.getElementById('hm-events').hidden = rows.length === 0;
        if (!rows.length) return false;
        document.getElementById('hm-events-rows').innerHTML = rows.map(({ e, live, when }) => `
            <div class="hm-row${live ? ' hm-row-live' : ''}">
                ${eventIcon(e.eventType)}
                <span class="hm-row-main">${escapeHtml(e.name || e.eventTypeDisplay || 'Event')}<small>${escapeHtml(e.eventTypeDisplay || '')}</small></span>
                <span class="hm-row-val${live ? ' live' : ''}">${live ? '<i class="hm-live-dot"></i>Live · ' : ''}${escapeHtml(when)}</span>
            </div>`).join('');
        document.getElementById('hm-events').hidden = false;
        return true;
    }

    async function loadRightNow() {
        const section = document.getElementById('hm-live');
        if (!section) return;
        const shown = await Promise.all([loadTopPlayers().catch(() => false), loadEvents().catch(() => false)]);
        if (shown.some(Boolean)) section.hidden = false;
    }

    // === Init ===

    function init() {
        buildModes();
        loadNewsPreview();
        loadLiveStats();
        loadRightNow();
        // Keep the numbers and the countdowns fresh while the page is being looked at
        setInterval(() => {
            if (document.hidden) return;
            loadLiveStats();
            loadEvents().then((shown) => {
                if (shown) document.getElementById('hm-live').hidden = false;
            }).catch(() => {});
        }, REFRESH_MS);
    }

    const REFRESH_MS = 60000;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
