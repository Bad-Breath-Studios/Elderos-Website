# Store Site (`store.elderos.io`) — Design

**Phase 3** of the launcher → website migration (roadmap: `Elderos-Launcher/docs/superpowers/plans/2026-12-17-launcher-to-web-migration.md`).
Rebuilds the launcher's in-app store as a website, so players on web, mobile and desktop can buy items and Eldercoins without the launcher.

Approved 2026-12-18. Decisions:

| # | Question | Decision |
|---|---|---|
| S1 | Buying Eldercoins | **Package cart**, like the launcher: packages go in their own cart and are paid in one Stripe Checkout. |
| S2 | Look | **The launcher's layout and features, drawn in the website's style** (Account-site tokens: Cinzel, Outfit, orange accent, dark cards). |
| S3 | Payment testing | The live Hub uses **Stripe test keys**: test end to end on the live site with Stripe's test card. |
| S4 | In-game `::store` | **Deferred to Phase 4** (client work). |
| S5 | Architecture | **One-page store with hash tabs** + separate checkout result pages. Vanilla HTML/CSS/JS, no build step. |

Already done before this phase (Hub `master` `f88b299`, not yet deployed): `purchase-batch` rejects quantities outside 1–100, merges duplicate lines, and takes the coins atomically before recording purchases (`BatchCart`, `AccountTable.tryDeductCredits`).

---

## 1. Hub changes (Elderos-Hub)

### 1.1 Webhook credits each Stripe session exactly once

Today (`StripeApiServer.handleCheckoutCompleted`, `StoreService.creditTokens`):
- one `token_purchases` row per package, but `token_purchases.stripe_session_id` is `UNIQUE` → the second package of a multi-package session fails after its coins were already added, and later packages are never credited;
- the error is caught and Stripe gets `200`, so it never retries;
- duplicate protection is an in-memory map that a restart clears; a re-sent event then adds coins again before the insert fails.

New behaviour, in **one transaction** (`SqlExecutor.inTransaction`):
1. Parse the session's cart from metadata (`items` = `"id:qty,id:qty"`, or legacy `packageId`) and resolve each package.
2. Totals: `tokens = Σ (tokens + bonusTokens) × qty`, `cents = Σ priceCents × qty`. `package_id` = the package id when the session contains a single distinct package (any quantity), otherwise `NULL`.
3. `INSERT INTO token_purchases (...) VALUES (...) ON CONFLICT (stripe_session_id) DO NOTHING RETURNING id`.
4. Only if a row was inserted: add `tokens` to `eldercoin_balance` and `cents` to `spent`; then update the donator rank.
- Credit only when the session's `payment_status` is `"paid"`.
- If crediting throws, the webhook answers **500** so Stripe retries (safe now). The in-memory map stays as a fast first filter only.
- Pure helpers (metadata parsing, totals) live in a small class with unit tests.

