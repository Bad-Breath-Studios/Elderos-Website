// End-to-end run of the Customise editor in headless Chrome, against serve.py and its fixtures (no Hub, no database).
// usage: node tools/adventurers-e2e/e2e.mjs [chrome.exe]     (PYTHON=<python> when "py" / "python3" is not the one to use)
// Starts serve.py on port 8733 and its own Chrome, and stops both. Prints PASS or FAIL per check; exits 1 on a failure.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
let finishing = false;
async function finish(code) { // always the last step, whatever happened: both programs must be gone, or the port stays taken
  if (finishing) return;
  finishing = true;
  try { ws?.close(); } catch { /* already closed */ }
  await Promise.all([stop(chrome), stop(server)]);
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows still holds a file */ }
  process.exit(code);
}
process.on('SIGINT', () => finish(130));
for (const [name, child] of [['serve.py', server], ['Chrome', chrome]]) {
  child.on('error', (e) => { console.error(`${name} did not start: ${e.message}`); finish(2); });
}
server.on('exit', (code) => { if (code) { console.error(`serve.py stopped (${code}); is port ${PORT} in use?`); finish(2); } });

let nextId = 0;
const pending = new Map();
const problems = []; // CSP violations, exceptions, console.error; failed requests are the refusals this test asks for
async function connect() {
  await new Promise((r) => server.stdout.once('data', r));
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
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && m.params.entry.source !== 'network') problems.push(m.params.entry.text);
    if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  });
  ws.addEventListener('close', () => { if (!finishing) { console.error('Chrome closed the connection'); finish(2); } });
}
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
const READY = `document.getElementById('profile-root').dataset.ready`; // profile and catalogue are in, the button is there or will not come
const asOwner = (name) => visit(`/__login?name=${name}`, READY);
const asVisitor = async (path) => {
  await visit('/__logout', `document.querySelector('.landing-page')`);
  await visit(path, READY);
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

async function run() {
  await connect();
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
  await check('a slot opens its own menu: taken stats are off, Escape closes only the menu, a click picks', async () => {
    await openEditor();
    const MENU = `document.querySelector('.ed-dd-menu')`;
    await evaluate(`document.querySelector('[data-group="showcase"]').scrollIntoView()`);
    await click('select[data-slot="1"] ~ .ed-dd-btn');
    ok(await evaluate(`!!${MENU}`), 'no menu');
    ok(await evaluate(`(() => { const m = ${MENU}.getBoundingClientRect(), b = document.querySelector('.ed-body').getBoundingClientRect(); return m.top >= b.top && m.bottom <= b.bottom && m.left >= b.left && m.right <= b.right; })()`), 'the menu is cut off');
    same(await evaluate(`getComputedStyle(document.querySelector('select[data-slot="1"]')).display`), 'none', 'the browser\'s own select');
    same(await evaluate(`${MENU}.querySelector('[data-value="totalLevel"]').disabled`), true, 'a taken stat');
    same(await evaluate(`[...${MENU}.querySelectorAll('.ed-dd-head')].map(h => h.textContent).slice(0, 2).join()`), 'Stats,Skills');
    if (process.env.SHOT) {
      const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 800, y: 0, width: 480, height: 900, scale: 1.3 } });
      writeFileSync(process.env.SHOT, Buffer.from(shot.result.data, 'base64'));
    }
    await press('Escape');
    ok(!(await evaluate(`!!${MENU}`)) && await isOpen(), 'Escape did not close just the menu');
    same(await evaluate(`document.activeElement.className`), 'ed-dd-btn');
    await press('Enter');
    const value = await evaluate(`(() => { const o = ${MENU}.querySelector('.ed-dd-opt:not(:disabled):not(.active)[data-value^="skill:"]'); o.click(); return o.dataset.value; })()`);
    ok(!(await evaluate(`!!${MENU}`)), 'the menu stayed');
    same(await evaluate(`document.querySelector('select[data-slot="1"]').value`), value);
    same(await evaluate(`(() => { const s = document.querySelector('select[data-slot="1"]'); return s.parentElement.querySelector('.ed-dd-text').textContent === s.selectedOptions[0].text; })()`), true, 'the button names the pick');
    await press('Escape');
    ok(!(await isOpen()), 'the panel stayed');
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
    same(await classes(), PICKED);
  });

  // ---- ranks stored in lower case, and choices a player lost ----
  await check('a rank stored in lower case: presets unlocked, and a showcase change keeps the saved style', async () => {
    await asOwner('Lowercase');
    await openEditor();
    same(await evaluate(`document.querySelector('.ed-removed') === null`), true, 'no note');
    same(await evaluate(`[...document.querySelectorAll('.ed-pick[aria-pressed="true"]')].map(b => b.dataset.id).join()`), 'theme_ruby,frame_gold,name_sunset,,');
    same(await evaluate(`document.querySelector('.ed-pick[data-id="name_glacier"]').disabled`), false, 'Glacier disabled');
    same(await evaluate(`document.querySelector('.ed-pick[data-id="name_glow"]').disabled`), true, 'Glow disabled');
    await choose(1, 'playtime');
    await save();
    await waitFor(`!${IS_OPEN}`, 'the panel to close');
    same(JSON.parse((await puts()).at(-1)), { banner: null, frame: 'frame_gold', theme: 'theme_ruby', pattern: null, nameStyle: 'name_sunset',
      effect: null, showcase: ['totalLevel', 'playtime'] });
  });
  await check('a double-click on Save sends one request', async () => {
    await openEditor();
    await pick('theme_emerald');
    const before = (await puts()).length;
    await evaluate(`(() => { const b = document.querySelector('.ed-actions .ed-save'); b.click(); b.click(); })()`);
    await waitFor(`!${IS_OPEN}`, 'the panel to close');
    await openEditor();
    await pick('theme_ruby');
    const { x, y } = JSON.parse(await evaluate(`(() => { const r = document.querySelector('.ed-actions .ed-save').getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 }); })()`));
    for (const clickCount of [1, 2]) {
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount });
    }
    await waitFor(`!${IS_OPEN}`, 'the panel to close');
    same((await puts()).length, before + 2, 'requests after a scripted and a real double-click');
  });
  await check('a rank that went down: the note names what a save removes', async () => {
    await asOwner('Downgraded');
    const shown = await classes();
    await openEditor();
    same(await evaluate(`document.querySelector('.ed-removed').textContent`), 'Some of your saved choices are no longer available and will be removed when you save: '
      + 'Crown, Regal, Royal, Motes, PvP Rating, Collection Log, Clues Completed, Playtime'
      + ". They come back if your rank does, as long as you don't save.");
    // The note scrolls away, the reminder beside Save does not
    const inView = (selector) => evaluate(`(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!e?.closest('${selector}'); })()`);
    await evaluate(`document.querySelector('.ed-body').scrollTo({ top: 99999, behavior: 'instant' })`);
    same(await inView('.ed-removed'), false, 'note in view at the bottom');
    same(await inView('.ed-remind'), true, 'reminder in view at the bottom');
    same(await evaluate(`document.querySelector('.ed-remind').textContent`), 'Saving removes 8 saved choices');
    await click('.ed-remind');
    await waitFor(`document.querySelector('.ed-body').scrollTop < 5`, 'the note');
    const before = (await puts()).length;
    await pick('theme_ruby');
    await click('.ed-actions [data-do="cancel"]');
    same((await puts()).length, before, 'requests after Cancel');
    same(await classes(), shown, 'after Cancel');
    await openEditor();
    await save();
    await waitFor(`!${IS_OPEN}`, 'the panel to close');
    same(JSON.parse((await puts()).at(-1)), { banner: null, frame: null, theme: 'theme_emerald', pattern: null, nameStyle: null, effect: null,
      showcase: ['totalLevel', 'combatLevel', 'boss:vorkath', 'skill:mining'] });
    await openEditor();
    same(await evaluate(`document.querySelectorAll('.ed-removed, .ed-remind').length`), 0, 'notes after the save');
    await press('Escape');
  });

  // ---- logging in again reloads the page ----
  const kept = () => evaluate(`Object.keys(sessionStorage).filter(k => k.startsWith('elderos_profile_draft')).length`);
  await check('unsaved choices come back after logging in again, and Cancel drops them', async () => {
    await asOwner('Lowercase');
    const before = await classes();
    await openEditor();
    await pick('theme_diamond'); await choose(0, 'clueTotal');
    await failNext('unauthorized');
    await save();
    await waitFor(`document.getElementById('nav-login-modal').classList.contains('active')`, 'the login window');
    await asOwner('Lowercase');
    same(await isOpen(), true, 'open');
    ok((await classes()).includes('ps-theme-diamond'), 'the theme was lost');
    ok((await cards()).startsWith('Clues Completed'), 'the showcase was lost');
    await press('Escape');
    same(await classes(), before);
    same(await kept(), 0, 'kept drafts');
    same(await evaluate(`document.activeElement.id`), 'customise-btn');
  });
  await check('a kept draft is not used for another player or after 30 minutes, and a save clears it', async () => {
    const store = (age) => evaluate(`sessionStorage.setItem('elderos_profile_draft:lowercase', JSON.stringify({ user: 'lowercase', at: Date.now() - ${age}, changes: { kinds: { theme: 'theme_diamond' }, slots: {} } }))`);
    await store(0);
    await asOwner('Nopicks');
    same(await isOpen(), false, 'open for someone else');
    await store(31 * 60_000);
    await asOwner('Lowercase');
    same(await isOpen(), false, 'open after 31 minutes');
    await store(0);
    await asOwner('Lowercase');
    same(await isOpen(), true, 'open');
    await save();
    await waitFor(`!${IS_OPEN}`, 'the panel to close');
    same(await kept(), 0, 'kept drafts');
  });

  const setCatalogue = (kinds) => fetch(`${SITE}/__catalogue?kinds=${kinds}`);
  await check('what a partial catalogue hid is back after logging in again, with no note', async () => {
    await setCatalogue('theme');
    await asOwner('Freshruby');
    await openEditor();
    ok((await evaluate(`document.querySelector('.ed-removed').textContent`)).endsWith(': frame_gold, name_sunset'), 'no note at first');
    await choose(1, 'playtime');
    await failNext('unauthorized');
    await save();
    await waitFor(`document.getElementById('nav-login-modal').classList.contains('active')`, 'the login window');
    await setCatalogue('all');
    await asOwner('Freshruby');
    same(await isOpen(), true, 'open');
    same(await evaluate(`document.querySelector('.ed-removed') === null`), true, 'no note');
    await save();
    await waitFor(`!${IS_OPEN}`, 'the panel to close');
    same(JSON.parse((await puts()).at(-1)), { banner: null, frame: 'frame_gold', theme: 'theme_ruby', pattern: null, nameStyle: 'name_sunset',
      effect: null, showcase: ['totalLevel', 'playtime'] });
  });
  await check('an empty catalogue: no button, and openEditor refuses', async () => {
    await setCatalogue('none');
    await visit('/__login?name=Unpinned', READY);
    await evaluate(`Profile.refresh('overview')`);
    same(await evaluate(`!!document.querySelector('.pf-pin')`), true, 'pin box');
    same(await evaluate(`document.querySelectorAll('#customise-btn, .pf-customise').length`), 0, 'buttons');
    await evaluate(`Profile.openEditor()`);
    same(await isOpen(), false, 'open');
    same(await evaluate(`document.querySelector('.profile-toast').textContent`), "Your profile style can't be loaded right now. Try again in a minute.");
    await setCatalogue('all');
  });

  // ---- motion ----
  await check('swatches out of view stand still, and Prismatic runs in the theme group only', async () => {
    await asOwner('Freebie');
    await openEditor();
    const states = (group) => evaluate(`[...new Set(document.querySelector('[data-group="${group}"]').getAnimations({ subtree: true }).map(a => a.playState))].join()`);
    await waitFor(`document.querySelector('[data-group="effect"] .ed-still')`, 'the watcher');
    same(await states('effect'), 'paused', 'effects out of view');
    await evaluate(`document.querySelector('[data-group="effect"]').scrollIntoView()`);
    await waitFor(`!document.querySelector('[data-group="effect"] .ed-still')`, 'the watcher');
    same(await states('effect'), 'running', 'effects in view');
    await waitFor(`document.querySelector('[data-group="theme"] .ed-still')`, 'the watcher');
    same(await states('theme'), 'paused', 'themes out of view');
    await press('Escape');
    await asOwner('Ascendant');
    await openEditor();
    await pick('theme_prismatic');
    same(await evaluate(`[...new Set(document.querySelector('.ed').getAnimations({ subtree: true }).filter(a => a.animationName === 'ps-hue').map(a => a.effect.target.closest('.ed-group').dataset.group))].join()`), 'theme');
    await press('Escape');
  });

  // ---- staff looks ----
  await check('staff: an administrator is offered the Warden set only, the owner every staff set, each tagged Staff and free to pick', async () => {
    const STAFF = `[...document.querySelectorAll('.ed-swatch')].filter(s => s.querySelector('.ed-staff'))`;
    await asOwner('Wardena');
    same(await classes(), 'ps-frame-warden ps-name-warden ps-theme-warden');
    await openEditor();
    same(await evaluate(`${STAFF}.map(s => s.querySelector('.ed-pick').dataset.id).sort().join()`), 'frame_warden,name_warden,theme_warden');
    ok(await evaluate(`${STAFF}.every(s => !s.querySelector('.ed-pick').disabled && !s.querySelector('.ed-lock'))`), 'a staff look is locked for its own rank');
    await asOwner('Sovran');
    await openEditor();
    same(await evaluate(`${STAFF}.length`), 17);
    ok(await evaluate(`${STAFF}.every(s => !s.querySelector('.ed-pick').disabled && !s.querySelector('.ed-lock'))`), 'a staff look is locked for the owner');
    await pick('theme_regent');
    ok((await classes()).includes('ps-theme-regent'), 'the owner could not try the co-owner theme');
    if (process.env.STAFF_SHOT) {
      await evaluate(`document.querySelector('.ed-pick[data-id="theme_warden"]').scrollIntoView({ block: 'start' })`);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(process.env.STAFF_SHOT, Buffer.from(shot.result.data, 'base64'));
    }
    await pick('theme_sovereign');
    await save();
    await waitFor(`!${IS_OPEN}`, 'the panel to close');
    ok((await classes()).includes('ps-theme-sovereign'));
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
    same(seen.length, 42, 'presets'); // none of the 17 staff looks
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
    await visit('/__login?name=Unavailable', READY);
    same(await evaluate(`document.querySelectorAll('#customise-btn, .pf-customise').length`), 0, 'buttons');
    await evaluate(`Profile.openEditor()`);
    same(await isOpen(), false, 'open');
    same(await evaluate(`document.querySelector('.profile-toast').textContent`), "Your profile style can't be loaded right now. Try again in a minute.");
  });
  await check('another logged-in player has no button', async () => {
    await visit('/__login?name=Freebie', READY);
    await visit(`/Ascendant${API}`, READY);
    same(await evaluate(`document.querySelectorAll('#customise-btn, .pf-customise').length`), 0, 'buttons');
    same(await evaluate(`typeof Profile.openEditor`), 'undefined');
  });
  await check('a visitor has no button', async () => {
    await asVisitor(`/Nopicks${API}`);
    same(await evaluate(`document.querySelectorAll('#customise-btn, .pf-customise').length`), 0, 'buttons');
  });

  // ---- the page itself ----
  await check('Overview follows the chosen theme, the other tabs keep the rank colour, and empty collection logs are left out', async () => {
    await visit(`/Themed${API}`, READY);
    const accent = (tab) => evaluate(`getComputedStyle(document.getElementById('tab-${tab}')).getPropertyValue('--rank-primary').trim()`);
    same(await accent('overview'), '#3ddc84', 'Overview (Emerald theme)');
    same(await accent('progress'), '#f87171', 'Progress (Ruby rank)');
    await evaluate(`location.hash = 'progress'`);
    await waitFor(`document.querySelector('.pf-logs')`, 'the collection log');
    same(await evaluate(`document.querySelector('.pf-logs').textContent.includes('Loot Casket')`), false, 'empty log shown');
  });

  // ---- phone ----
  await check('phone: the search box on the landing page keeps its height', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 1, mobile: true });
    await visit(`/${API}`, `document.getElementById('landing-search')`);
    same(await evaluate(`document.getElementById('landing-search').offsetHeight`), 46);
  });
  await check('phone: a full-screen sheet that steps aside for the preview', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 1, mobile: true });
    await asOwner('Ascendant');
    await openEditor();
    same(await evaluate(`Math.round(document.querySelector('.ed-panel').getBoundingClientRect().width)`), 360, 'panel width');
    same(await evaluate(`document.querySelector('.ed-jump').className`), 'ed-jump ed-more-right', 'edge fade');
    await evaluate(`document.querySelector('.ed-jump').scrollLeft = 999`);
    await waitFor(`document.querySelector('.ed-jump').className === 'ed-jump ed-more-left'`, 'the fade on the other side');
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

  await check('landing: rank icons in front of a name, the XP rate crest after it', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await visit(`/${API}`, `document.querySelector('.liked-card')`);
    const around = (selector) => evaluate(`[...document.querySelectorAll(${js(selector)})].map(n => [...n.children].map(c => c.tagName === 'IMG' ? c.title : '[' + c.textContent + ']').join(' '))`);
    same(await around('.liked-name'), ['Owner Ironman Sapphire [Ashenvale] Challenger 3x XP rate', '[Oskren]']);
    same(await around('.online-name'), ['Admin Onyx [Saelith] Adventurer 10x XP rate']);
    same(await around('.newest-name'), ['Hardcore Ironman [Littlefen]']);
    same(await evaluate(`[...document.querySelectorAll('.landing-body img')].every(i => i.complete && i.naturalWidth > 0)`), true, 'icons load');
  });

  await check('landing: Recently Active says when, with no "online" dot', async () => {
    same(await evaluate(`document.querySelector('.online-status').textContent.trim()`), '3h ago');
    same(await evaluate(`document.querySelectorAll('.online-dot').length`), 0);
  });

  await check('landing: names are suggested as you type, and picking one opens the profile', async () => {
    const type = async (text) => {
      await evaluate(`(() => { const i = document.getElementById('landing-search'); i.focus(); i.value = ${js(text)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    };
    const rows = () => evaluate(`[...document.querySelectorAll('.name-suggest:not([hidden]) .name-suggest-row')].map(r => r.querySelectorAll('img').length + ' ' + r.textContent)`);
    await type('as');
    await waitFor(`document.querySelector('.name-suggest:not([hidden]) .name-suggest-row')`, 'suggestions');
    same(await rows(), ['3 Ashenvale', '0 Ashfall']);
    await type('a');
    same(await rows(), [], 'one letter');
    await type('ash');
    await waitFor(`document.querySelector('.name-suggest:not([hidden]) .name-suggest-row')`, 'suggestions again');
    await press('ArrowDown');
    await press('ArrowDown');
    same(await evaluate(`document.querySelector('.name-suggest-row.active').textContent`), 'Ashfall');
    // The profile itself would ask the real Hub: note where the page wants to go and stay
    await evaluate(`navigation.addEventListener('navigate', e => { window.__went = new URL(e.destination.url).pathname; e.preventDefault(); })`);
    await press('Enter');
    same(await evaluate(`window.__went`), '/Ashfall');
    same(await evaluate(`document.querySelector('.name-suggest').hidden`), true, 'list closed');
  });

  await check('profile: Compare opens the hiscores comparison with this player', async () => {
    await asVisitor(`/Ascendant${API}`);
    const href = await evaluate(`document.querySelector('.profile-compare-btn').href`);
    ok(/^https:\/\/hiscores\.elderos\.io\/\?compare=/.test(href), href);
  });

  await check('no console errors or CSP violations', async () => same(problems, []));
}

let code = 2;
try {
  await run();
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
  code = failed ? 1 : 0;
} catch (e) {
  console.error('FAIL  the run stopped:', e);
} finally {
  await finish(code);
}
