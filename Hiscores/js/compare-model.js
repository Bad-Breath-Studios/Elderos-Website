/*
 * Elderos Hiscores — pure helpers of the player comparison (no DOM, no network).
 * Unit-tested in tools/hiscores-e2e/unit.test.mjs.
 */
const CompareModel = (() => {
    'use strict';

    const MAX_NAME = 20;

    // A name as typed or from the address: trimmed, single spaces
    function clean(name) {
        return typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME) : '';
    }

    // Why these two names can't be compared: 'missing', 'same' or null
    function problem(a, b) {
        if (!a || !b) return 'missing';
        return a.toLowerCase() === b.toLowerCase() ? 'same' : null;
    }

    // The address of a comparison, after the page's path
    function query(a, b) {
        return '?' + new URLSearchParams({ compare: a, vs: b }).toString();
    }

    // A player's level, xp and rank in one skill; null when they have none
    function stat(player, key) {
        const s = player && player.skills && player.skills[key];
        if (!s) return null;
        return { level: Number(s.level) || 0, xp: Number(s.xp) || 0, rank: Number(s.rank) || 0 };
    }

    /*
     * Both players skill by skill, in the order of `keys`. Experience decides who is ahead, since levels stop at 99.
     * `diff` is the gap in experience, whoever leads.
     * `ahead` counts the skills each leads in, the overall row left out.
     */
    function compare(a, b, keys) {
        const ahead = { a: 0, b: 0, tie: 0 };
        const rows = keys.map((key) => {
            const left = stat(a, key);
            const right = stat(b, key);
            const diff = (left ? left.xp : 0) - (right ? right.xp : 0);
            // The overall board ranks by total level first
            const by = (key === 'overall' && (left ? left.level : 0) - (right ? right.level : 0)) || diff;
            const lead = by > 0 ? 'a' : by < 0 ? 'b' : 'tie';
            if (key !== 'overall') ahead[lead]++;
            return { key, a: left, b: right, lead, diff: Math.abs(diff) };
        });
        return { rows, ahead };
    }

    return { MAX_NAME, clean, problem, query, stat, compare };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = CompareModel;
