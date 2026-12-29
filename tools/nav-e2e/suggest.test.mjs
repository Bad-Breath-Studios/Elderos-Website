// Unit tests for the pure parts of shared/name-suggest.js.
// run: node --test tools/nav-e2e/suggest.test.mjs   (from the Elderos-Website root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const S = require('../../shared/name-suggest.js');

test('asks only for text that can start a name', () => {
  assert.equal(S.query('  Iron   B '), 'iron b');
  assert.equal(S.query('a'), null);
  assert.equal(S.query('thirteenchars'), null);
  assert.equal(S.query('bob@mail'), null);
  assert.equal(S.query(null), null);
});

test('icons come in the game order and only for known ranks', () => {
  assert.deepEqual(S.icons({ staffRole: 'ADMINISTRATOR', gameMode: 'IRONMAN', donatorRank: 'onyx' }), [
    '/shared/sprites/staff-ranks/ADMIN.png?v=2',
    '/shared/sprites/game-ranks/IRONMAN.png?v=2',
    '/shared/sprites/donator-ranks/ONYX.gif?v=2',
  ]);
  assert.deepEqual(S.icons({ staffRole: '../x', gameMode: 'NORMAL', donatorRank: 'NONE' }), []);
});

test('an answer without names gives none', () => {
  assert.deepEqual(S.players({ mostLiked: [] }), []);
  assert.deepEqual(S.players(null), []);
  assert.deepEqual(S.players({ players: [{ username: 'Bob' }, { username: '' }, null] }), [{ username: 'Bob' }]);
  assert.equal(S.players({ players: Array.from({ length: 20 }, (_, i) => ({ username: 'p' + i })) }).length, 8);
});
