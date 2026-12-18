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
├── Vote/           → vote.elderos.io     — Voting page (TBD)
├── Account/        → account.elderos.io  — Register, login, password reset, 2FA, Discord linking
└── Store/          → store.elderos.io    — Items (Eldercoins) and Eldercoin packages (Stripe)
```

## Technology

All pages are **vanilla HTML/CSS/JS** — no build step, no frameworks. Apache serves each folder with `.htaccess` for routing and caching.

- **Fonts:** Cinzel (headings), DM Sans (body on Home/Play), Outfit (body on Hiscores), JetBrains Mono (monospace data)
- **CSS Variables:** All pages share the same color palette via `:root` variables (`--bg-deep`, `--accent`, `--text`, etc.)
- **Icons:** OSRS sprite images (pixelated rendering) in `assets/` subfolders

## Shared Navigation

All public pages (Home, Play, Hiscores) use an **identical navigation bar**. When updating the nav on any page, update all three to match.

**Nav structure:**
```html
<nav>
    <a href="https://elderos.io" class="nav-logo">
        <img src="assets/logo.png" class="nav-logo-img">
        <span class="nav-logo-text">ELDEROS</span>
    </a>
    <div class="nav-links">
        <a href="..." class="nav-link">Features</a>
        <a href="..." class="nav-link">Wiki</a>
        <a href="..." class="nav-link active">Hiscores</a>
        <a href="..." class="nav-link">Discord</a>
        <a href="..." class="nav-cta">Play Now</a>
    </div>
    <div class="nav-hamburger" id="hamburger">...</div>
</nav>
<div class="mobile-menu" id="mobileMenu">...</div>
```

**Nav CSS key properties:**
- `position: fixed`, `height: 72px`, `z-index: 100`
- `background: rgba(6, 6, 10, 0.6)`, `backdrop-filter: blur(20px)`
- Logo text: gradient `linear-gradient(135deg, var(--accent), var(--gold))`
- Active link: `color: var(--accent)` (orange)
- CTA button: `box-shadow: 0 0 20px var(--accent-glow)`
- Mobile: hamburger menu at `≤768px`, nav-links hidden

**Link URLs:**
| Link | URL |
|------|-----|
| Home/Logo | `https://elderos.io` |
| Features | `https://elderos.io#features` |
| Wiki | `https://wiki.elderos.io` (target=_blank) |
| Hiscores | `https://hiscores.elderos.io` |
| Discord | `https://discord.gg/MwkvVMFmfg` (target=_blank) |
| Play Now | `https://play.elderos.io` |

Set `class="active"` on the nav-link for the current page. On the Play page, the CTA gets `active` class instead.

## Pages

### Home (`Home/`)
Landing page with hero, features grid, stats bar, footer. Single-file (all CSS inline in `<style>`). Uses scroll reveal animations. `DM Sans` body font.

### Play (`Play/`)
Download launcher page. Single card with download button that currently shows a "Coming Soon" modal directing to Discord. Footer. Single-file. `DM Sans` body font.

### Hiscores (`Hiscores/`)
Public hiscores leaderboard consuming Hub API at `/api/v1/hiscores`. Three-column grid layout (sidebar + content + right panel). Features: skill/boss/activity leaderboards, player profiles (inline), game mode + donator filtering, pagination, grade system. `Outfit` body font, `JetBrains Mono` for data.

**Files:** `index.html`, `css/hiscores.css`, `js/hiscores.js`
**API:** `https://api.elderos.io/api/v1/hiscores` (public, no auth)
**Cache busting:** Bump `?v=N` on CSS/JS references in `index.html` after every change

### Staff (`Staff/`)
Auth-gated staff portal. Three-step login (credentials + 2FA + Discord session key). Modular JS namespace pattern. Many CSS/JS files for different sections (search, bans, mutes, worlds, commands, etc.).

**Files:** `index.html` (login), `dashboard.html` (main app), `css/*.css`, `js/*.js`
**API:** `https://api.elderos.io/api/v1/staff/*` (Bearer JWT auth)

