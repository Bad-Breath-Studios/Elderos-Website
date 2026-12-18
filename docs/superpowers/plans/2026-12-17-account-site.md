# Account Site (Phase 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Players can register, log in, set up 2FA, link Discord, change password and display name, and reset a forgotten password on `account.elderos.io`, with no launcher.

**Architecture:**
- A new vanilla-JS site, `Elderos-Website/Account/`, made of four pages (dashboard, register, forgot-password, security) and one shared helper file. It uses the existing shared navbar, login modal and `shared/auth.js` cookie session, and talks to the Hub's existing `/api/auth/*` routes.
- The Hub gains an SVG QR code in the 2FA setup response, and a new Discord return-URL default.
- A scripted headless-Chrome run against a local Hub proves the whole flow before anything ships.

**Tech Stack:**
- Website: vanilla HTML/CSS/JS, Apache `.htaccess`, cPanel `.cpanel.yml`.
- Hub: Java 25, JUnit 5, `com.google.zxing:core:3.5.3`.
- Test harness: Python 3 static server + Node 25 (built-in `WebSocket`, Chrome DevTools Protocol) + local Chrome.

**Spec:** `docs/superpowers/specs/2026-12-17-account-site-design.md` (this repo).

## Global Constraints

- **Worktrees (never edit the main repo folders):**
  - Website: `C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/.worktrees/website/launcher-polish` (branch `feature/launcher-polish`)
  - Hub: `C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/.worktrees/hub/launcher-polish` (branch `feature/launcher-polish`)
- **Brand:** always "Elderos".
- **Website rules (`Elderos-Website/SECURITY.md`):**
  - Vanilla only, no frameworks or build step.
  - **No inline `<script>` blocks and no `on*=` attributes.**
  - API- or user-supplied text only via `textContent`/attribute setters, never `innerHTML`.
  - `target="_blank"` links need `rel="noopener noreferrer"`.
  - **No `http://localhost` in any production CSP.**
- **Account pages use absolute asset paths** (`/css/…`, `/js/…`, `/assets/…`), because `/register/` with a trailing slash must still load its assets.
- **Shared asset versions on every Account page:** `/shared/shared.css?v=1`, `/shared/navbar.css?v=8`, `/shared/footer.css?v=1`, `/shared/lockdown-check.js?v=2`, `/shared/auth.js?v=2`, `/shared/navbar.js?v=17`, `/shared/footer.js?v=6`.
- **Hub API base:** comes from `Auth.API_BASE` (`https://api.elderos.io` in production, `http://localhost:8084` on localhost/127.0.0.1).
- **Session expiry:** treat an authenticated call as expired **only** when the Hub answers 401 with `error` = `invalid_token` or `missing_token`. `change-password` returns 401 `invalid_password` for a wrong current password, and that must show as a form error.
- **Hub:**
  - Tabs for indentation.
  - Tests: `JAVA_HOME="C:/Users/omarn/.jdks/openjdk-25.0.1" ./gradlew test` from the Hub worktree. The full suite must stay green (87 tests before this plan).
  - Never `log.info` in new Hub code. Use the file's existing helpers (`logAuthError`).
- **Database:** never change the database. If the local `elderos_main` is missing a column a test needs, stop and report BLOCKED.
- **Commits:** each ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Do not** push, merge or deploy anything.

## File Structure

**Hub (`.worktrees/hub/launcher-polish`):**
- Create `src/main/java/io/elderos/service/auth/QrSvg.java`: text → SVG QR string.
- Create `src/main/java/io/elderos/service/auth/TwoFactorSetupResponse.java`: builds the `2fa/setup` JSON.
- Modify `src/main/java/io/elderos/service/auth/AuthApiServer.java` (`handle2faSetup`, ~line 722-733): use `TwoFactorSetupResponse`.
- Modify `src/main/java/io/elderos/HubConfiguration.java:46`: new Discord return default constant.
- Modify `build.gradle.kts`: add zxing core.
- Create tests `src/test/java/io/elderos/service/auth/QrSvgTest.java` and `TwoFactorSetupResponseTest.java`, plus `src/test/java/io/elderos/HubConfigurationDefaultsTest.java`.

**Website (`.worktrees/website/launcher-polish`):**
- Create `Account/.htaccess`, `Account/assets/logo.png` (copied from `Vote/assets/logo.png`), `Account/css/account.css`, `Account/js/config.js`, `Account/js/account.js`.
- Create the pages: `Account/index.html` + `js/dashboard.js`, `Account/register.html` + `js/register.js`, `Account/forgot-password.html` + `js/forgot-password.js`, `Account/security.html` + `js/security.js`.
- Modify `.cpanel.yml`, `shared/navbar.js`, every `*.html` that loads `/shared/navbar.js`, `Home/pages/getting-started.html`, `Home/pages/affiliate.html`, `CLAUDE.md`.
- Create the test harness: `tools/account-e2e/serve.py`, `tools/account-e2e/e2e.mjs`, `tools/account-e2e/README.md`. `tools/` is not deployed, because `.cpanel.yml` copies named folders only.

---

### Task 1: Hub — SVG QR code in 2FA setup, Discord return default

**Files:**
- Create: `src/main/java/io/elderos/service/auth/QrSvg.java`
- Create: `src/main/java/io/elderos/service/auth/TwoFactorSetupResponse.java`
- Modify: `src/main/java/io/elderos/service/auth/AuthApiServer.java` (`handle2faSetup`: the lines building `response` with `secret` and `qrCodeUri`)
- Modify: `src/main/java/io/elderos/HubConfiguration.java:46`
- Modify: `build.gradle.kts` (dependencies block)
- Test: `src/test/java/io/elderos/service/auth/QrSvgTest.java`, `src/test/java/io/elderos/service/auth/TwoFactorSetupResponseTest.java`, `src/test/java/io/elderos/HubConfigurationDefaultsTest.java`

**Interfaces:**
- Produces: `QrSvg.render(String text) throws com.google.zxing.WriterException` → an SVG string (`<svg … viewBox="0 0 W H" …>` with one `<path d="M{x} {y}h1v1h-1z…">`).
- Produces: `TwoFactorSetupResponse.build(String secret, String qrCodeUri)` → `com.google.gson.JsonObject` `{success:true, secret, qrCodeUri, qrCodeSvg?}`.
- Produces: `HubConfiguration.DEFAULT_DISCORD_OAUTH_RETURN_URL = "https://account.elderos.io/"`.
- The website (Tasks 5 and 7) reads `qrCodeSvg` and `secret` from `POST /api/auth/2fa/setup`.

- [ ] **Step 1: Add the zxing dependency**

In `build.gradle.kts`, add this line next to the other `implementation("com.google…")` lines:

```kotlin
	implementation("com.google.zxing:core:3.5.3")
```

- [ ] **Step 2: Write the failing tests**

`src/test/java/io/elderos/service/auth/QrSvgTest.java`:

```java
package io.elderos.service.auth;

import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.Result;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.*;

class QrSvgTest {

	private static final String URI =
			"otpauth://totp/Elderos:Tester?secret=JBSWY3DPEHPK3PXP&issuer=Elderos";

	@Test
	void svgHasViewBoxAndOnePath() throws Exception {
		String svg = QrSvg.render(URI);
		assertTrue(svg.startsWith("<svg"), svg.substring(0, 20));
		assertTrue(svg.contains("viewBox=\"0 0 "));
		assertEquals(1, svg.split("<path", -1).length - 1);
		assertTrue(svg.endsWith("</svg>"));
	}

	@Test
	void svgDecodesBackToTheSameText() throws Exception {
		String svg = QrSvg.render(URI);

		Matcher box = Pattern.compile("viewBox=\"0 0 (\\d+) (\\d+)\"").matcher(svg);
		assertTrue(box.find());
		int w = Integer.parseInt(box.group(1));
		int h = Integer.parseInt(box.group(2));

		// Rasterise: 4 px per module, white background, black squares from the path.
		int scale = 4;
		int[] pixels = new int[w * scale * h * scale];
		java.util.Arrays.fill(pixels, 0xFFFFFFFF);
		Matcher sq = Pattern.compile("M(\\d+) (\\d+)h1v1h-1z").matcher(svg);
		int squares = 0;
		while (sq.find()) {
			int x = Integer.parseInt(sq.group(1));
			int y = Integer.parseInt(sq.group(2));
			for (int dy = 0; dy < scale; dy++) {
				for (int dx = 0; dx < scale; dx++) {
					pixels[(y * scale + dy) * (w * scale) + (x * scale + dx)] = 0xFF000000;
				}
			}
			squares++;
		}
		assertTrue(squares > 100, "expected a real QR, got " + squares + " modules");

		RGBLuminanceSource source = new RGBLuminanceSource(w * scale, h * scale, pixels);
		Result result = new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(source)),
				Map.of(DecodeHintType.PURE_BARCODE, Boolean.TRUE));
		assertEquals(URI, result.getText());
	}
}
```

`src/test/java/io/elderos/service/auth/TwoFactorSetupResponseTest.java`:

```java
package io.elderos.service.auth;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class TwoFactorSetupResponseTest {

	@Test
	void keepsLauncherFieldsAndAddsSvg() {
		String uri = "otpauth://totp/Elderos:Tester?secret=JBSWY3DPEHPK3PXP&issuer=Elderos";
		JsonObject r = TwoFactorSetupResponse.build("JBSWY3DPEHPK3PXP", uri);
		assertTrue(r.get("success").getAsBoolean());
		assertEquals("JBSWY3DPEHPK3PXP", r.get("secret").getAsString());
		assertEquals(uri, r.get("qrCodeUri").getAsString(), "launcher still reads qrCodeUri");
		assertTrue(r.get("qrCodeSvg").getAsString().startsWith("<svg"));
	}
}
```

`src/test/java/io/elderos/HubConfigurationDefaultsTest.java`:

```java
package io.elderos;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class HubConfigurationDefaultsTest {

	@Test
	void discordLinkingReturnsToTheAccountSite() {
		assertEquals("https://account.elderos.io/", HubConfiguration.DEFAULT_DISCORD_OAUTH_RETURN_URL);
	}
}
```

