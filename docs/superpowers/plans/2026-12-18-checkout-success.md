# Checkout Success Thank-You Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the plain "Eldercoins added!" result with a warm thank-you view (package art, gold count-up, sparkles, thanks line, balance, two buttons) on store.elderos.io/checkout/success.

**Architecture:** Static markup block `#result-success` in `checkout-success.html`, styled in `store.css`, filled and revealed by the credited branch of `checkout-result.js`. Other result states are untouched.

**Tech Stack:** Vanilla HTML/CSS/JS; headless-Chrome e2e `tools/store-e2e/e2e.mjs` against a local Hub.

**Spec:** `docs/superpowers/specs/2026-12-18-checkout-success-design.md`

## Global Constraints

- Work only in the worktree `C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/.worktrees/website/launcher-polish` (branch `feature/launcher-polish`).
- SECURITY.md: no inline `<script>`, no `innerHTML`, no inline event handlers; text via `textContent`. `Store/.htaccess` (CSP) must not change.
- Versions: `store.css?v=3` on `Store/index.html`, `Store/checkout-success.html`, `Store/checkout-cancel.html`; `checkout-result.js?v=4` on `Store/checkout-success.html`.
- Copy, exactly: title "Thank you!"; "Eldercoins added to " + username (fallback "Eldercoins added to your account"); "Thank you for supporting Elderos! Every purchase helps keep the servers running and new content coming."; "New balance"; buttons "Spend your coins" (`/#featured`) and "Buy more coins" (`/#eldercoins`).
- Commit messages end with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG
  ```

## Running the tests

- Unit: `node --test tools/store-e2e/unit.test.mjs` (14 tests, stays green).
- E2E: see `tools/store-e2e/README.md`. The controller runs the local Hub on `http://localhost:8084`; you start `python tools/store-e2e/serve.py . 8721` and run `DBPW=$(sed -nE 's/^\s*password\s*=\s*"?([^"]*)"?\s*$/\1/p' C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/Elderos-Server/database/postgres.conf | head -1) node tools/store-e2e/e2e.mjs "C:/Program Files/Google/Chrome/Application/chrome.exe"`. Pass = every step PASS except `pay with card reaches Stripe…` SKIP, then `No console errors.` Never print the password; stop only processes you start.

---

### Task 1: Thank-you view on the success page

**Files:**
- Modify: `Store/checkout-success.html` (inside `<section class="result-card">`; versions)
- Modify: `Store/checkout-cancel.html`, `Store/index.html` (store.css version)
- Modify: `Store/css/store.css` (after the `.result-card .btn-row` rule, ~line 88)
- Modify: `Store/js/checkout-result.js` (credited branch of `poll`)
- Modify: `tools/store-e2e/e2e.mjs` (step `success page shows coins once the webhook credits them`)

**Interfaces:**
- Consumes: `Carts.pending.take()` → array of `{packageId, quantity}` or null; `Carts.coins.subtract(lines)`; `StoreModel.formatCoins(n)`; `Auth.getUser()`, `Auth.getToken()`, `Auth.decodePayload(token)`; Hub response `{credited, tokensCredited, balance}`.
- Produces: element ids `result-success`, `success-image`, `success-coins`, `success-coins-sr`, `success-to`, `success-user`, `success-balance`.

- [ ] **Step 1: Update the e2e success step (failing test)**

In `tools/store-e2e/e2e.mjs`, step `success page shows coins once the webhook credits them`, replace the line

```js
    await waitFor(`document.getElementById('result-title').textContent === 'Eldercoins added!'`, 'credited message', 20000);
```

with:

```js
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
```

- [ ] **Step 2: Run the e2e and see it fail**

Expected: `FAIL  success page shows coins once the webhook credits them: timed out waiting for: thank-you view`.

- [ ] **Step 3: Add the markup to `Store/checkout-success.html`**

Directly after the line `<button type="button" class="btn" id="result-login" hidden>Log in</button>` (still inside the `<section class="result-card">`), insert:

