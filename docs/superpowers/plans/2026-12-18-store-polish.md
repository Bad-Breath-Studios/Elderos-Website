# Store Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Polish the live store (store.elderos.io): login-only access, one cart button with a tabbed cart, icons on the Eldercoins feature cards, a styled dropdown chevron, and a "Forgot your password?" link in the shared navbar login window.

**Architecture:** Website-only change in the vanilla-JS `Store/` site and `shared/navbar.*`. The store page gains a login card (`#store-gate`) and wraps everything else in `#store-app`; `store.js` shows one of them. The two cart panels merge into one `#cart-panel` with two tab panes that keep every existing element id, so the render and checkout code keep working. A new pure helper `StoreModel.defaultCartTab` picks the tab the cart opens on.

**Tech Stack:** Vanilla HTML/CSS/JS (no build), Node's built-in test runner for unit tests, the headless-Chrome script `tools/store-e2e/e2e.mjs` against a local Hub.

**Spec:** `docs/superpowers/specs/2026-12-18-store-polish-design.md`

## Global Constraints

- Work only in the worktree `C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/.worktrees/website/launcher-polish` (branch `feature/launcher-polish`). Never touch `Elderos-Website/` itself.
- `SECURITY.md`: no inline `<script>`, no `innerHTML` with data (use `textContent` / DOM building), no inline event handlers. Inline `<svg>` markup in HTML files is fine (static, no script).
- Brand is "Elderos". Copy is plain English, sentence case.
- Website-only: no Hub change. The Hub's `/api/store/*` stays public.
- Cache busting: every changed Store CSS/JS file gets its `?v=` bumped on **every** page that loads it, to these exact values: `store.css?v=2`, `store.js?v=2`, `cart-panels.js?v=2`, `store-model.js?v=2`. Shared navbar: `navbar.css?v=10`, `navbar.js?v=22` on all 25 pages. Bump only once per file across the plan (a later task that changes an already-bumped file leaves the value as is).
- Store pages: `Store/index.html` loads store.css, store-model.js, cart-panels.js, store.js; `Store/checkout-success.html` loads store.css and store-model.js; `Store/checkout-cancel.html` loads store.css.
- The CSP in `Store/.htaccess` must not change (icons are inline SVG, the chevron is CSS borders).
- Commit messages end with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG
  ```

## Running the tests

- Unit: `node --test tools/store-e2e/unit.test.mjs` (from the worktree root).
- End-to-end: needs a local Hub on `http://localhost:8084` and the static server; follow `tools/store-e2e/README.md` exactly (local Hub config with the dummy Stripe key, `python tools/store-e2e/serve.py . 8721`, then `DBPW=<local DB password> node tools/store-e2e/e2e.mjs "C:/Program Files/Google/Chrome/Application/chrome.exe"`). The local DB password is the `password =` line of `C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/Elderos-Server/database/postgres.conf` — never print it. Expected result: every step `PASS` except `pay with card reaches Stripe…` which prints `SKIP`, then `No console errors.`
- Stop every process you start (Hub, serve.py) by its own PID when done; never stop anything else.
- The Hub allows 3 registrations per IP per hour; if `register failed` appears, restart your local Hub.

## File map

| File | Change |
|------|--------|
| `Store/index.html` | Task 1: gate card + `#store-app` wrapper. Task 2: cart icon button, tabbed `#cart-panel`. Task 3: card icons, `.select-wrap` around the two selects. Version bumps. |
| `Store/css/store.css` | Task 1: gate card. Task 2: cart button, badge, tabs. Task 3: point icons, select chevron. |
| `Store/js/store.js` | Task 1: gate in `init()`. Task 2: one header badge. |
| `Store/js/store-model.js` | Task 2: `defaultCartTab`. |
| `Store/js/cart-panels.js` | Task 2: one panel with tabs. |
| `Store/checkout-success.html`, `Store/checkout-cancel.html` | Version bumps only. |
| `tools/store-e2e/unit.test.mjs` | Task 2: `defaultCartTab` test. |
| `tools/store-e2e/e2e.mjs` | Tasks 1–4: steps updated / added. |
| `shared/navbar.js`, `shared/navbar.css` | Task 4: forgot-password link. |
| 25 `*.html` pages | Task 4: navbar version bump. |
| `CLAUDE.md` | Tasks 1 and 4: Store section + navbar versions. |

