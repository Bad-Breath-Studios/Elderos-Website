# Account Site (Phase 2) — Design

**Status:** approved in conversation on 2026-12-17. This is Phase 2 of `Elderos-Launcher/docs/superpowers/plans/2026-12-17-launcher-to-web-migration.md`.

**Goal:** a player can register, log in, set up 2FA, link Discord, change their password or display name, and reset a forgotten password on `account.elderos.io`, with no launcher installed.

**Repos:** Elderos-Website (new `Account/` site, shared navbar, copy fixes) and Elderos-Hub (QR code in 2FA setup, Discord return default).

---

## Decisions

| Topic | Decision |
|---|---|
| Captcha | Turnstile stays **off** at launch. The register and forgot-password pages render the widget and send its token only when `TURNSTILE_SITE_KEY` in `Account/js/config.js` is non-empty. Turning it on later means setting that key, plus `turnstile.enabled: true` and `turnstile.secret_key` in the Hub config, plus adding `https://challenges.cloudflare.com` to the CSP `script-src` and `frame-src`. |
| Structure | Separate pages (approach A), not a one-page app, and not under `elderos.io/account`. |
| 2FA QR code | The Hub renders it as SVG (zxing core). There is no JavaScript QR library. |
| Discord return | The Discord OAuth callback lands on the account dashboard (`https://account.elderos.io/`). |

---

## 1. Pages (Elderos-Website, `Account/`)

Every page loads `/shared/shared.css`, `navbar.css`, `footer.css`, `lockdown-check.js`, `auth.js`, `navbar.js` and `footer.js` (the same set and order as `Vote/index.html`), then `css/account.css`, `js/config.js` and `js/account.js`, then a page script.

Files:
- `Account/index.html` + `js/dashboard.js`
- `Account/register.html` + `js/register.js`
- `Account/forgot-password.html` + `js/forgot-password.js`
- `Account/security.html` + `js/security.js`
- `Account/css/account.css`
- `Account/js/config.js` (holds `TURNSTILE_SITE_KEY`, empty)
- `Account/js/account.js` (shared helpers: `api(path, body, {auth})`, form error and busy handling, 401 handling, rendering helpers)
- `Account/.htaccess`

### `/` — dashboard (`index.html`)

