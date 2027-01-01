// End-to-end run of the staff panel's Discord moderation box (Tickets page) in headless Chrome, with a fake Hub (no Hub, no database).
// usage: node tools/staff-e2e/discord-moderation-e2e.mjs [chrome.exe]      SHOT=<folder> also saves pictures there
// Serves Staff/ and shared/ on port 8738 and starts its own Chrome. Prints PASS or FAIL per check; exits 1 on a failure.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const chromePath = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8738;
const DEBUG_PORT = 9358;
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
const hub = { available: true, setUp: false, commands: false, automod: false, modlog: true, words: ['bad word', '"><img src=x onerror=alert(1)>'], answers: [{ name: 'how-to-join', text: 'Go to <b>elderos.io</b>' }] };
const changes = [];
function answer(method, path, body) {
  if (path === '/api/v1/staff/discord/moderation') {
    if (method === 'POST') {
      changes.push(body);
      if (body.answers?.some((a) => a.name.includes(' '))) return [400, { success: false, error: 'invalid_params', message: 'A name has no spaces' }];
      if (body.part) hub[body.part] = body.on; else Object.assign(hub, body);
    }
    return [200, { success: true, ...hub }];
  }
  if (path === '/api/v1/staff/tickets') return [200, { success: true, available: true, mode: 'DRAFT', dayCents: 200, spentToday: 0, tickets: [], total: 0 }];
  if (path.startsWith('/api/v1/staff/discord')) return [200, { success: true, available: false }];
  return [200, { success: true, valid: true, user: USER }];
}
const USER = { id: 1, username: 'Tester', role: 'ADMINISTRATOR', permissions: ['VIEW_TICKETS', 'MANAGE_SWITCHES'] };

// ---- Chrome ----
const profile = mkdtempSync(join(tmpdir(), 'discord-moderation-e2e-'));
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

  const open = () => visit('/dashboard.html?' + Math.random() + '#tickets', `document.querySelector('#discordModeration [data-part]')`);

  await visit('/index.html', "typeof Auth !== 'undefined'");
  await evaluate(`Auth.saveSession(${js({ token: 'x', user: USER })})`);

  await open();
  await check('the switches show what is on, and that the log channel is missing', async () => {
    eq(await evaluate(`[...document.querySelectorAll('#discordModeration [data-part]')].map((i) => i.checked)`), [false, false, true], 'switches');
    ok((await evaluate(`document.getElementById('discordModeration').textContent`)).includes('log channel is not filled in'), 'no hint');
    await shot('moderation');
  });
  await check('a switch is sent', async () => {
    await evaluate(`document.querySelector('#discordModeration [data-part="automod"]').click()`);
    await waitFor(`document.querySelector('#discordModeration [data-part="automod"]').checked && !document.querySelector('#discordModeration [data-part="automod"]').disabled`, 'the answer');
    eq(changes.at(-1), { part: 'automod', on: true }, 'sent');
  });
  await check('blocked words, one per line, markup stays text', async () => {
    await evaluate(`document.getElementById('modWordsEdit').click()`);
    eq(await evaluate(`document.getElementById('modWordsText').value.split('\\n').length`), 2, 'lines');
    eq(await evaluate(`document.querySelectorAll('#discordModeration img').length`), 0, 'markup');
    await evaluate(`document.getElementById('modWordsText').value = 'one\\ntwo three'; document.getElementById('modWordsSave').click()`);
    await waitFor(`document.getElementById('modWordsEdit').textContent.includes('(2)') && document.getElementById('modWords').hidden`, 'the answer');
    eq(changes.at(-1), { words: ['one', 'two three'] }, 'sent');
  });
  await check('answers: add, keep what was typed after a refusal, remove', async () => {
    await evaluate(`document.getElementById('modAnswersEdit').click(); document.getElementById('modAnswersAdd').click()`);
    await evaluate(`(() => { const row = [...document.querySelectorAll('#discordModeration [data-answer]')][1]; row.querySelector('input').value = 'the rules'; row.querySelector('textarea').value = 'Be "nice"'; })()`);
    await shot('moderation-answers');
    await evaluate(`document.getElementById('modAnswersSave').click()`);
    await waitFor(`!document.getElementById('modAnswersSave').disabled`, 'the refusal');
    eq(await evaluate(`[...document.querySelectorAll('#discordModeration [data-answer] input')].map((i) => i.value)`), ['how-to-join', 'the rules'], 'typed');
    await evaluate(`document.querySelectorAll('#discordModeration [data-answer] input')[1].value = 'the-rules'; document.querySelector('#discordModeration [data-remove="0"]').click(); document.getElementById('modAnswersSave').click()`);
    await waitFor(`document.getElementById('modAnswers').hidden`, 'the answer');
    eq(changes.at(-1), { answers: [{ name: 'the-rules', text: 'Be "nice"' }] }, 'sent');
  });
  await check('without the right to switch there is only a view', async () => {
    USER.permissions = ['VIEW_TICKETS'];
    await open();
    ok(await evaluate(`[...document.querySelectorAll('#discordModeration [data-part]')].every((i) => i.disabled) && !document.getElementById('modWordsEdit')`), 'can change');
  });

  await check('no script errors on any page', async () => { eq(problems, [], 'problems'); });
} catch (e) {
  console.error('The run broke:', e.message);
  failed++;
}
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
await finish(failed ? 1 : 0);