---

### Task 1: Store only for logged-in users

**Files:**
- Modify: `Store/index.html` (main content, lines ~20–122; script/link versions)
- Modify: `Store/css/store.css` (append a gate block after the `.store-state` rules, ~line 38)
- Modify: `Store/js/store.js` (`init()`, ~line 199)
- Modify: `Store/checkout-success.html`, `Store/checkout-cancel.html` (store.css version)
- Modify: `tools/store-e2e/e2e.mjs` (steps from `store loads logged out with tabs` to `logged in with 0 coins…`)
- Modify: `CLAUDE.md` (Store section)

**Interfaces:**
- Consumes: `Auth.isLoggedIn()` (shared/auth.js), `StoreApi.openLogin()` (clicks `#nav-login-link`, opening the navbar login window, which reloads the page after a successful login), `StoreApi.takeSessionExpiredFlag()`.
- Produces: element ids `store-gate`, `gate-login`, `store-app`. Logged out, `store.js` never calls `reload()` (no `/api/store/config` request) and never calls `Products.init()`, `CartPanels.init()` or `Checkout.init()`.

- [ ] **Step 1: Change the first e2e step to expect the login card (failing test)**

In `tools/store-e2e/e2e.mjs`, replace the whole step `store loads logged out with tabs` with these two steps:

```js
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
    await click('gate-login');
    await waitFor(`document.getElementById('nav-login-modal').classList.contains('active')`, 'navbar login window');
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
```

Then, in the step `logged in with 0 coins: checkout blocked with the shortfall`, delete the three lines that log in (the user is already logged in now):

```js
    await loginInPage();
    await sleep(500);
    await waitFor(visible('balance-pill'), 'balance pill');
```

and put this single line in their place:

```js
    await waitFor(`Store.state.balance === 0`, 'balance loaded');
```

(The steps `category tab…`, `details window…` and `limited tab…` now run logged in; they need no other change.)

- [ ] **Step 2: Run the e2e and see it fail**

Run the end-to-end test (see "Running the tests").
Expected: `FAIL  logged out: only the login card, nothing loaded: timed out waiting for: login card`.

- [ ] **Step 3: Add the gate card and the `#store-app` wrapper to `Store/index.html`**

Directly after the `#cart-note` banner line (`<div class="banner" id="cart-note" data-state="neutral" hidden></div>`), insert:

```html
        <section class="store-gate" id="store-gate" hidden>
            <h2>Log in to visit the store</h2>
            <p class="gate-hint">Browse items, buy Eldercoins and check your balance.</p>
            <div class="btn-row">
                <button type="button" class="btn" id="gate-login">Log in</button>
                <a class="btn btn-secondary" href="https://account.elderos.io/register">Create an account</a>
            </div>
            <p class="gate-links"><a href="https://account.elderos.io/forgot-password">Forgot your password?</a></p>
        </section>

        <div id="store-app" hidden>
```

Then close the wrapper: directly before `</main>` (after the closing `</section>` of `#view-eldercoins`), insert `        </div>`. Everything from `<header class="store-header">` through the `#view-eldercoins` section is now inside `#store-app` (re-indent those lines by 4 spaces). The cart panels, modals, footer and scripts stay outside `<main>` as they are.

In the `<head>`, change `/css/store.css?v=1` to `/css/store.css?v=2`; at the bottom change `/js/store.js?v=1` to `/js/store.js?v=2`.

- [ ] **Step 4: Style the gate card**

In `Store/css/store.css`, directly after the line `.store-state .btn { margin-top: 14px; }`, insert:

```css
/* === Login card (logged out) === */
.store-gate {
    max-width: 420px; margin: 40px auto 0; text-align: center;
    background: var(--bg-card); border: 1px solid var(--border-hover); border-radius: 16px; padding: 28px;
}
.store-gate h2 { font-family: 'Cinzel', serif; font-size: 1.15rem; font-weight: 700; color: var(--text); margin: 0 0 6px; }
.gate-hint { color: var(--text-dim); font-size: 0.9rem; line-height: 1.55; margin: 0 0 20px; }
.store-gate .btn-row { justify-content: center; }
.gate-links { color: var(--text-dim); font-size: 0.85rem; margin: 20px 0 0; }
.gate-links a { color: var(--accent); text-decoration: none; }
.gate-links a:hover { color: var(--gold); }
```

