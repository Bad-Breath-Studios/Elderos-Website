/**
 * Elderos Clips Landing Page — fetches current period + featured winners.
 */
(function () {
    'use strict';

    var API_BASE = window.location.hostname === 'localhost'
        ? 'http://localhost:8084' : 'https://api.elderos.io';
    var CLIPS_API = API_BASE + '/api/v1/clips';

    var _period = null;
    var _countdownTimer = null;

    function esc(s) {
        if (!s) return '';
        return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function formatDate(ms) {
        return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }

    function formatNumber(n) {
        if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
        if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
        return String(n);
    }

    async function init() {
        await Promise.all([loadPeriod(), loadFeatured()]);
        renderPeriod();
        if (_period && _period.endDate) startCountdown();
    }

    // ── Period ─────────────────────────────────────

    async function loadPeriod() {
        try {
            var res = await fetch(CLIPS_API + '/periods/current');
            var data = await res.json();
            if (data.success) _period = data.period;
        } catch (e) { /* no active period */ }
    }

    function renderPeriod() {
        var card = document.getElementById('period-card');
        var inactive = document.getElementById('period-inactive');
        if (!card || !inactive) return;

        if (!_period) {
            card.style.display = 'none';
            inactive.style.display = '';
            return;
        }

        card.style.display = '';
        inactive.style.display = 'none';

        var titleEl = document.getElementById('period-title');
        var datesEl = document.getElementById('period-dates');
        if (titleEl) titleEl.textContent = _period.title || 'Top 10 Clips';
        if (datesEl) {
            var start = _period.startDate ? formatDate(_period.startDate) : '';
            var end = _period.endDate ? formatDate(_period.endDate) : '';
            datesEl.textContent = start + (end ? ' \u2014 ' + end : '');
        }

        // Update prize grid if period has custom prizes
        if (_period.prizes && _period.prizes.length) {
            updatePrizes(_period.prizes);
        }
    }

    function updatePrizes(prizes) {
        // Update podium
        prizes.forEach(function (p) {
            if (p.rank === 1) {
                var el = document.querySelector('.podium-item.first .podium-prize');
                if (el) el.textContent = p.value;
            } else if (p.rank === 2) {
                var el = document.querySelector('.podium-item.second .podium-prize');
                if (el) el.textContent = p.value;
            } else if (p.rank === 3) {
                var el = document.querySelector('.podium-item.third .podium-prize');
                if (el) el.textContent = p.value;
            }
        });

        // Update rest rows
        var restContainer = document.querySelector('.prize-rest');
        if (!restContainer) return;
        var restPrizes = prizes.filter(function (p) { return p.rank >= 4; });
        if (restPrizes.length) {
            restContainer.innerHTML = restPrizes.map(function (p) {
                return '<div class="prize-row"><span class="prize-row-rank">#' + p.rank + '</span><span class="prize-row-val">' + esc(p.value) + '</span></div>';
            }).join('');
        }
    }

    // ── Countdown ──────────────────────────────────

    function startCountdown() {
        if (_countdownTimer) clearInterval(_countdownTimer);
        _countdownTimer = setInterval(updateCountdown, 1000);
        updateCountdown();
    }

    function updateCountdown() {
        if (!_period || !_period.endDate) return;
        var diff = Math.max(0, _period.endDate - Date.now());

        var d = Math.floor(diff / 86400000); diff %= 86400000;
        var h = Math.floor(diff / 3600000); diff %= 3600000;
        var m = Math.floor(diff / 60000); diff %= 60000;
        var s = Math.floor(diff / 1000);

        set('cd-days', d);
        set('cd-hours', h);
        set('cd-mins', m);
        set('cd-secs', s);
    }

    function set(id, val) {
        var el = document.getElementById(id);
        if (el) el.textContent = String(val).padStart(2, '0');
    }

    // ── Featured / Previous Winners ────────────────

    async function loadFeatured() {
        try {
            var res = await fetch(CLIPS_API + '/featured');
            var data = await res.json();
            if (data.success && data.results && data.results.length) {
                renderWinners(data.results, data.periodTitle);
            }
        } catch (e) { /* no featured */ }
    }

    function renderWinners(results, periodTitle) {
        var container = document.getElementById('winners-list');
        var empty = document.getElementById('winners-empty');
        if (!container) return;
        if (empty) empty.style.display = 'none';

        container.innerHTML = results.map(function (r, i) {
            var rank = r.rank || (i + 1);
            var rankClass = rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : '';
            var thumb = r.thumbnailUrl
                ? '<img src="' + esc(r.thumbnailUrl) + '" alt="" loading="lazy">'
                : '';
            return '<div class="winner-card" data-video-id="' + esc(r.videoId || '') + '">'
                + '<div class="winner-rank ' + rankClass + '">#' + rank + '</div>'
                + '<div class="winner-thumb">' + thumb + '</div>'
                + '<div class="winner-info">'
                + '<div class="winner-title">' + esc(r.title || 'Untitled') + '</div>'
                + '<div class="winner-meta">by ' + esc(r.username || 'Unknown') + '</div>'
                + '</div>'
                + '<div class="winner-votes">' + formatNumber(r.voteCount || 0) + ' votes</div>'
                + '</div>';
        }).join('');

        // Click to open video
        container.querySelectorAll('.winner-card').forEach(function (card) {
            card.addEventListener('click', function () {
                var vid = card.dataset.videoId;
                if (vid) window.open('https://www.youtube.com/watch?v=' + vid, '_blank');
            });
        });
    }

    // ── Init ──────────────────────────────────────

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
