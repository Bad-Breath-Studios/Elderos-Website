// Page tests for sign-in from the game: the Account site in headless Chrome against fake-hub.mjs.
// usage: node tools/handoff-e2e/e2e.mjs [chrome.exe]     (PYTHON=<python> when "py" / "python3" is not the one to use)
// Starts fake-hub.mjs (8084), account-e2e/serve.py (8712) and its own Chrome, and stops all three. It serves the Home
// site itself (8713), also as store.localhost: a page is locked by its site's name, and the Account site cannot be locked.
// Prints PASS or FAIL per check; exits 1 on a failure. Chrome can reach nothing but this machine.
// Chrome carries the Elderos client's user agent marker, except in the checks of an ordinary browser.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect as tcp } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const chromePath = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8712;
const HUB_PORT = 8084;
const DEBUG_PORT = 9355;
const HOME_PORT = 8713;
const HOME = `http://127.0.0.1:${HOME_PORT}`;
const LOCKED_HOME = `http://store.localhost:${HOME_PORT}`; // the store is staff-only until the first site status answers
const LOCKED_PAGE = '/pages/locked.html'; // made here from a Home page (lockedPage): on LOCKED_HOME it counts as the store
const STAFF_CODE = 'S'.repeat(43);
const BAD_CODE = 'T'.repeat(43);
const SITE = `http://127.0.0.1:${PORT}`;
const HUB = `http://127.0.0.1:${HUB_PORT}`;
const CODE = 'G'.repeat(43);
const LINK = `/#handoff=${CODE}`;
const here = fileURLToPath(new URL('.', import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const js = JSON.stringify;

const listening = (port, host) => new Promise((resolve) => {
  const socket = tcp({ host, port });
  const done = (value) => { socket.destroy(); resolve(value); };
  socket.setTimeout(1000, () => done(false));
  socket.once('connect', () => done(true));
  socket.once('error', () => done(false));
});
for (const port of [HUB_PORT, PORT, HOME_PORT, DEBUG_PORT]) {
  if ((await listening(port, '127.0.0.1')) || (await listening(port, '::1'))) {
    console.error(`port ${port} is already in use; not starting`);
    process.exit(2);
  }
}

const profile = mkdtempSync(join(tmpdir(), 'handoff-e2e-'));
const python = process.env.PYTHON || (process.platform === 'win32' ? 'py' : 'python3');
const hub = spawn(process.execPath, [join(here, 'fake-hub.mjs')], { stdio: ['ignore', 'pipe', 'inherit'] });
const server = spawn(python, ['-u', join(here, '../account-e2e/serve.py'), join(here, '../..'), String(PORT)],
  { stdio: ['ignore', 'pipe', 'inherit'] });
const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check',
  '--host-resolver-rules=MAP localhost 127.0.0.1, MAP store.localhost 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', 'about:blank'], { stdio: 'ignore' });
const within = (ms, what, promise) => {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} did not start`)), ms); })])
    .finally(() => clearTimeout(timer));
};
const started = Promise.all([['fake-hub.mjs', hub], ['serve.py', server]].map(([name, child]) =>
  within(15000, name, new Promise((r) => child.stdout.once('data', r)))));
started.catch(() => {}); // reported where it is awaited

// The Home site, as Apache serves it, plus the local Hub in connect-src.
const root = join(here, '../..');
const homeCsp = /Content-Security-Policy "([^"]+)"/.exec(readFileSync(join(root, 'Home/.htaccess'), 'utf8'))[1]
  .replace("connect-src 'self'", `connect-src 'self' http://localhost:${HUB_PORT}`);
const TYPES = { html: 'text/html; charset=utf-8', js: 'application/javascript', css: 'text/css', json: 'application/json', png: 'image/png' };
const NEWS_ORDER = '/pages/locked-news-order.html'; // the same page with News's script order
const AUTH_TAG = /[ \t]*<script src="\/shared\/auth\.js\?v=\d+"><\/script>\r?\n/;
// A Home page with lockdown-check.js in its head, as every site that can be locked has it
const lockedPage = () => readFileSync(join(root, 'Home/pages/about.html'), 'utf8')
  .replace('</head>', '    <script src="/shared/lockdown-check.js?v=8"></script>\n</head>');