- [ ] **Step 5: Show the gate or the store in `Store/js/store.js`**

Replace the start of `init()`:

```js
    function init() {
        if (StoreApi.takeSessionExpiredFlag()) $('session-banner').hidden = false;
        Products.init();
```

with:

```js
    function init() {
        if (StoreApi.takeSessionExpiredFlag()) $('session-banner').hidden = false;
        if (!Auth.isLoggedIn()) {
            // the store is for logged-in players only: show the login card and load nothing
            $('store-gate').hidden = false;
            $('gate-login').addEventListener('click', () => StoreApi.openLogin());
            return;
        }
        $('store-app').hidden = false;
        Products.init();
```

Leave the rest of `init()` unchanged.

- [ ] **Step 6: Bump store.css on the checkout pages**

In `Store/checkout-success.html` and `Store/checkout-cancel.html` change `/css/store.css?v=1` to `/css/store.css?v=2`.

- [ ] **Step 7: Run the tests and see them pass**

Run `node --test tools/store-e2e/unit.test.mjs` — expected: all pass.
Run the end-to-end test — expected: every step `PASS` (one `SKIP` for the Stripe redirect), `No console errors.`

- [ ] **Step 8: Update `CLAUDE.md`**

In the `### Store (\`Store/\`)` section, after the first sentence ("The web store (replaces the launcher's store).") insert: `Logged-out visitors see only a login card (\`#store-gate\`); the store (\`#store-app\`) loads after login.`

- [ ] **Step 9: Commit**

```bash
git add Store/index.html Store/css/store.css Store/js/store.js Store/checkout-success.html Store/checkout-cancel.html tools/store-e2e/e2e.mjs CLAUDE.md
git commit -m "feat(store): only logged-in players can view the store

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```

---

### Task 2: One cart button, tabs inside the cart

**Files:**
- Modify: `Store/js/store-model.js` (add `defaultCartTab`, export it)
- Modify: `tools/store-e2e/unit.test.mjs` (new test)
- Modify: `Store/index.html` (header buttons, the two `<aside class="cart-panel">` blocks, versions)
- Modify: `Store/css/store.css` (`.cart-btn*`, `.cart-count`, `.cart-panel-coins`, `.cart-panel-head h2` rules)
- Modify: `Store/js/cart-panels.js` (rewrite `open`/`close`/`init`, add `showTab`, tab counts)
- Modify: `Store/js/store.js` (`renderHeader()`)
- Modify: `Store/checkout-success.html` (store-model.js version)
- Modify: `tools/store-e2e/e2e.mjs` (cart steps + new tab step)

**Interfaces:**
- Consumes: element ids from Task 1 (`store-app`); `Carts.items` / `Carts.coins` (`lines()` → array of lines, `count()` → total quantity); `Store.state.tab` (current store tab slug).
- Produces:
  - `StoreModel.defaultCartTab(storeTab: string|null, itemLines: number, coinLines: number) → 'items' | 'coins'`
  - `CartPanels.open(which?: 'items'|'coins')`, `CartPanels.close()`, `CartPanels.render()`, `CartPanels.showTab(which: 'items'|'coins')`, `CartPanels.init()`
  - Element ids: `cart-btn`, `cart-count`, `cart-panel`, `cart-tab-items`, `cart-tab-coins`, `cart-tab-items-count`, `cart-tab-coins-count`, `cart-pane-items`, `cart-pane-coins`. Removed: `items-cart-btn`, `coins-cart-btn`, `items-cart-count`, `coins-cart-count`, `items-cart`, `coins-cart`. All other `items-cart-*` / `coins-cart-*` / `items-checkout-btn` / `coins-pay-btn` ids stay.

- [ ] **Step 1: Write the failing unit test**

Append to `tools/store-e2e/unit.test.mjs`:

