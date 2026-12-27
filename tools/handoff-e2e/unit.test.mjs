// Unit tests for the sign-in-from-the-game part of shared/auth.js.
// run: node --test tools/handoff-e2e/unit.test.mjs   (from the Elderos-Website root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const CODE = 'A'.repeat(43);
const token = (claims) => 'x.' + Buffer.from(JSON.stringify(claims)).toString('base64') + '.y';
const soon = () => Math.floor(Date.now() / 1000) + 3600;

/** Just enough of an element for the "Sign in as ...?" box. */
function element(tag) {
  const listeners = {};
  return {
    tag, children: [], attributes: {}, className: '', id: '', textContent: '', disabled: false, inert: false,
    setAttribute(k, v) { this.attributes[k] = v; },
    append(...nodes) { nodes.forEach((n) => { n.parent = this; this.children.push(n); }); },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); },
    addEventListener(type, fn) { listeners[type] = fn; },
    click() { if (!this.disabled) listeners.click?.({ preventDefault() {}, target: this }); },
    focus() { globalThis.document.activeElement = this; },
  };
}
const find = (node, id) => (node.id === id ? node : node.children.map((c) => find(c, id)).find(Boolean) || null);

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
  const body = element('body');
  const page = element('main');
  body.append(page);
  const classes = new Set();
  const documentListeners = {};
  globalThis.document = {
    readyState: 'complete',
    body,
    activeElement: body,
    createElement: element,
    addEventListener: (type, fn) => { documentListeners[type] = fn; },
    removeEventListener: (type) => { delete documentListeners[type]; },
    documentElement: { style: {}, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) } },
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
  const byId = (id) => find(body, id);
  const press = (id) => byId(id).click();
  const key = (name) => documentListeners.keydown?.({ key: name, preventDefault() {}, stopPropagation() {} });
  return { Auth, calls, location, hashTo, body, page, classes, byId, press, key, cookie: () => jar };
}
const settle = () => new Promise((r) => setTimeout(r, 20));
/** For tests with mocked timers: lets the promises run. */
const flush = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };

test('only a whole fragment of 43 url-safe characters is a code', () => {
  const { Auth } = load();
  assert.equal(Auth.handoffCode('#handoff=' + CODE), CODE);
  for (const bad of ['', '#', '#handoff=', '#handoff=' + 'A'.repeat(42), '#handoff=' + 'A'.repeat(44), '#handoff=' + 'A'.repeat(42) + '+',
    '#security&handoff=' + CODE, '#handoff=' + CODE + '&x=1', 'handoff=' + CODE, '#HANDOFF=' + CODE]) {
    assert.equal(Auth.handoffCode(bad), null, bad);
  }
});

test('a code is taken out of the address before the request, then swapped, stored and the page reloaded', async () => {
  const { calls, cookie, press } = load({ hash: '#handoff=' + CODE });
  await settle();
  press('signin-continue');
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
  const { calls, hashTo, press } = load();
  hashTo('#security');
  assert.deepEqual(calls.replaced, []);
  hashTo('#handoff=' + CODE);
  await settle();
  press('signin-continue');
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

/** Runs lockdown-check.js on the current fake browser as the store (hidden by default) and returns its safety timer. */
function lockdownHides() {
  const timers = [];
  globalThis.window.location.hostname = 'store.elderos.io';
  new Function('location', 'document', 'window', 'setTimeout', readFileSync(new URL('../../shared/lockdown-check.js', import.meta.url), 'utf8'))(
    globalThis.window.location, globalThis.document, globalThis.window, (fn) => timers.push(fn));
  assert.equal(globalThis.document.documentElement.style.visibility, 'hidden');
  return timers[0];
}
const refused = { status: 401, body: { success: false, error: 'invalid_code' } };

test('a refused code leaves a page that is still hidden for navbar.js to show', async () => {
  const page = load({ answer: refused });
  lockdownHides();
  page.hashTo('#handoff=' + CODE);
  await settle();
  assert.equal(globalThis.document.documentElement.style.visibility, 'hidden');
});

test('a refused code shows a page again that lockdown-check.js had hidden and already shown', async () => {
  const page = load({ answer: refused });
  lockdownHides()(); // its 4-second safety timer
  assert.equal(globalThis.document.documentElement.style.visibility, '');
  page.hashTo('#handoff=' + CODE);
  await settle();
  assert.equal(globalThis.document.documentElement.style.visibility, '');
});

test('someone who logs in while the swap is in flight keeps their session, and nothing reloads', async () => {
  const theirs = 'elderos_token=' + encodeURIComponent(token({ sub: 'alice', exp: soon() }));
  const { calls, cookie, Auth, hashTo } = load();
  const answer = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    globalThis.document.cookie = theirs; // another tab, or the login window
    return answer(url, init);
  };
  hashTo('#handoff=' + CODE);
  await Auth.signInSettled();
  assert.equal(cookie(), theirs);
  assert.equal(calls.reloads, 0);
  assert.equal(globalThis.document.documentElement.style.visibility, '');
});

test('the request is aborted when the page is given back after 4 seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { Auth, hashTo } = load();
  let signal;
  globalThis.fetch = (url, init) => new Promise((resolve, reject) => {
    signal = init.signal;
    signal?.addEventListener('abort', () => reject(new Error('aborted')));
  });
  hashTo('#handoff=' + CODE);
  t.mock.timers.tick(3999);
  assert.equal(signal.aborted, false);
  t.mock.timers.tick(1);
  assert.equal(signal.aborted, true);
  await Auth.signInSettled();
  assert.equal(globalThis.document.documentElement.style.visibility, '');
});