const newsOrder = () => {
  const page = lockedPage();
  const tag = AUTH_TAG.exec(page)[0];
  return page.replace(tag, '').replace(/[ \t]*<script src="\/shared\/lockdown-check\.js/, (m) => tag + m);
};
const home = createServer((req, res) => {
  const path = req.url.split('?')[0];
  try {
    if (path === NEWS_ORDER || path === '/framer.html' || path === '/frameable.html') { // no CSP, so framing is possible
      res.writeHead(200, { 'Content-Type': TYPES.html });
      res.end(path === NEWS_ORDER ? newsOrder() : path === '/frameable.html' ? lockedPage()
        : '<!DOCTYPE html><iframe width="800" height="600"></iframe><script>document.querySelector("iframe").src = "/frameable.html#handoff=" + location.hash.slice(1);</script>');
      return;
    }
    if (path === LOCKED_PAGE) {
      res.writeHead(200, { 'Content-Type': TYPES.html, 'Content-Security-Policy': homeCsp, 'Cache-Control': 'no-store' });
      res.end(lockedPage());
      return;
    }
    if (path.includes('..')) throw new Error('outside the site');
    // //... stands for any address Apache answers with index.html (ErrorDocument 404, SPA rewrites)
    const file = path.startsWith('//') && !/\.\w+$/.test(path) ? '/index.html' : path;
    const body = readFileSync(join(root, file.startsWith('/shared/') ? '' : 'Home', file));
    res.writeHead(200, { 'Content-Type': TYPES[file.split('.').pop()] || 'application/octet-stream', 'Content-Security-Policy': homeCsp, 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(HOME_PORT, '127.0.0.1');

let ws;
async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((r) => child.once('exit', r));
  child.kill();
  await Promise.race([exited, sleep(10000)]);
}
let finishing = false;
async function finish(code) { // always the last step, whatever happened: all three must be gone, or the ports stay taken
  if (finishing) return;
  finishing = true;
  try { ws?.close(); } catch { /* already closed */ }
  home.close();
  home.closeAllConnections();
  await Promise.all([stop(chrome), stop(server), stop(hub)]);
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows still holds a file */ }
  process.exit(code);
}
process.on('SIGINT', () => finish(130));
process.on('unhandledRejection', (e) => { console.error(`unhandled: ${e?.message || e}`); finish(2); });
setTimeout(() => { console.error('the run took more than 4 minutes'); finish(2); }, 240000).unref();
for (const [name, child] of [['fake-hub.mjs', hub], ['serve.py', server], ['Chrome', chrome]]) {
  child.on('error', (e) => { console.error(`${name} did not start: ${e.message}`); finish(2); });
}
hub.on('exit', (code) => { if (code) { console.error(`fake-hub.mjs stopped (${code})`); finish(2); } });
server.on('exit', (code) => { if (code) { console.error(`serve.py stopped (${code})`); finish(2); } });

let nextId = 0;
const pending = new Map();
const consoleLines = []; // every console and log line, for the no-secrets check
const problems = []; // CSP violations, exceptions, console.error, requests that would have left this machine
const handoffRequests = []; // the page address at the moment each handoff request was sent
async function connect() {
  await started;
  let wsUrl;
  for (let i = 0; i < 75 && !wsUrl; i++) {
    try {
      wsUrl = (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    if (!wsUrl) await sleep(200);
  }
  if (!wsUrl) throw new Error('Chrome did not start');
  ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', () => reject(new Error('no connection to Chrome'))); });
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); return; }
    const p = m.params;
    if (m.method === 'Log.entryAdded') {
      consoleLines.push(`${p.entry.text} ${p.entry.url || ''}`);
      if (p.entry.level === 'error' && p.entry.source !== 'network') problems.push(p.entry.text);
    }
    if (m.method === 'Runtime.exceptionThrown') {
      const text = p.exceptionDetails.exception?.description || p.exceptionDetails.text;
      consoleLines.push(text);
      problems.push(text);
    }
    if (m.method === 'Runtime.consoleAPICalled') {
      const text = p.args.map((a) => a.value ?? a.description ?? js(a.preview)).join(' ');
      consoleLines.push(text);
      if (p.type === 'error') problems.push(text);
    }
    if (m.method === 'Network.requestWillBeSent' && p.request.method === 'POST' && p.request.url.endsWith('/api/auth/handoff')) {
      handoffRequests.push(p.documentURL);
    }
    if (m.method === 'Fetch.requestPaused') answerProduction(p).catch((e) => problems.push(`could not answer for production: ${e.message}`));
  });
  ws.addEventListener('close', () => { if (!finishing) { console.error('Chrome closed the connection'); finish(2); } });
}
const send = (method, params = {}) => new Promise((r) => { pending.set(++nextId, r); ws.send(JSON.stringify({ id: nextId, method, params })); });

// navbar.js asks the real Hub for the site status whatever the hostname: the fake one answers instead.
async function answerProduction({ requestId, request }) {
  const url = new URL(request.url);
  if (url.host === 'elderos.io') { // where a locked page sends a visitor: an empty stand-in
    await send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/html' }] });
    return;
  }
  if (url.pathname !== '/api/v1/public/site-status') {
    problems.push(`request to production: ${url.pathname}`);
    await send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
    return;
  }
  const body = await (await fetch(HUB + url.pathname)).text();
  await send('Fetch.fulfillRequest', {
    requestId,
    responseCode: 200,
    responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }],
    body: Buffer.from(body).toString('base64'),
  });
}

