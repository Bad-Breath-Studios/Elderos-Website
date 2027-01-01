// usage: node --test hosting/worker.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import worker, { SITES, csp } from './worker.js';

const root = new URL('../', import.meta.url);
const ASSETS = {
  async fetch(request) {
    const file = new URL(new URL(request.url).pathname.slice(1), root);
    if (!/\.[a-z0-9]+$/.test(file.pathname) || !existsSync(file)) return new Response('no', { status: 404 });
    if (request.headers.get('If-None-Match') === '"same"') return new Response(null, { status: 304 });
    return new Response(request.method === 'HEAD' ? null : readFileSync(file), { headers: { ETag: '"same"' } });
  },
};
const get = (url, init, env = {}) => worker.fetch(new Request(url, init), { ASSETS, ...env });
const same = async (response, file) => assert.equal(await response.text(), readFileSync(new URL(file, root), 'utf8'));

test('every site serves its own page and the shared files', async () => {
  for (const [name, { hosts }] of Object.entries(SITES)) for (const host of hosts) {
    const page = await get(`https://${host}/`);
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('Cache-Control'), 'no-cache');
    await same(page, `${name}/index.html`);
    await same(await get(`https://${host}/shared/navbar.js?v=38`), 'shared/navbar.js');
  }
});

test('the security headers match each .htaccess', async () => {
  const rules = (text) => new Map(text.split(';').map((r) => r.trim()).filter(Boolean).map((r) => {
    const [key, ...values] = r.split(/\s+/);
    return [key, values.sort().join(' ')];
  }));
  for (const name of Object.keys(SITES)) {
    const htaccess = readFileSync(new URL(`${name}/.htaccess`, root), 'utf8');
    const page = await get(`https://${SITES[name].hosts[0]}/`);
    for (const [, key, value] of htaccess.matchAll(/Header always set (\S+) "([^"]*)"/g)) {
      if (key !== 'Content-Security-Policy') assert.equal(page.headers.get(key), value, `${name} ${key}`);
      // News had almost no policy. Vote's blocked the Discord avatar in the top menu.
      else if (name !== 'News') assert.deepEqual([...rules(csp(name))].sort(), [...rules(name === 'Vote' ? value.replace('data:', 'data: https://cdn.discordapp.com') : value)].sort(), name);
    }
  }
});

test('short addresses and redirects', async () => {
  await same(await get('https://account.elderos.io/register?ref=Bob'), 'Account/register.html');
  await same(await get('https://account.elderos.io/forgot-password/'), 'Account/forgot-password.html');
  await same(await get('https://store.elderos.io/checkout/success?session_id=1'), 'Store/checkout-success.html');
  await same(await get('https://store.elderos.io/checkout/cancel/'), 'Store/checkout-cancel.html');
  await same(await get('https://adventurers.elderos.io/Some%20Name'), 'Adventurers/index.html');
  assert.equal((await get('https://adventurers.elderos.io/Bob')).status, 200);
  const ref = await get('https://elderos.io/ref=toplist');
  assert.deepEqual([ref.status, ref.headers.get('Location')], [302, '/?ref=toplist']);
  const security = await get('https://account.elderos.io/security');
  assert.deepEqual([security.status, security.headers.get('Location')], [301, '/#security']);
  const http = await get('http://play.elderos.io/a?b=1');
  assert.deepEqual([http.status, http.headers.get('Location')], [301, 'https://play.elderos.io/a?b=1']);
});

test('unknown addresses', async () => {
  for (const name of Object.keys(SITES)) {
    const response = await get(`https://${SITES[name].hosts[0]}/nope.txt`, { headers: { 'If-None-Match': '"same"' } });
    assert.equal(response.status, name === 'Adventurers' ? 200 : 404, name);
    if (SITES[name].missing !== 'none') await same(response, `${name}/index.html`);
  }
  for (const path of ['.htaccess', '%2e%2e/CLAUDE.md', '..%2fStaff/index.html', 'Staff/index.html']) {
    assert.equal((await get(`https://elderos.io/${path}`)).status, 404, path);
  }
});

test('unchanged files answer 304, HEAD has no body, other methods are refused', async () => {
  assert.equal((await get('https://elderos.io/css/home.css', { headers: { 'If-None-Match': '"same"' } })).status, 304);
  assert.equal(await (await get('https://elderos.io/', { method: 'HEAD' })).text(), '');
  assert.equal((await get('https://elderos.io/', { method: 'POST' })).status, 405);
});

test('the test copy shows nothing without its link', async () => {
  const at = 'https://elderos-sites-test.example.workers.dev';
  const env = { PREVIEW_TOKEN: 'secret' };
  for (const path of ['/', '/index.html', '/shared/navbar.js', '/__preview/wrong/', '/__preview/wrong/Staff/', '/__preview/secret/Nope/']) {
    assert.equal((await get(at + path, {}, env)).status, 404, path);
  }
  assert.equal((await get(`${at}/__preview/undefined/`)).status, 404);
  assert.equal((await get(`${at}/`, { headers: { Cookie: 'elderos_preview=wrong.Staff' } }, env)).status, 404);
  assert.match(await (await get(`${at}/__preview/secret/`, {}, env)).text(), /Adventurers/);
  const open = await get(`${at}/__preview/secret/Account/register?ref=Bob`, {}, env);
  assert.equal(open.headers.get('Location'), '/register?ref=Bob');
  assert.equal((await get(`${at}/__preview/secret/Home//evil.com`, {}, env)).headers.get('Location'), '/evil.com');
  const Cookie = open.headers.get('Set-Cookie').split(';')[0];
  const page = await get(`${at}/register`, { headers: { Cookie } }, env);
  assert.match(page.headers.get('X-Robots-Tag'), /noindex/);
  await same(page, 'Account/register.html');
});
