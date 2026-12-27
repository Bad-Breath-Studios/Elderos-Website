// Unit tests for the sign-in-from-the-game part of shared/auth.js.
// run: node --test tools/handoff-e2e/unit.test.mjs   (from the Elderos-Website root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const CODE = 'A'.repeat(43);
const token = (claims) => 'x.' + Buffer.from(JSON.stringify(claims)).toString('base64') + '.y';
const soon = () => Math.floor(Date.now() / 1000) + 3600;

/** Loads a fresh auth.js into a fake browser. Returns what it did. */
function load({ hash = '', cookie = '', answer = { status: 200, body: { success: true, token: token({ sub: 'bob', origin: 'game', exp: soon() }), account: { username: 'bob' } } } } = {}) {
  const calls = { fetches: [], replaced: [], reloads: 0, order: [] };
  const listeners = {};
  const store = new Map();
  const location = { hostname: 'localhost', protocol: 'http:', pathname: '/', search: '?tab=x', hash, reload: () => { calls.reloads++; } };
  globalThis.window = { location, addEventListener: (type, fn) => { listeners[type] = fn; } };
  globalThis.location = location;
  globalThis.history = { replaceState: (_s, _t, url) => { calls.replaced.push(url); calls.order.push('replace'); location.hash = ''; } };
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  let jar = cookie;
  globalThis.document = {
    documentElement: { style: {} },
    get cookie() { return jar; },
    set cookie(v) { const pair = v.split(';')[0]; if (/expires=Thu, 01 Jan 1970/.test(v)) jar = ''; else jar = pair; },
  };
  globalThis.atob = (s) => Buffer.from(s, 'base64').toString('binary');
  globalThis.fetch = async (url, init) => {
    calls.order.push('fetch');
    calls.fetches.push({ url, body: JSON.parse(init.body) });
    return { status: answer.status, ok: answer.status === 200, json: async () => answer.body };
  };
  delete require.cache[require.resolve('../../shared/auth.js')];
  const Auth = require('../../shared/auth.js');
  const hashTo = (next) => { location.hash = next; listeners.hashchange?.(); };
  return { Auth, calls, location, hashTo, cookie: () => jar };
}
const settle = () => new Promise((r) => setTimeout(r, 20));

test('only a whole fragment of 43 url-safe characters is a code', () => {
  const { Auth } = load();
  assert.equal(Auth.handoffCode('#handoff=' + CODE), CODE);
  for (const bad of ['', '#', '#handoff=', '#handoff=' + 'A'.repeat(42), '#handoff=' + 'A'.repeat(44), '#handoff=' + 'A'.repeat(42) + '+',
    '#security&handoff=' + CODE, '#handoff=' + CODE + '&x=1', 'handoff=' + CODE, '#HANDOFF=' + CODE]) {
    assert.equal(Auth.handoffCode(bad), null, bad);
  }
});

test('a code is taken out of the address before the request, then swapped, stored and the page reloaded', async () => {
  const { calls, cookie } = load({ hash: '#handoff=' + CODE });
  await settle();
  assert.deepEqual(calls.replaced, ['/?tab=x']);
  assert.deepEqual(calls.order.slice(0, 2), ['replace', 'fetch']);
  assert.equal(calls.fetches.length, 1);
  assert.match(calls.fetches[0].url, /\/api\/auth\/handoff$/);
  assert.deepEqual(calls.fetches[0].body, { code: CODE });
  assert.match(cookie(), /^elderos_token=/);
  assert.equal(calls.reloads, 1);
});

test('a refused code changes nothing and shows the page', async () => {
  const { calls, cookie } = load({ hash: '#handoff=' + CODE, answer: { status: 401, body: { success: false, error: 'invalid_code' } } });
  await settle();
  assert.equal(calls.reloads, 0);
  assert.equal(cookie(), '');
  assert.notEqual(globalThis.document.documentElement.style.visibility, 'hidden');
});

test('someone already logged in is never replaced, but the code still leaves the address', async () => {
  const existing = 'elderos_token=' + encodeURIComponent(token({ sub: 'alice', exp: soon() }));
  const { calls, cookie } = load({ hash: '#handoff=' + CODE, cookie: existing });
  await settle();
  assert.deepEqual(calls.replaced, ['/?tab=x']);
  assert.equal(calls.fetches.length, 0);
  assert.equal(cookie(), existing);
});

test('a malformed handoff fragment is removed and never sent; other fragments are left alone', async () => {
  const bad = load({ hash: '#handoff=short' });
  await settle();
  assert.deepEqual(bad.calls.replaced, ['/?tab=x']);
  assert.equal(bad.calls.fetches.length, 0);
  const other = load({ hash: '#security' });
  await settle();
  assert.deepEqual(other.calls.replaced, []);
  assert.equal(other.calls.fetches.length, 0);
});

test('a session from the game is recognised', () => {
  const game = load({ cookie: 'elderos_token=' + encodeURIComponent(token({ sub: 'bob', origin: 'game', exp: soon() })) });
  assert.equal(game.Auth.isGameSession(), true);
  const normal = load({ cookie: 'elderos_token=' + encodeURIComponent(token({ sub: 'bob', exp: soon() })) });
  assert.equal(normal.Auth.isGameSession(), false);
  assert.equal(load().Auth.isGameSession(), false);
});

test('a code that arrives on a page already open is taken too', async () => {
  const { calls, hashTo } = load();
  hashTo('#security');
  assert.deepEqual(calls.replaced, []);
  hashTo('#handoff=' + CODE);
  await settle();
  assert.deepEqual(calls.replaced, ['/?tab=x']);
  assert.deepEqual(calls.fetches.map((f) => f.body), [{ code: CODE }]);
  assert.equal(calls.reloads, 1);
});

test('the navbar can wait for a swap: it resolves when the code is refused, and at once without a code', async () => {
  await load().Auth.signInSettled();
  const { Auth, calls } = load({ hash: '#handoff=' + CODE, answer: { status: 401, body: { success: false, error: 'invalid_code' } } });
  await Auth.signInSettled();
  assert.equal(calls.fetches.length, 1);
});

test('a page that lockdown-check.js hid stays hidden after a refused code', async () => {
  const hidden = load();
  globalThis.window.__elderosPageHidden = true;
  globalThis.document.documentElement.style.visibility = 'hidden';
  hidden.hashTo('#handoff=' + CODE);
  globalThis.fetch = async () => ({ json: async () => ({ success: false, error: 'invalid_code' }) });
  await settle();
  assert.equal(globalThis.document.documentElement.style.visibility, 'hidden');
});