```html
            <div class="result-success" id="result-success" hidden>
                <div class="success-art">
                    <span class="sparkle" aria-hidden="true"></span>
                    <span class="sparkle" aria-hidden="true"></span>
                    <span class="sparkle" aria-hidden="true"></span>
                    <span class="sparkle" aria-hidden="true"></span>
                    <span class="sparkle" aria-hidden="true"></span>
                    <span class="sparkle" aria-hidden="true"></span>
                    <img id="success-image" alt="">
                </div>
                <h1 class="success-title">Thank you!</h1>
                <div class="success-amount">
                    <img src="/assets/coin.png" alt="" class="success-coin">
                    <span id="success-coins" aria-hidden="true">+0</span>
                </div>
                <span class="sr-only" id="success-coins-sr"></span>
                <p class="success-to" id="success-to">Eldercoins added to <strong id="success-user"></strong></p>
                <p class="success-thanks">Thank you for supporting Elderos! Every purchase helps keep the servers running and new content coming.</p>
                <div class="success-balance"><span>New balance</span><strong id="success-balance"></strong></div>
                <div class="btn-row">
                    <a class="btn" href="/#featured">Spend your coins</a>
                    <a class="btn btn-secondary" href="/#eldercoins">Buy more coins</a>
                </div>
            </div>
```

Versions: in `Store/checkout-success.html` change `/css/store.css?v=2` → `?v=3` and `/js/checkout-result.js?v=3` → `?v=4`. In `Store/checkout-cancel.html` and `Store/index.html` change `/css/store.css?v=2` → `?v=3`.

- [ ] **Step 4: Styles in `Store/css/store.css`**

Directly after the rule `.result-card .btn-row { justify-content: center; }`, insert:

```css
.sr-only {
    position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden;
    clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
.result-success { animation: success-in 0.4s ease-out both; }
@keyframes success-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
.success-art { position: relative; width: 140px; height: 140px; margin: 0 auto 6px; display: flex; align-items: center; justify-content: center; }
.success-art::before {
    content: ''; position: absolute; inset: 8px; border-radius: 50%;
    background: radial-gradient(circle, rgba(251, 191, 36, 0.45), transparent 70%); filter: blur(12px);
}
.success-art img { position: relative; width: 120px; height: 120px; object-fit: contain; image-rendering: pixelated; }
.sparkle {
    position: absolute; bottom: 24px; width: 6px; height: 6px; border-radius: 50%;
    background: var(--gold); box-shadow: 0 0 8px var(--gold); opacity: 0;
    animation: sparkle-rise 3s ease-in infinite;
}
.sparkle:nth-child(1) { left: 14%; animation-delay: 0s; }
.sparkle:nth-child(2) { left: 30%; animation-delay: 0.5s; width: 4px; height: 4px; }
.sparkle:nth-child(3) { left: 46%; animation-delay: 1s; }
.sparkle:nth-child(4) { left: 62%; animation-delay: 1.5s; width: 4px; height: 4px; }
.sparkle:nth-child(5) { left: 76%; animation-delay: 2s; }
.sparkle:nth-child(6) { left: 88%; animation-delay: 2.5s; width: 5px; height: 5px; }
@keyframes sparkle-rise {
    0% { opacity: 0; transform: translateY(0) scale(0.6); }
    20% { opacity: 1; }
    100% { opacity: 0; transform: translateY(-96px) scale(1); }
}
.result-card h1.success-title { color: var(--gold); margin: 4px 0 8px; }
.success-amount {
    display: flex; align-items: center; justify-content: center; gap: 10px;
    font-size: 2.4rem; font-weight: 800; line-height: 1.1; color: var(--gold); font-variant-numeric: tabular-nums;
}
.success-coin { width: 36px; height: 36px; }
.result-card p.success-to { margin: 6px 0 14px; }
.success-to strong { color: var(--text); }
.result-card p.success-thanks { color: var(--text); margin: 0 0 18px; }
.success-balance {
    display: flex; align-items: center; justify-content: space-between; margin: 0 0 20px; padding: 10px 14px;
    background: rgba(255, 255, 255, 0.04); border: 1px solid var(--border-hover); border-radius: 10px;
    color: var(--text-dim); font-size: 0.9rem;
}
.success-balance strong { color: var(--gold); }
@media (prefers-reduced-motion: reduce) {
    .result-success { animation: none; }
    .sparkle { display: none; }
}
```

