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

    // Game ticks (0.6 s each) as m:ss.s; a dash when no kill was timed
    function ticksToTime(ticks) {
        if (!Number.isFinite(ticks) || ticks <= 0) return '—';
        const tenths = Math.round(ticks * 6);
        const seconds = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
        return `${Math.floor(tenths / 600)}:${seconds}`;
    }

    /*
     * Every boss either player has killed, the most killed (by both together) first. Kills decide who is ahead;
     * `diff` is the gap in kills.
     */
    function bosses(a, b) {
        const list = (player) => (player && Array.isArray(player.bosses) ? player.bosses : []).filter((x) => x && x.key && Number(x.kills) > 0);
        const side = (x) => (x ? { kills: Number(x.kills), bestTicks: Number.isFinite(x.bestTicks) ? x.bestTicks : null } : null);
        const rows = new Map();
        for (const boss of list(a)) rows.set(boss.key, { key: boss.key, name: String(boss.name || boss.key), a: side(boss), b: null });
        for (const boss of list(b)) {
            const row = rows.get(boss.key) || { key: boss.key, name: String(boss.name || boss.key), a: null, b: null };
            row.b = side(boss);
            rows.set(boss.key, row);
        }
        const kills = (x) => (x ? x.kills : 0);
        return [...rows.values()]
            .map((row) => {
                const diff = kills(row.a) - kills(row.b);
                return { ...row, lead: diff > 0 ? 'a' : diff < 0 ? 'b' : 'tie', diff: Math.abs(diff) };
            })
            .sort((x, y) => (kills(y.a) + kills(y.b)) - (kills(x.a) + kills(x.b)) || x.name.localeCompare(y.name));
    }

    /**
     * Why two looked-up players can't be compared, as `{ title, text }`, or null when both are there.
     * `pairs` is `[[name, player]]`: a player is null when there is none, `{ hidden: true }` for staff,
     * who are on no board.
     */
    function unavailable(pairs) {
        const names = (list) => list.map(([name]) => name).join(list.length > 1 ? ' and ' : '');
        const staff = pairs.filter(([, player]) => player && player.hidden);
        if (staff.length) {
            return {
                title: 'Staff Account',
                text: `${names(staff)} ${staff.length > 1 ? 'are' : 'is'} staff. Staff accounts are not shown on the hiscores.`,
            };
        }
        const missing = pairs.filter(([, player]) => !player);
        if (missing.length) return { title: 'Player Not Found', text: `There is no player called ${missing.map(([name]) => name).join(' or ')}.` };
        return null;
    }

    return { MAX_NAME, clean, problem, query, stat, compare, ticksToTime, bosses, unavailable };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = CompareModel;
