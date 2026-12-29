/*
 * Refer a friend — helpers with no page behind them (account.elderos.io).
 * Unit tests: node --test tools/account-e2e/referral.test.mjs
 */
const ReferralModel = (() => {
    'use strict';

    const USERNAME_RE = /^[a-zA-Z0-9_ ]{1,12}$/;
    const RANK_ICONS = ['SAPPHIRE', 'EMERALD', 'RUBY', 'DIAMOND', 'DRAGONSTONE', 'ONYX', 'ZENYTE', 'ETERNAL', 'ASCENDANT'];
    // One colour per rung, in the ladder's order; a longer ladder starts over.
    const COLOURS = ['blue', 'violet', 'green', 'orange', 'pink'];

    /** A referrer's name from a link or a text box: trimmed, or '' when it cannot be a username. */
    function cleanName(raw) {
        const name = typeof raw === 'string' ? raw.trim() : '';
        return USERNAME_RE.test(name) ? name : '';
    }

    /** The name in a page address's ?ref=, or ''. */
    function refFromSearch(search) {
        try {
            return cleanName(new URLSearchParams(search || '').get('ref'));
        } catch (e) {
            return '';
        }
    }

    function link(code) {
        return 'https://account.elderos.io/register?ref=' + encodeURIComponent(code || '');
    }

    /** The link without "https://", as the panel shows it. */
    function linkLabel(code) {
        return link(code).replace(/^https:\/\//, '');
    }

    /** Cents as dollars: 500 -> "$5", 1250 -> "$12.50". */
    function money(cents) {
        const n = Number.isFinite(cents) ? Math.max(0, cents) : 0;
        return '$' + (n % 100 === 0 ? String(n / 100) : (n / 100).toFixed(2));
    }

    function hours(minutes) {
        return Math.floor((Number.isFinite(minutes) ? Math.max(0, minutes) : 0) / 60);
    }

    /** "10 votes", "10 hours played" (short: "10 hours"). */
    function milestoneLabel(m, short) {
        if (m.kind === 'votes') return m.target + (m.target === 1 ? ' vote' : ' votes');
        const h = Math.round(m.target / 60);
        return h + (h === 1 ? ' hour' : ' hours') + (short ? '' : ' played');
    }

    function milestoneColour(index) {
        return COLOURS[index % COLOURS.length];
    }

    /**
     * One friend's milestones as pills. State: 'done' (paid), 'next' (the one they are closest to, with what is
     * left) or 'todo'. Only one pill of each kind is 'next'.
     */
    function pills(milestones, friend) {
        const paid = Array.isArray(friend.paid) ? friend.paid : [];
        const seen = {};
        return milestones.map((m) => {
            const label = milestoneLabel(m, true);
            if (paid.includes(m.id)) return { id: m.id, state: 'done', label };
            const have = m.kind === 'votes' ? friend.votes : friend.minutesPlayed;
            const left = Math.max(0, m.target - (Number.isFinite(have) ? have : 0));
            if (seen[m.kind]) return { id: m.id, state: 'todo', label };
            seen[m.kind] = true;
            if (left === 0) return { id: m.id, state: 'next', label };
            const leftText = m.kind === 'votes' ? left + ' to go' : Math.ceil(left / 60) + 'h to go';
            return { id: m.id, state: 'next', label: label + ' \u00b7 ' + leftText };
        });
    }

    /** "Joined Dec 12 · 41 votes · 26h played" */
    function friendLine(friend) {
        const d = new Date(friend.joinedAt);
        const day = isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const votes = Number.isFinite(friend.votes) ? friend.votes : 0;
        return (day ? 'Joined ' + day + ' \u00b7 ' : '') + votes + (votes === 1 ? ' vote' : ' votes')
            + ' \u00b7 ' + hours(friend.minutesPlayed) + 'h played';
    }

    /**
     * Which kind of row a friend gets: 'review' and 'cancelled' (staff), 'waiting' (has not played long enough
     * for rewards yet) or 'active'.
     */
    function friendKind(friend, rules) {
        if (friend.status === 'review' || friend.status === 'cancelled') return friend.status;
        return (friend.minutesPlayed || 0) < rules.minMinutesPlayed ? 'waiting' : 'active';
    }

    /** How far a waiting friend is towards the play time that starts rewards, 0-100. */
    function waitingPercent(friend, rules) {
        if (!rules.minMinutesPlayed) return 100;
        return Math.min(100, Math.max(0, Math.round(((friend.minutesPlayed || 0) * 100) / rules.minMinutesPlayed)));
    }

    /** The picture of a donator rank, or '' for one the site has no picture of. */
    function rankIcon(id) {
        const key = String(id || '').toUpperCase();
        return RANK_ICONS.includes(key) ? '/shared/sprites/donator-ranks/' + key + (['ONYX', 'ZENYTE', 'ETERNAL', 'ASCENDANT'].includes(key) ? '.gif' : '.png?v=2') : '';
    }

    return {
        cleanName, refFromSearch, link, linkLabel, money, hours, milestoneLabel, milestoneColour,
        pills, friendLine, friendKind, waitingPercent, rankIcon,
    };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = ReferralModel;