- [ ] **Step 5: Fill and reveal the view in `Store/js/checkout-result.js`**

Add these functions directly after `setText` (before `notFound`):

```js
    function highestPackageId(lines) {
        if (!Array.isArray(lines)) return null;
        const ids = lines.map((l) => Number(l && l.packageId)).filter((n) => Number.isInteger(n) && n > 0);
        return ids.length ? Math.max(...ids) : null;
    }

    function accountName() {
        const user = Auth.getUser();
        if (user && typeof user.username === 'string' && user.username) return user.username;
        const token = Auth.getToken();
        const payload = token ? Auth.decodePayload(token) : null;
        return payload && typeof payload.username === 'string' ? payload.username : '';
    }

    function countUp(el, target) {
        const show = (n) => { el.textContent = `+${StoreModel.formatCoins(n)}`; };
        const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduce || target <= 0) {
            show(target);
            return;
        }
        const DURATION = 1000;
        const start = performance.now();
        const tick = (now) => {
            const t = Math.min(1, (now - start) / DURATION);
            show(Math.round(target * (1 - Math.pow(1 - t, 3))));
            if (t < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    }

    function showSuccess(data, paid) {
        const img = $('success-image');
        img.addEventListener('error', () => {
            if (!img.src.endsWith('/coins.png')) img.src = '/assets/eldercoins/coins.png';
        });
        const id = highestPackageId(paid);
        img.src = id ? `/assets/eldercoins/package_${id}.png` : '/assets/eldercoins/coins.png';

        const name = accountName();
        if (name) $('success-user').textContent = name;
        else $('success-to').textContent = 'Eldercoins added to your account';

        const coins = Number(data.tokensCredited) || 0;
        $('success-coins-sr').textContent = `+${StoreModel.formatCoins(coins)} Eldercoins`;
        $('success-balance').textContent = `${StoreModel.formatCoins(data.balance)} Eldercoins`;

        $('result-title').hidden = true;
        $('result-text').hidden = true;
        $('result-actions').hidden = true;
        $('result-success').hidden = false;
        countUp($('success-coins'), coins);
    }
```

Note: `img.src` set via `setAttribute`-equivalent property keeps the relative path in `getAttribute('src')` (the e2e reads the attribute). Use `img.setAttribute('src', …)` for both assignments if you prefer to make that explicit.

In `poll`, replace the credited branch body:

```js
                if (data.credited) {
                    // Remove only the packages this checkout paid for; no record -> leave the cart alone
                    const paid = Carts.pending.take();
                    if (paid) Carts.coins.subtract(paid);
                    setText('Eldercoins added!',
                        `+${StoreModel.formatCoins(data.tokensCredited)} Eldercoins added. New balance: ${StoreModel.formatCoins(data.balance)}.`);
                    $('result-actions').hidden = false;
                    return;
                }
```

with:

```js
                if (data.credited) {
                    // Remove only the packages this checkout paid for; no record -> leave the cart alone
                    const paid = Carts.pending.take();
                    if (paid) Carts.coins.subtract(paid);
                    showSuccess(data, paid);
                    return;
                }
```

- [ ] **Step 6: Run the tests and see them pass**

Unit: 14/14 pass. E2E: every step PASS (one SKIP), `No console errors.`

- [ ] **Step 7: Commit**

```bash
git add Store/checkout-success.html Store/checkout-cancel.html Store/index.html Store/css/store.css Store/js/checkout-result.js tools/store-e2e/e2e.mjs
git commit -m "feat(store): thank-you view on the checkout success page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```