```js
test('cart opens on the Eldercoins tab on the Eldercoins page or when only coins are in it', () => {
  assert.equal(M.defaultCartTab('eldercoins', 3, 0), 'coins');
  assert.equal(M.defaultCartTab('featured', 0, 2), 'coins');
  assert.equal(M.defaultCartTab('featured', 1, 2), 'items');
  assert.equal(M.defaultCartTab('cosmetics', 0, 0), 'items');
  assert.equal(M.defaultCartTab(null, 0, 0), 'items');
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `node --test tools/store-e2e/unit.test.mjs`
Expected: FAIL — `M.defaultCartTab is not a function`.

- [ ] **Step 3: Add `defaultCartTab` to `Store/js/store-model.js`**

Add this function inside the `StoreModel` IIFE, directly before its `return {` line (~line 140):

```js
    // Which cart tab opens from the header button: Eldercoins on the Eldercoins page,
    // or when only the coin cart has something in it; otherwise Items.
    function defaultCartTab(storeTab, itemLines, coinLines) {
        if (storeTab === 'eldercoins') return 'coins';
        if (itemLines === 0 && coinLines > 0) return 'coins';
        return 'items';
    }
```

and add `defaultCartTab,` to the returned object.

- [ ] **Step 4: Run the unit tests and see them pass**

Run: `node --test tools/store-e2e/unit.test.mjs` — expected: all pass.

- [ ] **Step 5: Update the e2e cart steps (failing test)**

In `tools/store-e2e/e2e.mjs`:

a) In step `details window adds to the cart, cart survives reload`, change
`await waitFor(\`document.getElementById('items-cart-count').textContent === '2'\`, 'badge after reload');`
to
`await waitFor(\`document.getElementById('cart-count').textContent === '2'\`, 'badge after reload');`

b) In step `logged in with 0 coins: checkout blocked with the shortfall`, replace `await click('items-cart-btn');` with:

```js
    await click('cart-btn');
    await waitFor(`${visible('cart-panel')} && ${visible('cart-pane-items')}`, 'cart open on Items');
```

and after the line that throws `'checkout enabled'`, add:

```js
    await evaluate(`CartPanels.close(); true`);
```

c) In step `eldercoins tab: add two packages to the coin cart`, replace
`if (await evaluate(\`document.getElementById('coins-cart-btn').hidden\`)) throw new Error('coins button hidden');`
with
`await waitFor(\`document.getElementById('cart-count').textContent === String(Carts.items.count() + Carts.coins.count())\`, 'cart badge');`

d) Directly after that step, add:

```js
  await step('cart button opens the right tab and the tabs switch', async () => {
    await click('cart-btn');
    await waitFor(`${visible('cart-pane-coins')} && !${visible('cart-pane-items')}`, 'opens on Eldercoins on the Eldercoins page');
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
    await click('cart-btn'); // items cart is empty after the purchase, coins has 2 → Eldercoins
    await waitFor(visible('cart-pane-coins'), 'opens on Eldercoins when only coins are in the cart');
    await click('cart-btn');
    await waitFor(`document.getElementById('cart-panel').hidden`, 'button toggles closed');
  });
```

- [ ] **Step 6: Run the e2e and see it fail**

Expected: `FAIL  details window adds to the cart, cart survives reload: timed out waiting for: badge after reload`.

- [ ] **Step 7: Replace the header buttons in `Store/index.html`**

Replace the two buttons `#items-cart-btn` and `#coins-cart-btn` (and their contents) with:

```html
                <button type="button" class="cart-btn" id="cart-btn" aria-label="Cart" aria-expanded="false" aria-controls="cart-panel">
                    <svg class="cart-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>
                        <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
                    </svg>
                    <span class="cart-count" id="cart-count" hidden></span>
                </button>
```

- [ ] **Step 8: Merge the two cart panels in `Store/index.html`**

Replace both `<aside class="cart-panel" id="items-cart" …>…</aside>` and `<aside class="cart-panel cart-panel-coins" id="coins-cart" …>…</aside>` with one panel. The contents of each pane are the old panel's contents **minus** its `<div class="cart-panel-head">…</div>` line, unchanged:

```html
    <aside class="cart-panel" id="cart-panel" hidden aria-label="Cart">
        <div class="cart-panel-head">
            <div class="cart-tabs" role="tablist" aria-label="Carts">
                <button type="button" class="cart-tab" id="cart-tab-items" role="tab" aria-selected="true" aria-controls="cart-pane-items">Items <span class="cart-tab-count" id="cart-tab-items-count" hidden></span></button>
                <button type="button" class="cart-tab" id="cart-tab-coins" role="tab" aria-selected="false" aria-controls="cart-pane-coins" tabindex="-1">Eldercoins <span class="cart-tab-count" id="cart-tab-coins-count" hidden></span></button>
            </div>
            <button type="button" class="icon-btn" data-close-cart aria-label="Close">×</button>
        </div>
        <div class="cart-pane" id="cart-pane-items" role="tabpanel" aria-labelledby="cart-tab-items">
            <ul class="cart-lines" id="items-cart-lines"></ul>
            <p class="muted" id="items-cart-empty">Your cart is empty.</p>
            <div class="cart-summary" id="items-cart-summary">
                <div><span>Total</span><strong id="items-cart-total"></strong></div>
                <div id="items-cart-after-row"><span>Balance after</span><strong id="items-cart-after"></strong></div>
            </div>
            <p class="cart-short" id="items-cart-short" hidden><span id="items-cart-short-text"></span> <button type="button" class="text-link" id="items-cart-getcoins">Get coins</button></p>
            <button type="button" class="btn btn-block" id="items-checkout-btn">Checkout</button>
        </div>
        <div class="cart-pane" id="cart-pane-coins" role="tabpanel" aria-labelledby="cart-tab-coins" hidden>
            <ul class="cart-lines" id="coins-cart-lines"></ul>
            <p class="muted" id="coins-cart-empty">Your cart is empty.</p>
            <div class="cart-summary" id="coins-cart-summary">
                <div><span>Total</span><strong id="coins-cart-total"></strong></div>
                <div><span>You get</span><strong id="coins-cart-coins"></strong></div>
            </div>
            <p class="form-error" id="coins-cart-error" hidden></p>
            <button type="button" class="btn btn-block btn-coins" id="coins-pay-btn">Pay with card</button>
        </div>
    </aside>
```

Before replacing, diff the old panels' inner lines against the pane contents above; if the old markup has any element or attribute not shown here, keep it in the pane.

Version bumps at the bottom of `Store/index.html`: `/js/store-model.js?v=1` → `?v=2`, `/js/cart-panels.js?v=1` → `?v=2` (store.js is already `?v=2` from Task 1). In `Store/checkout-success.html` change `/js/store-model.js?v=1` → `?v=2`.

- [ ] **Step 9: Restyle the cart button and add tab styles in `Store/css/store.css`**

Replace the block from `.cart-btn {` through the end of the `.cart-count { … }` rule (that is `.cart-btn`, `.cart-btn-items`, `.cart-btn-coins`, `.cart-count`) with:

```css
.cart-btn {
    position: relative; display: inline-flex; align-items: center; justify-content: center; width: 42px; height: 42px;
    cursor: pointer; border-radius: var(--radius-sm); border: 1px solid var(--border-hover);
    background: rgba(255, 255, 255, 0.04); color: var(--text); padding: 0;
    transition: border-color 0.2s ease, color 0.2s ease;
}
.cart-btn:hover, .cart-btn[aria-expanded="true"] { border-color: var(--accent); color: var(--accent); }
.cart-count {
    position: absolute; top: -7px; right: -7px; min-width: 18px; padding: 0 5px; border-radius: 999px;
    background: var(--accent); color: #fff; font-size: 0.7rem; font-weight: 700; line-height: 18px; text-align: center;
}
```

Delete the rules `.cart-panel-coins { … }` and `.cart-panel-head h2 { … }`. Directly after the `.cart-panel-head { … }` rule, add:

