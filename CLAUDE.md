# Elderos-Website

Centralized folder for all public-facing Elderos web pages. Each subfolder is an independently deployable site served via Apache on its own subdomain.

## Structure

```
Elderos-Website/
├── Home/           → elderos.io          — Landing page
├── News/           → news.elderos.io     — News & updates page
├── Play/           → play.elderos.io     — Launcher download page
├── Hiscores/       → hiscores.elderos.io — Public hiscores leaderboard
├── Staff/          → staff.elderos.io    — Staff management portal (auth-gated)
├── Vote/           → vote.elderos.io     — Vote sites, streaks, rewards, weekly leaderboard
├── Account/        → account.elderos.io  — Register, login, password reset, 2FA, Discord linking
├── Store/          → store.elderos.io    — Items (Eldercoins) and Eldercoin packages (Stripe)
└── Wiki/           → wiki.elderos.io     — The wiki's articles and page template (built, not copied: see Wiki)
```

## Technology

All pages are **vanilla HTML/CSS/JS** — no build step, no frameworks. Apache serves each folder with `.htaccess` for routing and caching.

- **Fonts:** Cinzel (headings), DM Sans (body on Home/Play), Outfit (body on Hiscores, Store, Account), JetBrains Mono (monospace data)
- **CSS Variables:** All pages share the same color palette via `:root` variables (`--bg-deep`, `--accent`, `--text`, etc.)
- **Titles:** a page title is white Cinzel with its accent word in flat `var(--accent)` orange ("Elderos <span class="accent">Hiscores</span>"; hero titles 2.2rem, weight 700, 0.05em spacing). Never gold and never a gradient: `--gold` is for coins, prices and first place.
- **Icons:** OSRS sprite images (pixelated rendering) in `assets/` subfolders

## Shared Navigation

Every site renders the same navbar from `shared/`: load `shared/auth.js`, `shared/navbar.css` and
`shared/navbar.js` and put an empty `<div id="navbar"></div>` in the page. **Never hand-write nav markup** —
`navbar.js` builds it (desktop bar, mobile menu, login modal, account dropdown).

- **Desktop layout:** `Wiki · Hiscores · News · [logo] · Store · Adventurers · Vote`, with the
  auth button (Log In, or the account dropdown) pinned right. The left and right link groups have equal
  width (`flex: 1 1 0`) so the logo stays centred.
- **Mobile menu** lists the same links (plus Account when logged in; Security is a panel on the Account page, not a link of its own).
- **Staff Panel** link (`staff.elderos.io`) shows in the account dropdown and mobile menu only for staff
  (`isStaff` in the Hub account JSON). A site with no cached account fetches `/api/auth/me` once to find out.
- **Login window** has a "Forgot your password?" link to `account.elderos.io/forgot-password`.
- **Active link** comes from the hostname (`getActivePage()` in `navbar.js`) — pages don't set it.
- **Breakpoints:** below 1100px the links collapse into the hamburger; 1100–1479px link padding is
  `8px 10px`; 1100–1359px the logged-in username is hidden (the button keeps `aria-label`/`title`).
