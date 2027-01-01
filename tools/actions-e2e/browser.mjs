// Clicks real staff panel and vote page buttons in headless Chrome, with the live security rules on and a fake Hub.
// usage: node tools/actions-e2e/browser.mjs [chrome.exe]      SHOT=<folder> also saves pictures there
import http from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import worker from '../../hosting/worker.js';

const chromePath = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const root = new URL('../../', import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript', png: 'image/png', ico: 'image/x-icon', json: 'application/json' };
const ASSETS = { async fetch(request) {
  const file = new URL(new URL(request.url).pathname.slice(1), root);
  const type = TYPES[file.pathname.split('.').pop()];
  return type && existsSync(file) ? new Response(readFileSync(file), { headers: { 'Content-Type': type } }) : new Response('', { status: 404 });
} };
/** The real Worker in front of one site; only the API's address differs on localhost. */
const serve = (host, port) => new Promise((done) => {
  const server = http.createServer(async (req, res) => {
    const r = await worker.fetch(new Request(`https://${host}${req.url}`), { ASSETS });
    const headers = Object.fromEntries(r.headers);
    headers['content-security-policy'] &&= headers['content-security-policy'].replace("connect-src 'self'", "connect-src 'self' http://localhost:8084");
    delete headers['strict-transport-security'];
    res.writeHead(r.status, headers); res.end(Buffer.from(await r.arrayBuffer()));
  }).listen(port, 'localhost', () => done(server));
});

const USER = { id: 1, username: 'Tester', role: 'CO_OWNER' };
const PLAYER = { id: 7, username: 'Bob', status: 'OFFLINE', discordAvatarUrl: '/assets/missing.png', avatarInitials: 'B' };
const REWARD = { daily: {}, streaks: [] };
function answer(path) {
  if (path.endsWith('/players/7')) return { success: true, player: PLAYER, header: { badges: [], stats: [] }, sections: [], staffPermissions: ['KICK', 'MUTE', 'TEMP_BAN', 'PERM_BAN'] };
  if (path.endsWith('/vote/status')) return { success: true, sites: [{ id: 's', name: 'Site', voteUrl: 'https://example.com/v', voted: false }], today: {}, streak: {}, donatorProgress: {} };
  if (path.endsWith('/rewards/preview')) return { success: true, rewards: { economy: REWARD, pvp: REWARD }, donatorRanks: [], activeWorldTypes: ['economy', 'pvp'] };
  return { success: true, valid: true, user: USER, leaderboard: [], players: [], notes: [], punishments: [], tags: [] };
}

const profile = mkdtempSync(join(tmpdir(), 'actions-e2e-'));
const servers = [await serve('staff.elderos.io', 8741), await serve('vote.elderos.io', 8742)];
const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=9361', `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1500,900', 'about:blank'], { stdio: 'ignore' });
let target;
for (let i = 0; i < 60 && !target; i++) { await sleep(200); target = await fetch('http://127.0.0.1:9361/json/list').then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null); }
const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
let nextId = 0; const pending = new Map(); const problems = [];
const send = (method, params = {}) => new Promise((r) => { pending.set(++nextId, r); ws.send(JSON.stringify({ id: nextId, method, params })); });
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Log.entryAdded' && /Content Security Policy/.test(m.params.entry.text)) problems.push(m.params.entry.text);
  if (m.method === 'Fetch.requestPaused') {
    const { request, requestId } = m.params;
    const responseHeaders = [['access-control-allow-origin', '*'], ['access-control-allow-headers', '*'], ['access-control-allow-methods', '*'], ['content-type', 'application/json']].map(([name, value]) => ({ name, value }));
    send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders, body: Buffer.from(JSON.stringify(answer(new URL(request.url).pathname))).toString('base64') });
  }
};
const run = async (expression) => {
  const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
};
const until = async (expression) => { for (let i = 0; i < 120; i++, await sleep(50)) if (await run(`(() => { try { return !!(${expression}); } catch { return false; } })()`)) return; throw new Error(`never true: ${expression}`); };
const press = async (selector) => { await until(`document.querySelector(${JSON.stringify(selector)})`); await run(`document.querySelector(${JSON.stringify(selector)}).click()`); };
const shot = async (name) => { if (process.env.SHOT) writeFileSync(join(process.env.SHOT, `${name}.png`), Buffer.from((await send('Page.captureScreenshot')).result.data, 'base64')); };
let failed = 0;
const check = async (name, fn) => { try { await fn(); console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '\n    ', e.message); } };

