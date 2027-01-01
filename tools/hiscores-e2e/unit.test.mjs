// Unit tests for Hiscores/js/compare-model.js.
// run: node --test tools/hiscores-e2e/unit.test.mjs   (from the Elderos-Website root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('../../Hiscores/js/compare-model.js');

const player = (skills) => ({ skills });
const s = (level, xp, rank) => ({ level, xp, rank });

test('names are trimmed and cut', () => {
  assert.equal(M.clean('  Iron   Bob '), 'Iron Bob');
  assert.equal(M.clean(null), '');
  assert.equal(M.clean('x'.repeat(40)).length, M.MAX_NAME);
});

test('two different names are needed', () => {
  assert.equal(M.problem('', 'Bob'), 'missing');
  assert.equal(M.problem('Bob', ''), 'missing');
  assert.equal(M.problem('Bob', 'bOB'), 'same');
  assert.equal(M.problem('Bob', 'Ann'), null);
});

test('staff are named as staff, not as missing', () => {
  const bob = { accountId: 1 };
  assert.equal(M.unavailable([['Bob', bob], ['Ann', { accountId: 2 }]]), null);
  assert.deepEqual(M.unavailable([['Bob', bob], ['Ann', null]]),
    { title: 'Player Not Found', text: 'There is no player called Ann.' });
  assert.equal(M.unavailable([['Bob', null], ['Ann', null]]).text, 'There is no player called Bob or Ann.');
  assert.deepEqual(M.unavailable([['Bob', bob], ['Ashpire', { hidden: true }]]),
    { title: 'Staff Account', text: 'Ashpire is staff. Staff accounts are not shown on the hiscores.' });
  assert.equal(M.unavailable([['Mod A', { hidden: true }], ['Mod B', { hidden: true }]]).text,
    'Mod A and Mod B are staff. Staff accounts are not shown on the hiscores.');
  assert.equal(M.unavailable([['Nobody', null], ['Ashpire', { hidden: true }]]).title, 'Staff Account');
});

test('the address keeps spaces and odd characters', () => {
  const p = new URLSearchParams(M.query('Iron Bob', 'A&B'));
  assert.equal(p.get('compare'), 'Iron Bob');
  assert.equal(p.get('vs'), 'A&B');
});

test('experience decides, also at the same level', () => {
  const a = player({ overall: s(198, 30_000_000, 2), attack: s(99, 14_000_000, 1), mining: s(99, 13_034_431, 5) });
  const b = player({ overall: s(198, 26_500_000, 3), attack: s(99, 13_500_000, 2), mining: s(99, 13_034_431, 5) });
  const { rows, ahead } = M.compare(a, b, ['overall', 'attack', 'mining']);
  assert.deepEqual(rows.map((r) => r.lead), ['a', 'a', 'tie']);
  assert.equal(rows[1].diff, 500_000);
  assert.deepEqual(ahead, { a: 1, b: 0, tie: 1 }, 'overall is not counted');
});

test('a skill one player lacks goes to the other', () => {
  const { rows, ahead } = M.compare(player({ slayer: s(50, 101_333, 9) }), player({}), ['slayer', 'hunter']);
  assert.deepEqual(rows[0], { key: 'slayer', a: s(50, 101_333, 9), b: null, lead: 'a', diff: 101_333 });
  assert.equal(rows[1].lead, 'tie');
  assert.deepEqual(ahead, { a: 1, b: 0, tie: 1 });
});

test('a player who never played has no skills at all', () => {
  const { rows } = M.compare({}, null, ['overall']);
  assert.deepEqual(rows, [{ key: 'overall', a: null, b: null, lead: 'tie', diff: 0 }]);
});

test('overall goes to the higher total level, then to experience', () => {
  const lead = (a, b) => M.compare(player({ overall: a }), player({ overall: b }), ['overall']).rows[0].lead;
  assert.equal(lead(s(1610, 100, 1), s(1601, 900, 2)), 'a');
  assert.equal(lead(s(1601, 100, 2), s(1601, 900, 1)), 'b');
});

test('boss kills side by side: most killed first, kills decide', () => {
    const a = { bosses: [{ key: 'zulrah', name: 'Zulrah', kills: 10, bestTicks: 100 }, { key: 'nex', name: 'Nex', kills: 1 }] };
    const b = { bosses: [{ key: 'zulrah', name: 'Zulrah', kills: 25 }, { key: 'kraken', name: 'Kraken', kills: 3, bestTicks: 40 }, { key: 'yama', name: 'Yama', kills: 0 }] };
    const rows = M.bosses(a, b);
    assert.deepEqual(rows.map((r) => r.key), ['zulrah', 'kraken', 'nex']);
    assert.deepEqual([rows[0].lead, rows[0].diff, rows[0].a.bestTicks, rows[0].b.bestTicks], ['b', 15, 100, null]);
    assert.deepEqual([rows[1].a, rows[1].lead], [null, 'b']);
    assert.equal(rows[2].lead, 'a');
    assert.deepEqual(M.bosses({}, null), []);
});

test('ticks read as minutes and seconds', () => {
    assert.equal(M.ticksToTime(100), '1:00.0');
    assert.equal(M.ticksToTime(7), '0:04.2');
    assert.equal(M.ticksToTime(null), '—');
});
