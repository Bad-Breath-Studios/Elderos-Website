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

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0';
/** The user agent of the Elderos client's own browser. */
const CLIENT = `${CHROME} ElderosClient/1 Safari/537.36`;

/** As a browser does: a relative address that starts with // names another host, which replaceState refuses. */
function sameOrigin(location, url) {
  if (new URL(url, location.href).origin !== new URL(location.href).origin) throw new Error('SecurityError: ' + url);
}

/** Loads a fresh auth.js into a fake browser. Returns what it did. */
function load({ pathname = '/', hash = '', cookie = '', userAgent = CLIENT, framed = false, answer = { status: 200, body: { success: true, token: token({ sub: 'bob', origin: 'game', exp: soon() }), account: { username: 'bob' } } } } = {}) {
  const calls = { fetches: [], replaced: [], reloads: 0, order: [] };
  const listeners = {};
  const store = new Map();
  const location = { hostname: 'localhost', protocol: 'http:', pathname, search: '?tab=x', hash, reload: () => { calls.reloads++; },
    get href() { return `${this.protocol}//${this.hostname}${this.pathname}${this.search}${this.hash}`; } };
  globalThis.window = { location, addEventListener: (type, fn) => { listeners[type] = fn; } };
  window.self = window;
  window.top = framed ? {} : window;
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent }, configurable: true });
  globalThis.location = location;
  globalThis.history = { replaceState: (_s, _t, url) => { sameOrigin(location, url); calls.replaced.push(url); calls.order.push('replace'); location.hash = ''; } };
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
  assert.deepEqual(calls.replaced, ['http://localhost/?tab=x']);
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
  assert.deepEqual(calls.replaced, ['http://localhost/?tab=x']);
  assert.equal(calls.fetches.length, 0);
  assert.equal(cookie(), existing);
});

test('a malformed handoff fragment is removed and never sent; other fragments are left alone', async () => {
  const bad = load({ hash: '#handoff=short' });
  await settle();
  assert.deepEqual(bad.calls.replaced, ['http://localhost/?tab=x']);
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
  assert.deepEqual(calls.replaced, ['http://localhost/?tab=x']);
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
  const { calls, hashTo } = load(); // the fake reload() only counts
  hashTo('#handoff=' + CODE);
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.equal(calls.reloads, 1);
  t.mock.timers.tick(4000);
  assert.equal(globalThis.document.documentElement.style.visibility, '');
});

test('when the address cannot be rewritten in place, it is replaced without a history entry', async () => {
  const { location, hashTo } = load();
  const replaced = [];
  location.replace = (url) => { replaced.push(url); location.hash = ''; };
  globalThis.history.replaceState = () => { throw new Error('refused'); };
  hashTo('#handoff=' + CODE);
  await settle();
  assert.deepEqual(replaced, ['http://localhost/?tab=x#']);
});

for (const pathname of ['//evil.com/x', '//']) {
  for (const inPlace of [true, false]) {
    test(`removing the code from ${pathname} never leaves the site (${inPlace ? 'in place' : 'by replacing'})`, async () => {
      const { calls, location, hashTo, Auth } = load({ pathname });
      const went = [];
      location.replace = (url) => { went.push(new URL(url, location.href).host); location.hash = ''; };
      if (!inPlace) globalThis.history.replaceState = () => { throw new Error('refused'); };
      hashTo('#handoff=' + CODE);
      await settle();
      assert.ok(Auth);
      assert.deepEqual(went, inPlace ? [] : ['localhost']);
      assert.deepEqual(calls.replaced, inPlace ? [`http://localhost${pathname}?tab=x`] : []);
      assert.equal(calls.fetches.length, 1);
    });
  }
}

test('when the code cannot be removed from the address, nothing is thrown and it is never sent', async () => {
  const { calls, location, hashTo, cookie } = load();
  location.replace = () => { throw new Error('refused'); };
  globalThis.history.replaceState = () => { throw new Error('refused'); };
  assert.doesNotThrow(() => hashTo('#handoff=' + CODE));
  await settle();
  assert.equal(calls.fetches.length, 0);
  assert.equal(cookie(), '');
  assert.equal(globalThis.document.documentElement.style.visibility, undefined);
});

