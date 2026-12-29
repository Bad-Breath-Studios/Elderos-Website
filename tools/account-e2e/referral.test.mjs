// Unit tests for Account/js/referral-model.js.
// run: node --test tools/account-e2e/referral.test.mjs   (from the Elderos-Website root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('../../Account/js/referral-model.js');

const RULES = {
  minMinutesPlayed: 300,
  milestones: [
    { id: 'votes10', kind: 'votes', target: 10, boostCents: 500 },
    { id: 'votes25', kind: 'votes', target: 25, boostCents: 1000 },
    { id: 'hours10', kind: 'minutes', target: 600, boostCents: 500 },
    { id: 'votes100', kind: 'votes', target: 100, boostCents: 1500 },
    { id: 'votes250', kind: 'votes', target: 250, boostCents: 2500 },
  ],
};

test('a referrer name must look like a username', () => {
  assert.equal(M.cleanName('  Corro vox '), 'Corro vox');
  assert.equal(M.cleanName('<img src=x>'), '');
  assert.equal(M.cleanName('a'.repeat(13)), '');
  assert.equal(M.cleanName(null), '');
  assert.equal(M.refFromSearch('?ref=Corrovox&x=1'), 'Corrovox');
  assert.equal(M.refFromSearch('?ref=Iron%20Tim'), 'Iron Tim');
  assert.equal(M.refFromSearch('?ref=%3Cscript%3E'), '');
  assert.equal(M.refFromSearch(''), '');
});

test('the link carries the name, spaces encoded', () => {
  assert.equal(M.link('Iron Tim'), 'https://account.elderos.io/register?ref=Iron%20Tim');
  assert.equal(M.linkLabel('Corrovox'), 'account.elderos.io/register?ref=Corrovox');
  assert.equal(M.refFromSearch(new URL(M.link('Iron Tim')).search), 'Iron Tim');
});

test('cents show as dollars', () => {
  assert.equal(M.money(500), '$5');
  assert.equal(M.money(3500), '$35');
  assert.equal(M.money(1250), '$12.50');
  assert.equal(M.money(0), '$0');
  assert.equal(M.money(undefined), '$0');
  assert.equal(M.money(-5), '$0');
});

test('milestones are named in votes and hours', () => {
  assert.deepEqual(RULES.milestones.map((m) => M.milestoneLabel(m)),
    ['10 votes', '25 votes', '10 hours played', '100 votes', '250 votes']);
  assert.equal(M.milestoneLabel(RULES.milestones[2], true), '10 hours');
});

test('pills: paid ones are done, the nearest of each kind is next', () => {
  const pills = M.pills(RULES.milestones, { paid: ['votes10', 'votes25', 'hours10'], votes: 41, minutesPlayed: 1560 });
  assert.deepEqual(pills.map((p) => p.state), ['done', 'done', 'done', 'next', 'todo']);
  assert.equal(pills[3].label, '100 votes \u00b7 59 to go');

  const early = M.pills(RULES.milestones, { paid: [], votes: 12, minutesPlayed: 120 });
  assert.deepEqual(early.map((p) => p.state), ['next', 'todo', 'next', 'todo', 'todo']);
  assert.equal(early[0].label, '10 votes'); // reached, waiting for play time
  assert.equal(early[2].label, '10 hours \u00b7 8h to go');
});

test('a friend row says how they are doing', () => {
  const line = M.friendLine({ joinedAt: Date.UTC(2026, 11, 12, 12), votes: 41, minutesPlayed: 1570 });
  assert.equal(line, 'Joined Dec 12 \u00b7 41 votes \u00b7 26h played');
  assert.equal(M.friendLine({ votes: 1, minutesPlayed: 0 }), '1 vote \u00b7 0h played');
});

test('a friend who has not played five hours is waiting', () => {
  assert.equal(M.friendKind({ status: 'active', minutesPlayed: 120 }, RULES), 'waiting');
  assert.equal(M.friendKind({ status: 'active', minutesPlayed: 300 }, RULES), 'active');
  assert.equal(M.friendKind({ status: 'review', minutesPlayed: 900 }, RULES), 'review');
  assert.equal(M.friendKind({ status: 'cancelled', minutesPlayed: 0 }, RULES), 'cancelled');
  assert.equal(M.waitingPercent({ minutesPlayed: 120 }, RULES), 40);
  assert.equal(M.waitingPercent({ minutesPlayed: 900 }, RULES), 100);
});

test('only known donator ranks get a picture', () => {
  assert.equal(M.rankIcon('sapphire'), '/shared/sprites/donator-ranks/SAPPHIRE.png?v=2');
  assert.equal(M.rankIcon('../x'), '');
  assert.equal(M.rankIcon(null), '');
});