async function evaluate(expression) {
  const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
async function waitFor(expression, what, timeout = 10000) {
  for (const end = Date.now() + timeout; Date.now() < end; await sleep(50)) {
    // a reload in the middle of a question answers with a protocol error: ask again
    try {
      if (await evaluate(`(() => { try { return !!(${expression}); } catch { return false; } })()`)) return;
    } catch { /* between two documents */ }
  }
  throw new Error(`timed out waiting for ${what}`);
}

// ---- page helpers ----
const $ = (id) => `document.getElementById(${js(id)})`;
const shown = (id) => `(${$(id)} && !${$(id)}.closest('[hidden]'))`;
const click = (selector) => evaluate(`document.querySelector(${js(selector)}).click()`);
const navReady = `!!document.getElementById('shared-nav')`;

async function visit(path, ready, timeout, site = SITE) {
  await send('Page.navigate', { url: 'about:blank' });
  await send('Page.navigate', { url: site + path });
  await waitFor(`location.origin === ${js(site)} && document.readyState === 'complete' && document.documentElement.style.visibility !== 'hidden' && ${ready}`, path.replace(/handoff=.*/, 'handoff=<code>'), timeout);
}
async function logOutHere() { // a clean browser: no session, no cached account
  await send('Network.clearBrowserCookies');
  for (const origin of [SITE, HOME, LOCKED_HOME]) await send('Storage.clearDataForOrigin', { origin, storageTypes: 'local_storage' });
  await send('Page.navigate', { url: 'about:blank' });
}
const resetHub = (options) => fetch(`${HUB}/__reset`, { method: 'POST', body: js(options || {}) });
const setHub = (options) => fetch(`${HUB}/__set`, { method: 'POST', body: js(options) });
const hubLog = async () => (await (await fetch(`${HUB}/__log`)).json());
const sentTo = async (path) => (await hubLog()).filter((r) => r.path === path).map((r) => r.body);
const hasCookie = () => evaluate(`document.cookie.includes('elderos_token=')`);
const address = () => evaluate('({ hash: location.hash, href: location.href })');

const aliceToken = `x.${Buffer.from(js({ sub: 'Alice', username: 'Alice', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64')}.y`;
async function asAlice() {
  await logOutHere();
  await visit('/', `${shown('logged-out')} && ${navReady}`);
  await evaluate(`Auth.storeLogin(${js(aliceToken)}, ${js({ username: 'Alice', twoFactorEnabled: false, isStaff: false })})`);
}
const dashboardOf = (name) => `${shown('logged-in')} && ${$('acc-username')}.textContent === ${js(name)} && ${navReady}`;
async function fromTheGame() {
  await logOutHere();
  await resetHub();
  await visit(LINK, dashboardOf('GameBob'));
}
const BOX = `document.querySelector('.confirm-box')`;
async function startSetup() {
  await waitFor(shown('tfa-setup-btn'), 'the Set up button');
  await click('#tfa-setup-btn');
}
async function confirmWith(proof) {
  await waitFor(BOX, 'the confirm box');
  await evaluate(`document.getElementById('confirm-proof').value = ${js(proof)}; document.getElementById('confirm-ok').click()`);
}

let ordinaryAgent; // Chrome's own user agent
const asBrowser = (marker) => send('Network.setUserAgentOverride', { userAgent: marker ? `${ordinaryAgent} ${marker}` : ordinaryAgent });
const asClient = () => asBrowser('ElderosClient/1');

/** Reports every frame in which something of a locked page could be seen. */
async function watchLockedPage() {
  const { result } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `(function watch() {
    if (location.hostname === 'store.localhost' && document.body && getComputedStyle(document.documentElement).visibility === 'visible'
      && [...document.body.children].some((n) => n.tagName !== 'SCRIPT' && n.getBoundingClientRect().height > 0)) {
      console.log('locked page was seen');
    }
    requestAnimationFrame(watch);
  })();` });
  const from = consoleLines.length;
  return {
    frames: () => consoleLines.slice(from).filter((l) => l.startsWith('locked page was seen')).length,
    stop: () => send('Page.removeScriptToEvaluateOnNewDocument', { identifier: result.identifier }),
  };
}

