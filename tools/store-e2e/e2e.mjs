// End-to-end run of store.elderos.io in headless Chrome against a LOCAL Hub and the local elderos_main.
// usage: DBPW=<local db password> node e2e.mjs <chrome.exe> [siteBase=http://127.0.0.1:8721]
// Needs: serve.py running (port 8721) and a local Hub on http://localhost:8084 (see README). Never run against production.
// Registers one throwaway account (st + random); the Hub allows 3 registrations per IP per hour.
import { spawn, execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const chromePath = process.argv[2];
const SITE = process.argv[3] || 'http://127.0.0.1:8721';
const DEBUG_PORT = 9351;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Console noise that is expected and not a failure:
// - the navbar's launcher bridge probe (localhost:47015, 47321) is blocked by CSP on every site by design
// - 'network' log entries are the browser reporting 4xx responses the test provokes on purpose
const IGNORE = [/localhost:4(7321|7015)/, /favicon\.ico/];

if (!process.env.DBPW) { console.error('DBPW (local DB password) is not set'); process.exit(2); }
const profile = mkdtempSync(join(tmpdir(), 'store-e2e-'));
const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${DEBUG_PORT}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1366,900', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });

let ws;
let cleaned = false;
async function cleanup() { // kill Chrome, wait until it has exited, then remove its profile
  if (cleaned) return;
  cleaned = true;
  try { ws?.close(); } catch { /* already closed */ }
  if (chrome.exitCode === null && chrome.signalCode === null) {
    const exited = new Promise((r) => chrome.once('exit', r));
    chrome.kill();
    await Promise.race([exited, sleep(10000)]);
  }
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  catch (e) { console.error('could not remove ' + profile + ': ' + e.code); }
}
let exitCode = 1;
try {

let wsUrl;
for (let i = 0; i < 50 && !wsUrl; i++) {
  try {
    wsUrl = (await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json())
      .find((t) => t.type === 'page')?.webSocketDebuggerUrl;
  } catch { /* not up yet */ }
  if (!wsUrl) await sleep(200);
}
if (!wsUrl) { console.error('Chrome did not start'); exitCode = 2; throw new Error('Chrome did not start'); }

ws = new WebSocket(wsUrl);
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


let failed = false;
const SKIP = (reason) => ({ skip: reason });
async function step(name, fn) {
  let result;
  try { result = await fn(); }
  catch (e) { failed = true; console.log(`FAIL  ${name}: ${e.message}`); throw e; }
  if (result && result.skip) console.log(`SKIP  ${name} (${result.skip})`); // not a failure, but not a pass either
  else console.log(`PASS  ${name}`);
}

// ---- store-specific helpers ----
const API = 'http://localhost:8084';
const PSQL = 'C:/Program Files/PostgreSQL/18/bin/psql.exe';
const sql = (q) => execFileSync(PSQL, ['-h', '127.0.0.1', '-U', 'elderos_user', '-d', 'elderos_main', '-tAc', q],
  { env: { ...process.env, PGPASSWORD: process.env.DBPW }, encoding: 'utf8' }).trim();

async function signedWebhook(sessionId, accountId, items, { type = 'checkout.session.completed', extraMetadata = {} } = {}) {
  const payload = JSON.stringify({ id: 'evt_e2e_' + Math.random().toString(36).slice(2), object: 'event', api_version: '2024-06-20',
    created: Math.floor(Date.now() / 1000), type,
    data: { object: { id: sessionId, object: 'checkout.session', payment_status: 'paid', payment_intent: 'pi_e2e',
      metadata: { accountId: String(accountId), items, ...extraMetadata } } } });
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', 'whsec_local_e2e').update(`${t}.${payload}`).digest('hex');
  const res = await fetch(`${API}/api/stripe/webhook`, { method: 'POST', body: payload,
    headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${t},v1=${sig}` } });
  return res.status;
}

const rnd = Math.random().toString(36).slice(2, 8);
const username = 'st' + rnd;
const reg = await (await fetch(`${API}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username, email: `${username}@example.test`, password: 'e2e-' + rnd + '-pass' }) })).json();
if (!reg.token) { console.error('register failed', reg.message); exitCode = 2; throw new Error('register failed'); }
const accountId = Number(sql(`select id from accounts where username = '${username}'`));
const balance = () => Number(sql(`select eldercoin_balance from accounts where id = ${accountId}`));
const loginInPage = () => evaluate(`Auth.storeLogin(${js(reg.token)}, ${js(reg.account)}); location.reload(); true`);
const reload = async () => { await send('Page.reload'); await sleep(300); await waitFor(`document.readyState === 'complete'`, 'reload'); };
const count = (sel) => evaluate(`document.querySelectorAll(${js(sel)}).length`);
const otherSession = 'cs_test_e2e_other_' + rnd;

