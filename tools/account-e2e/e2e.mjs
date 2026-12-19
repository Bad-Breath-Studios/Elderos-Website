// End-to-end run of account.elderos.io pages in headless Chrome against a local Hub.
// usage: node e2e.mjs <chrome.exe> [siteBase=http://127.0.0.1:8711]
// Needs: serve.py running, and a local Hub on http://localhost:8084 with DATABASE_API + API_SERVICES.
// Registers one throwaway account (e2e + random); the Hub allows 3 registrations per IP per hour.
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const chromePath = process.argv[2];
const SITE = process.argv[3] || 'http://127.0.0.1:8711';
const DEBUG_PORT = 9341;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Console noise that is expected and not a failure:
// - the navbar's launcher bridge probe (localhost:47015, 47321) is blocked by CSP on every site by design
// - 'network' log entries are the browser reporting 4xx responses the test provokes on purpose
const IGNORE = [/localhost:4(7321|7015)/, /favicon\.ico/];

const profile = mkdtempSync(join(tmpdir(), 'account-e2e-'));
const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${DEBUG_PORT}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });

let wsUrl;
for (let i = 0; i < 50 && !wsUrl; i++) {
  try {
    wsUrl = (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json())
      .find((t) => t.type === 'page')?.webSocketDebuggerUrl;
  } catch { /* not up yet */ }
  if (!wsUrl) await sleep(200);
}
if (!wsUrl) { console.error('Chrome did not start'); chrome.kill(); process.exit(2); }

const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r));
let nextId = 0;
const pending = new Map();
const problems = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  let text = null;
  if (m.method === 'Log.entryAdded' && m.params.entry.source !== 'network' && m.params.entry.level === 'error') {
    text = `[${m.params.entry.source}] ${m.params.entry.text}`;
  }
  if (m.method === 'Runtime.exceptionThrown') {
    text = `[exception] ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`;
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    text = `[console.error] ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`;
  }
  if (text && !IGNORE.some((re) => re.test(text))) problems.push(text);
});
const send = (method, params = {}) => new Promise((r) => {
  const i = ++nextId; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params }));
});
async function evaluate(expr) {
  const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  return res.result?.exceptionDetails ? undefined : res.result?.result?.value;
}
await send('Log.enable'); await send('Runtime.enable'); await send('Page.enable');

async function waitFor(expr, label, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    let v;
    try { v = await evaluate(`(() => { try { return !!(${expr}); } catch (e) { return false; } })()`); } catch { v = false; }
    if (v) return;
    await sleep(150);
  }
  throw new Error(`timed out waiting for: ${label}`);
}

async function goto(path) {
  await send('Page.navigate', { url: SITE + path });
  await sleep(300);
  await waitFor(`document.readyState === 'complete' && document.documentElement.style.visibility !== 'hidden'`, `load ${path}`);
}

const js = (v) => JSON.stringify(v);
const fill = (id, value) => evaluate(`document.getElementById(${js(id)}).value = ${js(value)}`);
const submit = (formId) => evaluate(`document.getElementById(${js(formId)}).requestSubmit()`);
const click = (id) => evaluate(`document.getElementById(${js(id)}).click()`);
const visible = (id) => `(document.getElementById(${js(id)}) && !document.getElementById(${js(id)}).hidden)`;
const text = (id) => evaluate(`document.getElementById(${js(id)}).textContent`);

// --- TOTP (RFC 6238, SHA1, 6 digits, 30 s) — waits for a fresh time step per use so codes are never reused
function base32(s) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of s.replace(/=+$/, '').toUpperCase()) {
    const v = A.indexOf(c);
    if (v >= 0) bits += v.toString(2).padStart(5, '0');
  }
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
function totp(secret, step) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', base32(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = (((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000;
  return String(n).padStart(6, '0');
}
let lastStep = -1;
async function freshCode(secret) {
  let step = Math.floor(Date.now() / 30000);
  while (step <= lastStep) { await sleep(1000); step = Math.floor(Date.now() / 30000); }
  lastStep = step;
  return totp(secret, step);
}

