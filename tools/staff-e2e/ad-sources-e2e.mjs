// End-to-end run of the staff panel's Advert links page in headless Chrome, with a fake Hub (no Hub, no database).
// usage: node tools/staff-e2e/ad-sources-e2e.mjs [chrome.exe]      SHOT=<folder> also saves pictures there
// Serves Staff/ and shared/ on port 8737 and starts its own Chrome. Prints PASS or FAIL per check; exits 1 on a failure.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const chromePath = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8737;
const DEBUG_PORT = 9357;
const SITE = `http://localhost:${PORT}`; // "localhost": the panel then talks to http://localhost:8084, which is faked below
const root = fileURLToPath(new URL('../../', import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const js = JSON.stringify;

// ---- the site ----
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
const server = http.createServer(async (req, res) => {
  let path = decodeURIComponent(req.url.split('?')[0]);
  if (path === '/') path = '/index.html';
  const file = normalize(join(root, path.startsWith('/shared/') ? '' : 'Staff', path));
  if (!file.startsWith(normalize(root))) { res.writeHead(403); res.end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});

// ---- the fake Hub ----
const source = (slug, name, costCents, clicks, registered, played, weekOld, stayed, spentCents, archived = false) =>
  ({ slug, name, costCents, clicks, registered, played, weekOld, stayed, spentCents, archived, createdBy: 'Tester', createdAt: 0, lastClick: '2026-12-30' });
const hub = {
  available: true, changes: [],
  sources: [
    source('rsps-list', 'RSPS List, January', 15000, 4210, 312, 188, 240, 71, 48500),
    source('rune-server', 'Rune-Server thread', 0, 1130, 96, 70, 80, 34, 12000),
    source('youtube-ad', 'YouTube advert', 20000, 2890, 41, 12, 41, 3, 0),
    source('new', 'Discord post', 0, 5, 0, 0, 0, 0, 0),
    source('old', 'Old banner', 1000, 90, 4, 1, 4, 0, 0, true),
  ],
};
const list = () => (hub.available
  ? { success: true, available: true, sources: hub.sources, other: hub.sources.length ? { registered: 205, played: 120, weekOld: 160, stayed: 58, spentCents: 31000 } : null }
  : { success: true, available: false });
function answer(method, path, body) {
  if (path === '/api/v1/staff/sources' && method === 'GET') return [200, list()];
  if (path === '/api/v1/staff/sources') {
    hub.changes.push(body);
    const old = hub.sources.find((s) => s.slug === body.slug);
    if (body.action === 'add') {
      if (old) return [409, { success: false, error: 'no_change', message: 'That link name is already used' }];
      hub.sources.push(source(body.slug, body.name, body.costCents, 0, 0, 0, 0, 0, 0));
    }
    if (body.action === 'edit') Object.assign(old, { name: body.name, costCents: body.costCents });
    if (body.action === 'archive' || body.action === 'restore') old.archived = body.action === 'archive';
    return [200, list()];
  }
  return [200, { success: true, valid: true, user: USER }];
}
const USER = { id: 1, username: 'Tester', role: 'CO_OWNER', permissions: ['MANAGE_AD_SOURCES', 'VIEW_PLAYER_LOGS'] };

// ---- Chrome ----
const profile = mkdtempSync(join(tmpdir(), 'ad-sources-e2e-'));
let chrome; let ws; let finishing = false;
async function finish(code) {
  if (finishing) return;
  finishing = true;
  try { ws?.close(); } catch { /* already closed */ }
  if (chrome && chrome.exitCode === null) { const gone = new Promise((r) => chrome.once('exit', r)); chrome.kill(); await Promise.race([gone, sleep(10000)]); }
  await new Promise((r) => server.close(r));
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows still holds a file */ }
  process.exit(code);
}
process.on('SIGINT', () => finish(130));

let nextId = 0;
const pending = new Map();
const problems = [];
const send = (method, params = {}) => new Promise((r) => { pending.set(++nextId, r); ws.send(JSON.stringify({ id: nextId, method, params })); });
async function evaluate(expression) {
  const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
async function waitFor(expression, what) {
  for (const end = Date.now() + 10000; Date.now() < end; await sleep(50)) {
    if (await evaluate(`(() => { try { return !!(${expression}); } catch { return false; } })()`)) return;
  }
  throw new Error(`timed out waiting for ${what}`);
}
async function visit(path, ready) {
  await send('Page.navigate', { url: SITE + path });
  await waitFor(`document.readyState === 'complete' && location.href.startsWith(${js(SITE)}) && (${ready})`, path);
}
async function press(key, code) {
  const params = { key, code: key, windowsVirtualKeyCode: code };
  await send('Input.dispatchKeyEvent', { type: 'keyDown', ...params });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
}
async function shot(name) {
  if (!process.env.SHOT) return;
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(process.env.SHOT, name + '.png'), Buffer.from(r.result.data, 'base64'));
}

let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message); }
}
const eq = (got, want, what) => { if (js(got) !== js(want)) throw new Error(`${what}: got ${js(got)}, wanted ${js(want)}`); };
const ok = (v, what) => { if (!v) throw new Error(what); };

