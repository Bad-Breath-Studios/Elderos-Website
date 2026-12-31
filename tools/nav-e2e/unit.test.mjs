// Unit tests of the shared page keys and page locks: shared/navbar.js, lockdown-check.js, footer.js and shared.css.
// usage: node --test tools/nav-e2e/unit.test.mjs     (no browser: the scripts run against a small stand-in page)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (name) => readFileSync(new URL(`../../shared/${name}`, import.meta.url), 'utf8');
const STAFF = { username: 'Mod', isStaff: true, staffRole: 'MODERATOR' };
const PLAYER = { username: 'Bob', isStaff: false };

/** A page at https://<host><path>. status: the Hub's site-status answer, ok: whether it is a good one (not a 500); user: who is logged in. */
function page(host, { path = '/', cookies = {}, status = {}, ok = true, user = null } = {}) {
  const jar = new Map(Object.entries(cookies));
  const classes = new Set();
  const redirects = [];
  const notes = [];
  const element = () => ({ innerHTML: '', insertAdjacentElement: (_, note) => notes.push(note) });
  const slots = { navbar: element(), footer: element() };
  const location = { hostname: host, pathname: path, protocol: 'https:', replace: (url) => redirects.push(url) };
  const document = {
    readyState: 'complete',
    documentElement: {
      style: {},
      classList: {
        [Symbol.iterator]: () => classes[Symbol.iterator](),
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
      },
    },
    get cookie() { return [...jar].map(([k, v]) => `${k}=${v}`).join('; '); },
    set cookie(text) { const [k, v] = text.split(';')[0].split('='); jar.set(k, v); },
    getElementById: (id) => slots[id] ?? null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    createElement: () => ({ set textContent(t) { this.innerHTML = String(t); } }),
  };
  const context = vm.createContext({
    document, location, setTimeout: () => 0, clearTimeout() {}, addEventListener() {}, innerWidth: 1600,
    fetch: async () => ({ ok, status: ok ? 200 : 500, json: async () => status }),
    Auth: { isLoggedIn: () => !!user, getUser: () => user, getUsername: () => user?.username ?? null },
  });
  context.window = context;
  const run = (name) => vm.runInContext(read(name), context);
  return {
    context, run, slots, classes, redirects, notes, jar,
    hidden: () => document.documentElement.style.visibility === 'hidden',
    settle: () => new Promise((resolve) => setTimeout(resolve, 5)),
  };
}

async function navbarAt(host, options) {
  const p = page(host, options);
  p.run('navbar.js');
  await p.settle();
  return p;
}

const wikiLinks = (html) => html.match(/<a [^>]*https:\/\/wiki\.elderos\.io[^>]*>/g) ?? [];

test('the wiki lights up its own two links, in the same tab', async () => {
  const links = wikiLinks((await navbarAt('wiki.elderos.io', { path: "/w/Warriors'_Guild/" })).slots.navbar.innerHTML);
  assert.equal(links.length, 2);
  for (const link of links) {
    assert.match(link, /class="nav-link active"/);
    assert.match(link, /data-page-link="wiki"/);
    assert.doesNotMatch(link, /target=/);
  }
});

test('only the site you are on is lit', async () => {
  for (const host of ['elderos.io', 'localhost']) {
    assert.doesNotMatch((await navbarAt(host)).slots.navbar.innerHTML, /nav-link active/, host);
  }
  const vote = (await navbarAt('vote.elderos.io')).slots.navbar.innerHTML;
  assert.equal(vote.match(/nav-link active/g).length, 2);
  for (const link of wikiLinks(vote)) assert.doesNotMatch(link, /active/);
});

test('the world map lights up its own two links and is never sent away by a page lock', async () => {
  const p = await navbarAt('map.elderos.io', { status: { lockdown: false, lockedPages: ['store', 'wiki'], registrationOpen: false } });
  const links = p.slots.navbar.innerHTML.match(/<a [^>]*https:\/\/map\.elderos\.io[^>]*>/g) ?? [];
  assert.equal(links.length, 2);
  for (const link of links) assert.match(link, /class="nav-link active"/);
  assert.deepEqual(p.redirects, []);
});

test('the whole-site lock keeps the world map open and still sends players away elsewhere', async () => {
  const status = { lockdown: true, adminBypass: true, lockedPages: ['store', 'wiki'], registrationOpen: false };
  for (const user of [null, PLAYER]) {
    assert.deepEqual((await navbarAt('map.elderos.io', { status, user })).redirects, []);
    assert.deepEqual((await navbarAt('news.elderos.io', { status, user })).redirects, ['https://elderos.io']);
  }
  for (const [host, hidden] of [['map.elderos.io', false], ['news.elderos.io', true]]) {
    const p = page(host, { cookies: { elderos_site_locked: '1' } });
    p.run('lockdown-check.js');
    assert.equal(p.hidden(), hidden, host);
  }
});

test('the footer link is tagged and opens in the same tab', () => {
  const p = page('elderos.io');
  p.run('footer.js');
  const links = wikiLinks(p.slots.footer.innerHTML);
  assert.match(p.slots.footer.innerHTML, /<a href="https:\/\/map\.elderos\.io">World Map<\/a>/);
  assert.equal(links.length, 1);
  assert.match(links[0], /data-page-link="wiki"/);
  assert.doesNotMatch(links[0], /target=/);
});

