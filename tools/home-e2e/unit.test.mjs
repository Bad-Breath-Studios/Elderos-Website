// Unit tests for Home/js/live-model.js.
// run: node --test tools/home-e2e/unit.test.mjs   (from the Elderos-Website root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('../../Home/js/live-model.js');
const NOW = 1_000_000_000_000;
const MIN = 60_000;

test('timeLeft', () => {
    assert.equal(M.timeLeft(10), '1m');
    assert.equal(M.timeLeft(59 * MIN), '59m');
    assert.equal(M.timeLeft(200 * MIN), '3h 20m');
    assert.equal(M.timeLeft(4 * 24 * 60 * MIN), '4d');
});

test('nothing to say: no strip', () => {
    assert.deepEqual(M.strip({ playersOnline: 0, active: [], upcoming: [] }, NOW), []);
    assert.deepEqual(M.strip(null, NOW), []);
    assert.deepEqual(M.strip({ playersOnline: 'x', active: 'x', upcoming: [null, 5] }, NOW), []);
});

test('players, the event that ends first, the next to start', () => {
    const items = M.strip({
        playersOnline: 42,
        active: [
            { name: 'Double XP', eventType: 'XP_BOOST', endTime: NOW + 180 * MIN },
            { name: 'Boss rush', eventType: 'BOSS_MASS', endTime: NOW + 30 * MIN },
        ],
        upcoming: [
            { name: 'Later', eventType: 'CUSTOM', startTime: NOW + 3 * 24 * 60 * MIN },
            { eventTypeDisplay: 'Drop Rate Boost', eventType: 'DROP_RATE', startTime: NOW + 90 * MIN },
        ],
    }, NOW);
    assert.deepEqual(items, [
        { kind: 'online', count: 42 },
        { kind: 'live', type: 'BOSS_MASS', name: 'Boss rush', when: 'ends in 30m' },
        { kind: 'next', type: 'DROP_RATE', name: 'Drop Rate Boost', when: 'in 1h 30m' },
    ]);
});

test('an event whose time has passed is left out', () => {
    const items = M.strip({
        active: [{ name: 'Over', endTime: NOW - 1 }],
        upcoming: [{ name: 'Started', startTime: NOW - MIN }],
    }, NOW);
    assert.deepEqual(items, []);
});
