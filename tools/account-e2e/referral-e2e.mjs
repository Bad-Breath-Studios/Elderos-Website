// End-to-end run of "Refer a friend" on the Account site in headless Chrome, with a fake Hub (no Hub, no database).
// usage: node tools/account-e2e/referral-e2e.mjs [chrome.exe]      SHOT=<folder> also saves pictures there
// Serves Account/ and shared/ on port 8736 and starts its own Chrome. Prints PASS or FAIL per check; exits 1 on a failure.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const chromePath = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8736;
const DEBUG_PORT = 9356;
const SITE = `http://localhost:${PORT}`; // "localhost": auth.js then talks to http://localhost:8084, which is faked below
const root = fileURLToPath(new URL('../../', import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const js = JSON.stringify;

// ---- the site ----
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.ico': 'image/x-icon' };
const server = http.createServer(async (req, res) => {
  let path = decodeURIComponent(req.url.split('?')[0]);
  if (path === '/') path = '/index.html';
  if (!extname(path)) path += '.html'; // the clean addresses .htaccess gives
  const file = normalize(join(root, path.startsWith('/shared/') ? '' : 'Account', path));
  if (!file.startsWith(normalize(root))) { res.writeHead(403); res.end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});

// ---- the fake Hub ----
const RULES = {
  milestones: [
    { id: 'votes10', kind: 'votes', target: 10, boostCents: 500 },
    { id: 'votes25', kind: 'votes', target: 25, boostCents: 1000 },
    { id: 'hours10', kind: 'minutes', target: 600, boostCents: 500 },
    { id: 'votes100', kind: 'votes', target: 100, boostCents: 1500 },
    { id: 'votes250', kind: 'votes', target: 250, boostCents: 2500 },
  ],
  minMinutesPlayed: 300, nameWindowDays: 7, capRank: 'Diamond',
};
const DAY = 86400000;
const FRIENDS = [
  { name: 'Brannoc', joinedAt: Date.now() - 16 * DAY, status: 'active', votes: 41, minutesPlayed: 1570, paid: ['votes10', 'votes25', 'hours10'], earnedCents: 2000, waitingCents: 0 },
  { name: 'Wyrmtide', joinedAt: Date.now() - 8 * DAY, status: 'active', votes: 14, minutesPlayed: 740, paid: ['votes10', 'hours10'], earnedCents: 1000, waitingCents: 0 },
  { name: 'Halvard', joinedAt: Date.now() - DAY, status: 'active', votes: 12, minutesPlayed: 130, paid: [], earnedCents: 0, waitingCents: 500 },
  { name: 'Twin acc', joinedAt: Date.now() - DAY, status: 'review', votes: 30, minutesPlayed: 900, paid: [], earnedCents: 0, waitingCents: 0 },
  { name: '<img src=x onerror=window.pwned=1>', joinedAt: Date.now() - DAY, status: 'cancelled', votes: 0, minutesPlayed: 0, paid: [], earnedCents: 0, waitingCents: 0 },
];
const hub = { mode: 'referrer', down: false, registered: null, named: null };
function summary() {
  if (hub.mode === 'referrer') {
    return { success: true, code: 'Corrovox', rules: RULES, friendsJoined: 5, boostCents: 3000,
      rank: { id: 'sapphire', name: 'Sapphire', nextId: 'emerald', nextName: 'Emerald', toGoCents: 1500, percent: 70 },
      friends: FRIENDS, canNameReferrer: false };
  }
  const by = hub.named || (hub.registered && hub.registered.ref);
  return { success: true, code: 'New Guy', rules: RULES, friendsJoined: 0, boostCents: 0, rank: {}, friends: [],
    ...(by ? { referredBy: { name: by, joinedAt: Date.now(), status: 'active', votes: 0, minutesPlayed: 0, paid: [], earnedCents: 0, waitingCents: 0 } } : {}),
    canNameReferrer: !by };
}
const jwt = (name) => `${btoa('{}')}.${btoa(JSON.stringify({ sub: '7', username: name, exp: Math.floor(Date.now() / 1000) + 3600 }))}.x`;
const account = (name) => ({ id: 7, username: name, email: 'someone@example.com', eldercoins_balance: 0, spent: 0, donatorRank: 'none', createdAt: Date.now(), twoFactorEnabled: false });
function answer(method, path, body) {
  if (path === '/api/v1/public/site-status') return [200, { success: true, locked: false, lockedPages: [], registrationOpen: true }];
  if (path === '/api/auth/me') return [200, { success: true, account: account(hub.mode === 'referrer' ? 'Corrovox' : 'New Guy') }];
  if (path === '/api/auth/register') {
    hub.registered = body; hub.mode = 'new';
    return [201, { success: true, token: jwt(body.username), account: account(body.username), referred: !!body.ref }];
  }
  if (path === '/api/auth/referrals' && method === 'GET') return hub.down ? [500, { success: false, error: 'internal_error', message: 'x' }] : [200, summary()];
  if (path === '/api/auth/referrals/name') {
    if (body.name === 'Nobody') return [400, { success: false, error: 'referral_not_found', message: 'No player has that name.' }];
    hub.named = body.name;
    return [200, summary()];
  }
  return [404, { success: false, error: 'not_found', message: 'not faked: ' + path }];
}

// ---- Chrome ----
const profile = mkdtempSync(join(tmpdir(), 'referral-e2e-'));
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
  const box = await evaluate(`(() => { const r = (document.querySelector('.rf-modal:not([hidden]) .rf-card') || document.getElementById('referrals') || document.body).getBoundingClientRect(); return { x: Math.max(0, r.x - 24), y: Math.max(0, r.y + scrollY - 24), width: Math.min(innerWidth, r.width + 48), height: r.height + 48 }; })()`);
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...box, scale: 1 } });
  writeFileSync(join(process.env.SHOT, name + '.png'), Buffer.from(r.result.data, 'base64'));
}
const text = (sel) => evaluate(`(document.querySelector(${js(sel)}) || {}).textContent`);
const hidden = (id) => evaluate(`!!document.getElementById(${js(id)}).closest('[hidden]')`);
const PANEL = `!document.getElementById('referrals').hidden`;
const loginAs = async (name) => {
  await visit('/register', "typeof Auth !== 'undefined'");
  await evaluate(`Auth.storeLogin(${js(jwt(name))}, ${js(account(name))}); sessionStorage.clear()`);
};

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
  await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });

  await check('the panel shows the link, the numbers and the ladder', async () => {
    await loginAs('Corrovox');
    await visit('/', PANEL);
    eq(await text('#rf-link-text'), 'account.elderos.io/register?ref=Corrovox', 'link');
    eq(await evaluate(`document.getElementById('rf-copy').dataset.link`), 'https://account.elderos.io/register?ref=Corrovox', 'copied link');
    eq(await text('#rf-joined'), '5', 'friends joined');
    eq(await text('#rf-boost'), '$30', 'boost');
    eq(await evaluate(`[...document.querySelectorAll('#rf-ladder .rf-step')].map(s => s.querySelector('span').textContent + ' ' + s.querySelector('b').textContent)`),
      ['10 votes $5', '25 votes $10', '10 hours played $5', '100 votes $15', '250 votes $25'], 'ladder');
    eq(await evaluate(`document.querySelectorAll('#rf-ladder .rf-step svg').length`), 5, 'ladder icons');
    ok((await text('#rf-rank')).includes('Sapphire') && (await text('#rf-rank')).includes('$15 to Emerald'), 'rank progress');
    eq(await evaluate(`document.querySelector('.rf-bar i').style.width`), '70%', 'rank bar');
    ok((await text('#rf-fine')).includes('up to Diamond') && (await text('#rf-fine')).includes('first week'), 'small print');
    ok(await hidden('rf-name-form') && await hidden('rf-invited') && await hidden('rf-welcome'), 'no name box, no window');
    await shot('referral-panel');
  });

  await check('each friend row says where that friend stands', async () => {
    eq(await evaluate(`[...document.querySelectorAll('.rf-friend')].map(r => r.className.replace('rf-friend rf-friend--', ''))`),
      ['active', 'active', 'waiting', 'review', 'cancelled'], 'row kinds');
    eq(await evaluate(`[...document.querySelectorAll('.rf-friend')[0].querySelectorAll('.rf-dot')].map(d => d.className.replace('rf-dot rf-dot--', '') + ':' + d.textContent)`),
      ['done:10 votes', 'done:25 votes', 'done:10 hours', 'next:100 votes \u00b7 59 to go', 'todo:250 votes'], 'pills');
    eq(await evaluate(`[...document.querySelectorAll('.rf-earn')].map(e => e.textContent)`), ['$20earned', '$10earned', '$5waiting', '$0earned', '\u2014'], 'earned');
    ok((await text('.rf-friend--waiting .rf-wait')).startsWith('Rewards start once Halvard has played 5 hours'), 'waiting text');
    ok((await text('.rf-friend--review .rf-wait')).includes('checked by staff'), 'review text');
  });

  await check('a name from the Hub is shown as text, never run', async () => {
    eq(await text('.rf-friend--cancelled .rf-who b'), '<img src=x onerror=window.pwned=1>', 'name');
    eq(await evaluate(`document.querySelectorAll('#rf-friends img').length + (window.pwned ? 100 : 0)`), 0, 'no element made');
  });

  await check('Copy link puts the link on the clipboard, or selects it', async () => {
    await evaluate(`document.getElementById('rf-copy').click()`);
    await waitFor(`document.getElementById('rf-copy').textContent !== 'Copy link'`, 'the button to answer');
    const label = await text('#rf-copy');
    ok(label === 'Copied' || (label === 'Press Ctrl+C' && await evaluate(`String(getSelection())`) === 'account.elderos.io/register?ref=Corrovox'), 'button says ' + label);
  });

  await check('a phone gets the panel without sideways scrolling', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: true });
    await visit('/', PANEL);
    eq(await evaluate(`document.documentElement.scrollWidth > innerWidth`), false, 'overflow');
    await shot('referral-panel-phone');
    await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
  });

  await check('a Hub without referrals leaves the panel out and the page working', async () => {
    hub.down = true;
    await visit('/', `document.getElementById('acc-username').textContent === 'Corrovox'`);
    await sleep(400);
    eq(await evaluate(`document.getElementById('referrals').hidden`), true, 'panel hidden');
    hub.down = false;
  });

  await check("a friend's link shows who invited you and goes with the registration", async () => {
    await visit('/', PANEL);
    await evaluate(`Auth.logout ? void 0 : void 0; document.cookie = 'elderos_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'; localStorage.clear()`);
    await visit('/register?ref=%3Cb%3Ebad', `document.getElementById('register-form')`);
    eq(await hidden('register-ref'), true, 'a bad name shows nothing');
    await visit('/register?ref=Corrovox', `!document.getElementById('register-ref').hidden`);
    eq(await text('#register-ref'), 'Invited by Corrovox. You both earn rewards as you vote and play.', 'note');
    await evaluate(`document.cookie = 'elderos_src=rsps-list; path=/'`); // came through an advert link before
    await evaluate(`(() => { const f = document.getElementById('register-form'); f.username.value = 'New Guy'; f.email.value = 'someone@example.com'; f.password.value = 'hunter22'; f.confirm.value = 'hunter22'; f.requestSubmit(); })()`);
    await waitFor(`location.pathname === '/' && !document.getElementById('rf-welcome').hidden`, 'the welcome window');
    eq(hub.registered.ref, 'Corrovox', 'ref sent');
    eq(hub.registered.source, 'rsps-list', 'advert source sent');
    eq(await evaluate(`document.cookie.includes('elderos_src')`), false, 'advert source used up');
  });

  await check('the welcome window opens once, with the rewards and who invited you', async () => {
    eq(await text('#rf-welcome-title'), 'Welcome, New Guy!', 'title');
    eq(await evaluate(`document.querySelectorAll('#rf-welcome-ladder .rf-step').length`), 5, 'rewards');
    ok((await text('#rf-welcome-invited')).startsWith('You were invited by Corrovox'), 'invited by');
    eq(await hidden('rf-welcome-form'), true, 'no name box when already invited');
    eq(await evaluate(`document.activeElement.id`), 'rf-welcome-go', 'focus');
    eq(await evaluate(`(() => { const c = document.querySelector('.rf-card').getBoundingClientRect(); return c.top >= 0 && c.right <= innerWidth; })()`), true, 'fits');
    await shot('referral-welcome');
    await press('Escape', 27);
    eq(await evaluate(`document.getElementById('rf-welcome').hidden`), true, 'Escape closes');
    await visit('/', PANEL);
    eq(await evaluate(`document.getElementById('rf-welcome').hidden`), true, 'not shown again');
    eq(await text('#rf-link-text'), 'account.elderos.io/register?ref=New%20Guy', 'own link, space encoded');
    ok((await text('#rf-friends')).startsWith('No friends yet'), 'empty list');
    eq(await hidden('rf-rank-box'), true, 'no rank box without ranks');
  });

  await check('without a link the window asks who invited you, and takes a name once', async () => {
    hub.registered = null; hub.named = null;
    await evaluate(`sessionStorage.setItem('elderos_welcome', '1')`);
    await visit('/', `!document.getElementById('rf-welcome').hidden`);
    eq(await hidden('rf-welcome-form'), false, 'name box in the window');
    eq(await hidden('rf-name-form'), false, 'name box in the panel');
    await shot('referral-welcome-ask');
    const submit = (name) => evaluate(`(() => { const f = document.getElementById('rf-welcome-form'); f.elements.name.value = ${js(name)}; f.requestSubmit(); })()`);
    await submit('!!');
    await waitFor(`!document.querySelector('#rf-welcome-form .form-error').hidden`, 'an error');
    eq(await text('#rf-welcome-form .form-error'), "Enter your friend's username.", 'local check');
    await submit('Nobody');
    await waitFor(`document.querySelector('#rf-welcome-form .form-error').textContent === 'No player has that name.'`, "the Hub's error");
    await submit('Corrovox');
    await waitFor(`!document.getElementById('rf-welcome-invited').hidden`, 'the invited line');
    eq(hub.named, 'Corrovox', 'name sent');
    ok(await hidden('rf-welcome-form') && await hidden('rf-name-form'), 'both name boxes gone');
    ok((await text('#rf-invited')).startsWith('You were invited by Corrovox'), 'panel shows it too');
    await evaluate(`document.getElementById('rf-welcome-go').click()`);
    eq(await evaluate(`document.getElementById('rf-welcome').hidden`), true, 'the button closes the window');
    eq(await evaluate(`document.activeElement.id`), 'rf-copy', 'and leads to the link');
  });

  await check('no script errors on any page', async () => { eq(problems, [], 'problems'); });
} catch (e) {
  console.error('The run broke:', e.message);
  failed++;
}
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
await finish(failed ? 1 : 0);