```css
.cart-tabs { display: flex; gap: 4px; }
.cart-tab {
    background: none; border: none; border-bottom: 2px solid transparent; color: var(--text-dim); cursor: pointer;
    font-family: inherit; font-size: 0.95rem; font-weight: 600; padding: 6px 10px;
}
.cart-tab:hover { color: var(--text); }
.cart-tab[aria-selected="true"] { color: var(--text); border-bottom-color: var(--accent); }
#cart-tab-coins[aria-selected="true"] { border-bottom-color: #8b5cf6; }
.cart-tab-count {
    display: inline-block; min-width: 18px; margin-left: 4px; padding: 0 5px; border-radius: 999px;
    background: rgba(255, 255, 255, 0.08); font-size: 0.72rem; line-height: 18px; text-align: center;
}
```

- [ ] **Step 10: Rewrite the panel logic in `Store/js/cart-panels.js`**

Change the header comment to `Elderos store — the cart panel (Items and Eldercoins tabs) opened from the header cart button.`

Replace the `PANELS` constant and the `open` and `close` functions with:

```js
    const TABS = ['items', 'coins'];
    let current = 'items';

    function showTab(which) {
        current = which === 'coins' ? 'coins' : 'items';
        TABS.forEach((key) => {
            const on = key === current;
            const tab = $(`cart-tab-${key}`);
            tab.setAttribute('aria-selected', on ? 'true' : 'false');
            tab.tabIndex = on ? 0 : -1;
            $(`cart-pane-${key}`).hidden = !on;
        });
    }

    function open(which) {
        showTab(which || StoreModel.defaultCartTab(Store.state.tab, Carts.items.lines().length, Carts.coins.lines().length));
        $('cart-panel').hidden = false;
        $('cart-btn').setAttribute('aria-expanded', 'true');
        render();
    }

    function close() {
        $('cart-panel').hidden = true;
        $('cart-btn').setAttribute('aria-expanded', 'false');
    }

    function toggle() {
        if ($('cart-panel').hidden) open();
        else close();
    }

    function renderTabCounts() {
        [['items', Carts.items.count()], ['coins', Carts.coins.count()]].forEach(([key, n]) => {
            const badge = $(`cart-tab-${key}-count`);
            badge.hidden = n === 0;
            badge.textContent = n > 99 ? '99+' : String(n);
        });
    }
```

Change `render()` to:

```js
    function render() {
        renderTabCounts();
        renderItems();
        if (typeof Eldercoins !== 'undefined') renderCoins();
    }
```

In `init()`, replace the two lines that add click listeners to `items-cart-btn` and `coins-cart-btn` with:

```js
        $('cart-btn').addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
        TABS.forEach((key) => $(`cart-tab-${key}`).addEventListener('click', () => showTab(key)));
        document.querySelector('#cart-panel .cart-tabs').addEventListener('keydown', (e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const next = current === 'items' ? 'coins' : 'items';
            showTab(next);
            $(`cart-tab-${next}`).focus();
        });
```

Leave the rest of `init()` (close button, outside click with `composedPath`, Escape, Get coins, checkout, pay) unchanged. Change the return line to:

```js
    return { init, render, open, close, showTab };
```

- [ ] **Step 11: One header badge in `Store/js/store.js`**

In `renderHeader()`, replace everything from `const items = Carts.items.count();` through `$('coins-cart-btn').hidden = coins === 0 && state.tab !== 'eldercoins';` with:

```js
        const total = Carts.items.count() + Carts.coins.count();
        const badge = $('cart-count');
        badge.hidden = total === 0;
        badge.textContent = total > 99 ? '99+' : String(total);
```

- [ ] **Step 12: Check nothing else uses the removed ids**

Run: `grep -rnE "items-cart-btn|coins-cart-btn|items-cart-count|coins-cart-count|'items-cart'|'coins-cart'|cart-panel-coins" Store tools`
Expected: no output.

- [ ] **Step 13: Run the tests and see them pass**

Unit: all pass. E2E: every step `PASS` (one `SKIP`), `No console errors.`

- [ ] **Step 14: Commit**

```bash
git add Store/index.html Store/css/store.css Store/js/cart-panels.js Store/js/store.js Store/js/store-model.js Store/checkout-success.html tools/store-e2e/unit.test.mjs tools/store-e2e/e2e.mjs
git commit -m "feat(store): one cart button with Items and Eldercoins tabs

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```

---

### Task 3: Eldercoins card icons and the dropdown chevron