async function login(username, password, secret) {
  await goto('/');
  await waitFor(visible('logged-out'), 'logged-out panel');
  await click('login-btn');
  await waitFor(`document.getElementById('nav-login-modal').classList.contains('active')`, 'login modal open');
  await fill('nav-login-username', username);
  await fill('nav-login-password', password);
  await submit('nav-login-form');
  if (secret) {
    await waitFor(`document.getElementById('nav-login-step-2fa').style.display !== 'none'`, '2FA step');
    const c = await freshCode(secret);
    await evaluate(`document.querySelectorAll('.nav-2fa-digit').forEach((d, i) => { d.value = ${js(c)}[i]; })`);
    await submit('nav-2fa-form');
  }
  await waitFor(`typeof Auth !== 'undefined' && Auth.isLoggedIn() && ${visible('logged-in')}`, 'logged in dashboard');
}

async function logout() {
  await evaluate('Auth.logout()');
  await sleep(500);
  await waitFor(`document.readyState === 'complete' && !Auth.isLoggedIn()`, 'logged out');
}

const results = [];
async function step(name, fn) {
  try { await fn(); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', `${name}: ${e.message}`]); throw e; }
}

const suffix = Math.random().toString(36).slice(2, 8);
const USER = `e2e${suffix}`;
const EMAIL = `e2e+${suffix}@example.com`;
const P1 = `first-${suffix}`, P2 = `second-${suffix}`, P3 = `third-${suffix}`;
let secret = null;

try {
  await step('register logs straight in', async () => {
    await goto('/register');
    await fill('reg-username', USER); await fill('reg-email', EMAIL);
    await fill('reg-password', P1); await fill('reg-confirm', P1);
    await submit('register-form');
    await waitFor(`location.pathname === '/' && ${visible('logged-in')} && document.getElementById('acc-username').textContent === ${js(USER)}`, 'dashboard after register');
  });

  await step('register redirects to the dashboard when logged in', async () => {
    await goto('/register');
    await waitFor(`location.pathname === '/'`, 'register redirects when logged in');
  });

  await step('wrong current password is a form error, not a logout', async () => {
    await goto('/');
    await waitFor(visible('logged-in'), 'dashboard');
    await fill('pw-current', 'not-my-password'); await fill('pw-new', P2); await fill('pw-confirm', P2);
    await submit('password-form');
    await waitFor(`${visible('password-error')} && /incorrect/i.test(document.getElementById('password-error').textContent)`, 'incorrect password error');
    if (!(await evaluate('Auth.isLoggedIn()'))) throw new Error('was logged out');
  });

  await step('display name change without Eldercoins shows the Hub error', async () => {
    await fill('name-new', `n${suffix}`);
    await submit('name-form');
    await waitFor(`${visible('name-error')} && document.getElementById('name-error').textContent.length > 0`, 'name error');
  });

  await step('change password', async () => {
    await fill('pw-current', P1); await fill('pw-new', P2); await fill('pw-confirm', P2);
    await submit('password-form');
    await waitFor(visible('password-success'), 'password changed');
  });

  await step('log in with the new password', async () => {
    await logout();
    await login(USER, P2, null);
  });

  await step('set up 2FA (QR shown, backup codes shown)', async () => {
    await goto('/#security');
    await waitFor(visible('tfa-off'), '2FA off section');
    await click('tfa-setup-btn');
    await waitFor(`${visible('tfa-setup')} && document.getElementById('tfa-qr').src.startsWith('data:image/svg+xml;base64,')`, 'QR shown');
    secret = (await text('tfa-secret')).replace(/\s+/g, '');
    if (!/^[A-Z2-7]{16,}$/.test(secret)) throw new Error(`unexpected secret ${secret}`);
    await fill('tfa-code', await freshCode(secret));
    await submit('tfa-verify-form');
    await waitFor(`${visible('tfa-backup')} && document.querySelectorAll('#backup-list li').length > 0`, 'backup codes');
    await click('backup-done-btn');
    await waitFor(`${visible('tfa-on')} && document.getElementById('acc-2fa').textContent === 'On'`, '2FA on section and tile');
  });

  await step('log in with 2FA', async () => {
    await logout();
    await login(USER, P2, secret);
    await waitFor(`document.getElementById('acc-2fa').textContent === 'On'`, '2FA shown as On');
  });

  await step('reset password with the authenticator', async () => {
    await logout();
    await goto('/forgot-password');
    await click('method-2fa');
    await waitFor(visible('totp-method'), '2FA method shown');
    await fill('fp2-username', USER); await fill('fp2-code', await freshCode(secret));
    await fill('fp2-new', P3); await fill('fp2-confirm', P3);
    await submit('totp-reset-form');
    await waitFor(visible('reset-done'), 'reset done');
  });

  await step('email reset request shows the neutral message', async () => {
    await goto('/forgot-password');
    await fill('fp-email', EMAIL);
    await submit('email-request-form');
    await waitFor(`${visible('email-request-note')} && document.getElementById('fp-reset-email').value === ${js(EMAIL)}`, 'neutral note');
  });

  await step('log in with the reset password and 2FA', async () => {
    await login(USER, P3, secret);
  });

  await step('turn 2FA off', async () => {
    await goto('/#security');
    await waitFor(visible('tfa-on'), '2FA on section');
    await click('tfa-manage-btn');
    await waitFor(visible('tfa-manage'), 'manage forms');
    await fill('tfa-disable-code', await freshCode(secret));
    await submit('tfa-disable-form');
    await waitFor(`${visible('tfa-off')} && ${visible('tfa-status')} && document.getElementById('acc-2fa').textContent === 'Off'`, '2FA off again');
  });

  await step('Discord result banners', async () => {
    const cases = [
      ['/?discord=linked', 'success', /now linked/],
      ['/?discord=cancelled', 'neutral', /nothing was changed/],
      ['/?discord=error&reason=already_linked', 'error', /already linked to a different/],
      ['/?discord=error&reason=bogus', 'error', /Something went wrong on our side/],
    ];
    for (const [path, state, re] of cases) {
      await goto(path);
      await waitFor(`${visible('discord-banner')} && document.getElementById('discord-banner').dataset.state === ${js(state)}`, `banner ${path}`);
      const msg = await text('discord-banner-message');
      if (!re.test(msg)) throw new Error(`${path}: message "${msg}"`);
      if (await evaluate('location.search') !== '') throw new Error(`${path}: query string not cleared`);
    }
  });

  await step('logged out: the old /security page redirects to the dashboard login', async () => {
    await logout();
    await goto('/security');
    await waitFor(`location.pathname === '/' && location.hash === '#security' && ${visible('logged-out')}`, 'redirected to /#security');
  });

  await step('clean URL with trailing slash loads styles', async () => {
    await goto('/register/');
    await waitFor(`getComputedStyle(document.querySelector('.account-main')).maxWidth === '760px'`, 'account.css applied');
  });
} catch {
  // the failing step is already recorded
} finally {
  for (const [status, name] of results) console.log(`${status}  ${name}`);
  if (problems.length) {
    console.log('\nConsole errors / CSP violations:');
    for (const p of problems) console.log('  ' + p);
  }
  ws.close();
  chrome.kill();
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* chrome may still hold files */ }
  const failed = results.some(([s]) => s === 'FAIL') || problems.length > 0;
  console.log(failed ? '\nE2E FAILED' : `\nE2E PASSED (${results.length} steps, account ${USER})`);
  process.exit(failed ? 1 : 0);
}