- [ ] **Step 3: Run the tests to confirm they fail**

Run (from the Hub worktree): `JAVA_HOME="C:/Users/omarn/.jdks/openjdk-25.0.1" ./gradlew test --tests "io.elderos.service.auth.*" --tests "io.elderos.HubConfigurationDefaultsTest"`
Expected: compilation FAILS (`QrSvg`, `TwoFactorSetupResponse` and `DEFAULT_DISCORD_OAUTH_RETURN_URL` don't exist).

- [ ] **Step 4: Implement `QrSvg`**

`src/main/java/io/elderos/service/auth/QrSvg.java`:

```java
package io.elderos.service.auth;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.WriterException;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;

import java.util.EnumMap;
import java.util.Map;

/**
 * Renders a QR code as a standalone SVG (black modules on white), for the web account site's
 * 2FA setup. Pure zxing core: no AWT/ImageIO. One {@code <path>} of 1x1 squares; the viewBox is
 * the module grid including a 4-module quiet zone.
 */
public final class QrSvg {

	static final int QUIET_ZONE = 4;

	private QrSvg() {
	}

	public static String render(String text) throws WriterException {
		Map<EncodeHintType, Object> hints = new EnumMap<>(EncodeHintType.class);
		hints.put(EncodeHintType.ERROR_CORRECTION, ErrorCorrectionLevel.M);
		hints.put(EncodeHintType.MARGIN, QUIET_ZONE);
		hints.put(EncodeHintType.CHARACTER_SET, "UTF-8");
		BitMatrix m = new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0, hints);

		int w = m.getWidth();
		int h = m.getHeight();
		StringBuilder d = new StringBuilder();
		for (int y = 0; y < h; y++) {
			for (int x = 0; x < w; x++) {
				if (m.get(x, y)) {
					d.append('M').append(x).append(' ').append(y).append("h1v1h-1z");
				}
			}
		}
		return "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 " + w + " " + h
				+ "\" shape-rendering=\"crispEdges\"><rect width=\"" + w + "\" height=\"" + h
				+ "\" fill=\"#ffffff\"/><path fill=\"#000000\" d=\"" + d + "\"/></svg>";
	}
}
```

- [ ] **Step 5: Implement `TwoFactorSetupResponse`**

`src/main/java/io/elderos/service/auth/TwoFactorSetupResponse.java`:

```java
package io.elderos.service.auth;

import com.google.gson.JsonObject;
import lombok.extern.slf4j.Slf4j;

/** JSON body for POST /api/auth/2fa/setup. qrCodeSvg is best-effort: left out if rendering fails. */
@Slf4j
final class TwoFactorSetupResponse {

	private TwoFactorSetupResponse() {
	}

	static JsonObject build(String secret, String qrCodeUri) {
		JsonObject response = new JsonObject();
		response.addProperty("success", true);
		response.addProperty("secret", secret);
		response.addProperty("qrCodeUri", qrCodeUri);
		try {
			response.addProperty("qrCodeSvg", QrSvg.render(qrCodeUri));
		} catch (Exception e) {
			log.warn("[Auth] 2FA QR render failed: {}", e.toString());
		}
		return response;
	}
}
```

- [ ] **Step 6: Use it in `handle2faSetup`**

In `AuthApiServer.java`, find the block in `handle2faSetup` that builds `response` (it contains `response.addProperty("secret", secret);` and `response.addProperty("qrCodeUri", qrCodeUri);`, around lines 729-733). Replace the `JsonObject response = new JsonObject();` line and the `success`/`secret`/`qrCodeUri` `addProperty` lines with:

```java
			JsonObject response = TwoFactorSetupResponse.build(secret, qrCodeUri);
```

Keep the following `writeJson(ex, 200, response.toString());` and everything else in the method unchanged. Update the method's Javadoc response line to: `Response: {"success":true, "secret":"...", "qrCodeUri":"...", "qrCodeSvg":"<svg…>"}`.

- [ ] **Step 7: Discord return default**

In `HubConfiguration.java`, replace line 46:

```java
	public static String discordOAuthReturnUrl = ConfigLoader.loadString("discord.oauth_return_url", "https://elderos.io/pages/discord.html");
```

with:

```java
	public static final String DEFAULT_DISCORD_OAUTH_RETURN_URL = "https://account.elderos.io/";
	public static String discordOAuthReturnUrl = ConfigLoader.loadString("discord.oauth_return_url", DEFAULT_DISCORD_OAUTH_RETURN_URL);
```

If `assets/hub_configurations.example.yaml` mentions `oauth_return_url`, change its value or comment to `https://account.elderos.io/` too.

- [ ] **Step 8: Run the full suite**

Run: `JAVA_HOME="C:/Users/omarn/.jdks/openjdk-25.0.1" ./gradlew test`
Expected: BUILD SUCCESSFUL. 87 existing tests plus 4 new, 0 failures.

- [ ] **Step 9: Commit**

```bash
git add build.gradle.kts src/main/java/io/elderos/service/auth/QrSvg.java src/main/java/io/elderos/service/auth/TwoFactorSetupResponse.java src/main/java/io/elderos/service/auth/AuthApiServer.java src/main/java/io/elderos/HubConfiguration.java src/test/java/io/elderos/service/auth/QrSvgTest.java src/test/java/io/elderos/service/auth/TwoFactorSetupResponseTest.java src/test/java/io/elderos/HubConfigurationDefaultsTest.java assets/hub_configurations.example.yaml
git commit -m "2FA setup returns an SVG QR code; Discord linking returns to account.elderos.io

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

(Drop `assets/hub_configurations.example.yaml` from `git add` if Step 7 didn't change it.)

---

### Task 2: Website — Account site shell, shared helpers, register page

**Files:**
- Create: `Account/.htaccess`, `Account/assets/logo.png` (copy of `Vote/assets/logo.png`), `Account/css/account.css`, `Account/js/config.js`, `Account/js/account.js`, `Account/register.html`, `Account/js/register.js`
- Modify: `.cpanel.yml`

**Interfaces:**
- Produces `window.ACCOUNT_CONFIG = { TURNSTILE_SITE_KEY: '' }`.
- Produces the global `Account`, used by Tasks 3–5:
  - `Account.api(path, {method='POST', body, auth=false})` → `Promise<object>`. It throws `ApiError {status, code, message}`. Session expiry has code `session_expired`; a network failure has code `network`.
  - `Account.refreshAccount()` → `Promise<account>`. It also re-caches through `Auth.storeLogin`.
  - `Account.bindForm(form, async handler(form) → string|undefined)`. A returned string is shown in the form's `.form-success`; a thrown error goes in `.form-error`; the submit button is disabled while the request runs.
  - `Account.runButton(button, errorEl, async fn)`.
  - `Account.value(form, name)` → string.
  - `Account.fail(message|null)` throws an `ApiError` when `message` is truthy.
  - `Account.checkUsername(u)`, `Account.checkEmail(e)`, `Account.checkNewPassword(p, confirm)` → error string or `null`.
  - `Account.setupCaptcha(containerEl)` → `() => token|undefined`.
  - `Account.openLogin()`, `Account.onReady(fn)`.
  - `Account.fmtDate(v)`, `Account.fmtNumber(v)` → string.
  - `Account.takeSessionExpiredFlag()` → boolean.
- Element ids used by Task 7 on `register.html`: form `#register-form`; inputs `#reg-username`, `#reg-email`, `#reg-password`, `#reg-confirm`; error `#register-error`; captcha container `#captcha`.

- [ ] **Step 1: `Account/.htaccess`**

```apache
# Elderos Account site (account.elderos.io)

DirectoryIndex index.html

# Deny access to sensitive files
<FilesMatch "^\.">
    Order allow,deny
    Deny from all
</FilesMatch>

# Security headers
<IfModule mod_headers.c>
    Header always set X-Content-Type-Options "nosniff"
    Header always set X-Frame-Options "DENY"
    Header always set Referrer-Policy "strict-origin-when-cross-origin"
    Header always set Strict-Transport-Security "max-age=63072000; includeSubDomains; preload"
    Header always set Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()"
    Header always set Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://cdn.discordapp.com; connect-src 'self' https://api.elderos.io; frame-ancestors 'none';"

    <FilesMatch "\.(css|js)$">
        Header set Cache-Control "max-age=3600, public"
    </FilesMatch>
    <FilesMatch "\.html$">
        Header set Cache-Control "no-cache"
    </FilesMatch>
</IfModule>

<IfModule mod_rewrite.c>
    RewriteEngine On
    # Force HTTPS
    RewriteCond %{HTTPS} off
    RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
    # Clean URLs: /register and /register/ -> register.html
    RewriteCond %{REQUEST_FILENAME} !-f
    RewriteCond %{DOCUMENT_ROOT}/$1.html -f
    RewriteRule ^([a-z-]+)/?$ $1.html [L]
</IfModule>

# Prevent directory listing
Options -Indexes

<IfModule mod_deflate.c>
    AddOutputFilterByType DEFLATE text/html text/css application/javascript application/json
</IfModule>

AddDefaultCharset UTF-8

ErrorDocument 403 /index.html
ErrorDocument 404 /index.html
```

- [ ] **Step 2: Copy the logo**

```bash
mkdir -p Account/assets && cp Vote/assets/logo.png Account/assets/logo.png
```

- [ ] **Step 3: `.cpanel.yml`**

After the `Creators/.` copy line, add:

```yaml
    - /bin/cp -R /home/eldessdm/repositories/elderos-website/Account/. /home/eldessdm/account.elderos.io/
```

After the last `shared/.` copy line, add:

```yaml
    - /bin/cp -R /home/eldessdm/repositories/elderos-website/shared/. /home/eldessdm/account.elderos.io/shared/
```

Keep the file's existing indentation (4 spaces before `-`).

- [ ] **Step 4: `Account/css/account.css`**

```css
/* Elderos Account site — page styles. Colours come from /shared/shared.css variables. */

[hidden] { display: none !important; }

.account-main {
    position: relative;
    z-index: 1;
    max-width: 760px;
    margin: 0 auto;
    padding: 120px 20px 80px;
}

.account-title {
    font-family: 'Cinzel', serif;
    font-size: 2rem;
    color: var(--text);
    margin: 0 0 6px;
}

.account-sub {
    color: var(--text-dim);
    margin: 0 0 28px;
}

.card {
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    padding: 24px;
    margin-bottom: 20px;
}

.card h2 {
    font-family: 'Cinzel', serif;
    font-size: 1.15rem;
    color: var(--text);
    margin: 0 0 6px;
}

.card p.card-hint {
    color: var(--text-dim);
    font-size: 0.9rem;
    margin: 0 0 16px;
}

.details {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 10px 24px;
    margin: 0;
}

.details dt { color: var(--text-dim); }
.details dd { margin: 0; color: var(--text); overflow-wrap: anywhere; }

.form { display: grid; gap: 12px; }
.form-row { display: grid; gap: 6px; }
.form-row label { font-size: 0.85rem; color: var(--text-dim); }

.form input {
    background: var(--bg-input);
    border: 1px solid var(--border-hover);
    border-radius: var(--radius-sm);
    color: var(--text);
    font: inherit;
    padding: 10px 12px;
}

.form input:focus { outline: none; border-color: var(--accent); }

.form-hint { font-size: 0.8rem; color: var(--text-muted); }

.btn {
    background: var(--accent);
    border: none;
    border-radius: var(--radius-sm);
    color: #fff;
    cursor: pointer;
    font: inherit;
    font-weight: 600;
    padding: 10px 18px;
    justify-self: start;
}

.btn:hover { box-shadow: 0 0 20px var(--accent-glow); }
.btn:disabled { opacity: 0.6; cursor: wait; box-shadow: none; }

.btn-secondary {
    background: transparent;
    border: 1px solid var(--border-hover);
    color: var(--text);
}

.btn-danger { background: transparent; border: 1px solid var(--red); color: var(--red); }

.btn-row { display: flex; flex-wrap: wrap; gap: 10px; }

.form-error, .form-success {
    border-radius: var(--radius-sm);
    font-size: 0.9rem;
    padding: 10px 12px;
}

.form-error { background: rgba(239, 68, 68, 0.1); color: var(--red); }
.form-success { background: var(--green-soft); color: var(--green); }

.banner {
    border: 1px solid var(--border-hover);
    border-radius: var(--radius-md);
    margin-bottom: 20px;
    padding: 14px 18px;
}

.banner strong { display: block; margin-bottom: 4px; }
.banner[data-state="success"] { border-color: var(--green); background: var(--green-soft); }
.banner[data-state="error"] { border-color: var(--red); background: rgba(239, 68, 68, 0.1); }
.banner[data-state="neutral"] { background: var(--bg-elevated); }

.tabs { display: flex; gap: 8px; margin-bottom: 16px; }
.tab {
    background: transparent;
    border: 1px solid var(--border-hover);
    border-radius: var(--radius-sm);
    color: var(--text-dim);
    cursor: pointer;
    font: inherit;
    padding: 8px 14px;
}
.tab[aria-selected="true"] { border-color: var(--accent); color: var(--text); }

.discord-user { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
.discord-user img { width: 40px; height: 40px; border-radius: 50%; }

.qr {
    background: #fff;
    border-radius: var(--radius-md);
    display: block;
    height: 200px;
    margin: 8px 0 14px;
    padding: 8px;
    width: 200px;
}

.secret, .backup-list {
    font-family: 'JetBrains Mono', monospace;
    letter-spacing: 0.05em;
}

.secret { color: var(--gold); word-break: break-all; }

.backup-list {
    display: grid;
    grid-template-columns: repeat(2, max-content);
    gap: 8px 28px;
    list-style: none;
    margin: 12px 0 16px;
    padding: 0;
}

.text-link {
    background: none;
    border: none;
    color: var(--accent);
    cursor: pointer;
    font: inherit;
    padding: 0;
    text-decoration: underline;
}

.page-links { color: var(--text-dim); font-size: 0.9rem; margin-top: 16px; }
.page-links a { color: var(--accent); }
```

- [ ] **Step 5: `Account/js/config.js`**

```js
/*
 * Account site settings.
 * TURNSTILE_SITE_KEY: leave empty to keep the captcha off. To turn it on, set the Cloudflare
 * Turnstile site key here, set turnstile.enabled/secret_key in the Hub config, and add
 * https://challenges.cloudflare.com to script-src and frame-src in Account/.htaccess.
 */
window.ACCOUNT_CONFIG = {
    TURNSTILE_SITE_KEY: '',
};
```

- [ ] **Step 6: `Account/js/account.js`**

```js
/*
 * Elderos account site — shared helpers (account.elderos.io).
 * Needs /shared/auth.js (Auth) and /js/config.js (ACCOUNT_CONFIG) loaded first.
 * Every string from the API or the user is written with textContent; nothing is parsed as HTML.
 */
const Account = (() => {
    'use strict';

    const SESSION_EXPIRED_KEY = 'elderos_account_session_expired';
    const NETWORK_MESSAGE = "Couldn't reach Elderos. Please try again.";
    const GENERIC_MESSAGE = 'Something went wrong. Please try again.';
    const USERNAME_RE = /^[a-zA-Z0-9_ ]+$/;

    class ApiError extends Error {
        constructor(status, code, message) {
            super(message);
            this.status = status;
            this.code = code;
        }
    }

    async function api(path, options) {
        const opts = options || {};
        const method = opts.method || 'POST';
        const headers = {};
        if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
        if (opts.auth) Object.assign(headers, Auth.getAuthHeader());

        let res;
        try {
            res = await fetch(Auth.API_BASE + path, {
                method,
                headers,
                body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
            });
        } catch (e) {
            throw new ApiError(0, 'network', NETWORK_MESSAGE);
        }

        let data = {};
        try {
            data = await res.json();
        } catch (e) {
            data = {};
        }

        // Only a bad/missing token means the session is gone. change-password answers 401
        // "invalid_password" for a wrong current password, which is a form error.
        if (res.status === 401 && opts.auth && (data.error === 'invalid_token' || data.error === 'missing_token')) {
            expireSession();
            throw new ApiError(401, 'session_expired', 'Your session expired. Please log in again.');
        }
        if (!res.ok || data.success === false) {
            throw new ApiError(res.status, data.error || 'error', data.message || GENERIC_MESSAGE);
        }
        return data;
    }

    function expireSession() {
        try {
            sessionStorage.setItem(SESSION_EXPIRED_KEY, '1');
        } catch (e) {
            // storage disabled: the page still reloads logged out
        }
        Auth.logout(); // clears the shared cookie and cached account, then reloads this page
    }

    function takeSessionExpiredFlag() {
        try {
            const set = sessionStorage.getItem(SESSION_EXPIRED_KEY) === '1';
            sessionStorage.removeItem(SESSION_EXPIRED_KEY);
            return set;
        } catch (e) {
            return false;
        }
    }

    async function refreshAccount() {
        const data = await api('/api/auth/me', { method: 'GET', auth: true });
        Auth.storeLogin(Auth.getToken(), data.account);
        return data.account;
    }

    function show(node, text) {
        if (!node) return;
        if (text !== undefined) node.textContent = text;
        node.hidden = false;
    }

    function hide(node) {
        if (node) node.hidden = true;
    }

    function errorMessage(ex) {
        return (ex && ex.message) || GENERIC_MESSAGE;
    }

    function bindForm(form, handler) {
        if (!form) return;
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const button = form.querySelector('button[type="submit"]');
            const error = form.querySelector('.form-error');
            const success = form.querySelector('.form-success');
            hide(error);
            hide(success);
            if (button) button.disabled = true;
            try {
                const message = await handler(form);
                if (message) show(success, message);
            } catch (ex) {
                if (!(ex && ex.code === 'session_expired')) show(error, errorMessage(ex));
            } finally {
                if (button) button.disabled = false;
            }
        });
    }

    async function runButton(button, errorEl, fn) {
        hide(errorEl);
        if (button) button.disabled = true;
        try {
            await fn();
        } catch (ex) {
            if (!(ex && ex.code === 'session_expired')) show(errorEl, errorMessage(ex));
        } finally {
            if (button) button.disabled = false;
        }
    }

    function value(form, name) {
        const field = form.elements.namedItem(name);
        return field ? String(field.value) : '';
    }

    function fail(message) {
        if (message) throw new ApiError(400, 'invalid_input', message);
    }

    function checkUsername(username) {
        const u = (username || '').trim();
        if (!u) return 'Username is required';
        if (u.length < 3) return 'Username must be at least 3 characters';
        if (u.length > 12) return 'Username must be at most 12 characters';
        if (!USERNAME_RE.test(u)) return 'Username can only contain letters, numbers, spaces, and underscores';
        return null;
    }

    function checkEmail(email) {
        const e = (email || '').trim();
        if (!e) return 'Email is required';
        if (!e.includes('@') || !e.includes('.')) return 'Please enter a valid email address';
        return null;
    }

    function checkNewPassword(password, confirm) {
        if (!password) return 'Password is required';
        if (password.length < 6) return 'Password must be at least 6 characters';
        if (password !== confirm) return 'Passwords do not match';
        return null;
    }

    function setupCaptcha(container) {
        const key = (window.ACCOUNT_CONFIG && window.ACCOUNT_CONFIG.TURNSTILE_SITE_KEY) || '';
        if (!key || !container) return () => undefined;
        let token;
        window.__accountTurnstileReady = () => {
            window.turnstile.render(container, {
                sitekey: key,
                callback: (t) => { token = t; },
                'expired-callback': () => { token = undefined; },
            });
        };
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__accountTurnstileReady';
        script.async = true;
        document.head.appendChild(script);
        return () => token;
    }

    function openLogin() {
        const link = document.getElementById('nav-login-link');
        if (link) link.click();
    }

    function onReady(fn) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', fn);
        } else {
            fn();
        }
    }

    function toDate(v) {
        if (v === null || v === undefined || v === '') return null;
        const d = new Date(typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v);
        return isNaN(d.getTime()) ? null : d;
    }

    function fmtDate(v) {
        const d = toDate(v);
        return d ? d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
    }

    function fmtNumber(v) {
        const n = Number(v);
        return Number.isFinite(n) ? n.toLocaleString() : '0';
    }

    return {
        ApiError,
        api,
        refreshAccount,
        takeSessionExpiredFlag,
        show,
        hide,
        bindForm,
        runButton,
        value,
        fail,
        checkUsername,
        checkEmail,
        checkNewPassword,
        setupCaptcha,
        openLogin,
        onReady,
        fmtDate,
        fmtNumber,
    };
})();
```

- [ ] **Step 7: `Account/register.html`**

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Elderos — Create an Account</title>
    <meta name="description" content="Create your Elderos account.">
    <link rel="icon" type="image/png" href="/assets/logo.png">
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=Outfit:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/shared/shared.css?v=1">
    <link rel="stylesheet" href="/shared/navbar.css?v=8">
    <link rel="stylesheet" href="/shared/footer.css?v=1">
    <link rel="stylesheet" href="/css/account.css?v=1">
    <script src="/shared/lockdown-check.js?v=2"></script>
</head>
<body>
    <div class="ambient-bg"></div>
    <div id="navbar"></div>

    <main class="account-main">
        <h1 class="account-title">Create an Account</h1>
        <p class="account-sub">Your username is also your in-game name.</p>

        <section class="card">
            <form id="register-form" class="form" novalidate>
                <div class="form-row">
                    <label for="reg-username">Username</label>
                    <input type="text" id="reg-username" name="username" autocomplete="username" maxlength="12" required>
                    <span class="form-hint">3–12 characters: letters, numbers, spaces and underscores.</span>
                </div>
                <div class="form-row">
                    <label for="reg-email">Email</label>
                    <input type="email" id="reg-email" name="email" autocomplete="email" required>
                    <span class="form-hint">Used to reset your password. Never shown publicly.</span>
                </div>
                <div class="form-row">
                    <label for="reg-password">Password</label>
                    <input type="password" id="reg-password" name="password" autocomplete="new-password" required>
                    <span class="form-hint">At least 6 characters. Use a password you don't use anywhere else.</span>
                </div>
                <div class="form-row">
                    <label for="reg-confirm">Confirm password</label>
                    <input type="password" id="reg-confirm" name="confirm" autocomplete="new-password" required>
                </div>
                <div id="captcha"></div>
                <div class="form-error" id="register-error" hidden></div>
                <button type="submit" class="btn">Create account</button>
            </form>
            <p class="page-links">Already have an account? <a href="/">Log in</a> · <a href="/forgot-password">Forgot your password?</a></p>
        </section>
    </main>

    <div id="footer"></div>

    <script src="/shared/auth.js?v=2"></script>
    <script src="/shared/navbar.js?v=17"></script>
    <script src="/shared/footer.js?v=6"></script>
    <script src="/js/config.js?v=1"></script>
    <script src="/js/account.js?v=1"></script>
    <script src="/js/register.js?v=1"></script>
</body>
</html>
```

- [ ] **Step 8: `Account/js/register.js`**

```js
/* account.elderos.io/register — create an account, then log straight in. */
(function () {
    'use strict';

    Account.onReady(() => {
        if (Auth.isLoggedIn()) {
            window.location.replace('/');
            return;
        }

        const getCaptchaToken = Account.setupCaptcha(document.getElementById('captcha'));

        Account.bindForm(document.getElementById('register-form'), async (form) => {
            const username = Account.value(form, 'username').trim();
            const email = Account.value(form, 'email').trim();
            const password = Account.value(form, 'password');
            const confirm = Account.value(form, 'confirm');

            Account.fail(Account.checkUsername(username)
                || Account.checkEmail(email)
                || Account.checkNewPassword(password, confirm));

            const body = { username, email, password };
            const token = getCaptchaToken();
            if (token) body.turnstileToken = token;

            const data = await Account.api('/api/auth/register', { body });
            Auth.storeLogin(data.token, data.account);
            window.location.assign('/');
        });
    });
})();
```

- [ ] **Step 9: Check the files**

Run (from the Website worktree):
```bash
node --check Account/js/account.js && node --check Account/js/register.js && node --check Account/js/config.js
grep -n "<script>" Account/*.html; grep -nE " on[a-z]+=" Account/*.html; grep -n "localhost" Account/.htaccess
```
Expected: the three `node --check` commands print nothing, and all three greps print nothing.

- [ ] **Step 10: Commit**

```bash
git add Account/.htaccess Account/assets/logo.png Account/css/account.css Account/js/config.js Account/js/account.js Account/register.html Account/js/register.js .cpanel.yml
git commit -m "Add account site shell, shared helpers and register page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Website — Account dashboard

**Files:**
- Create: `Account/index.html`, `Account/js/dashboard.js`

**Interfaces:**
- Consumes `Account.*` (Task 2) and the account fields from `GET /api/auth/me`: `username`, `email`, `createdAt`, `lastLoginAt`, `eldercoins_balance`, `donatorRank`, `twoFactorEnabled`, `nameChangeCost`, `nameChangeCooldownExpiresAt?`, `previousDisplayName?`, `discordId?`, `discordUsername?`, `discordAvatarHash?`.
- Hub calls (all Bearer):
  - `POST /api/auth/change-password {currentPassword, newPassword}`
  - `POST /api/auth/change-display-name {newName}` → `{message, account}`
  - `POST /api/auth/revert-display-name` → `{account}`
  - `POST /api/auth/discord/authorize` → `{url}`
  - `POST /api/auth/discord/unlink` → `{account}`
- Element ids used by Task 7:
  - Panels and banners: `#logged-out`, `#login-btn`, `#logged-in`, `#session-banner`, `#load-error`, `#discord-banner` (`data-state` = `success`|`neutral`|`error`), `#discord-banner-title`, `#discord-banner-message`.
  - Account details: `#acc-username`, `#acc-email`, `#acc-created`, `#acc-last-login`, `#acc-balance`, `#acc-rank`, `#acc-2fa`.
  - Password form: `#password-form`, `#pw-current`, `#pw-new`, `#pw-confirm`, `#password-error`, `#password-success`.
  - Display name: `#name-form`, `#name-new`, `#name-error`, `#name-success`, `#name-cost`, `#name-cooldown`, `#name-revert`, `#name-revert-name`, `#name-revert-btn`.
  - Discord card: `#discord-unlinked`, `#discord-link-btn`, `#discord-linked`, `#discord-avatar`, `#discord-name`, `#discord-unlink-btn`, `#discord-error`.

- [ ] **Step 1: `Account/index.html`**

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Elderos — Account</title>
    <meta name="description" content="Manage your Elderos account: password, display name, two-factor authentication and Discord.">
    <link rel="icon" type="image/png" href="/assets/logo.png">
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=Outfit:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/shared/shared.css?v=1">
    <link rel="stylesheet" href="/shared/navbar.css?v=8">
    <link rel="stylesheet" href="/shared/footer.css?v=1">
    <link rel="stylesheet" href="/css/account.css?v=1">
    <script src="/shared/lockdown-check.js?v=2"></script>
</head>
<body>
    <div class="ambient-bg"></div>
    <div id="navbar"></div>

    <main class="account-main">
        <h1 class="account-title">Your Account</h1>

        <div class="banner" id="discord-banner" hidden>
            <strong id="discord-banner-title"></strong>
            <span id="discord-banner-message"></span>
        </div>
        <div class="banner" id="session-banner" data-state="neutral" hidden>
            <strong>Your session expired</strong>
            <span>Please log in again.</span>
        </div>

        <section class="card" id="logged-out" hidden>
            <h2>Log in to manage your account</h2>
            <p class="card-hint">Change your password, set up two-factor authentication, link Discord and more.</p>
            <div class="btn-row">
                <button type="button" class="btn" id="login-btn">Log in</button>
                <a class="btn btn-secondary" href="/register">Create an account</a>
            </div>
            <p class="page-links"><a href="/forgot-password">Forgot your password?</a></p>
        </section>

        <div id="logged-in" hidden>
            <div class="form-error" id="load-error" hidden></div>

            <section class="card">
                <h2>Account details</h2>
                <dl class="details">
                    <dt>Username</dt><dd id="acc-username"></dd>
                    <dt>Email</dt><dd id="acc-email"></dd>
                    <dt>Created</dt><dd id="acc-created"></dd>
                    <dt>Last login</dt><dd id="acc-last-login"></dd>
                    <dt>Eldercoins</dt><dd id="acc-balance"></dd>
                    <dt>Donator rank</dt><dd id="acc-rank"></dd>
                    <dt>Two-factor</dt><dd><span id="acc-2fa"></span> · <a href="/security">Manage</a></dd>
                </dl>
            </section>

            <section class="card">
                <h2>Change password</h2>
                <form id="password-form" class="form" novalidate>
                    <div class="form-row">
                        <label for="pw-current">Current password</label>
                        <input type="password" id="pw-current" name="currentPassword" autocomplete="current-password" required>
                    </div>
                    <div class="form-row">
                        <label for="pw-new">New password</label>
                        <input type="password" id="pw-new" name="newPassword" autocomplete="new-password" required>
                        <span class="form-hint">At least 6 characters.</span>
                    </div>
                    <div class="form-row">
                        <label for="pw-confirm">Confirm new password</label>
                        <input type="password" id="pw-confirm" name="confirm" autocomplete="new-password" required>
                    </div>
                    <div class="form-error" id="password-error" hidden></div>
                    <div class="form-success" id="password-success" hidden></div>
                    <button type="submit" class="btn">Change password</button>
                </form>
            </section>

            <section class="card">
                <h2>Display name</h2>
                <p class="card-hint">Changing your display name costs <span id="name-cost"></span> Eldercoins.</p>
                <p class="card-hint" id="name-cooldown" hidden></p>
                <form id="name-form" class="form" novalidate>
                    <div class="form-row">
                        <label for="name-new">New display name</label>
                        <input type="text" id="name-new" name="newName" maxlength="12" required>
                    </div>
                    <div class="form-error" id="name-error" hidden></div>
                    <div class="form-success" id="name-success" hidden></div>
                    <button type="submit" class="btn">Change display name</button>
                </form>
                <div id="name-revert" hidden>
                    <p class="card-hint">Changed your mind? You can go back to <strong id="name-revert-name"></strong>.</p>
                    <button type="button" class="btn btn-secondary" id="name-revert-btn">Revert display name</button>
                </div>
            </section>

            <section class="card">
                <h2>Discord</h2>
                <div id="discord-unlinked" hidden>
                    <p class="card-hint">Link your Discord account to show it on your profile and get your in-game roles on our server.</p>
                    <button type="button" class="btn" id="discord-link-btn">Link Discord</button>
                </div>
                <div id="discord-linked" hidden>
                    <div class="discord-user">
                        <img id="discord-avatar" alt="" hidden>
                        <span id="discord-name"></span>
                    </div>
                    <button type="button" class="btn btn-danger" id="discord-unlink-btn">Unlink Discord</button>
                </div>
                <div class="form-error" id="discord-error" hidden></div>
            </section>
        </div>
    </main>

    <div id="footer"></div>

    <script src="/shared/auth.js?v=2"></script>
    <script src="/shared/navbar.js?v=17"></script>
    <script src="/shared/footer.js?v=6"></script>
    <script src="/js/config.js?v=1"></script>
    <script src="/js/account.js?v=1"></script>
    <script src="/js/dashboard.js?v=1"></script>
</body>
</html>
```

- [ ] **Step 2: `Account/js/dashboard.js`**

```js
/* account.elderos.io/ — account details, password, display name, Discord, link result banner. */
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

    const DISCORD_RESULTS = {
        linked: {
            state: 'success',
            title: 'Discord linked',
            message: 'Your Discord account is now linked to your Elderos account.',
        },
        cancelled: {
            state: 'neutral',
            title: 'Linking cancelled',
            message: "You didn't approve the request on Discord, so nothing was changed.",
        },
    };

    // Same wording as Home/js/discord-result.js
    const DISCORD_ERRORS = {
        expired: 'This linking request has expired or was already used. Requests are valid for 10 minutes and can only be used once.',
        already_linked: 'That Discord account is already linked to a different Elderos account. Unlink it from that account first, or sign in to Discord with a different account.',
        discord_unavailable: "We couldn't reach Discord to confirm your account. Please try again in a few minutes.",
        invalid_request: 'The response from Discord was incomplete.',
        internal: 'Something went wrong on our side.',
    };

    function showDiscordResult() {
        const params = new URLSearchParams(window.location.search);
        const status = params.get('discord');
        if (!status) return;

        let result = null;
        if (has(DISCORD_RESULTS, status)) {
            result = DISCORD_RESULTS[status];
        } else if (status === 'error') {
            const reason = params.get('reason');
            result = {
                state: 'error',
                title: 'Linking failed',
                message: has(DISCORD_ERRORS, reason) ? DISCORD_ERRORS[reason] : DISCORD_ERRORS.internal,
            };
        }

        if (result) {
            const banner = $('discord-banner');
            banner.dataset.state = result.state;
            $('discord-banner-title').textContent = result.title;
            $('discord-banner-message').textContent = result.message;
            banner.hidden = false;
        }
        history.replaceState(null, '', window.location.pathname);
    }

    function renderLoggedOut() {
        $('logged-in').hidden = true;
        $('logged-out').hidden = false;
    }

    function renderAccount(a) {
        $('logged-out').hidden = true;
        $('logged-in').hidden = false;

        $('acc-username').textContent = a.username || '—';
        $('acc-email').textContent = a.email || '—';
        $('acc-created').textContent = Account.fmtDate(a.createdAt);
        $('acc-last-login').textContent = Account.fmtDate(a.lastLoginAt);
        $('acc-balance').textContent = Account.fmtNumber(a.eldercoins_balance);
        $('acc-rank').textContent = a.donatorRank && a.donatorRank !== 'none' ? a.donatorRank : 'None';
        $('acc-2fa').textContent = a.twoFactorEnabled ? 'On' : 'Off';

        $('name-cost').textContent = Account.fmtNumber(a.nameChangeCost || 5000);
        if (a.nameChangeCooldownExpiresAt) {
            Account.show($('name-cooldown'), 'You can change your display name again after ' + Account.fmtDate(a.nameChangeCooldownExpiresAt) + '.');
        } else {
            Account.hide($('name-cooldown'));
        }
        if (a.previousDisplayName) {
            $('name-revert-name').textContent = a.previousDisplayName;
            $('name-revert').hidden = false;
        } else {
            $('name-revert').hidden = true;
        }

        if (a.discordId) {
            $('discord-unlinked').hidden = true;
            $('discord-linked').hidden = false;
            $('discord-name').textContent = a.discordUsername || 'Discord account';
            const avatar = $('discord-avatar');
            if (a.discordAvatarHash) {
                avatar.src = 'https://cdn.discordapp.com/avatars/' + encodeURIComponent(a.discordId) + '/'
                    + encodeURIComponent(a.discordAvatarHash) + '.png?size=64';
                avatar.hidden = false;
            } else {
                avatar.removeAttribute('src');
                avatar.hidden = true;
            }
        } else {
            $('discord-linked').hidden = true;
            $('discord-unlinked').hidden = false;
        }
    }

    function adoptAccount(account) {
        if (!account) return;
        Auth.storeLogin(Auth.getToken(), account);
        renderAccount(account);
    }

    function bindActions() {
        $('login-btn').addEventListener('click', () => Account.openLogin());

        Account.bindForm($('password-form'), async (form) => {
            const currentPassword = Account.value(form, 'currentPassword');
            const newPassword = Account.value(form, 'newPassword');
            if (!currentPassword) Account.fail('Current password is required');
            Account.fail(Account.checkNewPassword(newPassword, Account.value(form, 'confirm')));
            await Account.api('/api/auth/change-password', { auth: true, body: { currentPassword, newPassword } });
            form.reset();
            return 'Password changed.';
        });

        Account.bindForm($('name-form'), async (form) => {
            const newName = Account.value(form, 'newName').trim();
            if (!newName) Account.fail('Enter a new display name');
            const data = await Account.api('/api/auth/change-display-name', { auth: true, body: { newName } });
            adoptAccount(data.account);
            form.reset();
            return data.message || 'Display name changed.';
        });

        $('name-revert-btn').addEventListener('click', (e) => {
            Account.runButton(e.currentTarget, $('name-error'), async () => {
                const data = await Account.api('/api/auth/revert-display-name', { auth: true });
                adoptAccount(data.account);
                Account.show($('name-success'), data.message || 'Display name reverted.');
            });
        });

        $('discord-link-btn').addEventListener('click', (e) => {
            Account.runButton(e.currentTarget, $('discord-error'), async () => {
                const data = await Account.api('/api/auth/discord/authorize', { auth: true });
                if (typeof data.url !== 'string' || !data.url.startsWith('https://discord.com/')) {
                    Account.fail('Discord linking is unavailable right now. Please try again later.');
                }
                window.location.assign(data.url);
            });
        });

        $('discord-unlink-btn').addEventListener('click', (e) => {
            Account.runButton(e.currentTarget, $('discord-error'), async () => {
                const data = await Account.api('/api/auth/discord/unlink', { auth: true });
                adoptAccount(data.account);
            });
        });
    }

    Account.onReady(async () => {
        showDiscordResult();
        if (Account.takeSessionExpiredFlag()) $('session-banner').hidden = false;
        bindActions();

        if (!Auth.isLoggedIn()) {
            renderLoggedOut();
            return;
        }

        const cached = Auth.getUser();
        if (cached) renderAccount(cached);
        try {
            renderAccount(await Account.refreshAccount());
        } catch (ex) {
            if (ex.code === 'session_expired') return;
            if (!cached) renderAccount({});
            Account.show($('load-error'), ex.message);
        }
    });
})();
```

- [ ] **Step 3: Check the files**

```bash
node --check Account/js/dashboard.js
grep -n "<script>" Account/index.html; grep -nE " on[a-z]+=" Account/index.html; grep -n "innerHTML" Account/js/*.js
```
Expected: no output from any of them.

- [ ] **Step 4: Commit**

```bash
git add Account/index.html Account/js/dashboard.js
git commit -m "Add account dashboard: details, password, display name, Discord

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Website — Forgot / reset password page

**Files:**
- Create: `Account/forgot-password.html`, `Account/js/forgot-password.js`

**Interfaces:**
- Consumes `Account.*` (Task 2).
- Hub calls (no auth):
  - `POST /api/auth/forgot-password {email, turnstileToken?}` → `{message}`
  - `POST /api/auth/reset-password {email, code, newPassword}`
  - `POST /api/auth/reset-password-2fa {username, totpCode, newPassword}`
- Element ids used by Task 7:
  - Tabs: `#method-email`, `#method-2fa`.
  - Sections: `#email-method`, `#totp-method`, `#reset-forms`.
  - Email request: `#email-request-form`, `#fp-email`, `#email-request-note`.
  - Email reset: `#email-reset-form`, `#fp-reset-email`, `#fp-code`, `#fp-new`, `#fp-confirm`.
  - 2FA reset: `#totp-reset-form`, `#fp2-username`, `#fp2-code`, `#fp2-new`, `#fp2-confirm`.
  - Done panel: `#reset-done`, `#reset-login-btn`.
  - Captcha container: `#captcha`.

- [ ] **Step 1: `Account/forgot-password.html`**

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Elderos — Reset Your Password</title>
    <meta name="description" content="Reset your Elderos account password.">
    <link rel="icon" type="image/png" href="/assets/logo.png">
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=Outfit:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/shared/shared.css?v=1">
    <link rel="stylesheet" href="/shared/navbar.css?v=8">
    <link rel="stylesheet" href="/shared/footer.css?v=1">
    <link rel="stylesheet" href="/css/account.css?v=1">
    <script src="/shared/lockdown-check.js?v=2"></script>
</head>
<body>
    <div class="ambient-bg"></div>
    <div id="navbar"></div>

    <main class="account-main">
        <h1 class="account-title">Reset Your Password</h1>
        <p class="account-sub">Use the email on your account, or your authenticator app if you've set up two-factor authentication.</p>

        <div id="reset-forms">
            <div class="tabs" role="tablist">
                <button type="button" class="tab" id="method-email" role="tab" aria-selected="true">By email</button>
                <button type="button" class="tab" id="method-2fa" role="tab" aria-selected="false">By authenticator</button>
            </div>

            <div id="email-method">
                <section class="card">
                    <h2>1. Get a reset code</h2>
                    <form id="email-request-form" class="form" novalidate>
                        <div class="form-row">
                            <label for="fp-email">Email</label>
                            <input type="email" id="fp-email" name="email" autocomplete="email" required>
                        </div>
                        <div id="captcha"></div>
                        <div class="form-error" hidden></div>
                        <div class="form-success" id="email-request-note" hidden></div>
                        <button type="submit" class="btn">Send code</button>
                    </form>
                </section>

                <section class="card">
                    <h2>2. Enter the code</h2>
                    <p class="card-hint">The code is valid for 30 minutes.</p>
                    <form id="email-reset-form" class="form" novalidate>
                        <div class="form-row">
                            <label for="fp-reset-email">Email</label>
                            <input type="email" id="fp-reset-email" name="email" autocomplete="email" required>
                        </div>
                        <div class="form-row">
                            <label for="fp-code">6-digit code</label>
                            <input type="text" id="fp-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required>
                        </div>
                        <div class="form-row">
                            <label for="fp-new">New password</label>
                            <input type="password" id="fp-new" name="newPassword" autocomplete="new-password" required>
                            <span class="form-hint">At least 6 characters.</span>
                        </div>
                        <div class="form-row">
                            <label for="fp-confirm">Confirm new password</label>
                            <input type="password" id="fp-confirm" name="confirm" autocomplete="new-password" required>
                        </div>
                        <div class="form-error" hidden></div>
                        <button type="submit" class="btn">Reset password</button>
                    </form>
                </section>
            </div>

            <div id="totp-method" hidden>
                <section class="card">
                    <h2>Reset with your authenticator</h2>
                    <form id="totp-reset-form" class="form" novalidate>
                        <div class="form-row">
                            <label for="fp2-username">Username</label>
                            <input type="text" id="fp2-username" name="username" autocomplete="username" required>
                        </div>
                        <div class="form-row">
                            <label for="fp2-code">Authenticator code</label>
                            <input type="text" id="fp2-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required>
                        </div>
                        <div class="form-row">
                            <label for="fp2-new">New password</label>
                            <input type="password" id="fp2-new" name="newPassword" autocomplete="new-password" required>
                            <span class="form-hint">At least 6 characters.</span>
                        </div>
                        <div class="form-row">
                            <label for="fp2-confirm">Confirm new password</label>
                            <input type="password" id="fp2-confirm" name="confirm" autocomplete="new-password" required>
                        </div>
                        <div class="form-error" hidden></div>
                        <button type="submit" class="btn">Reset password</button>
                    </form>
                </section>
            </div>
        </div>

        <section class="card" id="reset-done" hidden>
            <h2>Password reset</h2>
            <p class="card-hint">Your password has been changed. You can now log in with your new password.</p>
            <button type="button" class="btn" id="reset-login-btn">Log in</button>
        </section>
    </main>

    <div id="footer"></div>

    <script src="/shared/auth.js?v=2"></script>
    <script src="/shared/navbar.js?v=17"></script>
    <script src="/shared/footer.js?v=6"></script>
    <script src="/js/config.js?v=1"></script>
    <script src="/js/account.js?v=1"></script>
    <script src="/js/forgot-password.js?v=1"></script>
</body>
</html>
```

- [ ] **Step 2: `Account/js/forgot-password.js`**

```js
/* account.elderos.io/forgot-password — reset by emailed code or by authenticator code. */
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);

    function selectMethod(method) {
        const email = method === 'email';
        $('method-email').setAttribute('aria-selected', String(email));
        $('method-2fa').setAttribute('aria-selected', String(!email));
        $('email-method').hidden = !email;
        $('totp-method').hidden = email;
    }

    function done() {
        $('reset-forms').hidden = true;
        $('reset-done').hidden = false;
    }

    Account.onReady(() => {
        const getCaptchaToken = Account.setupCaptcha($('captcha'));

        $('method-email').addEventListener('click', () => selectMethod('email'));
        $('method-2fa').addEventListener('click', () => selectMethod('2fa'));

        Account.bindForm($('email-request-form'), async (form) => {
            const email = Account.value(form, 'email').trim();
            Account.fail(Account.checkEmail(email));
            const body = { email };
            const token = getCaptchaToken();
            if (token) body.turnstileToken = token;
            const data = await Account.api('/api/auth/forgot-password', { body });
            $('fp-reset-email').value = email;
            $('fp-code').focus();
            return data.message || 'If an account with that email exists, a reset code has been sent.';
        });

        Account.bindForm($('email-reset-form'), async (form) => {
            const email = Account.value(form, 'email').trim();
            const code = Account.value(form, 'code').trim();
            const newPassword = Account.value(form, 'newPassword');
            Account.fail(Account.checkEmail(email));
            if (!/^\d{6}$/.test(code)) Account.fail('Enter the 6-digit code from the email');
            Account.fail(Account.checkNewPassword(newPassword, Account.value(form, 'confirm')));
            await Account.api('/api/auth/reset-password', { body: { email, code, newPassword } });
            done();
        });

        Account.bindForm($('totp-reset-form'), async (form) => {
            const username = Account.value(form, 'username').trim();
            const totpCode = Account.value(form, 'code').trim();
            const newPassword = Account.value(form, 'newPassword');
            if (!username) Account.fail('Username is required');
            if (!/^\d{6}$/.test(totpCode)) Account.fail('Enter the 6-digit code from your authenticator app');
            Account.fail(Account.checkNewPassword(newPassword, Account.value(form, 'confirm')));
            await Account.api('/api/auth/reset-password-2fa', { body: { username, totpCode, newPassword } });
            done();
        });

        $('reset-login-btn').addEventListener('click', () => {
            if (Auth.isLoggedIn()) {
                window.location.assign('/');
            } else {
                Account.openLogin();
            }
        });
    });
})();
```

`#email-request-note` is the `.form-success` element of the request form, so `bindForm` shows the Hub's neutral message there.