try {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(PORT, 'localhost', resolve); });
  chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  let wsUrl;
  for (let i = 0; i < 75 && !wsUrl; i++) {
    try { wsUrl = (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* not up yet */ }
    if (!wsUrl) await sleep(200);
  }
  if (!wsUrl) throw new Error('Chrome did not start');
  ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', () => reject(new Error('no connection to Chrome'))); });
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
    if (m.method === 'Fetch.requestPaused') {
      const { request, requestId } = m.params;
      const cors = [{ name: 'access-control-allow-origin', value: '*' }, { name: 'access-control-allow-headers', value: '*' }, { name: 'access-control-allow-methods', value: '*' }];
      if (request.method === 'OPTIONS') { send('Fetch.fulfillRequest', { requestId, responseCode: 204, responseHeaders: cors }); return; }
      let body = {};
      try { body = JSON.parse(request.postData || '{}'); } catch { /* not JSON */ }
      const [status, data] = answer(request.method, new URL(request.url).pathname, body);
      send('Fetch.fulfillRequest', { requestId, responseCode: status, responseHeaders: [...cors, { name: 'content-type', value: 'application/json' }], body: Buffer.from(JSON.stringify(data)).toString('base64') });
    }
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: 'http://localhost:8084/*' }, { urlPattern: 'https://api.elderos.io/*' }] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 760, deviceScaleFactor: 1, mobile: false });

  const open = () => visit('/dashboard.html?' + Math.random() + '#ad-sources', `document.querySelector('#page-ad-sources .ads-table, #page-ad-sources .player-logs-empty')`);
  const cells = (row) => evaluate(`[...document.querySelectorAll('.ads-table tbody tr')[${row}].cells].slice(0, 9).map((c) => c.innerText.replace(/\\s+/g, ' ').trim())`);
  const click = (selector) => evaluate(`document.querySelector(${js(selector)}).click()`);
  const fill = (values) => evaluate(`(() => { const f = document.getElementById('adsForm'); for (const [k, v] of Object.entries(${js(values)})) f.elements[k].value = v; f.requestSubmit(); })()`);
  const toasted = (part) => waitFor(`document.body.innerText.includes(${js(part)})`, `the message "${part}"`);

  await visit('/index.html', "typeof Auth !== 'undefined'");
  await evaluate(`Auth.saveSession(${js({ token: 'x', user: USER })})`);

  await check('each link shows its clicks, its players and what they cost', async () => {
    await open();
    eq(await cells(0), ['RSPS List, January elderos.io/?ref=rsps-list', '4,210', '312 7%', '188 60%', '71 of 240', '$485.00', '$150.00', '$0.48', '$2.11'], 'a paid one');
    eq(await cells(1), ['Rune-Server thread elderos.io/?ref=rune-server', '1,130', '96 8%', '70 73%', '34 of 80', '$120.00', 'free', '-', '-'], 'a free one');
    eq((await cells(3)).slice(1), ['5', '0 0%', '0', 'too soon', '$0.00', 'free', '-', '-'], 'a new one');
    eq(await cells(4), ['No link Everyone else since your first link', '-', '205', '120 59%', '58 of 160', '$310.00', '-', '-', '-'], 'everyone else');
    eq(await evaluate(`document.querySelectorAll('.ads-table tbody tr').length`), 5, 'archived one hidden');
    eq(await evaluate(`(() => { const t = document.querySelector('.ads-table'); return t.scrollWidth - t.clientWidth; })()`), 0, 'cut off to the right');
    await shot('ad-sources');
  });

  await check('a name is shown as text, never run', async () => {
    hub.sources[3].name = '<img src=x onerror=window.pwned=1>';
    await open();
    ok((await cells(3))[0].startsWith('<img src=x'), 'name');
    eq(await evaluate(`document.querySelectorAll('.ads-table img').length + (window.pwned ? 100 : 0)`), 0, 'no element made');
  });

  await check('a new link is made, and a used name keeps what was typed', async () => {
    await click('#adsNew');
    await shot('ad-sources-new');
    await fill({ name: 'Top 100', slug: 'RSPS-List', cost: '12.34' });
    await toasted('That link name is already used');
    eq(await evaluate(`document.getElementById('adsName').value`), 'Top 100', 'typed name stays');
    await fill({ slug: 'Top_100' });
    await waitFor(`!document.getElementById('adsForm')`, 'the form to close');
    eq(hub.changes.at(-1), { action: 'add', slug: 'top_100', name: 'Top 100', costCents: 1234 }, 'sent');
    ok((await evaluate(`document.querySelector('.ads-table').innerText`)).includes('elderos.io/?ref=top_100'), 'listed');
  });

  await check('editing keeps the link name', async () => {
    await click('[data-act=edit]');
    eq(await evaluate(`document.getElementById('adsSlug').disabled`), true, 'link name locked');
    eq(await evaluate(`document.getElementById('adsCost').value`), '150.00', 'cost filled in');
    await fill({ cost: '200' });
    await waitFor(`!document.getElementById('adsForm')`, 'the form to close');
    eq(hub.changes.at(-1), { action: 'edit', slug: 'rsps-list', name: 'RSPS List, January', costCents: 20000 }, 'sent');
  });

  await check('archive hides a link, and it can be restored', async () => {
    await click('[data-act=archive]');
    await waitFor(`document.getElementById('adsArchived').textContent === 'Show archived (2)'`, 'the archived count');
    await click('#adsArchived');
    await click('[data-act=restore]');
    await waitFor(`document.getElementById('adsArchived').textContent === 'Hide archived (1)'`, 'the restored link');
  });

  await check('an empty list, a missing patch and a missing right each say so', async () => {
    hub.sources = [];
    await open();
    ok((await evaluate(`document.getElementById('page-ad-sources').innerText`)).includes('No links yet'), 'empty');
    hub.available = false;
    await open();
    ok((await evaluate(`document.getElementById('page-ad-sources').innerText`)).includes('patch 047 is missing'), 'no patch');
    USER.permissions = ['VIEW_PLAYER_LOGS'];
    await open();
    ok((await evaluate(`document.getElementById('page-ad-sources').innerText`)).includes('Only Co-owners'), 'no right');
    eq(await evaluate(`getComputedStyle(document.querySelector('[data-page=ad-sources]')).display`), 'none', 'menu entry hidden');
  });

  await check('no script errors on any page', async () => { eq(problems, [], 'problems'); });
} catch (e) {
  console.error('The run broke:', e.message);
  failed++;
}
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
await finish(failed ? 1 : 0);