test('a locked wiki sends visitors and players away, and staff see a note', async () => {
  const status = { lockdown: false, lockedPages: ['store', 'wiki'], registrationOpen: true };
  for (const user of [null, PLAYER]) {
    const p = await navbarAt('wiki.elderos.io', { path: '/w/Items/', status, user });
    assert.deepEqual(p.redirects, ['https://elderos.io']);
    assert.ok(p.classes.has('pl-lock-wiki'));
    assert.equal(p.jar.get('elderos_locked_pages'), 'store.wiki');
  }
  const staff = await navbarAt('wiki.elderos.io', { path: '/w/Items/', status, user: STAFF });
  assert.deepEqual(staff.redirects, []);
  assert.equal(staff.notes.length, 1);
  assert.ok(!staff.classes.has('pl-lock-wiki'));
});

test('an open wiki, and a preview on localhost, stay where they are', async () => {
  const open = await navbarAt('wiki.elderos.io', { status: { lockedPages: ['store'] } });
  assert.deepEqual(open.redirects, []);
  assert.ok(!open.classes.has('pl-lock-wiki'));
  const preview = page('localhost', { path: '/w/Items/', status: { lockedPages: ['wiki'] } });
  preview.run('lockdown-check.js');
  assert.ok(!preview.hidden());
  preview.run('navbar.js');
  await preview.settle();
  assert.deepEqual(preview.redirects, []);
});

test('an answer that is no site status changes nothing: what was locked stays locked', async () => {
  const cookies = { elderos_locked_pages: 'store.wiki', elderos_reg_closed: '1', elderos_site_locked: '1' };
  const answers = [
    { ok: false, status: { error: 'Internal server error' } },
    { ok: false, status: { lockdown: false, lockedPages: [], registrationOpen: true } },
    { status: { lockdown: false, registrationOpen: true } },
    { status: { lockedPages: 'wiki' } },
    { status: null },
  ];
  for (const answer of answers) {
    for (const user of [null, STAFF]) {
      const p = await navbarAt('vote.elderos.io', { ...answer, cookies, user });
      assert.deepEqual(Object.fromEntries(p.jar), cookies, JSON.stringify(answer));
      assert.deepEqual(p.redirects, []);
      if (!user) assert.ok(p.classes.has('pl-lock-wiki') && p.classes.has('pl-reg-closed'));
    }
    const first = await navbarAt('vote.elderos.io', answer);
    assert.equal(first.jar.size, 0, 'nothing is remembered');
  }
});

test('the wiki is hidden before the check while it is, or may be, locked', () => {
  const hidden = (cookies, host = 'wiki.elderos.io') => {
    const p = page(host, { cookies });
    p.run('lockdown-check.js');
    return p.hidden();
  };
  assert.ok(hidden({}), 'no check has answered yet: the default list');
  assert.ok(hidden({ elderos_locked_pages: 'store.wiki' }));
  assert.ok(!hidden({ elderos_locked_pages: 'store' }));
  assert.ok(!hidden({ elderos_locked_pages: '-' }));
  assert.ok(!hidden({ elderos_locked_pages: 'wiki' }, 'vote.elderos.io'));
});

test('before a first check both scripts take the same pages as locked', async () => {
  const p = page('elderos.io', { status: new Promise(() => {}) });
  p.run('navbar.js');
  assert.deepEqual([...p.classes].sort(), ['pl-lock-store', 'pl-lock-wiki']);
  for (const key of ['store', 'wiki']) {
    const site = page(`${key}.elderos.io`);
    site.run('lockdown-check.js');
    assert.ok(site.hidden(), key);
  }
});

test('shared.css hides the links of every page that can be locked', () => {
  const css = read('shared.css');
  for (const key of ['store', 'vote', 'news', 'hiscores', 'adventurers', 'play', 'wiki']) {
    assert.ok(css.includes(`html.pl-lock-${key} [data-page-link="${key}"]`), key);
  }
});

/** Opens a page through an advert link. known: what the Hub says about the name. */
async function throughLink(host, search, { known = true, cookies = {} } = {}) {
  const p = page(host, { cookies });
  const sent = [];
  p.context.location.search = search;
  p.context.fetch = async (url, options) => {
    if (!url.endsWith('/public/source')) return { ok: true, json: async () => ({}) };
    sent.push(JSON.parse(options.body).source);
    return { ok: true, json: async () => ({ success: true, known }) };
  };
  p.run('navbar.js');
  await p.settle();
  return { sent, source: p.jar.get('elderos_src') || null };
}

test('an advert link is counted and remembered', async () => {
  assert.deepEqual(await throughLink('elderos.io', '?ref=Toplist_Name'), { sent: ['toplist_name'], source: 'toplist_name' });
  assert.deepEqual(await throughLink('play.elderos.io', '?a=1&ref=rsps-list&b=2'), { sent: ['rsps-list'], source: 'rsps-list' });
});

test('the first advert link keeps the credit', async () => {
  const cookies = { elderos_src: 'first' };
  assert.deepEqual(await throughLink('elderos.io', '?ref=second', { cookies }), { sent: ['second'], source: 'first' });
  assert.deepEqual(await throughLink('elderos.io', '?ref=nobody', { cookies, known: false }), { sent: ['nobody'], source: 'first' });
});

test('unknown names, bad names and friends\' links leave no trace', async () => {
  assert.deepEqual(await throughLink('elderos.io', '?ref=nobody', { known: false }), { sent: ['nobody'], source: null });
  for (const search of ['', '?ref=', '?ref=%3Cb%3E', '?xref=a', `?ref=${'x'.repeat(33)}`]) {
    assert.deepEqual(await throughLink('elderos.io', search), { sent: [], source: null }, search);
  }
  assert.deepEqual(await throughLink('account.elderos.io', '?ref=Corrovox'), { sent: [], source: null });
});