// ---- only the Elderos client's own browser signs in ----

test('the client marker is recognised, look-alikes are not', () => {
  for (const userAgent of [CLIENT, `${CHROME} Safari/537.36 ElderosClient/12`, 'ElderosClient/1']) {
    assert.equal(load({ userAgent }).Auth.inElderosClient(), true, userAgent);
  }
  for (const marker of ['', 'NotElderosClient/1', 'ElderosClient/', 'ElderosClientX/1', 'elderosclient/1', 'ElderosClient/1.0', 'ElderosClient/x']) {
    assert.equal(load({ userAgent: `${CHROME} ${marker} Safari/537.36` }).Auth.inElderosClient(), false, marker);
  }
});

for (const [where, options] of [['an ordinary browser', { userAgent: `${CHROME} Safari/537.36` }], ['a browser that says nothing', { userAgent: '' }], ['a frame in the client', { framed: true }]]) {
  test(`in ${where} the code is removed and nothing else happens`, async () => {
    const { calls, cookie, Auth, hashTo } = load({ hash: '#handoff=' + CODE, ...options });
    await settle();
    hashTo('#handoff=' + CODE);
    await settle();
    assert.deepEqual(calls.replaced, ['http://localhost/?tab=x', 'http://localhost/?tab=x']);
    assert.equal(calls.fetches.length, 0);
    assert.equal(calls.reloads, 0);
    assert.equal(cookie(), '');
    assert.equal(globalThis.document.documentElement.style.visibility, undefined, 'the page was hidden');
    assert.equal(Auth.signInSettled(), null);
  });
}

test('a second link while the first is being swapped is removed and ignored', async () => {
  const { calls, hashTo } = load();
  hashTo('#handoff=' + CODE);
  hashTo('#handoff=' + 'B'.repeat(43));
  await settle();
  assert.equal(calls.replaced.length, 2);
  assert.deepEqual(calls.fetches.map((f) => f.body), [{ code: CODE }]);
  assert.equal(calls.reloads, 1);
});

test('lockdown-check.js cannot show its page while the code is being swapped, whichever script runs first', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  const page = load();
  // lockdown-check.js with timers that can be cancelled, as in a browser
  const run = () => {
    globalThis.window.location.hostname = 'store.elderos.io';
    new Function('location', 'document', 'window', readFileSync(new URL('../../shared/lockdown-check.js', import.meta.url), 'utf8'))(
      globalThis.window.location, globalThis.document, globalThis.window);
  };
  globalThis.fetch = () => new Promise(() => {}); // the Hub does not answer
  run();
  t.mock.timers.tick(1000); // the rest of the page is parsed
  page.hashTo('#handoff=' + CODE);
  t.mock.timers.tick(3500); // past lockdown-check.js's own 4 seconds
  assert.equal(globalThis.document.documentElement.style.visibility, 'hidden');
});

test('News cannot be framed, and its policy says nothing else', () => {
  const htaccess = readFileSync(new URL('../../News/.htaccess', import.meta.url), 'utf8');
  assert.match(htaccess, /Header always set X-Frame-Options "DENY"/);
  assert.equal(/Header always set Content-Security-Policy "([^"]*)"/.exec(htaccess)?.[1], "frame-ancestors 'none';");
});

for (const pathname of ['//evil.com/x', '//']) {
  test(`a page opened at ${pathname} with a fragment stays on the site and Auth exists`, async () => {
    const { calls, location, Auth } = load({ pathname, hash: '#handoff=x', userAgent: CHROME });
    await settle();
    assert.equal(typeof Auth.isLoggedIn, 'function');
    assert.equal(location.hash, '');
    assert.deepEqual(calls.replaced, [`http://localhost${pathname}?tab=x`]);
    assert.equal(calls.fetches.length, 0);
  });
}