### 1.2 `GET /api/stripe/checkout-status?session_id=cs_…`
- Bearer auth required (same `authenticate` as the store endpoints); CORS as the other store endpoints.
- Looks up `token_purchases` by `stripe_session_id` **and** the caller's `account_id`.
- Response `{success:true, credited:bool, tokensCredited:int, balance:int}`; `credited:false` when no row matches (unknown session, another account's session, or webhook not processed yet). `400` if `session_id` is missing or longer than 100 chars.

### 1.3 `salesCount` on store products
`GET /api/store/config` adds `salesCount` to each product: `SELECT product_slug, COUNT(*) FROM item_purchases GROUP BY product_slug`, computed with the config and cached with it (30 s).

### 1.4 Live configuration (via the VPS Claude, prompts provided at rollout)
- `stripe.web_success_url: https://store.elderos.io/checkout/success`
- `stripe.web_cancel_url: https://store.elderos.io/checkout/cancel`
- Test rows in `token_packages` (mirroring the launcher's 6 package images, $10–$1,000).
- Stripe dashboard (test mode): a webhook endpoint `https://api.elderos.io/api/stripe/webhook` for `checkout.session.completed`, its signing secret in `stripe.webhook_secret`.

The launcher's checkout and return URLs are unchanged until Phase 6.

---

## 2. Store site structure (Elderos-Website, new `Store/`)

```
Store/
├── .htaccess                 security headers + CSP + clean URLs
├── index.html                the store (hash tabs)
├── checkout-success.html     served at /checkout/success
├── checkout-cancel.html      served at /checkout/cancel
├── css/store.css
├── js/config.js              API base
├── js/store-api.js           Hub calls, auth header, 401 handling
├── js/carts.js               item cart + coin cart (localStorage)
├── js/store.js               page start-up, tabs, header, data loading
├── js/products.js            product cards, details window, filters
├── js/limited.js             event header, countdown, stats polling
├── js/eldercoins.js          package cards
├── js/checkout.js            item checkout window, Stripe redirect
├── js/checkout-result.js     success / cancel pages
└── assets/                   logo.png, favicon.ico, discord-icon.png, eldercoins/package_{1..6}.png, coins.png
```

- **CSP** (as Account, plus the API host for product images):
  `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://api.elderos.io; connect-src 'self' https://api.elderos.io; frame-ancestors 'none';`
  Stripe Checkout is a top-level redirect, so no Stripe script or frame is allowed or needed.
- **Clean URLs:** `/checkout/success` → `checkout-success.html`, `/checkout/cancel` → `checkout-cancel.html`. Every asset path is absolute.
- **Tabs** are hash routes (`#featured`, `#limited`, `#mystery-boxes`, `#cosmetics`, `#untradeables`, `#eldercoins`); unknown hash → `#featured`; back/forward works.
- **Deploy:** `.cpanel.yml` copies `Store/*` and `shared/*` to `/home/eldessdm/public_html/store.elderos.io/` (cPanel forces new subdomains under `public_html`).
- **Navbar:** "Store" link → `https://store.elderos.io`, first on the right: `Wiki · Hiscores · News · [logo] · Store · Adventurers · Creators · Vote` (desktop and mobile). `navbar.js` version bumped on every page.
- Follows `SECURITY.md`: no inline scripts, no `on*=` attributes, API/user text only via `textContent`.

### Data
- On load: `GET /api/store/config` (products, banners, `limited_event`, `tokenPackages`); `GET /api/store/balance` when logged in; `GET /api/store/limited-event` (optional Bearer) when `limited_event` is active (now between `startTime` and `endTime`).
- Limited tab open: `GET /api/store/limited-event/stats` every 30 s.
- Balance refreshes after a purchase and when the tab becomes visible again.
- **Sale price** = `discountPercent > 0 ? ceil(price × (100 − discountPercent) / 100) : price` — identical to `YamlProduct.discountedPrice()`. Price field: `priceTokens`, falling back to `price`.
- Product images: `imageUrl` (absolute, on `api.elderos.io`). Package images: local `assets/eldercoins/package_{id}.png`, falling back to `coins.png`.

### Login
Browsing and both carts work logged out. Checkout and Pay-with-card require login through the navbar's login window (`Auth`, shared cookie); carts survive the login reload. A `401` with `invalid_token`/`missing_token` shows the "session expired, please log in again" notice.

### Carts (`carts.js`)
- Two carts in `localStorage`: `elderos_store_items` (`[{productId, quantity}]`) and `elderos_store_coins` (`[{packageId, quantity}]`).
- Quantity per line 1–100 (matches `BatchCart.MAX_QUANTITY`); adding an existing line increments it.
- On load each cart is checked against the current config: lines for products/packages no longer sold are dropped, with a note naming them.

---

## 3. Page

**Header bar** (below the navbar): "Elderos Store"; balance pill (coin icon + amount; click → `#eldercoins`); **Items** cart button (orange, count badge, "99+" cap) and **Coins** cart button (purple, card icon, shown when non-empty or on `#eldercoins`).

**Tabs:** Featured · Limited (only during an active event, pulsing dot) · one tab per product category in config order (known labels: Mystery Boxes, Cosmetics, Untradeables; unknown slugs title-cased) · Eldercoins.

**Featured tab**
- Banner carousel: image, title, description, "% OFF" box when `discountPercent > 0`, CTA button. `ctaAction` `category:<slug>` opens that tab (`#<slug>`); `eldercoins` opens `#eldercoins`. Auto-rotates every 6 s, pauses on hover/focus, dots; no auto-rotate under `prefers-reduced-motion`.
- "New & featured": up to 8 featured, non-limited products, config order.
- Side column: "Featured" (3) and "Top sellers" (top 5 by `salesCount`, ranks 1–3 gold/silver/bronze, "N sold").

**Category tabs:** search (name + description), world filter (All / Economy / PvP / League — matches `worlds` values `economy`, `pvp`, `league`; `all` matches every filter), sort (Default / Price ↑ / Price ↓ / Best sellers), item count. Limited products appear only on the Limited tab.

**Product card:** badge (HOT, NEW, BEST, SALE, LIMITED), "MAX n" for limited items, "+bonus" pill when `bonusAmount > 0`; icon over a glow in `productColor`; name; struck-through price + sale price when discounted; limited stock bar ("N left", "Only N left!" below 15%, green/amber/red); button: Add to cart · In cart ×N · Sold out · Owned (x/max).
**Details window:** large image, description, category and world pills, "N% OFF" badge, quantity stepper (1 to min(100, stock left, personal limit left)), live total, **Add to cart**, **Buy now** (adds, then opens checkout), "You need N more Eldercoins → Get coins" when short.

**Limited tab:** event header (icon, name, description, DD:HH:MM:SS countdown), urgency banner when time left ≤ `urgency.thresholdHours`, 4 stats (items available, stock left, players shopping, items purchased), limited products, "Your event purchases" when logged in.

**Eldercoins tab:** "Power up your experience" with three points (account-bound, instant delivery, secure payment by Stripe); package cards: image, name, coins + bonus, "+X% BONUS" (X = round(bonus / tokens × 100)) when bonus > 0, price, featured highlight, Add to cart / In cart.

**Cart panels:** lines with icon, name, quantity stepper, line total, remove. Item cart: total, balance after, **Checkout** (disabled when short, with "You need N more Eldercoins → Get coins"). Coin cart: total in $ and coins, **Pay with card**.

**Mobile (≤ 768 px):** tabs scroll horizontally, product grid 2 per row, cart panels full width.

Styling reuses the Account site's tokens; animations stay light and respect `prefers-reduced-motion`.

---

## 4. Checkout and errors

**Items (Eldercoins):** Checkout → login if needed → checkout window (lines, total, balance after) → **Confirm** sends `POST /api/store/purchase-batch {items:[{productId, quantity}]}`; button disabled while sending.
- Success: "Purchase complete! Your items have been delivered to your account."; item cart cleared; balance = `newBalance`; limited data reloaded.
- Failure: the Hub's `message`; cart kept; config / limited data reloaded.

**Eldercoins (card):** Pay with card → login if needed → `POST /api/stripe/create-checkout {items:[{packageId, quantity}], returnTo:"web"}` → `window.location = checkoutUrl`. The coin cart is **kept** until the coins are credited. `503 stripe_not_configured` / `web_checkout_not_configured` → "Card payments aren't available right now."; other errors → the Hub's message.

**`/checkout/success?session_id=…`:** "Payment received — adding your Eldercoins…", polls `checkout-status` every 2 s for up to 60 s.
- Credited → "+N Eldercoins added. New balance: X"; coin cart cleared; **Back to store** / **Spend your coins**.
- Timeout → "Your payment went through, but the coins haven't arrived yet. They usually appear within a few minutes — refresh this page, or contact us with reference …" (last 8 characters of the session id).
- Logged out → asks to log in, then continues.
- Missing `session_id` → "We couldn't find this payment on your account."

**`/checkout/cancel`:** "Payment cancelled — you weren't charged, and your cart is saved." Link to `/#eldercoins`.

**Everywhere:** store fails to load → message with **Retry**, never a blank page; API and user text via `textContent` only.

---

## 5. Testing and rollout

**Hub**
- Unit tests: metadata parsing, session totals, `checkout-status` response building, `salesCount` merge.
- Local Hub + local DB (config copy with a local test webhook secret): the same signed `checkout.session.completed` twice → coins credited once; a three-package session → all credited in one row; `checkout-status` → credited for the owner, `credited:false` for another account.
- Full Hub suite green.

**Store** — `tools/store-e2e/` (headless Chrome, production CSP plus `http://localhost:8084`, local Hub): all tabs, search, filters, details window; both carts survive reload; item checkout success and insufficient-balance failure; Limited tab with event dates moved forward in the local test config copy only; success page driven by a locally signed webhook; cancel page. Any console error or CSP violation fails the run. If the local Hub has Stripe test keys, also check Pay with card reaches `checkout.stripe.com`.

**Rollout**
1. User adds the `store` DNS record in Cloudflare; Claude creates the cPanel subdomain through the user's logged-in cPanel tab.
2. Hub deploy (webhook fix, checkout-status, salesCount, and the `f88b299` purchase fix) — after asking.
3. VPS Claude sets the web return URLs and test packages; user confirms the Stripe test-mode webhook.
4. Website deploy (Store site + navbar link).
5. Live acceptance with a throwaway account: two packages with the Stripe test card (`4242 4242 4242 4242`), coins credited once, success page shows them; an item purchase; a cancelled payment keeps the cart.

**Docs:** roadmap marks Phase 3 done; `Elderos-Website/CLAUDE.md` adds the Store site; memory updated.

**Out of scope:** store content (products, the expired limited event, real packages) — the owner's to set in `assets/store/store-config.yaml` and `token_packages`; ranks and coupons (unused by the launcher); `::store` (Phase 4).