test('a reload that does not happen still shows the page', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { calls, hashTo, press, byId, classes } = load(); // the fake reload() only counts
  hashTo('#handoff=' + CODE);
  await flush();
  press('signin-continue');
  await flush();
  assert.equal(calls.reloads, 1);
  t.mock.timers.tick(4000);
  assert.equal(byId('signin-title'), null);
  assert.equal(classes.size, 0);
  assert.equal(globalThis.document.documentElement.style.visibility, '');
});

test('when the address cannot be rewritten in place, it is replaced without a history entry', async () => {
  const { location, hashTo, press } = load();
  const replaced = [];
  location.replace = (url) => { replaced.push(url); location.hash = ''; };
  globalThis.history.replaceState = () => { throw new Error('refused'); };
  hashTo('#handoff=' + CODE);
  await settle();
  assert.deepEqual(replaced, ['/?tab=x#']);
  press('signin-cancel'); // or the box's 2-minute timer keeps the test run alive
});

// ---- "Sign in as <name>?" ----
const answerFor = (body) => ({ status: 200, body: { success: true, ...body } });

test('nothing is stored until Continue: the box names the account, focus is on Not me, the page behind is inert', async () => {
  const { calls, cookie, body, page, byId, classes, press } = load({ hash: '#handoff=' + CODE });
  await settle();
  assert.equal(byId('signin-title').textContent, 'Sign in as bob?');
  assert.equal(cookie(), '');
  assert.equal(calls.reloads, 0);
  assert.equal(globalThis.document.activeElement, byId('signin-cancel'));
  assert.equal(page.inert, true);
  assert.ok(classes.has('signin-asking'));
  assert.equal(body.children.length, 2);
  press('signin-continue');
  await settle();
  assert.match(cookie(), /^elderos_token=/);
  assert.equal(calls.reloads, 1);
});

for (const [how, refuse] of [['Not me', (p) => p.press('signin-cancel')], ['Escape', (p) => p.key('Escape')]]) {
  test(`${how} stores nothing, does not reload and gives the page back`, async () => {
    const page = load({ hash: '#handoff=' + CODE });
    await settle();
    refuse(page);
    await page.Auth.signInSettled();
    assert.equal(page.cookie(), '');
    assert.equal(globalThis.localStorage.getItem('elderos_user'), null);
    assert.equal(page.calls.reloads, 0);
    assert.equal(page.byId('signin-title'), null);
    assert.equal(page.page.inert, false);
    assert.equal(page.classes.size, 0);
    assert.equal(globalThis.document.documentElement.style.visibility, '');
  });
}

test('the navbar keeps waiting while the box is open; after 2 minutes it counts as Not me', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { Auth, calls, cookie, hashTo, byId } = load();
  hashTo('#handoff=' + CODE);
  await flush();
  let settled = false;
  Auth.signInSettled().then(() => { settled = true; });
  t.mock.timers.tick(119999); // far past the 4 seconds the Hub had
  await flush();
  assert.equal(settled, false);
  assert.ok(byId('signin-title'));
  t.mock.timers.tick(1);
  await flush();
  assert.equal(settled, true);
  assert.equal(byId('signin-title'), null);
  assert.equal(cookie(), '');
  assert.equal(calls.reloads, 0);
});

test('a login that happens while the box is open wins', async () => {
  const theirs = 'elderos_token=' + encodeURIComponent(token({ sub: 'alice', exp: soon() }));
  const { Auth, calls, cookie, byId, press } = load({ hash: '#handoff=' + CODE });
  await settle();
  globalThis.document.cookie = theirs;
  press('signin-continue');
  await Auth.signInSettled();
  assert.equal(cookie(), theirs);
  assert.equal(calls.reloads, 0);
  assert.equal(byId('signin-title'), null);
});

test('the name falls back to the token claim; without any usable name nothing is shown or stored', async () => {
  const claimed = load({ hash: '#handoff=' + CODE, answer: answerFor({ token: token({ sub: '7', username: 'Carol', exp: soon() }) }) });
  await settle();
  assert.equal(claimed.byId('signin-title').textContent, 'Sign in as Carol?');
  claimed.press('signin-cancel');
  for (const account of [undefined, {}, { username: '' }, { username: '  ' }, { username: 5 }]) {
    const nameless = load({ hash: '#handoff=' + CODE, answer: answerFor({ token: token({ sub: '7', exp: soon() }), account }) });
    await settle();
    assert.equal(nameless.byId('signin-title'), null);
    assert.equal(nameless.cookie(), '');
    assert.equal(nameless.calls.reloads, 0);
    assert.equal(globalThis.document.documentElement.style.visibility, '');
  }
});