- **Cache busting:** whenever `shared/navbar.*` changes, bump its `?v=` on **every** page that loads it
  (23 pages, one of them the wiki's `Wiki/templates/page.html`; currently `navbar.css?v=18`, `navbar.js?v=39`).
  `grep -rl "navbar.js?v=" --include=*.html .` The same 23 load `shared.css?v=5` and `footer.js?v=10`.
- **Deploy:** the Worker serves `shared/` at `/shared/` on every site (`hosting/worker.js`).
- **Lockdown check:** `navbar.js` asks `api.elderos.io/api/v1/public/site-status` on every non-homepage site
  and redirects to elderos.io when locked (staff bypass aside). Pages show at once and the check runs in
  the background; only after a check has seen a lockdown (cookie `elderos_site_locked`, 5 minutes, all
  subdomains) does `lockdown-check.js` (13 pages, `?v=8`) hide pages until the check answers. So a visitor
  arriving during a lockdown can see a page for a moment before the redirect: accepted for speed.
- **Pre-launch (owner, staff panel → Pre-launch):** the same `site-status` answer carries `lockedPages`
  (staff-only pages: `store`, `vote`, `news`, `hiscores`, `adventurers`, `play`,
  `wiki`) and `registrationOpen`. A locked page redirects everyone but logged-in staff to elderos.io (staff see a
  "Staff only" pill); `lockdown-check.js` keeps a locked page hidden until the check answers (cookie
  `elderos_locked_pages`; before any check, the default `store.wiki`). Links to locked pages
  and register links hide through classes on `<html>` (`pl-lock-<page>`, `pl-reg-closed`; rules in
  `shared.css`): tag a link `data-page-link="<page>"` or `data-reg-link`. Don't tag links inside a
  sentence. Page keys come from `pageKey()` in `navbar.js` and must match the Hub's `LOCKABLE_PAGES`.
  This hides pages from normal visitors only: the files are still public to anyone who fetches them.
  **Tests** of page keys and locks: `node --test tools/nav-e2e/unit.test.mjs`.
- **Gone (2026-12-28):** the Creators site (creators.elderos.io, with Clips), the staff panel's Top 10 Clips page
  and the Affiliate page were removed. The Hub may still send the `creators` and `affiliate` page keys: the sites
  ignore them. Don't add them back.
- **Login card:** pages that need an account show the shared card,
  `ElderosNav.renderLoginGate(element, { title, hint })` (styles in `navbar.css`); its Log in button opens
  the navbar login window (`ElderosNav.openLogin()`). Never build a page-specific login form.

## Sign-in from the game

A link the game opens ends in `#handoff=<code>`. **Only the Elderos client's own browser signs in**: the client puts
`ElderosClient/1` in its user agent (`Auth.inElderosClient()`). Without that, anyone could send their own game link to
someone else, whose purchases in their ordinary browser would then land on the sender's account. There is no prompt.

In every browser `shared/auth.js` removes the fragment from the address at once. In the client, outside a frame and
when nobody is logged in, it then swaps the code at the Hub (`POST /api/auth/handoff`) for a session and reloads the
page; in every other case nothing is sent and the page is as without the fragment. The page stays hidden meanwhile (4
seconds at most, then the request is aborted; also a page `lockdown-check.js` hid, whichever script runs first). A
session that is already there is never replaced, also one that starts while the answer is on its way. `auth.js` loads
before any third-party script. A link to a page already open changes only the fragment, so `hashchange` is watched too.
`navbar.js` waits for the swap (`Auth.signInSettled()`) before the site-status check, which would send a
not-yet-signed-in staff member away. No site may be framed.

- Such a session (`Auth.isGameSession()`, JWT claim `origin: game`) lasts 12 hours and has no password behind it. The
  Hub answers `reauth_required` on security changes; `Account.api` then shows "Confirm it's you" and resends with
  `reauth`. Staff and admin tools answer `game_session`: the player logs out and in again for those.
- `reauth_failed` is a 401 that is **not** a logout. Act on the `error` code.
- Never log or store a code. Never put a `handoff` value in a query string.
- Tests: `node --test tools/handoff-e2e/unit.test.mjs`, `node tools/handoff-e2e/e2e.mjs` (fake Hub, headless Chrome).
- `Home/client/trusted-sites.json` is the list of sites the client opens inside its own window.

## Advert links

`elderos.io/?ref=<name>` (any site but Account and Staff; also `elderos.io/ref=<name>`, a redirect in `Home/.htaccess`)
says which toplist or advert sent a visitor. `navbar.js` (`rememberAdSource`) tells the Hub and keeps the name in the cookie
`elderos_src` for 30 days; the first link keeps the credit and names the Hub does not know are dropped. `register.js` sends
it as `source` and then clears it. On the Account site `?ref=` is a friend's name instead (Refer a friend). Staff make the
links on the panel's Advert links page (`Staff/js/ad-sources.js`, co-owners and up). Tests: `tools/nav-e2e/unit.test.mjs`,
`node tools/staff-e2e/ad-sources-e2e.mjs` (fake Hub). The Tickets page's Discord moderation box: `node tools/staff-e2e/discord-moderation-e2e.mjs`.

## Player name suggestions

`shared/name-suggest.js` + `shared/name-suggest.css` (Hiscores, Adventurers): `NameSuggest.attach(input, { url, onPick })`
lists up to 8 names under a search box from the Hub's `GET /api/v1/profile?search=<text>` (2 to 12 characters), with
rank icons; arrows, Enter and Escape work. A Hub without that feed leaves the box plain. It is a top-level `const`, so
test for it with `typeof NameSuggest`, not `window.NameSuggest`. Tests: `node --test tools/nav-e2e/suggest.test.mjs`.

## Page Background

Every public page has the same background: the `--bg-page` colour plus the glow and grain layers defined once in `shared/shared.css`. Put `<div class="ambient-bg"></div><div class="grain"></div>` first in `<body>`. **Never add `.ambient-bg`/`.grain` rules, a `body` background or a `--bg-page` override to a site's own CSS** — that is how the sites drifted apart before. Both layers use negative z-index, so page content needs no z-index to sit above them. When `shared/shared.css` changes, bump its `?v=` on every page.

## Pages

### Home (`Home/`)
Landing page with hero, features grid, stats bar, footer. Single-file (all CSS inline in `<style>`). Uses scroll reveal animations. `DM Sans` body font.
**Live strip:** the pills at the foot of the hero (`#hm-strip`): players online, the event running now and the next
one, from `/api/stats/public`, `/api/v1/events/active` and `/api/v1/events/upcoming`, refreshed each minute while the
page is in view. It stays hidden when nobody is online and no event is on or planned. What it says is decided in
`js/live-model.js` (`node --test tools/home-e2e/unit.test.mjs`); `js/home.js` draws it.

### Play (`Play/`)
Download launcher page. Single card with download button that currently shows a "Coming Soon" modal directing to Discord. Footer. Single-file. `DM Sans` body font.

### Hiscores (`Hiscores/`)
Public hiscores leaderboard consuming Hub API at `/api/v1/hiscores`. Three-column grid layout (sidebar + content + right panel). Features: skill/boss/activity leaderboards, player profiles (inline), game mode + donator filtering, pagination, grade system. `Outfit` body font, `JetBrains Mono` for data.

**Compare:** `?compare=<name>&vs=<name>` shows two players skill by skill in place of the board (form in the right
panel, or the Compare button beside the search on small screens). It asks `/hiscores/player/{name}` twice; experience
decides a skill, total level decides Overall. Pure helpers in `js/compare-model.js`
(`node --test tools/hiscores-e2e/unit.test.mjs`).
A row's "vs" button picks the first player, a second one starts the comparison; an Adventurers profile's Compare
button opens `?compare=<name>`, which asks for the second. Staff ranked Administrator or higher are on no board: the
Hub answers their lookup with 404 `staff_hidden`, and the comparison then says they are staff (`CompareModel.unavailable`).

**Boss and activity boards:** `skill=<key>` also names a boss (`zulrah`, `kril_tsutsaroth`) or an activity
(`clues_hard`, `collection_log`); the lists `BOSSES` and `ACTIVITIES` in `js/hiscores.js` mirror the Hub's
(`ProfileBosses.boards()`, `ScoreBoards.ACTIVITIES`), so add a board in both. A boss board asks
`/hiscores/bosses?boss=<key>&sort=kills|time` (the Kills and Best time headings pick the order, `sort=time` in the
address), an activity board `/hiscores/activities?activity=<key>`; both take the mode, XP rate and donator filters.
Activity numbers come from the game's profile summary, so they can be a few minutes behind. A Hub from before these
boards answers `available: false` and the page says "Coming Soon". The comparison lists boss kills under the skills.
Boss icons without art of their own are the boss pet's or a drop's item sprite (`shared/sprites/bosses/`,
`shared/sprites/activities/`).

**Skill keys:** the address says `skill=artifice`; the Hub still calls it `augmentation` (`api` in `SKILLS`, `apiKey()`).

**Files:** `index.html`, `css/hiscores.css`, `js/hiscores.js`, `js/compare-model.js`
**API:** `https://api.elderos.io/api/v1/hiscores` (public, no auth)
**Cache busting:** Bump `?v=N` on CSS/JS references in `index.html` after every change

### Staff (`Staff/`)
Auth-gated staff portal. Three-step login (credentials + 2FA + Discord session key). Modular JS namespace pattern. Many CSS/JS files for different sections (search, bans, mutes, worlds, commands, etc.).

**Files:** `index.html` (login), `dashboard.html` (main app), `css/*.css`, `js/*.js`
**API:** `https://api.elderos.io/api/v1/staff/*` (Bearer JWT auth)

### Vote (`Vote/`)
Vote sites, streaks, rewards and the weekly leaderboard. Logged out, the vote-site grid shows the shared
login card (`#vote-gate`); rewards and the leaderboard still load.

### Account (`Account/`)
Account management on the web (replaces the launcher's account screens). Pages: `index.html` (dashboard: header, summary tiles, a Security panel with password and the whole 2FA flow in `js/two-factor.js`, a Profile panel with display name, Discord and the "show on my profile" switches for market, casino and clan, `POST /api/auth/<market|casino|clan>-visibility`), `register.html` (shows a "Registration is closed" card while the owner has sign-ups switched off), `forgot-password.html`. The old `/security` page is gone: `.htaccess` 301-redirects it to `/#security`, and links point at `account.elderos.io/#security`. Clean URLs via `.htaccess` (`/register` → `register.html`), so every asset path is absolute. Shared helpers in `js/account.js` (`Account.api`, `bindForm`, validation). Login uses the shared navbar modal. Captcha: set `TURNSTILE_SITE_KEY` in `js/config.js` (and the Hub's `turnstile.*`, and the CSP) to turn on.
**Refer a friend:** the dashboard's "Refer a friend" panel (`js/referrals.js`, pure helpers in `js/referral-model.js`): the player's link (`/register?ref=<name>`), what they earned, the reward ladder and each friend's milestones, all from `GET /api/auth/referrals`. The numbers and the wording of the rules come from the Hub; don't hard-code them. `register.html` shows who invited you and sends `ref`; after registering, the dashboard opens the welcome window once (`sessionStorage` `elderos_welcome`). A player without a referrer can name one in their first week (`POST /api/auth/referrals/name`). A Hub that doesn't answer leaves the panel hidden. Staff review flagged referrals on the staff panel's Referrals page (`Staff/js/referrals.js`).
**API:** `https://api.elderos.io/api/auth/*` (Bearer from the shared `elderos_token` cookie).
**Tests:** `tools/account-e2e/` (headless Chrome against a local Hub); referrals need no Hub: `node --test tools/account-e2e/referral.test.mjs` and `node tools/account-e2e/referral-e2e.mjs` (fake Hub).

### Adventurers (`Adventurers/`)
Public player profiles (`/<name>`): a header (with the clan) over the world tabs, then topic tabs Overview, Skills,
Combat, Progress, Marketplace and Casino, picked by `#hash` (`/<name>#skills`; `ProfileModel.parseTab`).
**Files:** `js/profile.js` (landing, 404, header, tab bar; `window.Profile`), `js/profile-model.js` (pure helpers,
unit-tested), `js/tab-*.js` (one per tab, registered in `Profile.tabs`), `js/style.js` (puts the chosen presets on
the page), `js/editor.js` (Customise); `css/profile.css`, `css/presets.css`, `css/editor.css`.
**Data:** `GET /api/v1/profile/{username}`. Boss kills, PvP rating and clan are live; the rest is the game's profile
summary: written once at each session's start, then checked about every 5 minutes and at logout and written only if
changed. So `summaryUpdatedAt` is the last write, neither "last changed" nor "last seen".
**Privacy:** everything is public except three parts with a switch each on the Account page: market
(`marketPublic`), casino (`casinoPublic`) and clan (`clanPublic`); the player (and, for the clan, staff) still sees it. The Marketplace tab
(open offers, `GET …/{username}/market`) and the Casino tab (`…/casino`: games, bet, gains, losses and profit, in all
and per game) load when first opened.
**Customise:** the owner picks presets and showcase stats with a live preview, saved with
`PUT /api/v1/profile/style`, which replaces the whole style. So when the answer has `styleUnavailable` (the Hub
couldn't read the style and sent an empty one), there is no editing.
**Presets:** the Hub's catalogue (`GET /api/v1/profile/presets`); donator ranks unlock them. Preset `<id>` is the class
`ps-<id>` (`_` → `-`), styled in `css/presets.css` for the page and the swatches (`.ps-demo`); a preset added to the
Hub needs its rule there. Banners are painted images under `assets/banners/`; none are shipped yet.
**Staff looks:** a preset with `staff` (a role) and no `rank` is for Administrators and up: Warden, Architect (Developer),
Regent (Co-owner), Sovereign (Owner), each richer than the one below. The editor lists one only for staff who can wear
it (`ProfileModel.offered`), tagged "Staff"; players never see them, locked or not. A theme whose colour moves names
its keyframes `ps-hue-*` (`style.js` keeps those in step) and must keep the hue short of 60, where gold turns green.
**Tests:** `node --test tools/adventurers-e2e/unit.test.mjs`, and `node tools/adventurers-e2e/e2e.mjs` (headless Chrome,
fixtures, no Hub).

### Store (`Store/`)
The web store (replaces the launcher's store). Logged-out visitors see only the shared login card (`#store-gate`); the store (`#store-app`) loads after login. One page with hash tabs (`#featured`, `#limited`, one per product category, `#eldercoins`), two localStorage carts (`elderos_store_items`, `elderos_store_coins`), and `/checkout/success` + `/checkout/cancel` for Stripe Checkout (`returnTo:"web"`). Pure helpers in `js/store-model.js` and `js/carts.js` (unit tests: `node --test tools/store-e2e/unit.test.mjs`). Product images come from `https://api.elderos.io/assets/store/…` (allowed in the CSP). The header has one cart button (`#cart-btn`) that opens one panel (`#cart-panel`) with Items and Eldercoins tabs; `StoreModel.defaultCartTab` picks the tab it opens on. Bought items are collected in game with `::claim` (one claim per purchase, inventory only, on the product's world types); the purchase message says so.
**API:** `https://api.elderos.io/api/store/*`, `/api/stripe/create-checkout`, `/api/stripe/checkout-status`.
**Tests:** `tools/store-e2e/` (headless Chrome against a local Hub).

### Wiki (`Wiki/`)
The public wiki: articles (Markdown), data corrections and the page template. How to write and check pages: `Wiki/README.md`.
It is a static site built by `Elderos-Deploy/tools/publish_wiki.py`, which takes the item and monster pages from the
game data and copies `shared/` in. It is served by the CDN Worker, **not** by the sites' Worker: a
change to the wiki or to `shared/` shows there only after the wiki is published again. An address is
`/w/<Title_with_underscores>/`, capitals count, and the game's quest window builds the same address (`wikiUrl` in Server).

## Deployment (Cloudflare Worker, since 2027-01-01)

One Worker, `elderos-sites`, serves all nine sites: `hosting/worker.js` picks the folder from the host name and holds the
redirects, short links, security headers and cache rules. `hosting/publish.mjs` uploads the committed files:

```bash
node hosting/publish.mjs --test              # the private test copy (secret link), from any branch
node hosting/publish.mjs --live --dry-run    # then without --dry-run; only from a clean, pushed main
```

- New site: add its folder and host to `SITES` in `hosting/worker.js`.
- Changed a redirect, header or CSP: change `hosting/worker.js`, and the site's `.htaccess` with it. `node --test hosting/worker.test.mjs`
  compares the two. The `.htaccess` files and `.cpanel.yml` are left from the old cPanel host, which is gone.
- The sites' DNS records hold a placeholder (192.0.2.1, proxied). Keep them, and the `elderos-sites` routes: without either, the site goes down.
- Cache busting (`?v=N`) on CSS/JS references is still needed — browsers keep scripts and styles for an hour
- Pages go out with `Cache-Control: no-cache`, so a publish shows at once

## Security

All security rules (CSP, escaping, SRI, headers, etc.) are in **`SECURITY.md`**. Read it before writing any JS or modifying `.htaccess` files. Key rules:

- No inline `<script>` blocks — all JS in external files
- Always `escapeHtml()` user-controlled data before inserting into HTML
- All `target="_blank"` links need `rel="noopener noreferrer"`
- CDN resources need SRI `integrity` attributes
- No `http://localhost` in production CSP
- Validate regex input before `new RegExp()` (ReDoS protection)

## Assets

Common assets duplicated across pages (each page is self-contained):
- `assets/logo.png` — Elderos shield/crest logo, 427x240 (~35 KB): the navbar shows it 96px tall on every page. Never commit full-size art (the old 2182x1227 copy was 2.9 MB and slowed every page); resize first and bump its `?v=` in `shared/navbar.js` and `shared/footer.js`
- `assets/favicon.ico` — Browser tab icon
- `assets/discord-icon.png` — Discord logo (Home, Play)
- **Rank icons are the game's chat icons**: copies of `Elderos-Server/.data/mod-icons/<index>_<name>.png` (13x13), in
  `shared/sprites/` and again in `Staff/assets/`. When the game's icons change, copy them over both and raise the
  `?v=` after `.png` in every script that names them (browsers keep a PNG for a week), then those scripts' own `?v=`.
  Owner, Co-owner, Onyx, Zenyte, Eternal and Ascendant move as in the game: beside their PNG is a GIF of the same name
  (copies of `Elderos-Interface-Generation/assets/sprites/gif/chat_<name>.gif`), and every script shows the GIF for
  those six. A new moving rank needs its GIF in both folders and its name in those scripts.
- `assets/staff-ranks/*.png` — Staff role icons
- `assets/donator-ranks/*.png` — Donator tier icons (10 tiers)
- `assets/game-ranks/*.png` — Game mode icons (Normal, Ironman, Hardcore, Ultimate, Group, Perma)
- `assets/skills/*.png` — Skill icons (24 skills, Hiscores only)
- `shared/sprites/bosses/*.png` — Boss icons (Hiscores boards and Adventurers profiles), `shared/sprites/activities/*.png` — activity board icons
- `assets/minigames/*.png` — Minigame icons (Hiscores only)