**Files:**
- Modify: `Store/index.html` (`.coins-points` list; the two `<select>`s in `.filter-bar`)
- Modify: `Store/css/store.css` (`.coins-points` rules; `.filter-bar` rules)
- Modify: `tools/store-e2e/e2e.mjs` (two checks)

**Interfaces:**
- Consumes: Task 1/2 markup (unchanged ids). `store.css` is already `?v=2`; no version change in this task.
- Produces: `.point-icon` SVGs, `.select-wrap` wrapper. The ids `filter-world` and `filter-sort` stay on the `<select>`s.

- [ ] **Step 1: Add the e2e checks (failing test)**

In step `category tab: search, world filter, sort`, directly after the `await waitFor(...'grid')` line, add:

```js
    const look = await evaluate(`['filter-world', 'filter-sort'].map(id => {
      const s = document.getElementById(id);
      return [getComputedStyle(s).appearance, s.parentElement.className].join(' ');
    })`);
    if (look.some(l => l !== 'none select-wrap')) throw new Error('dropdowns not restyled: ' + look);
```

In step `eldercoins tab: add two packages to the coin cart`, directly after the `await waitFor(...'packages')` line, add:

```js
    if (await count('.coins-points li > svg.point-icon') !== 3) throw new Error('feature card icons missing');
```

- [ ] **Step 2: Run the e2e and see it fail**

Expected: `FAIL  category tab: search, world filter, sort: dropdowns not restyled: …`.

- [ ] **Step 3: Add the icons to `Store/index.html`**

Replace the three `<li>` lines of `<ul class="coins-points">` with:

```html
                    <li>
                        <svg class="point-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>
                        </svg>
                        <strong>Account-bound</strong><span>Eldercoins go straight to your Elderos account.</span>
                    </li>
                    <li>
                        <svg class="point-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>
                        </svg>
                        <strong>Instant delivery</strong><span>Your coins arrive as soon as the payment clears.</span>
                    </li>
                    <li>
                        <svg class="point-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <rect x="2" y="3" width="14" height="10" rx="2"/><path d="M2 7h14"/>
                            <rect class="icon-cutout" x="14" y="15" width="9" height="6" rx="1.5"/><path d="M16 15v-2a2.5 2.5 0 0 1 5 0v2"/>
                        </svg>
                        <strong>Secure payment</strong><span>Card payments are handled by Stripe.</span>
                    </li>
```

- [ ] **Step 4: Wrap the two selects**

In the `.filter-bar`, wrap each `<select>` (with its options, unchanged) in a span:

```html
                <span class="select-wrap"><select id="filter-world" aria-label="World">
                    …options unchanged…
                </select></span>
                <span class="select-wrap"><select id="filter-sort" aria-label="Sort">
                    …options unchanged…
                </select></span>
```

- [ ] **Step 5: Style icons and chevron in `Store/css/store.css`**

After the `.coins-points span { … }` rule, add:

```css
.coins-points .point-icon { width: 28px; height: 28px; justify-self: center; color: #8b5cf6; margin-bottom: 4px; }
.point-icon .icon-cutout { fill: var(--bg-card); }
```

After the `.filter-bar input:focus, .filter-bar select:focus { … }` rule, add:

```css
.select-wrap { position: relative; display: inline-flex; }
.select-wrap::after {
    content: ''; position: absolute; right: 14px; top: 50%; width: 7px; height: 7px; margin-top: -6px;
    border-right: 2px solid var(--text-dim); border-bottom: 2px solid var(--text-dim); transform: rotate(45deg);
    pointer-events: none; transition: border-color 0.15s ease;
}
.select-wrap:hover::after, .select-wrap:focus-within::after { border-color: var(--accent); }
.filter-bar select { appearance: none; -webkit-appearance: none; padding-right: 36px; cursor: pointer; }
.filter-bar select option { background: var(--bg-card); color: var(--text); }
```

- [ ] **Step 6: Run the tests and see them pass**

Unit: all pass. E2E: every step `PASS` (one `SKIP`), `No console errors.`

- [ ] **Step 7: Note what to look at**

No screenshot is needed from you: the controller checks the look in a real browser after this task. In your report, list anything you could not verify (for example how the lock overlaps the card outline in the secure-payment icon).