let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}: ${e.message}`); }
}
function same(actual, expected, what = 'value') {
  if (js(actual) !== js(expected)) throw new Error(`${what} is ${js(actual)}, expected ${js(expected)}`);
}
function ok(value, what) { if (!value) throw new Error(what); }
function cleanAddress({ hash, href }) {
  same(hash, '', 'location.hash');
  ok(!href.includes('handoff'), `the address still has a handoff: ${href.replace(CODE, '<code>')}`);
}

async function run() {
  await connect();
  for (const domain of ['Log', 'Runtime', 'Page', 'Network']) await send(`${domain}.enable`);
  await send('Fetch.enable', { patterns: [{ urlPattern: 'https://api.elderos.io/*' }, { urlPattern: 'https://elderos.io/*' }] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  ordinaryAgent = await evaluate('navigator.userAgent');
  await asClient();

  await check('1. signs in from the link', async () => {
    await fromTheGame();
    cleanAddress(await address());
    same(await sentTo('/api/auth/handoff'), [{ code: CODE }], 'handoff requests');
    ok(/ ElderosClient\/1$/.test(await evaluate('navigator.userAgent')), 'the page does not carry the marker');
    ok((await hubLog()).find((r) => r.path === '/api/auth/handoff').userAgent.endsWith(' ElderosClient/1'), 'the request did not carry the marker');
    ok(handoffRequests.length === 1 && !handoffRequests[0].includes('handoff'), 'the code was still in the address when it was sent');
    ok(await hasCookie(), 'no elderos_token cookie');
    same(await evaluate(`document.querySelector('#nav-dropdown .nav-game-session')?.textContent`), 'Signed in from the game', 'account menu line');
    same(await evaluate(`document.querySelector('#nav-mobile-menu .nav-game-session')?.textContent`), 'Signed in from the game', 'mobile menu line');
  });

  await check('2. a used code does nothing', async () => {
    await logOutHere();
    await visit(LINK, `${shown('logged-out')} && ${navReady}`, 5000);
    same((await sentTo('/api/auth/handoff')).length, 2, 'handoff requests');
    ok(!(await hasCookie()), 'a cookie was set');
    cleanAddress(await address());
  });

  await check('3. never replaces a session', async () => {
    await asAlice();
    await resetHub();
    await visit(LINK, dashboardOf('Alice'));
    await sleep(500);
    same((await sentTo('/api/auth/handoff')).length, 0, 'handoff requests');
    same(await evaluate('Auth.getUsername()'), 'Alice', 'who is logged in');
    cleanAddress(await address());
  });

  await check('4. a malformed code is removed and not sent', async () => {
    await logOutHere();
    await resetHub();
    await visit('/#handoff=short', `${shown('logged-out')} && ${navReady}`);
    await sleep(500);
    cleanAddress(await address());
    same((await sentTo('/api/auth/handoff')).length, 0, 'handoff requests');
  });

  await check('5. #security still works', async () => {
    await asAlice();
    await resetHub();
    await visit('/#security', dashboardOf('Alice'));
    await waitFor(`Math.abs(${$('security')}.getBoundingClientRect().top) < 200`, 'the Security section to be scrolled to');
    same((await address()).hash, '#security', 'location.hash');
    same((await sentTo('/api/auth/handoff')).length, 0, 'handoff requests');
  });

  await check('6. confirm box: cancel', async () => {
    await fromTheGame();
    await startSetup();
    await waitFor(BOX, 'the confirm box');
    await click('#confirm-cancel');
    await waitFor(`!${BOX} && ${shown('tfa-off-error')}`, 'the box to close');
    same(await evaluate(`${$('tfa-off-error')}.textContent`), 'Cancelled.', 'error line');
    same(await evaluate(`${$('tfa-setup-btn')}.disabled`), false, 'button disabled');
    ok(await hasCookie(), 'logged out');
  });

  await check('7. confirm box: wrong then right', async () => {
    await startSetup();
    await confirmWith('wrong');
    await waitFor(`${BOX} && ${shown('confirm-error')}`, 'the box to come back');
    same(await evaluate(`${$('confirm-error')}.textContent`), 'That password or code is not right.', 'box error');
    ok(await hasCookie(), 'logged out by reauth_failed');
    await confirmWith('right-password');
    await waitFor(`!${BOX} && ${shown('tfa-setup')}`, 'the setup view');
    same(await evaluate(`${$('tfa-secret')}.textContent.replace(/\\s+/g, '')`), 'JBSWY3DPEHPK3PXP', 'secret');
    same((await sentTo('/api/auth/2fa/setup')).map((b) => b?.reauth ?? null), [null, null, 'wrong', 'right-password'], 'reauth sent to setup (check 6 first)');
  });

  await check('8. remembered for the second step', async () => {
    await evaluate(`${$('tfa-code')}.value = '123456'; ${$('tfa-verify-form')}.requestSubmit()`);
    await waitFor(`${shown('tfa-backup')} && document.querySelectorAll('#backup-list li').length === 1`, 'backup codes');
    ok(!(await evaluate(`!!${BOX}`)), 'the box was shown again');
    const sends = await sentTo('/api/auth/2fa/verify-setup');
    same(sends[sends.length - 1], { code: '123456', reauth: 'right-password' }, 'verify-setup body');
  });

  await check('9. locked', async () => {
    await fromTheGame();
    await startSetup();
    for (let i = 1; i <= 6; i++) {
      await confirmWith(`wrong-${i}`);
      // the old box leaves the page at once; a new one means this answer has arrived
      if (i < 6) await waitFor(`${BOX} && ${shown('confirm-error')} && !${$('confirm-proof')}.value`, `the box after wrong answer ${i}`);
    }
    await waitFor(`!${BOX} && ${shown('tfa-off-error')}`, 'the box to close');
    same(await evaluate(`${$('tfa-off-error')}.textContent`), 'Too many wrong attempts. Try again later.', 'error line');
    ok(await hasCookie(), 'logged out');
  });

  await check('10. a normal session is never asked', async () => {
    await asAlice();
    await resetHub();
    await visit('/', dashboardOf('Alice'));
    await startSetup();
    await waitFor(shown('tfa-setup'), 'the setup view');
    ok(!(await evaluate(`!!${BOX}`)), 'the box was shown');
    same(await sentTo('/api/auth/2fa/setup'), [null], 'setup bodies');
  });

  // the client reuses its window: a link to the page already shown changes only the fragment, nothing reloads
  await check('11. signs in when the link opens on the page already shown', async () => {
    await logOutHere();
    await resetHub();
    await visit('/', `${shown('logged-out')} && ${navReady}`);
    await send('Page.navigate', { url: SITE + LINK });
    await waitFor(dashboardOf('GameBob'), 'the dashboard', 5000);
    cleanAddress(await address());
    same(await sentTo('/api/auth/handoff'), [{ code: CODE }], 'handoff requests');
  });

  // ---- a page only staff may see (navbar.js waits for the swap before it sends anyone away) ----
  await check('12. a staff link to a locked page signs in, and the page stays and shows', async () => {
    await logOutHere();
    await resetHub({ lockedPages: ['store'], handoffDelay: 1500 });
    await visit(`${LOCKED_PAGE}#handoff=${STAFF_CODE}`, `${navReady} && document.getElementById('nav-staff-only-note')`, 8000, LOCKED_HOME);
    same(await evaluate('location.pathname'), LOCKED_PAGE, 'where the browser is');
    ok(await hasCookie(), 'not signed in');
    cleanAddress(await address());
  });

  await check('13. a bad code on a locked page is still sent away', async () => {
    await logOutHere();
    await resetHub({ lockedPages: ['store'], handoffDelay: 1500 });
    await send('Page.navigate', { url: `${LOCKED_HOME}${LOCKED_PAGE}#handoff=${BAD_CODE}` });
    await waitFor(`location.href === 'https://elderos.io/'`, 'the redirect to elderos.io', 8000);
    same((await sentTo('/api/auth/handoff')).length, 1, 'handoff requests');
    ok(!(await hasCookie()), 'a cookie was set');
  });

  await check('14. a refused code on an open page that was hidden at first does not blank it', async () => {
    await logOutHere();
    await resetHub();
    await visit(LOCKED_PAGE, navReady, 8000, LOCKED_HOME); // hidden by lockdown-check.js, shown by navbar.js
    await resetHub({ handoffDelay: 500 });
    await send('Page.navigate', { url: `${LOCKED_HOME}${LOCKED_PAGE}#handoff=${BAD_CODE}` });
    await waitFor(`document.documentElement.style.visibility === 'hidden'`, 'the page to hide while asking', 3000);
    await waitFor(`document.documentElement.style.visibility === ''`, 'the page to show again', 3000);
  });

  // ---- the confirm box ----
  const boxError = () => evaluate(`(() => { const e = document.getElementById('confirm-error'); return e.hidden ? '' : e.textContent; })()`);
  const verify = () => evaluate(`${$('tfa-code')}.value = '123456'; ${$('tfa-verify-form')}.requestSubmit()`);

  await check('15. two calls, one box, and the page behind it is inert', async () => {
    await fromTheGame();
    await evaluate(`window.__both = Promise.allSettled(['/api/auth/2fa/setup', '/api/auth/discord/unlink'].map((p) => Account.api(p, { auth: true }))); 0`);
    await waitFor(BOX, 'the confirm box');
    await sleep(300);
    same(await evaluate(`document.querySelectorAll('.confirm-box').length`), 1, 'boxes');
    ok(await evaluate(`${$('navbar')}.inert && document.querySelector('main').inert`), 'the page behind is not inert');
    await confirmWith('right-password');
    same(await evaluate(`window.__both.then((r) => r.map((x) => x.status))`), ['fulfilled', 'fulfilled'], 'results');
    ok(!(await evaluate(`!!${BOX} || ${$('navbar')}.inert || document.querySelector('main').inert`)), 'box or inert left behind');
  });

  await check('16. focus returns to the button', async () => {
    await fromTheGame();
    await waitFor(shown('tfa-setup-btn'), 'the Set up button');
    await evaluate(`${$('tfa-setup-btn')}.focus(); ${$('tfa-setup-btn')}.click()`);
    await waitFor(BOX, 'the confirm box');
    await click('#confirm-cancel');
    await waitFor(`document.activeElement === ${$('tfa-setup-btn')}`, 'focus on the Set up button', 3000);
  });

  await check('17. an authenticator code is not remembered', async () => {
    await fromTheGame();
    await startSetup();
    await confirmWith('654321');
    await waitFor(`!${BOX} && ${shown('tfa-setup')}`, 'the setup view');
    await verify();
    await waitFor(BOX, 'the box again');
    same(await boxError(), '', 'box error');
    same((await sentTo('/api/auth/2fa/verify-setup')).map((b) => b?.reauth ?? null), [null], 'sends before anything was typed');
    await click('#confirm-cancel');
  });

  await check('18. a remembered password that is refused asks again without an error', async () => {
    await fromTheGame();
    await startSetup();
    await confirmWith('right-password');
    await waitFor(`!${BOX} && ${shown('tfa-setup')}`, 'the setup view');
    await setHub({ password: 'changed-password' });
    await verify();
    await waitFor(BOX, 'the box again');
    same(await boxError(), '', 'box error');
    await click('#confirm-cancel');
  });

  await check('19. a proof is not remembered when the call failed', async () => {
    await fromTheGame();
    await setHub({ failNext: true });
    await startSetup();
    await confirmWith('right-password');
    await waitFor(shown('tfa-off-error'), 'the error line');
    await startSetup();
    await waitFor(BOX, 'the box again');
    await click('#confirm-cancel');
  });

  // ---- an ordinary browser never signs in ----
  for (const [number, what, marker] of [[20, 'an ordinary browser', ''], [21, 'a look-alike marker', 'NotElderosClient/1']]) {
    await check(`${number}. ${what}: logged out at once, clean address, nothing sent`, async () => {
      await logOutHere();
      await resetHub({ handoffDelay: 3000 });
      await asBrowser(marker);
      try {
        const start = Date.now();
        await visit(LINK, `${shown('logged-out')} && ${navReady}`, 3000);
        ok(Date.now() - start < 2500, 'the page was held back');
        cleanAddress(await address());
        await sleep(300);
        same((await sentTo('/api/auth/handoff')).length, 0, 'handoff requests');
        ok(!(await hasCookie()), 'a cookie was set');
      } finally {
        await asClient();
      }
    });
  }

  await check('22. an ordinary browser, on a page already shown: removed, nothing sent', async () => {
    await logOutHere();
    await resetHub();
    await asBrowser('');
    try {
      await visit('/', `${shown('logged-out')} && ${navReady}`);
      await send('Page.navigate', { url: SITE + LINK });
      await waitFor(`location.hash === ''`, 'the address to be cleaned', 3000);
      await sleep(500);
      same(await evaluate('document.documentElement.style.visibility'), '', 'visibility');
      same((await sentTo('/api/auth/handoff')).length, 0, 'handoff requests');
      ok(!(await hasCookie()), 'a cookie was set');
    } finally {
      await asClient();
    }
  });

  // ---- a locked page, News's script order, a slow Hub ----
  for (const [number, script, path] of [[23, 'usual script order', LOCKED_PAGE], [24, 'News script order', NEWS_ORDER]]) {
    await check(`${number}. locked page, ${script}, slow answer, not staff: never seen, sent away`, async () => {
      await logOutHere();
      await resetHub({ lockedPages: ['store'], handoffDelay: 3500 });
      const watch = await watchLockedPage();
      try {
        await send('Page.navigate', { url: `${LOCKED_HOME}${path}#handoff=${CODE}` });
        await waitFor(`location.href === 'https://elderos.io/'`, 'the redirect to elderos.io', 10000);
        same((await sentTo('/api/auth/handoff')).length, 1, 'handoff requests');
        same(watch.frames(), 0, 'frames that showed the page');
      } finally {
        await watch.stop();
      }
    });
  }

  await check('25. locked page, News script order, slow answer, staff: the page shows', async () => {
    await logOutHere();
    await resetHub({ lockedPages: ['store'], handoffDelay: 3500 });
    await visit(`${NEWS_ORDER}#handoff=${STAFF_CODE}`, `${navReady} && document.getElementById('nav-staff-only-note')`, 10000, LOCKED_HOME);
    ok(await hasCookie(), 'not signed in');
    cleanAddress(await address());
  });

  await check('26. framed, in the client: no swap, the code is removed', async () => {
    await logOutHere();
    await resetHub();
    await send('Page.navigate', { url: `${HOME}/framer.html#${CODE}` });
    await waitFor(`document.querySelector('iframe').contentDocument.getElementById('shared-nav')`, 'the framed page', 8000);
    await sleep(500);
    ok(await evaluate(`document.querySelector('iframe').contentWindow.eval('Auth.inElderosClient()')`), 'the framed page does not carry the marker');
    same(await evaluate(`document.querySelector('iframe').contentWindow.location.hash`), '', 'hash');
    same((await sentTo('/api/auth/handoff')).length, 0, 'handoff requests');
  });

  // ---- a path that starts with // is not another host ----
  for (const [number, path] of [[27, '//evil.com/login'], [28, '//']]) {
    await check(`${number}. a fragment on ${path}: stays on our site, clean address, the page works`, async () => {
      for (const [fragment, signsIn] of [['x', false], [CODE, true]]) {
        await logOutHere();
        await resetHub();
        await send('Page.navigate', { url: `${HOME}${path}#handoff=${fragment}` });
        await waitFor(`location.hash === '' && typeof Auth === 'object' && ${navReady}`, 'the page on our site', 8000);
        await sleep(500);
        same(await evaluate('location.origin + location.pathname'), HOME + path, 'address');
        same((await sentTo('/api/auth/handoff')).length, signsIn ? 1 : 0, 'handoff requests');
        same(await hasCookie(), signsIn, 'signed in');
      }
    });
  }

  // ---- over the whole run ----
  const tokens = [aliceToken, 'eyJ']; // 'eyJ': how every base64 JSON token part begins
  const leaked = consoleLines.filter((line) => [CODE, STAFF_CODE, BAD_CODE].some((c) => line.includes(c)) || tokens.some((t) => line.includes(t)) || line.includes('right-password') || line.includes('654321'));
  await check('the console never showed a code, a token or a password', async () => { same(leaked.length, 0, 'console lines with a secret'); });
  await check('no page errors, CSP violations or calls to production', async () => { same(problems, [], 'problems'); });
}

try {
  await run();
} catch (e) {
  failed++;
  console.log(`FAIL  the run stopped: ${e.message}`);
}
await finish(failed ? 1 : 0);