**Logged out:** a panel reading "Log in to manage your account". It has a button that opens the existing navbar login modal (the same element the navbar's Login button opens; the modal already handles 2FA), plus links to Register and Forgot password. After a successful login through the modal, the page re-renders as logged in.

**Logged in**, using `GET /api/auth/me` (`account` object):
- **Details:** username, email, `createdAt`, `lastLoginAt`, `eldercoins_balance`, `donatorRank`.
- **Change password:** current password, new password and confirm → `POST /api/auth/change-password {currentPassword, newPassword}`. The new password must be at least 6 characters.
- **Display name:** shows `nameChangeCost` (5,000 Eldercoins) and, when present, the cooldown (`nameChangeCooldownExpiresAt`).
  - The change form → `POST /api/auth/change-display-name {newName}`. The response's `account` replaces the cached account.
  - When `previousDisplayName` is present, a **Revert** button → `POST /api/auth/revert-display-name`.
- **Discord:**
  - Unlinked: a **Link Discord** button → `POST /api/auth/discord/authorize` (Bearer), which returns `{url}`. The browser then goes to the returned Discord URL.
  - Linked: the `discordUsername`, the avatar (from `discordId` + `discordAvatarHash` on `cdn.discordapp.com`), and **Unlink** → `POST /api/auth/discord/unlink`.
- **Discord result banner:** when the page loads with `?discord=linked|cancelled|error` (and `reason=` on errors), it shows a success, neutral or error banner, then removes the query string with `history.replaceState`.
  - Error reasons use the same wording as `Home/js/discord-result.js`.
  - The banner shows whether the user is logged in or not.

### `/register` (`register.html`)

- Fields: username, email, password, confirm password.
- Client-side rules mirror the Hub (`AuthApiServer.java:52-55`): username 3–12 characters from `[a-zA-Z0-9_ ]`, email must contain `@` and `.`, password at least 6 characters, and confirm must match.
- The Hub stays the authority: its error message is shown as-is.
- Submit → `POST /api/auth/register {username, email, password}` (plus `turnstileToken` when Turnstile is on). On success → `Auth.storeLogin(token, account)` and go to `/`.
- Opening it while logged in sends you to `/`.

### `/forgot-password` (`forgot-password.html`)

Two methods on one page:
- **By email:**
  1. Email → `POST /api/auth/forgot-password {email}` (plus `turnstileToken` when Turnstile is on). Always shows the Hub's neutral "If an account with that email exists…" message.
  2. Then code + new password + confirm → `POST /api/auth/reset-password {email, code, newPassword}`.
- **By authenticator (2FA):** username + 2FA code + new password + confirm → `POST /api/auth/reset-password-2fa {username, totpCode, newPassword}`.

On success, show "Password reset, you can now log in" with a button that opens the login modal. The page works logged in or out.

### `/security` (`security.html`)

- **Logged out:** goes to `/`.
- **2FA off (`twoFactorEnabled` false):**
  1. **Set up** → `POST /api/auth/2fa/setup`. Shows the QR (`qrCodeSvg`) and the `secret` (for manual entry, grouped in fours).
  2. Code field → `POST /api/auth/2fa/verify-setup {code}`.
  3. On success, show `backupCodes` once, with **Copy** and **Download (.txt)**, and the warning that they won't be shown again. Then refresh the account.
- **2FA on:**
  - **Disable** → `POST /api/auth/2fa/disable {code}`.
  - **New backup codes** → `POST /api/auth/2fa/backup-codes {code}`, shown the same way as above.

## 2. Hub changes (Elderos-Hub)

1. **`qrCodeSvg` in `POST /api/auth/2fa/setup`.**
   - New class `io.elderos.service.auth.QrSvg` with `static String render(String text)`. It uses `com.google.zxing:core:3.5.3`, the same version as the launcher. It encodes at error correction level M with a 4-module quiet zone, and builds one `<svg>` with a single `<path>` of 1×1 squares, black on white, with a `viewBox`.
   - No AWT or ImageIO.
   - The response keeps `qrCodeUri` and adds `qrCodeSvg`.
   - If rendering throws, log it and leave `qrCodeSvg` out. The page then falls back to showing only the secret.
2. **Discord return default.** In `HubConfiguration.java`, `discordOAuthReturnUrl` defaults to `https://account.elderos.io/`. The VPS `hub_configurations.yaml` must not set `discord.oauth_return_url`, or must set it to that value.

Everything else already exists, sends open CORS headers and is unchanged: register returns a token; reset codes expire after 30 minutes, allow 5 tries, and are limited to 3 per hour per email; Phase 1 per-IP limits apply.

## 3. Website infrastructure

- **`Account/.htaccess`:** copied from `Vote/.htaccess` (HTTPS redirect, headers, `Options -Indexes`, `DirectoryIndex index.html`) with these changes:
  - CSP: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://cdn.discordapp.com; connect-src 'self' https://api.elderos.io; frame-ancestors 'none';`
  - The CSP has no `http://localhost` (`SECURITY.md`). Local testing sends its own CSP that adds it.
  - Clean URLs: `RewriteCond %{REQUEST_FILENAME} !-f`, `RewriteCond %{DOCUMENT_ROOT}/$1.html -f`, `RewriteRule ^([a-z-]+)/?$ $1.html [L]`.
  - `ErrorDocument 404 /index.html`.
- **`.cpanel.yml`:** add copies of `Account/.` and `shared/.` to `/home/eldessdm/account.elderos.io/` (and `.../shared/`).
- **Shared navbar (`shared/navbar.js`):**
  - In the login modal, "Don't have an account? Download the launcher to create one." becomes a link "Create an account" → `https://account.elderos.io/register`.
  - The logged-in dropdown gets **Account** (`https://account.elderos.io/`) and **Security** (`https://account.elderos.io/security`) above Log Out. The mobile menu gets the same.
  - Every HTML file that loads `/shared/navbar.js?v=N` gets the next `N`.
- **Copy fixes:** `Home/pages/getting-started.html:131` and `Home/pages/affiliate.html:224` point to `https://account.elderos.io/register` instead of the launcher.
- **Security rules:**
  - No inline scripts or event handler attributes.
  - Every API- or user-supplied string is written with `textContent` or attribute setters, never `innerHTML`.
  - The QR SVG is shown only as `<img src="data:image/svg+xml;base64,…">`.
  - No passwords or codes go in storage. The login token stays in the existing `elderos_token` cookie through `shared/auth.js`.
- **Errors:**
  - Show the Hub's `message` next to the form.
  - A 401 with `error` = `invalid_token` or `missing_token` on an authenticated call (not other 401s: `change-password` answers 401 `invalid_password` for a wrong current password) → `Auth.logout()`-style local clear, then the logged-out view with "Your session expired, please log in again". It must not redirect away from forgot-password.
  - A network failure → "Couldn't reach Elderos. Please try again."
  - Submit buttons are disabled while a request is in progress.

## 4. Testing and rollout

**Hub (JUnit):**
- `QrSvgTest`: render an `otpauth://` URI, rasterise the SVG path back into a `BitMatrix`, decode it with zxing `QRCodeReader`, and check the text matches exactly; also check the output starts with `<svg` and has a `viewBox`.
- The 2FA setup response must still have `qrCodeUri`.
- `discordOAuthReturnUrl` defaults to `https://account.elderos.io/`.
- The full suite must be green.

**Website (scripted headless Chrome, on this PC):**
- `Account/` is served from a local static server, with the `.htaccess` CSP sent as a response header, plus `http://localhost:8084` in `connect-src` for the local Hub.
- The local Hub runs from the Hub worktree with `--autostart=DATABASE_API,API_SERVICES` against the local `elderos_main`.
- The script covers:
  - register;
  - log out, log in;
  - 2FA setup (TOTP computed in the script);
  - backup codes shown;
  - log out, log in with 2FA;
  - change password;
  - reset via 2FA;
  - disable 2FA;
  - display-name change refused (no Eldercoins) with the message shown;
  - the four `?discord=` banners;
  - logged-out redirects for `/security`.
- Any console error or CSP violation fails the run.
- If the local Hub cannot run, ask before running the same script on the live site with a throwaway account.

**Rollout:**
1. **User:** create the `account.elderos.io` subdomain in cPanel (document root `/home/eldessdm/account.elderos.io`) and its DNS record in Cloudflare, set up like `vote.elderos.io`.
2. **Website deploy.** Use the cPanel buttons, or `run.ps1 --target website` once the cPanel token is in `.env`, after asking.
3. **Hub deploy** (`run.ps1 --target hub`, after asking). Check the VPS config doesn't override `discord.oauth_return_url`.
4. **Live check with a throwaway account:** register, 2FA, link Discord, email reset.

**Docs:** mark Phase 2 done in the roadmap, and add the Account site to `Elderos-Website/CLAUDE.md`.

## Out of scope

Store (Phase 3), email verification (D4), account deletion, session/device management, and removing the launcher's account screens (Phase 5).