- [ ] **Step 3: Check the files**

```bash
node --check Account/js/forgot-password.js
grep -n "<script>" Account/forgot-password.html; grep -nE " on[a-z]+=" Account/forgot-password.html
```
Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add Account/forgot-password.html Account/js/forgot-password.js
git commit -m "Add forgot-password page (email code and authenticator reset)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Website — Security page (2FA)

**Files:**
- Create: `Account/security.html`, `Account/js/security.js`

**Interfaces:**
- Consumes `Account.*` (Task 2) and the `twoFactorEnabled` account field.
- Hub calls (Bearer):
  - `POST /api/auth/2fa/setup` → `{secret, qrCodeUri, qrCodeSvg?}` (Task 1)
  - `POST /api/auth/2fa/verify-setup {code}` → `{backupCodes: string[]}`
  - `POST /api/auth/2fa/disable {code}`
  - `POST /api/auth/2fa/backup-codes {code}` → `{backupCodes}`
- Element ids used by Task 7:
  - Status and load error: `#tfa-status`, `#tfa-load-error`.
  - 2FA off: `#tfa-off`, `#tfa-setup-btn`, `#tfa-off-error`.
  - Setup: `#tfa-setup`, `#tfa-qr` (an `img`), `#tfa-secret`, `#tfa-verify-form`, `#tfa-code`, `#tfa-cancel-btn`.
  - Backup codes: `#tfa-backup`, `#backup-list` (a `ul`), `#backup-copy-btn`, `#backup-download-btn`, `#backup-done-btn`.
  - 2FA on: `#tfa-on`, `#tfa-disable-form`, `#tfa-disable-code`, `#tfa-regen-form`, `#tfa-regen-code`.