try {
  await step('logged out: only the login card, nothing loaded', async () => {
    await goto('/');
    await waitFor(visible('store-gate'), 'login card');
    if (!(await evaluate(`document.getElementById('store-app').hidden`))) throw new Error('store shown logged out');
    if (await count('.product-card, .store-tab, .package-card') !== 0) throw new Error('store content rendered logged out');
    await sleep(500);
    const asked = await evaluate(`performance.getEntriesByType('resource').some(e => e.name.includes('/api/store/'))`);
    if (asked) throw new Error('store API called while logged out');
    const links = await evaluate(`[...document.querySelectorAll('#store-gate a')].map(a => a.href)`);
    if (!links.includes('https://account.elderos.io/register') || !links.includes('https://account.elderos.io/forgot-password')) {
      throw new Error('gate links: ' + links);
    }
    await evaluate(`document.querySelector('#store-gate .login-gate-btn').click(); true`);
    await waitFor(`document.getElementById('nav-login-modal').classList.contains('active')`, 'navbar login window');
    const forgot = await evaluate(`(() => { const a = document.querySelector('#nav-login-form .nav-login-forgot'); return a && a.href; })()`);
    if (forgot !== 'https://account.elderos.io/forgot-password') throw new Error('navbar forgot link: ' + forgot);
    await evaluate(`document.getElementById('nav-login-close').click(); true`);
  });

  await step('log in: the store loads with tabs', async () => {
    await loginInPage();
    await sleep(500);
    await waitFor(visible('store-app'), 'store shown');
    await waitFor(`document.querySelectorAll('.store-tab').length >= 3`, 'tabs');
    if (!(await evaluate(`document.getElementById('store-gate').hidden`))) throw new Error('login card still shown');
    const tabs = await evaluate(`[...document.querySelectorAll('.store-tab')].map(b => b.dataset.tab)`);
    if (tabs[0] !== 'featured' || tabs[tabs.length - 1] !== 'eldercoins') throw new Error('tabs: ' + tabs);
    await waitFor(visible('balance-pill'), 'balance pill');
    const csp = await evaluate(`fetch('/').then(r => r.headers.get('content-security-policy') || '')`);
    if (!/img-src[^;]*https:\/\/cdn\.discordapp\.com/.test(csp)) throw new Error('CSP img-src does not allow Discord avatars');
  });

  await step('category tab: search, world filter, sort', async () => {
    // prefer a category that has a world-restricted product so the world filter can be checked for real
    const cat = await evaluate(`(() => {
      const cats = Store.state.tabs.filter(t => !['featured','limited','eldercoins'].includes(t));
      const restricted = Store.state.products.find(p => Array.isArray(p.worlds) && p.worlds.length && !p.worlds.includes('all') && cats.includes(p.category));
      return restricted ? restricted.category : cats[0];
    })()`);
    await goto('/#' + cat);
    await waitFor(`document.querySelectorAll('#category-grid .product-card').length > 0`, 'grid');
    const look = await evaluate(`['filter-world', 'filter-sort'].map(id => {
      const s = document.getElementById(id);
      return [getComputedStyle(s).appearance, s.parentElement.className].join(' ');
    })`);
    if (look.some(l => l !== 'none select-wrap')) throw new Error('dropdowns not restyled: ' + look);
    const all = await count('#category-grid .product-card');
    const worlds = await evaluate(`[...new Set(Store.state.products.filter(p => p.category === ${js(cat)}).flatMap(p => Array.isArray(p.worlds) ? p.worlds : []))].filter(w => w !== 'all')`);
    if (!worlds.length) throw new Error('no world-restricted product in category ' + cat + ' to test the world filter with');
    let narrowed = false;
    for (const w of worlds) {
      await evaluate(`(() => { const s = document.getElementById('filter-world'); s.value = ${js(w)}; s.dispatchEvent(new Event('change')); })()`);
      const want = await evaluate(`Store.state.products.filter(p => p.category === ${js(cat)} && (!Array.isArray(p.worlds) || !p.worlds.length || p.worlds.includes('all') || p.worlds.includes(${js(w)}))).map(p => p.id).sort()`);
      const got = await evaluate(`[...document.querySelectorAll('#category-grid .product-card')].map(c => c.dataset.productId).sort()`);
      if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`world ${w}: shown ${got} expected ${want}`);
      if (got.length < all) narrowed = true;
    }
    if (!narrowed) throw new Error('world filter never changed the product set');
    await evaluate(`(() => { const s = document.getElementById('filter-world'); s.value = 'all'; s.dispatchEvent(new Event('change')); })()`);
    if (await count('#category-grid .product-card') !== all) throw new Error('all worlds did not restore the full set');
    await evaluate(`(() => { const i = document.getElementById('filter-search'); i.value = 'zzzz-no-match'; i.dispatchEvent(new Event('input')); })()`);
    await waitFor(visible('category-empty'), 'empty state');
    await evaluate(`(() => { const i = document.getElementById('filter-search'); i.value = ''; i.dispatchEvent(new Event('input')); })()`);
    await evaluate(`(() => { const s = document.getElementById('filter-sort'); s.value = 'price-asc'; s.dispatchEvent(new Event('change')); })()`);
    const prices = await evaluate(`[...document.querySelectorAll('#category-grid .price-now')].map(n => Number(n.textContent.replace(/,/g, '')))`);
    if (prices.length !== all || prices.some((p, i) => i && p < prices[i - 1])) throw new Error('sort: ' + prices);
  });

  await step('details window adds to the cart, cart survives reload', async () => {
    await evaluate(`document.querySelector('#category-grid .product-card').click()`);
    await waitFor(visible('product-modal'), 'modal');
    await click('pm-qty-plus');
    await click('pm-add');
    await waitFor(`document.getElementById('product-modal').hidden`, 'modal closed');
    if (await evaluate(`Carts.items.count()`) !== 2) throw new Error('cart count');
    await reload();
    await waitFor(`Store.state.products.length > 0`, 'store reloaded');
    if (await evaluate(`Carts.items.count()`) !== 2) throw new Error('cart lost on reload');
    await waitFor(`document.getElementById('cart-count').textContent === '2'`, 'badge after reload');
  });

  await step('limited tab follows the event window', async () => {
    const active = await evaluate(`StoreModel.isEventActive(Store.state.eventConfig, Date.now())`);
    const hasTab = await evaluate(`Store.state.tabs.includes('limited')`);
    if (active !== hasTab) throw new Error(`event active ${active} but tab ${hasTab}`);
    if (active) {
      await goto('/#limited');
      await waitFor(`document.querySelectorAll('#event-countdown .cd-part').length === 4`, 'countdown');
      await waitFor(`document.querySelectorAll('#event-stats .event-stat').length === 4`, 'stats');
    }
  });

  await step('logged in with 0 coins: checkout blocked with the shortfall', async () => {
    await goto('/#featured');
    await waitFor(`Store.state.balance === 0`, 'balance loaded');
    await click('cart-btn');
    await waitFor(`${visible('cart-panel')} && ${visible('cart-pane-items')}`, 'cart open on Items');
    await waitFor(visible('items-cart-short'), 'short message');
    if (!(await evaluate(`document.getElementById('items-checkout-btn').disabled`))) throw new Error('checkout enabled');
    await evaluate(`CartPanels.close(); true`);
    const btn = await evaluate(`(() => { const b = document.getElementById('nav-user-btn'); return b && [b.getAttribute('aria-label'), b.getAttribute('aria-haspopup'), b.title]; })()`);
    if (!btn || btn[0] !== 'Account menu' || btn[1] !== 'menu' || btn[2] !== username) throw new Error('account button name: ' + JSON.stringify(btn));
  });

  await step('item checkout succeeds and updates the balance', async () => {
    sql(`update accounts set eldercoin_balance = 1000000 where id = ${accountId}`);
    await reload(); // same URL + hash would not reload, so the new balance would not be fetched
    await waitFor(visible('balance-pill'), 'balance');
    await waitFor(`Store.state.balance === 1000000`, 'balance loaded');
    await evaluate(`Checkout.openItems()`);
    await waitFor(visible('checkout-modal'), 'checkout modal');
    // the cart changes while the window is open: the window (and what it sends) follows
    const first = await evaluate(`Carts.items.lines()[0].productId`);
    await evaluate(`Carts.items.add(${js(first)}, 1); true`);
    const total = await evaluate(`Products.cartItemsTotal()`);
    if (!(total > 0)) throw new Error('cart total ' + total);
    await waitFor(`document.getElementById('checkout-total').textContent === StoreModel.formatCoins(${total}) + ' coins'`, 'window re-rendered');
    const before = balance();
    await click('checkout-confirm');
    await waitFor(visible('checkout-done'), 'purchase complete');
    if (await evaluate(`Carts.items.count()`) !== 0) throw new Error('cart not cleared');
    if (balance() !== before - total) throw new Error(`deducted ${before - balance()}, cart total ${total}`);
    const shown = await evaluate(`Number(document.getElementById('balance-amount').textContent.replace(/,/g, ''))`);
    if (shown !== balance()) throw new Error(`balance shown ${shown} vs db ${balance()}`);
    const doneText = await evaluate(`document.querySelector('#checkout-done p').textContent`);
    if (doneText !== 'Log in to a game world and type ::claim to collect your items.') throw new Error('purchase message: ' + doneText);
    const rows = sql(`select coalesce(items::text, 'NULL') || '|' || coalesce(array_to_string(worlds, ','), 'NULL') || '|' || delivered from item_purchases where account_id = ${accountId} order by id`)
      .trim().split(/\r?\n/).filter(Boolean);
    if (!rows.length) throw new Error('no purchase rows');
    for (const row of rows) {
      const [items, worlds, delivered] = row.split('|');
      if (!items.startsWith('[{"id": ') || !/^(economy|pvp)(,(economy|pvp))?$/.test(worlds) || delivered !== 'false') {
        throw new Error('purchase row snapshot: ' + row);
      }
    }
    const refused = await evaluate(`StoreApi.purchaseBatch([{ productId: 'prestigious-graceful', quantity: 1 }]).then(() => 'bought', e => e.message)`);
    if (!refused.startsWith("This item isn't available yet")) throw new Error('product without items: ' + refused);
    if (sql(`select count(*) from item_purchases where account_id = ${accountId}`).trim() !== String(rows.length)) throw new Error('refused purchase wrote a row');
  });

  await step('eldercoins tab: add two packages to the coin cart', async () => {
    await goto('/#eldercoins');
    await waitFor(`document.querySelectorAll('.package-card').length > 1`, 'packages');
    if (await count('.coins-points li > svg.point-icon') !== 3) throw new Error('feature card icons missing');
    await evaluate(`document.querySelectorAll('.package-btn')[0].click(); document.querySelectorAll('.package-btn')[1].click(); true`);
    if (await evaluate(`Carts.coins.count()`) !== 2) throw new Error('coin cart');
    await waitFor(`document.getElementById('cart-count').textContent === String(Carts.items.count() + Carts.coins.count())`, 'cart badge');
  });

  await step('cart button opens the right tab and the tabs switch', async () => {
    await click('cart-btn');
    await waitFor(`${visible('cart-pane-coins')} && !${visible('cart-pane-items')}`, 'opens on Eldercoins on the Eldercoins page');
    const overlap = await evaluate(`(() => { const a = document.getElementById('cart-btn').getBoundingClientRect(), b = document.getElementById('cart-panel').getBoundingClientRect(); return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom); })()`);
    if (overlap) throw new Error('cart panel covers the cart button');
    if (await text('cart-tab-coins-count') !== '2') throw new Error('coins tab count');
    await click('cart-tab-items');
    await waitFor(`${visible('cart-pane-items')} && !${visible('cart-pane-coins')}`, 'switched to Items');
    if (!(await evaluate(visible('cart-panel')))) throw new Error('tab click closed the cart');
    if (await evaluate(`document.getElementById('cart-tab-items').getAttribute('aria-selected')`) !== 'true') throw new Error('aria-selected');
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); true`);
    await waitFor(`document.getElementById('cart-panel').hidden`, 'Escape closes');
    if (await evaluate(`document.getElementById('cart-btn').getAttribute('aria-expanded')`) !== 'false') throw new Error('aria-expanded');
    await goto('/#featured');
    await waitFor(`Store.state.tab === 'featured'`, 'featured tab');
    await click('cart-btn'); // items cart is empty after the purchase, coins has 2 -> Eldercoins
    await waitFor(visible('cart-pane-coins'), 'opens on Eldercoins when only coins are in the cart');
    await click('cart-btn');
    await waitFor(`document.getElementById('cart-panel').hidden`, 'button toggles closed');
  });

  await step('cancel page keeps the coin cart', async () => {
    await goto('/checkout/cancel');
    await waitFor(`document.getElementById('cancel-text')`, 'cancel text');
    await goto('/#eldercoins');
    if (await evaluate(`Carts.coins.count()`) !== 2) throw new Error('coin cart lost');
  });

  await step('success page shows coins once the webhook credits them', async () => {
    const ids = await evaluate(`Carts.coins.lines().map(l => l.packageId)`);
    const before = balance();
    const session = 'cs_test_e2e_' + rnd;
    if (await signedWebhook(session, accountId, `${ids[0]}:1,${ids[1]}:1`) !== 200) throw new Error('webhook rejected');
    const expected = Number(sql(`select sum(tokens + coalesce(bonus_tokens,0)) from token_packages where id in (${ids[0]}, ${ids[1]})`));
    if (balance() !== before + expected) throw new Error(`credited ${balance() - before}, expected ${expected}`);
    // what payWithCard saves before the redirect; then one more package is added (as if in another tab)
    await evaluate(`Carts.pending.save(Carts.coins.lines()); Carts.coins.add(${ids[0]}, 1); true`);
    await goto('/checkout/success?session_id=' + session);
    const shown = '+' + (await evaluate(`StoreModel.formatCoins(${expected})`));
    await waitFor(visible('result-success'), 'thank-you view', 20000);
    await waitFor(`document.getElementById('success-coins').textContent === ${js(shown)}`, 'count-up finished', 5000);
    if (await text('success-coins-sr') !== shown + ' Eldercoins') throw new Error('screen-reader amount: ' + await text('success-coins-sr'));
    if (await text('success-user') !== username) throw new Error('username: ' + await text('success-user'));
    const newBalance = await evaluate(`StoreModel.formatCoins(${balance()}) + ' Eldercoins'`);
    if (await text('success-balance') !== newBalance) throw new Error('balance: ' + await text('success-balance'));
    const art = await evaluate(`document.getElementById('success-image').getAttribute('src')`);
    if (art !== `/assets/eldercoins/package_${Math.max(ids[0], ids[1])}.png`) throw new Error('artwork: ' + art);
    if (!(await evaluate(`document.getElementById('result-title').hidden`))) throw new Error('old title still shown');
    const left = await evaluate(`JSON.stringify(Carts.coins.lines())`);
    if (left !== JSON.stringify([{ packageId: ids[0], quantity: 1 }])) throw new Error('coin cart after credit: ' + left);
    if (await evaluate(`localStorage.getItem('elderos_store_pending_checkout')`) !== null) throw new Error('pending record kept');
    await evaluate(`Carts.coins.clear(); true`);
    if (await signedWebhook(session, accountId, `${ids[0]}:1,${ids[1]}:1`) !== 200 || balance() !== before + expected) {
      throw new Error('re-sent webhook credited again');
    }
  });

  await step('success page with a bad session id', async () => {
    await goto('/checkout/success?session_id=bad%20id');
    await waitFor(`document.getElementById('result-title').textContent.includes("couldn't find")`, 'not found');
  });

  await step('success page for a payment on another account', async () => {
    const other = Number(sql(`select id from accounts where id <> ${accountId} limit 1`));
    if (!other) throw new Error('no other account in the local DB');
    sql(`insert into token_purchases (account_id, tokens_credited, amount_cents, stripe_session_id) values (${other}, 0, 0, '${otherSession}')`);
    await goto('/checkout/success?session_id=' + otherSession);
    await waitFor(`document.getElementById('result-title').textContent.includes("couldn't find")`, 'not found for other account', 5000);
  });

  await step('back from Stripe (back/forward cache) re-enables Pay with card', async () => {
    await goto('/#eldercoins');
    await waitFor(`document.querySelectorAll('.package-btn').length > 0`, 'packages');
    await evaluate(`document.querySelectorAll('.package-btn')[0].click(); document.getElementById('coins-pay-btn').disabled = true; true`);
    await evaluate(`window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); true`);
    if (await evaluate(`document.getElementById('coins-pay-btn').disabled`)) throw new Error('Pay with card still disabled');
  });

  await step('pay with card reaches Stripe when real test keys are configured', async () => {
    await goto('/#eldercoins');
    if (await evaluate(`Carts.coins.count()`) === 0) await evaluate(`document.querySelectorAll('.package-btn')[0].click(); true`);
    const res = await evaluate(`StoreApi.createCheckout(Carts.coins.lines()).then(d => d.checkoutUrl, e => 'ERR ' + e.status + ' ' + e.code)`);
    if (String(res).startsWith('https://checkout.stripe.com/')) return undefined;
    return SKIP(`local Hub has no real Stripe test key — ${res}`);
  });
} catch {
  // the failing step is already printed
} finally {
  // each statement on its own so one failure does not skip the others
  for (const q of [`delete from token_purchases where stripe_session_id = '${otherSession}'`,
                   `update accounts set eldercoin_balance = 0 where id = ${accountId}`]) {
    try { sql(q); } catch (e) { failed = true; console.error('DB cleanup failed: ' + q.split(' ')[0]); }
  }
}

console.log(problems.length ? `\nConsole problems:\n${problems.join('\n')}` : '\nNo console errors.');
exitCode = failed || problems.length ? 1 : 0;
} finally {
  await cleanup();
}
process.exit(exitCode);
