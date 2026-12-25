// End-to-end run of the Customise editor in headless Chrome, against serve.py and its fixtures (no Hub, no database).
// usage: node tools/adventurers-e2e/e2e.mjs [chrome.exe]     (PYTHON=<python> when "py" / "python3" is not the one to use)
// Starts serve.py on port 8733 and its own Chrome, and stops both. Prints PASS or FAIL per check; exits 1 on a failure.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const chromePath = process.argv[2] || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8733;
const DEBUG_PORT = 9353;
const SITE = `http://127.0.0.1:${PORT}`;
const here = fileURLToPath(new URL('.', import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = mkdtempSync(join(tmpdir(), 'adventurers-e2e-'));
const python = process.env.PYTHON || (process.platform === 'win32' ? 'py' : 'python3');
const server = spawn(python, ['-u', join(here, 'serve.py'), join(here, '../..'), String(PORT),
  '--fixture', join(here, 'fixtures/profile.json')], { stdio: ['ignore', 'pipe', 'inherit'] });
const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });

let ws;
async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((r) => child.once('exit', r));
  child.kill();
  await Promise.race([exited, sleep(10000)]);
}
async function finish(code) {
  try { ws?.close(); } catch { /* already closed */ }
  await Promise.all([stop(chrome), stop(server)]);
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows still holds a file */ }
  process.exit(code);
}
for (const [name, child] of [['serve.py', server], ['Chrome', chrome]]) {
  child.on('error', (e) => { console.error(`${name} did not start: ${e.message}`); finish(2); });
}
server.on('exit', (code) => { if (code) { console.error(`serve.py stopped (${code}); is port ${PORT} in use?`); finish(2); } });

await new Promise((r) => server.stdout.once('data', r));
let wsUrl;
for (let i = 0; i < 75 && !wsUrl; i++) {
  try {
    wsUrl = (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl;
  } catch { /* not up yet */ }
  if (!wsUrl) await sleep(200);
}
if (!wsUrl) { console.error('Chrome did not start'); await finish(2); }
ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r));

let nextId = 0;
const pending = new Map();
const problems = []; // CSP violations, exceptions, console.error; failed requests are the refusals this test asks for
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); return; }
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && m.params.entry.source !== 'network') problems.push(m.params.entry.text);
  if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
});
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
const KEYS = { Tab: 9, Escape: 27, Enter: 13 };
async function press(key, shift = false) {
  const params = { key, code: key, windowsVirtualKeyCode: KEYS[key], modifiers: shift ? 8 : 0, ...(key === 'Enter' ? { text: '\r' } : {}) };
  await send('Input.dispatchKeyEvent', { type: 'keyDown', ...params });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...params });
}
const js = JSON.stringify;

// ---- page helpers ----
async function visit(path, ready) {
  await send('Page.navigate', { url: 'about:blank' });
  await send('Page.navigate', { url: SITE + path });
  await waitFor(`document.readyState === 'complete' && ${ready}`, path);
}
const API = `?api=${SITE}`;
const asOwner = (name) => visit(`/__login?name=${name}`, `document.getElementById('customise-btn')`);
const asVisitor = async (path) => {
  await visit('/__logout', `document.querySelector('.landing-page')`);
  await visit(path, `document.getElementById('showcase')`);
  await evaluate(`Profile.getCatalogue().then(() => true)`);
  await sleep(200);
};
const openEditor = async () => { await evaluate(`document.getElementById('customise-btn').focus(); document.getElementById('customise-btn').click()`); await waitFor(IS_OPEN, 'the panel'); };
const IS_OPEN = `document.querySelector('.ed-panel')`;
const isOpen = () => evaluate(`!!${IS_OPEN}`);
const click = (selector) => evaluate(`document.querySelector(${js(selector)}).click()`);
const pick = (id) => click(`.ed-pick[data-id="${id}"]`);
const choose = (slot, key) => evaluate(`(() => { const s = document.querySelector('select[data-slot="${slot}"]'); s.value = ${js(key)}; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })()`);
const classes = () => evaluate(`[...document.getElementById('profile-root').classList].filter(c => c.startsWith('ps-')).sort().join(' ')`);
const showcase = () => evaluate(`document.getElementById('showcase').innerHTML`);
const cards = () => evaluate(`[...document.querySelectorAll('.pf-card-label')].map(e => e.textContent).join()`);
const errorText = () => evaluate(`document.querySelector('.ed-error').textContent`);
const save = () => click('.ed-actions .ed-save');
const failNext = (code) => fetch(`${SITE}/__fail?code=${code}`);
const puts = async () => (await (await fetch(`${SITE}/__puts`)).json());