- [ ] **Step 1: `Account/security.html`**

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Elderos — Account Security</title>
    <meta name="description" content="Set up two-factor authentication for your Elderos account.">
    <link rel="icon" type="image/png" href="/assets/logo.png">
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=Outfit:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/shared/shared.css?v=1">
    <link rel="stylesheet" href="/shared/navbar.css?v=8">
    <link rel="stylesheet" href="/shared/footer.css?v=1">
    <link rel="stylesheet" href="/css/account.css?v=1">
    <script src="/shared/lockdown-check.js?v=2"></script>
</head>
<body>
    <div class="ambient-bg"></div>
    <div id="navbar"></div>

    <main class="account-main">
        <h1 class="account-title">Account Security</h1>
        <p class="account-sub"><a href="/">← Back to your account</a></p>

        <div class="form-success" id="tfa-status" hidden></div>
        <div class="form-error" id="tfa-load-error" hidden></div>

        <section class="card" id="tfa-off" hidden>
            <h2>Two-factor authentication is off</h2>
            <p class="card-hint">Protect your account with a code from an authenticator app (Google Authenticator, Authy, 1Password…) every time you log in.</p>
            <button type="button" class="btn" id="tfa-setup-btn">Set up two-factor authentication</button>
            <div class="form-error" id="tfa-off-error" hidden></div>
        </section>

        <section class="card" id="tfa-setup" hidden>
            <h2>Scan this code</h2>
            <p class="card-hint">Scan the QR code with your authenticator app, or enter the key by hand.</p>
            <img class="qr" id="tfa-qr" alt="QR code for your authenticator app" hidden>
            <p class="card-hint">Key: <span class="secret" id="tfa-secret"></span></p>
            <form id="tfa-verify-form" class="form" novalidate>
                <div class="form-row">
                    <label for="tfa-code">Enter the 6-digit code from the app</label>
                    <input type="text" id="tfa-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required>
                </div>
                <div class="form-error" hidden></div>
                <div class="btn-row">
                    <button type="submit" class="btn">Turn on</button>
                    <button type="button" class="btn btn-secondary" id="tfa-cancel-btn">Cancel</button>
                </div>
            </form>
        </section>

        <section class="card" id="tfa-backup" hidden>
            <h2>Save your backup codes</h2>
            <p class="card-hint">Each code works once if you lose your authenticator. Keep them somewhere safe. They won't be shown again.</p>
            <ul class="backup-list" id="backup-list"></ul>
            <div class="btn-row">
                <button type="button" class="btn btn-secondary" id="backup-copy-btn">Copy</button>
                <button type="button" class="btn btn-secondary" id="backup-download-btn">Download (.txt)</button>
                <button type="button" class="btn" id="backup-done-btn">I've saved them</button>
            </div>
        </section>

        <div id="tfa-on" hidden>
            <section class="card">
                <h2>Two-factor authentication is on</h2>
                <p class="card-hint">You'll be asked for a code from your authenticator app when you log in.</p>
            </section>

            <section class="card">
                <h2>New backup codes</h2>
                <p class="card-hint">Replaces all your old backup codes.</p>
                <form id="tfa-regen-form" class="form" novalidate>
                    <div class="form-row">
                        <label for="tfa-regen-code">Authenticator code</label>
                        <input type="text" id="tfa-regen-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required>
                    </div>
                    <div class="form-error" hidden></div>
                    <button type="submit" class="btn btn-secondary">Get new backup codes</button>
                </form>
            </section>

            <section class="card">
                <h2>Turn off two-factor authentication</h2>
                <form id="tfa-disable-form" class="form" novalidate>
                    <div class="form-row">
                        <label for="tfa-disable-code">Authenticator code</label>
                        <input type="text" id="tfa-disable-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required>
                    </div>
                    <div class="form-error" hidden></div>
                    <button type="submit" class="btn btn-danger">Turn off</button>
                </form>
            </section>
        </div>
    </main>

    <div id="footer"></div>

    <script src="/shared/auth.js?v=2"></script>
    <script src="/shared/navbar.js?v=17"></script>
    <script src="/shared/footer.js?v=6"></script>
    <script src="/js/config.js?v=1"></script>
    <script src="/js/account.js?v=1"></script>
    <script src="/js/security.js?v=1"></script>