try {
  for (const d of ['Runtime', 'Page', 'Log']) await send(`${d}.enable`);
  await send('Fetch.enable', { patterns: [{ urlPattern: 'http://localhost:8084/*' }] });
  const visit = async (url, ready) => { await send('Page.navigate', { url }); await until(`document.readyState === 'complete' && (${ready})`); };

  await visit('http://localhost:8741/', "typeof Auth !== 'undefined'");
  await run(`Auth.saveSession({ token: 'x', user: ${JSON.stringify(USER)} })`).catch(() => {});
  await visit('http://localhost:8741/dashboard.html', "typeof PlayerView !== 'undefined' && Actions._roots.PlayerView");
  await run('Auth.hasPermission = () => true; Auth.isAshpire = () => true; 0');
  await sleep(500);

  await check('player page opens and its broken picture shows the initial instead', async () => {
    await run('PlayerView.open(7)');
    await until("getComputedStyle(document.querySelector('.player-view-avatar-initial')).display === 'flex'");
    await shot('player');
  });
  for (const type of ['kick', 'mute', 'ban']) await check(`${type} button opens its dialog for this player`, async () => {
    await run(`window.seen = null; Popup._show ??= Popup._showActionModal; Popup._showActionModal = function (p, a, c) { window.seen = [p.username, a]; return this._show(p, a, c); }; 0`);
    await press(`[data-on-click="PlayerViewPanels.punish('${type}')"]`);
    await until(`window.seen && window.seen[0] === 'Bob' && window.seen[1] === '${type}'`);
  });
  await check('back button closes the player page', async () => {
    await press('[data-on-click="PlayerView.close()"]');
    await until("document.getElementById('player-view-container').classList.contains('hidden')");
  });
  await check('quick ban in the player list opens the ban dialog', async () => {
    const action = readFileSync(new URL('Staff/js/players.js', root), 'utf8').match(/Popup\.quickPunish\('[^']*', '\w+'\)/)[0].replace(/\$\{.*?\}/, '7');
    await run(`window.seen = null; document.body.insertAdjacentHTML('beforeend', ${JSON.stringify(`<button id="quick" data-on-click="${action}"></button>`)})`);
    await press('#quick');
    await until("window.seen && window.seen[0] === 'Bob' && window.seen[1] === 'ban'");
  });
  await check('hiscore search: the operator list and the Add button work', async () => {
    await run("window.added = 0; const f = Search.addHiscoreCondition; Search.addHiscoreCondition = function () { window.added++; return f.call(this); }; 0");
    await run("(() => { const s = document.getElementById('hiscoreOp'); s.value = 'between'; s.dispatchEvent(new Event('change', { bubbles: true })); })()");
    await until("document.getElementById('hiscoreRangeValue').style.display !== 'none'");
    await press('[data-on-click="Search.addHiscoreCondition()"]');
    await until('window.added === 1');
  });

  await visit('http://localhost:8742/', "typeof Vote !== 'undefined'");
  await run(`Auth.isAuthenticated = () => true; window.opened = []; window.open = (u) => { window.opened.push(u); }; Vote.loadPublicData().then(() => Vote.loadAuthenticatedData())`);
  await check('vote button opens the voting site', async () => { await press('.vote-btn.ready'); await until("window.opened[0] === 'https://example.com/v'"); await shot('vote'); });
  await check('reward tabs switch', async () => { await press('.reward-tab:not(.active)'); await until("Vote.state.selectedWorldType === 'pvp'"); });
  await check('nothing was blocked or broke', async () => { if (problems.length) throw new Error([...new Set(problems)].join('\n     ')); });
} finally {
  ws.close(); const gone = new Promise((r) => chrome.once('exit', r)); chrome.kill(); await Promise.race([gone, sleep(5000)]);
  servers.forEach((s) => { s.closeAllConnections(); s.close(); });
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows still holds a file */ }
}
process.exit(failed ? 1 : 0);