### Vote (`Vote/`)
Placeholder — voting page to be implemented.

### Account (`Account/`)
Account management on the web (replaces the launcher's account screens). Pages: `index.html` (dashboard: details, password, display name, Discord), `register.html`, `forgot-password.html`, `security.html` (2FA). Clean URLs via `.htaccess` (`/register` → `register.html`), so every asset path is absolute. Shared helpers in `js/account.js` (`Account.api`, `bindForm`, validation). Login uses the shared navbar modal. Captcha: set `TURNSTILE_SITE_KEY` in `js/config.js` (and the Hub's `turnstile.*`, and the CSP) to turn on.
**API:** `https://api.elderos.io/api/auth/*` (Bearer from the shared `elderos_token` cookie).
**Tests:** `tools/account-e2e/` (headless Chrome against a local Hub).

### Store (`Store/`)
The web store (replaces the launcher's store). One page with hash tabs (`#featured`, `#limited`, one per product category, `#eldercoins`), two localStorage carts (`elderos_store_items`, `elderos_store_coins`), and `/checkout/success` + `/checkout/cancel` for Stripe Checkout (`returnTo:"web"`). Pure helpers in `js/store-model.js` and `js/carts.js` (unit tests: `node --test tools/store-e2e/unit.test.mjs`). Product images come from `https://api.elderos.io/assets/store/…` (allowed in the CSP).
**API:** `https://api.elderos.io/api/store/*`, `/api/stripe/create-checkout`, `/api/stripe/checkout-status`.
**Tests:** `tools/store-e2e/` (headless Chrome against a local Hub).

## Deployment (Git-based)

The website repo is at `https://github.com/Bad-Breath-Studios/Elderos-Website.git` and is connected to cPanel via Git Version Control. Deployment is handled by `.cpanel.yml` which copies each subfolder to its subdomain directory:

| Subfolder | Server Path | Subdomain |
|-----------|-------------|-----------|
| `Home/` | `/home/eldessdm/public_html/` | elderos.io |
| `News/` | `/home/eldessdm/news.elderos.io/` | news.elderos.io |
| `Hiscores/` | `/home/eldessdm/hiscores.elderos.io/` | hiscores.elderos.io |
| `Play/` | `/home/eldessdm/play.elderos.io/` | play.elderos.io |
| `Staff/` | `/home/eldessdm/staff.elderos.io/` | staff.elderos.io |
| `Vote/` | `/home/eldessdm/vote.elderos.io/` | vote.elderos.io |
| `Account/` | `/home/eldessdm/public_html/account.elderos.io/` (cPanel now forces new subdomains under public_html) | account.elderos.io |
| `Store/` | `/home/eldessdm/public_html/store.elderos.io/` | store.elderos.io |

**Workflow after making changes:**
```bash
git add -A
git commit -m "description of changes"
git push
```
Then manually trigger deploy in cPanel → Git Version Control → "Update from Remote" + "Deploy HEAD Commit".

**Important:**
- Do NOT create zip files — the old zip/upload workflow is deprecated
- Do NOT modify `.cpanel.yml` unless adding a new subdomain
- Cache busting (`?v=N`) on CSS/JS references is still needed — Cloudflare CDN caches aggressively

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
- `assets/logo.png` — Elderos shield/crest logo
- `assets/favicon.ico` — Browser tab icon
- `assets/discord-icon.png` — Discord logo (Home, Play)
- `assets/staff-ranks/*.png` — Staff role icons
- `assets/donator-ranks/*.png` — Donator tier icons (10 tiers)
- `assets/game-ranks/*.png` — Game mode icons (Normal, Ironman, Hardcore, Ultimate, Group, Perma)
- `assets/skills/*.png` — Skill icons (23 skills, Hiscores only)
- `assets/bosses/*.png` — Boss icons (18 bosses, Hiscores only)
- `assets/minigames/*.png` — Minigame icons (Hiscores only)