let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}: ${e.message}`); }
}
function same(actual, expected, what = 'value') {
  if (js(actual) !== js(expected)) throw new Error(`${what} is ${js(actual)}, expected ${js(expected)}`);
}
function ok(value, what) { if (!value) throw new Error(what); }

for (const domain of ['Log', 'Runtime', 'Page']) await send(`${domain}.enable`);
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

// ---- the owner, Ascendant ----
let savedClasses;
let savedShowcase;
await check('owner: the header has a Customise button and it opens a labelled dialog with the focus in it', async () => {
  await asOwner('Ascendant');
  savedClasses = await classes();
  savedShowcase = await showcase();
  await openEditor();
  ok(await evaluate(`(() => { const p = document.querySelector('.ed-panel'); return p.getAttribute('role') === 'dialog' && p.getAttribute('aria-modal') === 'true'
    && !!document.getElementById(p.getAttribute('aria-labelledby')).textContent && p.contains(document.activeElement); })()`), 'dialog attributes or focus wrong');
});
await check('a group per kind with presets, none for banners', async () => {
  same(await evaluate(`[...document.querySelectorAll('.ed-group')].map(g => g.dataset.group).join()`), 'theme,frame,nameStyle,pattern,effect,showcase');
});
await check('the saved choices are marked', async () => {
  same(await evaluate(`[...document.querySelectorAll('.ed-pick[aria-pressed="true"]')].map(b => b.dataset.id).join()`),
    'theme_prismatic,frame_crown,name_royal,pattern_regal,effect_motes');
});
const PICKED = 'ps-effect-motes ps-frame-tide ps-name-sunset ps-pattern-regal ps-theme-ruby';
await check('live preview: theme, frame and name style change the page at once', async () => {
  await pick('theme_ruby'); await pick('frame_tide'); await pick('name_sunset');
  same(await classes(), PICKED);
  same(await evaluate(`document.querySelector('.ed-pick[data-id="theme_ruby"]').getAttribute('aria-pressed')`), 'true');
  same(await evaluate(`document.querySelector('.ed-pick[data-id="theme_prismatic"]').getAttribute('aria-pressed')`), 'false');
});
await check('"None" clears a kind', async () => {
  await click('.ed-pick[data-kind="effect"][data-id=""]');
  same(await classes(), PICKED.replace('ps-effect-motes ', ''));
  same(await evaluate(`document.querySelectorAll('#profile-root .ps-particles').length`), 0);
});
await check('Cancel restores style and showcase and gives the focus back', async () => {
  await choose(0, 'skill:slayer');
  ok((await cards()).startsWith('Slayer,'), 'the showcase did not follow');
  await click('.ed-actions [data-do="cancel"]');
  same(await isOpen(), false, 'open');
  same(await classes(), savedClasses);
  ok(await showcase() === savedShowcase, 'the showcase differs');
  same(await evaluate(`document.activeElement.id`), 'customise-btn');
});
for (const [name, leave] of [['Escape', () => press('Escape')], ['the backdrop', () => click('.ed-backdrop')]]) {
  await check(`${name} does the same`, async () => {
    await openEditor();
    await pick('theme_emerald'); await choose(1, '');
    ok(await classes() !== savedClasses, 'nothing changed');
    await leave();
    same(await isOpen(), false, 'open');
    same(await classes(), savedClasses);
    ok(await showcase() === savedShowcase, 'the showcase differs');
  });
}
same(await puts(), [], 'saves so far');
await check('keyboard: opens with Enter, Tab stays inside both ways, Enter picks', async () => {
  await evaluate(`document.getElementById('customise-btn').focus()`);
  await press('Enter');
  await waitFor(IS_OPEN, 'the panel');
  await press('Tab', true);
  same(await evaluate(`document.activeElement.textContent`), 'Save', 'Shift+Tab from the start');
  await press('Tab');
  same(await evaluate(`document.activeElement.className`), 'ed-close', 'Tab from the end');
  let outside = 0;
  for (let i = 0; i < 70; i++) { await press('Tab'); if (!(await evaluate(`document.querySelector('.ed-panel').contains(document.activeElement)`))) outside++; }
  same(outside, 0, 'stops outside the panel');
  await evaluate(`document.querySelector('.ed-pick[data-id="theme_onyx"]').focus()`);
  await press('Enter');
  ok((await classes()).includes('ps-theme-onyx'), 'Enter did not pick');
  await press('Escape');
});
await check('a stat taken by one slot cannot be picked in another', async () => {
  await openEditor();
  same(await evaluate(`document.querySelector('select[data-slot="1"] option[value="totalLevel"]').disabled`), true);
  await choose(0, '');
  same(await evaluate(`document.querySelector('select[data-slot="1"] option[value="totalLevel"]').disabled`), false);
  await press('Escape');
});

// ---- refusals: nothing is lost, the panel stays ----
const REFUSALS = {
  rank_too_low: 'Your donator rank has not unlocked that style.',
  rate_limited: 'Too many requests. Please try again later.',
  invalid_body: 'That profile style could not be read.',
  unknown_preset: 'That style does not exist.',
  wrong_kind: 'That style does not fit there.',
  too_many_slots: 'Your donator rank does not have that many showcase slots.',
  bad_showcase_key: 'That showcase stat cannot be used.',
  server_error: "The server couldn't save your profile. Try again in a minute.",
  drop: "Can't reach the server. Check your connection and try again.",
};
await openEditor();
await pick('theme_ruby');
for (const [code, message] of Object.entries(REFUSALS)) {
  await check(`${code}: the panel stays open with the message`, async () => {
    await failNext(code);
    await save();
    await waitFor(`document.querySelector('.ed-error').textContent`, 'the message');
    same(await errorText(), message);
    same(await isOpen(), true, 'open');
    ok((await classes()).includes('ps-theme-ruby'), 'the choice was lost');
    await pick('theme_ruby');
    same(await errorText(), '', 'message after the next pick');
  });
}
await check('unauthorized: asks to log in again and opens the login window', async () => {
  await failNext('unauthorized');
  await save();
  await waitFor(`document.getElementById('nav-login-modal').classList.contains('active')`, 'the login window');
  ok((await errorText()).startsWith('You are not logged in any more.'), 'no message');
  await press('Escape');
  same(await evaluate(`document.getElementById('nav-login-modal').classList.contains('active')`), false, 'login window');
  same(await isOpen(), true, 'Escape closed only the login window; panel open');
  await press('Escape');
  same(await classes(), savedClasses);
});

// ---- saving ----
const BODY = { banner: null, frame: 'frame_tide', theme: 'theme_ruby', pattern: 'pattern_regal', nameStyle: 'name_sunset', effect: 'effect_motes',
  showcase: ['skill:slayer', 'boss:zulrah', 'boss:vorkath', 'pvpRating', 'collectionTotal', 'clueTotal', 'playtime'] };
await check('Save sends the whole style', async () => {
  await openEditor();
  await pick('theme_ruby'); await pick('frame_tide'); await pick('name_sunset');
  await choose(0, 'skill:slayer'); await choose(1, 'boss:zulrah'); await choose(3, '');
  const before = (await puts()).length;
  await save();
  await waitFor(`!${IS_OPEN}`, 'the panel to close');
  const all = await puts();
  same(all.length, before + 1, 'requests');
  same(JSON.parse(all.at(-1)), BODY, 'body');
});
await check('then: toast, focus back, page and showcase as saved', async () => {
  same(await evaluate(`document.querySelector('.profile-toast').textContent`), 'Profile saved!');
  same(await evaluate(`document.activeElement.id`), 'customise-btn');
  same(await classes(), PICKED);
  ok((await cards()).startsWith('Slayer,Zulrah,Vorkath,PvP Rating'), await cards());
});
await check('Cancel after a save goes back to what was saved', async () => {
  await openEditor(); await pick('theme_emerald'); await press('Escape');
  same(await classes(), PICKED);
});
await check('a reload shows the saved style', async () => {
  await asOwner('Ascendant');
  await waitFor(`document.getElementById('profile-root').className.includes('ps-')`, 'the style');
  same(await classes(), PICKED);
});

// ---- a free player ----
await check('free player: every preset shows its look, its rank and a store link, and cannot be picked', async () => {
  await asOwner('Nopicks');
  await openEditor();
  await waitFor(`[...document.querySelectorAll('.ed-lock img')].every(i => i.complete)`, 'the rank icons');
  const seen = JSON.parse(await evaluate(`JSON.stringify([...document.querySelectorAll('.ed-swatch')].filter(s => s.querySelector('.ed-pick').dataset.id).map(s => {
    const lock = s.querySelector('.ed-lock');
    return s.querySelector('.ed-pick').disabled && /Unlocks at [A-Z][a-z]+/.test(lock?.textContent) && lock.href === 'https://store.elderos.io/'
      && lock.rel === 'noopener noreferrer' && lock.target === '_blank' && !!lock.querySelector('img').naturalWidth; }))`));
  same(seen.length, 29, 'presets');
  ok(seen.every(Boolean), 'a locked swatch is incomplete');
  const before = await classes();
  await pick('theme_ruby');
  same(await classes(), before);
});
await check('free player: three slots, five locked with the rank that opens them', async () => {
  same(await evaluate(`document.querySelectorAll('select[data-slot]').length`), 3);
  same(await evaluate(`[...document.querySelectorAll('.ed-slot-locked strong')].map(e => e.textContent).join()`),
    'Sapphire,Dragonstone,Dragonstone,Ascendant,Ascendant');
});
await check('free player: can save showcase stats', async () => {
  await choose(1, 'totalLevel');
  await save();
  await waitFor(`!${IS_OPEN}`, 'the panel to close');
  same(JSON.parse((await puts()).at(-1)), { banner: null, frame: null, theme: null, pattern: null, nameStyle: null, effect: null, showcase: ['totalLevel'] });
  same(await cards(), 'Total Level');
});

// ---- who gets no editor ----
await check('style unavailable: the owner has no button, and openEditor refuses', async () => {
  await visit('/__login?name=Unavailable', `window.Profile && Profile.openEditor`);
  same(await evaluate(`document.querySelectorAll('#customise-btn, .pf-customise').length`), 0, 'buttons');
  await evaluate(`Profile.openEditor()`);
  same(await isOpen(), false, 'open');
  same(await evaluate(`document.querySelector('.profile-toast').textContent`), "Your profile style can't be loaded right now. Try again in a minute.");
});
await check('another logged-in player has no button', async () => {
  await visit('/__login?name=Freebie', `document.getElementById('customise-btn')`);
  await visit(`/Ascendant${API}`, `document.getElementById('showcase')`);
  await evaluate(`Profile.getCatalogue().then(() => true)`);
  await sleep(200);
  same(await evaluate(`document.querySelectorAll('#customise-btn, .pf-customise').length`), 0, 'buttons');
  same(await evaluate(`typeof Profile.openEditor`), 'undefined');
});
await check('a visitor has no button', async () => {
  await asVisitor(`/Nopicks${API}`);
  same(await evaluate(`document.querySelectorAll('#customise-btn, .pf-customise').length`), 0, 'buttons');
});

// ---- phone ----
await check('phone: a full-screen sheet that steps aside for the preview', async () => {
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 1, mobile: true });
  await asOwner('Ascendant');
  await openEditor();
  same(await evaluate(`Math.round(document.querySelector('.ed-panel').getBoundingClientRect().width)`), 360, 'panel width');
  await pick('theme_emerald');
  await click('.ed-preview');
  same(await evaluate(`document.querySelector('.ed-panel').offsetParent === null && getComputedStyle(document.querySelector('.ed-panel')).display`), 'none', 'panel');
  ok((await classes()).includes('ps-theme-emerald'), 'no preview');
  same(await evaluate(`document.activeElement.textContent`), 'Back to editing');
  await press('Enter');
  same(await evaluate(`document.activeElement.textContent`), 'Preview');
  same(await evaluate(`document.documentElement.scrollWidth`), 360, 'page width');
  await press('Escape');
  same(await isOpen(), false, 'open');
});

await check('no console errors or CSP violations', async () => same(problems, []));
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
await finish(failed ? 1 : 0);
