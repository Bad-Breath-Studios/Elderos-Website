# Store polish — login gate, single cart, feature icons, dropdown chevron, forgot-password link

Date: 2026-12-18. Site: `Store/` (store.elderos.io), live since 2026-12-18. Approved by the user in chat.
Builds on `2026-12-18-store-site-design.md`. Website only — no Hub change.

## 1. Store only for logged-in users

- On load, `store.js` checks `Auth.isLoggedIn()` before anything else. Logged out: show only a centred card
  (`#store-gate`) and stop — no store config fetch, no tabs, products, carts or cart button.
- Card content (same look as the account site's logged-out card):
  - Title: "Log in to visit the store"
  - Text: "Browse items, buy Eldercoins and check your balance."
  - Button **Log in** (`#gate-login`) → opens the shared navbar login window (`StoreApi.openLogin()`); the navbar
    reloads the page after a successful login, so the store then starts normally.
  - Link **Create an account** → `https://account.elderos.io/register`
  - Link "Forgot your password?" → `https://account.elderos.io/forgot-password`
- The store header (title, balance pill, cart button), tabs and views stay hidden while logged out.
- A session that expires while the store is open keeps today's behaviour (`StoreApi` session-expired path → navbar
  logs out → page reloads → the gate shows).
- `/checkout/success` and `/checkout/cancel` are unchanged (success already asks to log in).
- Website-only gate: the Hub's `/api/store/*` stays public (the launcher uses it; prices aren't secret).

## 2. One cart button, tabs inside the cart

- Header: the Items and Coins buttons are replaced by one icon button `#cart-btn` (inline SVG shopping-cart icon,
  `aria-label="Cart"`, `aria-expanded`, `aria-controls="cart-panel"`) with a badge `#cart-count` = item count of
  the item cart + item count of the coin cart (`Carts.items.count() + Carts.coins.count()`, the same counting as today's badges; hidden at 0; "99+" above 99). The balance pill stays.
- One panel `<aside class="cart-panel" id="cart-panel">` replaces `#items-cart` and `#coins-cart`:
  - Head: two tabs (`role="tablist"`): **Items** (`#cart-tab-items`) and **Eldercoins** (`#cart-tab-coins`), each with
    its own small count, plus the close button.
  - Body: two tab panels, `#cart-pane-items` and `#cart-pane-coins`, holding exactly today's contents and ids
    (`items-cart-lines`, `items-cart-empty`, `items-cart-summary`, `items-cart-total`, `items-cart-after-row`,
    `items-cart-after`, `items-cart-short`, `items-cart-short-text`, `items-cart-getcoins`, `items-checkout-btn`,
    `coins-cart-lines`, `coins-cart-empty`, `coins-cart-summary`, `coins-cart-total`, `coins-cart-coins`,
    `coins-cart-error`, `coins-pay-btn`), so rendering and checkout code keep working.
- Which tab opens: **Eldercoins** if the store is on the Eldercoins tab, or if only the coin cart has lines;
  otherwise **Items**. Clicking a tab switches without closing. Arrow keys move between the two tabs.
- `CartPanels` API: `open(which?)` (`'items' | 'coins'`; omitted → the rule above), `close()`, `render()`,
  `showTab(which)`. Existing callers that opened a specific cart (e.g. "Get coins" → Eldercoins tab, Buy now) pass
  `which`. Escape and outside click close it, as now.
- Remove the old `#items-cart-btn`, `#coins-cart-btn`, `#items-cart-count`, `#coins-cart-count` and their
  logic in `Store.renderHeader()` (the "In cart ×N" package-button text stays).

## 3. Icons on the three Eldercoins cards

- Inline SVG line icons (24×24 viewBox, `stroke="currentColor"`, `fill="none"`, stroke-width 2, `aria-hidden="true"`)
  above each title, coloured with the store's purple accent:
  - Account-bound: shield with a check mark
  - Instant delivery: lightning bolt
  - Secure payment: credit card with a small lock
- Static markup in `Store/index.html`; no icon library, no new requests.

## 4. Filter dropdown chevron

- `.filter-bar select`: `appearance: none`, right padding for the arrow, custom thin chevron drawn by a wrapper
  `.select-wrap::after` (CSS borders, no image — no CSP change), text-grey; orange (`--accent`) on hover/focus.
- `option`: store dark background and light text. The hovered option's highlight colour is the operating system's
  and stays as is (decided: no custom dropdown).

## 5. "Forgot your password?" in the navbar login window

- `shared/navbar.js`, login step 1 (`#nav-login-step-creds`): add a right-aligned link
  `<a class="nav-login-forgot" href="https://account.elderos.io/forgot-password">Forgot your password?</a>`
  directly under the password field (before the Log In button), styled small and muted like `.nav-login-note`
  links, accent colour on hover (`shared/navbar.css`).
- Every site gets it through the shared navbar: bump `navbar.js?v=` and `navbar.css?v=` on all 25 pages.
- The reset page itself (`Account/forgot-password.html`, email code or 2FA) is unchanged.

## Testing

- `tools/store-e2e/e2e.mjs`:
  - "store loads logged out" becomes: logged out → `#store-gate` visible, no `.product-card`, no `#cart-btn`, and no
    request to `/api/store/config`; the Log in button opens the navbar login window.
  - Steps that browsed logged out (search/filter/sort, details window, limited tab) run after login instead.
  - Cart steps use `#cart-btn` and the tabs; a new step checks the default tab rule and tab switching.
- `node --test tools/store-e2e/unit.test.mjs` stays green.
- Bump `?v=` on every changed Store CSS/JS reference.
