/*
 * Elderos Home — pure helpers of the live strip in the hero (no DOM, no network).
 * Unit-tested in tools/home-e2e/unit.test.mjs.
 */
const LiveModel = (() => {
    'use strict';

    // How long until (or since the start of) something, in a few characters: 5m, 3h 20m, 4d
    function timeLeft(ms) {
        const minutes = Math.max(1, Math.round(ms / 60000));
        if (minutes < 60) return `${minutes}m`;
        const hours = Math.floor(minutes / 60);
        return hours < 48 ? `${hours}h ${minutes % 60}m` : `${Math.floor(hours / 24)}d`;
    }

    const named = (e) => String(e.name || e.eventTypeDisplay || 'Event');

    /*
     * What the strip says, in order: players online (when anyone is), the event running now that ends first, and the
     * next one to start. Events whose time has passed are left out, so a page left open never shows a finished one.
     * Empty when there is nothing to say.
     */
    function strip(data, now) {
        const items = [];
        const online = Number(data && data.playersOnline);
        if (Number.isFinite(online) && online > 0) items.push({ kind: 'online', count: Math.floor(online) });

        const list = (events) => (Array.isArray(events) ? events : []).filter((e) => e && typeof e === 'object');
        const live = list(data && data.active)
            .filter((e) => Number.isFinite(e.endTime) && e.endTime > now)
            .sort((a, b) => a.endTime - b.endTime)[0];
        if (live) items.push({ kind: 'live', type: live.eventType, name: named(live), when: `ends in ${timeLeft(live.endTime - now)}` });

        const next = list(data && data.upcoming)
            .filter((e) => Number.isFinite(e.startTime) && e.startTime > now)
            .sort((a, b) => a.startTime - b.startTime)[0];
        if (next) items.push({ kind: 'next', type: next.eventType, name: named(next), when: `in ${timeLeft(next.startTime - now)}` });

        return items;
    }

    return { timeLeft, strip };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = LiveModel;