</body>
</html>
```

- [ ] **Step 2: `Account/js/security.js`**

```js
/* account.elderos.io/security — set up, disable and refresh backup codes for 2FA. */
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const SECTIONS = ['tfa-off', 'tfa-setup', 'tfa-backup', 'tfa-on'];
    let backupCodes = [];

    function only(id) {
        SECTIONS.forEach((s) => { $(s).hidden = s !== id; });
    }

    function render(account) {
        only(account && account.twoFactorEnabled ? 'tfa-on' : 'tfa-off');
    }

    function code(form) {
        const c = Account.value(form, 'code').trim();
        if (!/^\d{6}$/.test(c)) Account.fail('Enter the 6-digit code from your authenticator app');
        return c;
    }

    function showBackupCodes(codes) {
        backupCodes = Array.isArray(codes) ? codes.map(String) : [];
        const list = $('backup-list');
        list.textContent = '';
        backupCodes.forEach((c) => {
            const li = document.createElement('li');
            li.textContent = c;
            list.appendChild(li);
        });
        $('backup-copy-btn').textContent = 'Copy';
        only('tfa-backup');
    }

    async function refresh() {
        const account = await Account.refreshAccount();
        return account;
    }

    Account.onReady(async () => {
        if (!Auth.isLoggedIn()) {
            window.location.replace('/');
            return;
        }

        $('tfa-setup-btn').addEventListener('click', (e) => {
            Account.runButton(e.currentTarget, $('tfa-off-error'), async () => {
                const data = await Account.api('/api/auth/2fa/setup', { auth: true });
                const qr = $('tfa-qr');
                if (typeof data.qrCodeSvg === 'string' && data.qrCodeSvg.startsWith('<svg')) {
                    qr.src = 'data:image/svg+xml;base64,' + btoa(data.qrCodeSvg);
                    qr.hidden = false;
                } else {
                    qr.removeAttribute('src');
                    qr.hidden = true;
                }
                $('tfa-secret').textContent = String(data.secret || '').replace(/(.{4})/g, '$1 ').trim();
                $('tfa-verify-form').reset();
                only('tfa-setup');
                $('tfa-code').focus();
            });
        });

        $('tfa-cancel-btn').addEventListener('click', () => only('tfa-off'));

        Account.bindForm($('tfa-verify-form'), async (form) => {
            const data = await Account.api('/api/auth/2fa/verify-setup', { auth: true, body: { code: code(form) } });
            await refresh();
            showBackupCodes(data.backupCodes);
        });

        Account.bindForm($('tfa-regen-form'), async (form) => {
            const data = await Account.api('/api/auth/2fa/backup-codes', { auth: true, body: { code: code(form) } });
            form.reset();
            showBackupCodes(data.backupCodes);
        });

        Account.bindForm($('tfa-disable-form'), async (form) => {
            await Account.api('/api/auth/2fa/disable', { auth: true, body: { code: code(form) } });
            form.reset();
            render(await refresh());
            Account.show($('tfa-status'), 'Two-factor authentication is now off.');
        });

        $('backup-copy-btn').addEventListener('click', async (e) => {
            const button = e.currentTarget;
            try {
                await navigator.clipboard.writeText(backupCodes.join('\n'));
                button.textContent = 'Copied';
            } catch (ex) {
                button.textContent = 'Copy failed — select the codes instead';
            }
        });

        $('backup-download-btn').addEventListener('click', () => {
            const text = 'Elderos backup codes\nEach code can be used once.\n\n' + backupCodes.join('\n') + '\n';
            const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = 'elderos-backup-codes.txt';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        });

        $('backup-done-btn').addEventListener('click', () => {
            backupCodes = [];
            $('backup-list').textContent = '';
            render(Auth.getUser());
        });

        const cached = Auth.getUser();
        if (cached) render(cached);
        try {
            render(await refresh());
        } catch (ex) {
            if (ex.code !== 'session_expired') Account.show($('tfa-load-error'), ex.message);
        }
    });
})();
```

- [ ] **Step 3: Check the files**

```bash
node --check Account/js/security.js
grep -n "<script>" Account/security.html; grep -nE " on[a-z]+=" Account/security.html; grep -n "innerHTML" Account/js/*.js
```
Expected: no output.

- [ ] **Step 4: Commit**

```bash
git add Account/security.html Account/js/security.js
git commit -m "Add security page: 2FA setup with QR, backup codes, disable

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Website — Navbar links, copy fixes, version bumps, docs

**Files:**
- Modify: `shared/navbar.js` (logged-in dropdown ~lines 81-97, mobile auth ~lines 106-118, login note line 202)
- Modify: every `*.html` file loading `/shared/navbar.js?v=…` (18 files: 17 at `v=16`, one at `v=15`)
- Modify: `Home/pages/getting-started.html:131`, `Home/pages/affiliate.html:224`, `CLAUDE.md`

**Interfaces:**
- Produces the navbar dropdown links `https://account.elderos.io/` ("Account") and `https://account.elderos.io/security` ("Security"), and the login-modal link `https://account.elderos.io/register` ("Create an account").
- Account pages already load `navbar.js?v=17`.

- [ ] **Step 1: Desktop dropdown links**

In `shared/navbar.js`, inside the logged-in `authHTML` template, insert these two items directly **before** `<div class="nav-dropdown-divider"></div>`:

```html
                        <a href="https://account.elderos.io/" class="nav-dropdown-item">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
                            Account
                        </a>
                        <a href="https://account.elderos.io/security" class="nav-dropdown-item">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                            Security
                        </a>
```

- [ ] **Step 2: Mobile menu links**

In the logged-in `mobileAuthHTML` template, insert directly **before** the `<button class="nav-mobile-logout" id="nav-mobile-logout">Log Out</button>` line:

```html
                    <a href="https://account.elderos.io/" class="nav-link">Account</a>
                    <a href="https://account.elderos.io/security" class="nav-link">Security</a>
```

- [ ] **Step 3: Login modal note**

Replace:

```html
                        <p class="nav-login-note">Don't have an account? <a href="https://play.elderos.io">Download the launcher</a> to create one.</p>
```

with:

```html
                        <p class="nav-login-note">Don't have an account? <a href="https://account.elderos.io/register">Create an account</a></p>
```

- [ ] **Step 4: Bump the navbar version on every page**

```bash
grep -rlE "/shared/navbar\.js\?v=1[56]\"" --include=*.html . | grep -v "^./Account/" | xargs sed -i -E 's#/shared/navbar\.js\?v=1[56]"#/shared/navbar.js?v=17"#'
grep -rhoE "/shared/navbar\.js\?v=[0-9]+" --include=*.html . | sort | uniq -c
```
Expected: one line, `22 /shared/navbar.js?v=17` (18 existing pages + 4 Account pages).

- [ ] **Step 5: Copy fixes**

In `Home/pages/getting-started.html`, replace the paragraph under `<h3>Create an Account</h3>`:

```html
                <p>Open the launcher and click "Create Account." Choose a username and password. Your username will be your in-game display name, so pick wisely. We recommend using a unique password that you don't use elsewhere.</p>
```

with:

```html
                <p>Go to <a href="https://account.elderos.io/register">account.elderos.io</a> and create your account. Choose a username and password. Your username will be your in-game display name, so pick wisely. We recommend using a unique password that you don't use elsewhere.</p>
```

In `Home/pages/affiliate.html`, replace:

```html
            <li><strong>Create an account</strong> &mdash; Download the <a href="https://play.elderos.io">Elderos launcher</a> and register your account.</li>
```

with:

```html
            <li><strong>Create an account</strong> &mdash; <a href="https://account.elderos.io/register">Register your Elderos account</a> on the website.</li>
```

- [ ] **Step 6: `CLAUDE.md`**

In the `## Structure` code block, add the line `├── Account/        → account.elderos.io  — Register, login, password reset, 2FA, Discord linking`. In the deployment table, add the row `| \`Account/\` | \`/home/eldessdm/account.elderos.io/\` | account.elderos.io |`. Add this section after `### Vote (\`Vote/\`)`:

```markdown
### Account (`Account/`)
Account management on the web (replaces the launcher's account screens). Pages: `index.html` (dashboard: details, password, display name, Discord), `register.html`, `forgot-password.html`, `security.html` (2FA). Clean URLs via `.htaccess` (`/register` → `register.html`), so every asset path is absolute. Shared helpers in `js/account.js` (`Account.api`, `bindForm`, validation). Login uses the shared navbar modal. Captcha: set `TURNSTILE_SITE_KEY` in `js/config.js` (and the Hub's `turnstile.*`, and the CSP) to turn on.
**API:** `https://api.elderos.io/api/auth/*` (Bearer from the shared `elderos_token` cookie).
**Tests:** `tools/account-e2e/` (headless Chrome against a local Hub).
```

- [ ] **Step 7: Check**

```bash
node --check shared/navbar.js
grep -n "account.elderos.io" shared/navbar.js Home/pages/getting-started.html Home/pages/affiliate.html
```
Expected: `node --check` prints nothing. The grep shows 5 lines in `navbar.js` (2 dropdown, 2 mobile, 1 login note) and 1 line in each Home page.

- [ ] **Step 8: Commit**

```bash
git add shared/navbar.js Home/pages/getting-started.html Home/pages/affiliate.html CLAUDE.md
git add -u -- '*.html'
git commit -m "Navbar: Account/Security links and web registration; drop launcher-only copy

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: End-to-end test against a local Hub

**Files:**
- Create: `tools/account-e2e/serve.py`, `tools/account-e2e/e2e.mjs`, `tools/account-e2e/README.md` (Website worktree)
- Copy, not committed: the main repo's `Elderos-Hub/assets/hub_configurations.yaml` → Hub worktree `assets/hub_configurations.yaml`. It is gitignored. **Never `git add` it or print its contents.**

**Interfaces:**
- Consumes every element id listed in Tasks 2–5, the navbar modal ids (`#nav-login-link`, `#nav-login-modal`, `#nav-login-username`, `#nav-login-password`, `#nav-login-form`, `#nav-login-step-2fa`, `.nav-2fa-digit`, `#nav-2fa-form`), and the global `Auth`.
- The local Hub API is at `http://localhost:8084`. The site is served at `http://127.0.0.1:8711`.

- [ ] **Step 1: `tools/account-e2e/serve.py`**

```python
"""Serve Elderos-Website/Account locally the way Apache does on account.elderos.io.

usage: python serve.py <website-repo-root> [port]

- /shared/* comes from <root>/shared
- clean URLs: /register and /register/ -> register.html
- sends Account/.htaccess's Content-Security-Policy, plus http://localhost:8084 in
  connect-src so pages can reach a local Hub (production CSP never contains localhost)
"""
import http.server
import os
import re
import sys

ROOT = os.path.abspath(sys.argv[1])
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8711
SITE = os.path.join(ROOT, "Account")

_htaccess = open(os.path.join(SITE, ".htaccess"), encoding="utf-8").read()
CSP = re.search(r'Content-Security-Policy "([^"]+)"', _htaccess).group(1)
CSP = CSP.replace("connect-src 'self'", "connect-src 'self' http://localhost:8084", 1)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=SITE, **kw)

    def translate_path(self, path):
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if clean.startswith("/shared/"):
            return os.path.join(ROOT, "shared", *clean[len("/shared/"):].split("/"))
        m = re.fullmatch(r"/([a-z-]+)/?", clean)
        if m and os.path.isfile(os.path.join(SITE, m.group(1) + ".html")):
            return os.path.join(SITE, m.group(1) + ".html")
        return super().translate_path(path)

    def end_headers(self):
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    print(f"Account site on http://127.0.0.1:{PORT}", flush=True)
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
```

- [ ] **Step 2: `tools/account-e2e/e2e.mjs`**

```js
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
// - the navbar's launcher bridge probe (localhost:47321) is blocked by CSP on every site by design
// - 'network' log entries are the browser reporting 4xx responses the test provokes on purpose
const IGNORE = [/localhost:47321/, /favicon\.ico/];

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
    await goto('/security');
    await waitFor(visible('tfa-off'), '2FA off section');
    await click('tfa-setup-btn');
    await waitFor(`${visible('tfa-setup')} && document.getElementById('tfa-qr').src.startsWith('data:image/svg+xml;base64,')`, 'QR shown');
    secret = (await text('tfa-secret')).replace(/\s+/g, '');
    if (!/^[A-Z2-7]{16,}$/.test(secret)) throw new Error(`unexpected secret ${secret}`);
    await fill('tfa-code', await freshCode(secret));
    await submit('tfa-verify-form');
    await waitFor(`${visible('tfa-backup')} && document.querySelectorAll('#backup-list li').length > 0`, 'backup codes');
    await click('backup-done-btn');
    await waitFor(visible('tfa-on'), '2FA on section');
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
    await goto('/security');
    await waitFor(visible('tfa-on'), '2FA on section');
    await fill('tfa-disable-code', await freshCode(secret));
    await submit('tfa-disable-form');
    await waitFor(`${visible('tfa-off')} && ${visible('tfa-status')}`, '2FA off again');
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

  await step('logged out: /security goes to the dashboard login', async () => {
    await logout();
    await goto('/security');
    await waitFor(`location.pathname === '/' && ${visible('logged-out')}`, 'redirected to /');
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
```

- [ ] **Step 3: `tools/account-e2e/README.md`**

````markdown
# Account site end-to-end test

Runs the `Account/` pages in headless Chrome against a **local** Hub and local `elderos_main`,
with the production CSP (plus `http://localhost:8084` for the local Hub). Never point it at production.

1. Start a local Hub (from an Elderos-Hub checkout with `assets/hub_configurations.yaml` pointing at the local DB):
   `java -jar build/libs/hub.jar --autostart=DATABASE_API,API_SERVICES` and wait for `http://localhost:8084/worlds` to answer.
2. `python tools/account-e2e/serve.py . 8711`
3. `node tools/account-e2e/e2e.mjs "C:/Program Files/Google/Chrome/Application/chrome.exe"`

Each run registers one throwaway account (`e2e…`). The Hub allows 3 registrations per IP per hour;
restart the local Hub to reset that. The 2FA steps wait for fresh 30-second codes, so a run takes 2–4 minutes.
````

- [ ] **Step 4: Start the local Hub**

1. Check that port 8084 is free: `curl -s -o /dev/null -w "%{http_code}" http://localhost:8084/worlds`. Expected: `000`. If anything answers, STOP and report BLOCKED: another Hub is running, and it must not be touched.
2. Build the Hub and copy the config, from the Hub worktree:

```bash
ROOT="C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos"
WTH="$ROOT/.worktrees/hub/launcher-polish"
cp "$ROOT/Elderos-Hub/assets/hub_configurations.yaml" "$WTH/assets/hub_configurations.yaml"
git -C "$WTH" status --short assets/   # must print nothing (file is gitignored)
JAVA_HOME="C:/Users/omarn/.jdks/openjdk-25.0.1" "$WTH/gradlew" -p "$WTH" build -x test --console=plain -q
```

3. Start it **in the background** (Bash `run_in_background: true`) with the worktree as the working directory: `cd "$WTH" && "C:/Users/omarn/.jdks/openjdk-25.0.1/bin/java" -jar build/libs/hub.jar --autostart=DATABASE_API,API_SERVICES`. A Hub window opens on the desktop; that is expected.
4. Poll `http://localhost:8084/worlds` every 2 s for up to 120 s until it returns 200. Record the java PID: `powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort 8084 -State Listen).OwningProcess"`.

- [ ] **Step 5: Serve the site and run the test**

From the Website worktree:
1. Start `py tools/account-e2e/serve.py . 8711` in the background.
2. Run `node tools/account-e2e/e2e.mjs "C:/Program Files/Google/Chrome/Application/chrome.exe"` with a 600000 ms timeout.

Expected: every line `PASS`, no console/CSP section, and a final line `E2E PASSED (15 steps, account e2e……)`.

If a step fails because of the pages, fix the page code (Tasks 2–6 files), commit the fix, and re-run. Re-running more than twice in an hour hits the register limit: restart the local Hub first.

If a 2FA step fails with a Hub/database error mentioning a missing column (for example `twofa_last_verified`), STOP and report BLOCKED with the Hub console text. Database changes need the user's confirmation.

- [ ] **Step 6: Stop what you started**

1. Stop the serve.py background task.
2. Stop the local Hub by the PID recorded in Step 4: `powershell -NoProfile -Command "Stop-Process -Id <PID>"`. Only that PID: other Java processes (the game server, the Agent) must not be touched.
3. Confirm `curl -s -o /dev/null -w "%{http_code}" http://localhost:8084/worlds` prints `000`.
4. Leave the copied `hub_configurations.yaml` in the Hub worktree. It is gitignored and is removed with the worktree.

- [ ] **Step 7: Commit the harness**

```bash
git add tools/account-e2e/serve.py tools/account-e2e/e2e.mjs tools/account-e2e/README.md
git commit -m "Add headless-Chrome end-to-end test for the account site

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## After the plan (controller and user, not a task)

1. **Merge** both branches locally, after asking the user.
2. **User:**
   - Create the `account.elderos.io` subdomain in cPanel (document root `/home/eldessdm/account.elderos.io`).
   - Add the Cloudflare DNS record the same way `vote.elderos.io` is set up.
   - Check the VPS `hub_configurations.yaml` has no `discord.oauth_return_url` (or set it to `https://account.elderos.io/`).
3. **Website deploy**, then the **Hub deploy** (`run.ps1 --target hub`), each after a yes from the user.
4. **Live check with a throwaway account:** register, 2FA, link Discord, reset by email.
5. Then mark Phase 2 done in `Elderos-Launcher/docs/superpowers/plans/2026-12-17-launcher-to-web-migration.md`.