- [ ] **Step 8: Commit**

```bash
git add Store/index.html Store/css/store.css tools/store-e2e/e2e.mjs
git commit -m "feat(store): icons on the Eldercoins cards, styled dropdown chevron

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```

---

### Task 4: "Forgot your password?" in the navbar login window

**Files:**
- Modify: `shared/navbar.js` (login step 1 form, ~line 209)
- Modify: `shared/navbar.css` (after the `.nav-login-field::placeholder` rule, ~line 405)
- Modify: all 25 `*.html` pages that load the navbar (version bump)
- Modify: `tools/store-e2e/e2e.mjs` (gate step)
- Modify: `CLAUDE.md` (Shared Navigation versions)

**Interfaces:**
- Consumes: `#nav-login-form` markup built by `navbar.js`; the Task 1 e2e step `logged out: only the login card, nothing loaded`.
- Produces: `a.nav-login-forgot` inside `#nav-login-form`, href `https://account.elderos.io/forgot-password`.

- [ ] **Step 1: Add the e2e check (failing test)**

In step `logged out: only the login card, nothing loaded`, directly after the `waitFor(... 'navbar login window')` line, add:

```js
    const forgot = await evaluate(`(() => { const a = document.querySelector('#nav-login-form .nav-login-forgot'); return a && a.href; })()`);
    if (forgot !== 'https://account.elderos.io/forgot-password') throw new Error('navbar forgot link: ' + forgot);
```

- [ ] **Step 2: Run the e2e and see it fail**

Expected: `FAIL  logged out: only the login card, nothing loaded: navbar forgot link: null`.

- [ ] **Step 3: Add the link in `shared/navbar.js`**

In the login form, between the password input line and the submit button line:

```html
                            <input type="password" class="nav-login-field" id="nav-login-password" placeholder="Password" autocomplete="current-password">
                            <button type="submit" class="nav-login-btn" id="nav-login-submit">Log In</button>
```

insert:

```html
                            <a class="nav-login-forgot" href="https://account.elderos.io/forgot-password">Forgot your password?</a>
```

- [ ] **Step 4: Style it in `shared/navbar.css`**

Directly after the `.nav-login-field::placeholder { … }` rule, add:

```css
.nav-login-forgot {
    display: block;
    width: fit-content;
    margin: -4px 0 12px auto;
    font-size: 0.78rem;
    color: var(--text-muted);
    text-decoration: none;
    transition: color 0.2s ease;
}

.nav-login-forgot:hover {
    color: var(--accent);
}
```

- [ ] **Step 5: Bump the navbar versions on every page**

```bash
grep -rl "navbar.js?v=21" --include=*.html . | xargs sed -i 's/navbar\.js?v=21/navbar.js?v=22/g'
grep -rl "navbar.css?v=9" --include=*.html . | xargs sed -i 's/navbar\.css?v=9"/navbar.css?v=10"/g'
grep -rlE "navbar\.js\?v=22" --include=*.html . | wc -l     # expect 25
grep -rlE "navbar\.css\?v=10\"" --include=*.html . | wc -l  # expect 25
grep -rnE "navbar\.(js\?v=21|css\?v=9\")" --include=*.html .  # expect no output
```

- [ ] **Step 6: Update `CLAUDE.md`**

In the Shared Navigation section, change `currently \`navbar.css?v=9\`, \`navbar.js?v=21\`` to `currently \`navbar.css?v=10\`, \`navbar.js?v=22\``, and add a bullet after the "Mobile menu" bullet: `- **Login window** has a "Forgot your password?" link to \`account.elderos.io/forgot-password\`.`

- [ ] **Step 7: Run the tests and see them pass**

Unit: all pass. E2E: every step `PASS` (one `SKIP`), `No console errors.`
Also run the account site's e2e if its local setup is already running for you (`tools/account-e2e/README.md`); if not, state that you did not run it.

- [ ] **Step 8: Commit**

```bash
git add shared/navbar.js shared/navbar.css tools/store-e2e/e2e.mjs CLAUDE.md
git add -u -- '*.html'
git commit -m "feat(navbar): Forgot your password? link in the login window

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```
