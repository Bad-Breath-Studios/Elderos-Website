# Store Site (Phase 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `store.elderos.io` — the launcher's store as a website (items paid in Eldercoins, Eldercoin packages paid by card through Stripe Checkout) — plus the Hub changes it needs.

**Architecture:** Hub (Java 25): a webhook that credits each Stripe session exactly once in one DB transaction, a `checkout-status` endpoint, and `salesCount` in the store config. Website: a new `Store/` site, vanilla HTML/CSS/JS, one page with hash tabs and two localStorage carts, plus `/checkout/success` and `/checkout/cancel`. Pure logic (`store-model.js`, `carts.js`) is unit-tested with `node --test`; the whole site is tested in headless Chrome against a local Hub.

**Tech Stack:** Java 25 + JUnit 5 + Gson + stripe-java (Hub); vanilla JS (ES2020), CSS, Apache `.htaccess`; Node 22+ (`node --test`, built-in `fetch`/`WebSocket`) for tests; Python 3 for the local preview server.

**Spec:** `docs/superpowers/specs/2026-12-18-store-site-design.md` (Website repo).

## Global Constraints

- Brand name is **"Elderos"** (never "ElderOS").
- Worktrees: Hub work in `C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/.worktrees/hub/launcher-polish` (`$HUB`), Website work in `C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/.worktrees/website/launcher-polish` (`$WEB`). Both on branch `feature/launcher-polish`. Never edit the main repo folders.
- Hub: Java 25, **tabs** for indentation, build/test with `JAVA_HOME="C:/Users/omarn/.jdks/openjdk-25.0.1" ./gradlew test`. **No new `log.info` calls** (use `log.debug` for success, `log.warn`/`log.error` for problems).
- Never commit `assets/hub_configurations.yaml`, `.env`, or any secret. Never print secrets.
- Website: follows `SECURITY.md` — no inline `<script>` blocks, no `on*=` attributes, never `innerHTML` with API or user data (use `textContent` / `createElement`), `target="_blank"` links get `rel="noopener noreferrer"`.
- Every asset path in `Store/` is absolute (`/css/…`, `/js/…`, `/assets/…`, `/shared/…`) because of clean URLs.
- Store CSP (exact): `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://api.elderos.io; connect-src 'self' https://api.elderos.io; frame-ancestors 'none';`
- Sale price = `discountPercent > 0 ? ceil(price × (100 − discountPercent) / 100) : price`, price = `priceTokens` falling back to `price` (identical to the Hub's `YamlProduct.discountedPrice()`).
- Cart quantity per line: 1–100 (`BatchCart.MAX_QUANTITY` on the Hub).
- localStorage keys: `elderos_store_items` (`[{productId, quantity}]`), `elderos_store_coins` (`[{packageId, quantity}]`).
- Stripe web return URLs: `https://store.elderos.io/checkout/success` and `https://store.elderos.io/checkout/cancel`. `create-checkout` body: `{items:[{packageId, quantity}], returnTo:"web"}`; response field `checkoutUrl`.
- Cache busting: bump `?v=N` on every changed CSS/JS reference.
- Commit messages end with:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG
  ```

## File Structure

**Hub (`$HUB`)**
- Create `src/main/java/io/elderos/service/store/StripeSessionCart.java` — parses a Checkout session's metadata into package lines and totals (pure).
- Create `src/main/java/io/elderos/service/store/StoreJson.java` — pure JSON helpers: `checkoutStatus(...)`, `addSalesCounts(...)`.
- Modify `src/main/java/io/elderos/database/tables/StoreTable.java` — `creditStripeSession`, `findCreditedTokensForSession`, `getSalesCountsBySlug`.
- Modify `src/main/java/io/elderos/service/store/StripeApiServer.java` — webhook crediting, `checkout-status` route.
- Modify `src/main/java/io/elderos/service/store/StoreApiServer.java` — `salesCount` in `/api/store/config`.
- Tests: `src/test/java/io/elderos/service/store/StripeSessionCartTest.java`, `StoreJsonTest.java`.

**Website (`$WEB`)**
- `Store/.htaccess`, `Store/index.html`, `Store/checkout-success.html`, `Store/checkout-cancel.html`
- `Store/css/store.css`
- `Store/js/config.js`, `store-api.js`, `store-model.js`, `carts.js`, `products.js`, `featured.js`, `limited.js`, `eldercoins.js`, `cart-panels.js`, `checkout.js`, `store.js`, `checkout-result.js`
  (the spec's file list plus `store-model.js` (pure helpers), `featured.js` and `cart-panels.js`, split out to keep files focused)
- `Store/assets/` — `logo.png`, `favicon.ico`, `discord-icon.png`, `coin.png`, `eldercoins/package_1..6.png`, `eldercoins/coins.png`
- `tools/store-e2e/serve.py`, `unit.test.mjs`, `e2e.mjs`, `README.md`
- Modify `.cpanel.yml`, `shared/navbar.js` (+ every page's `navbar.js?v=`), `CLAUDE.md`

---

## Task 1: Hub — `StripeSessionCart` (metadata → lines → totals)

**Files:**
- Create: `$HUB/src/main/java/io/elderos/service/store/StripeSessionCart.java`
- Test: `$HUB/src/test/java/io/elderos/service/store/StripeSessionCartTest.java`

**Interfaces:**
- Produces:
  - `record StripeSessionCart.Line(int packageId, int quantity)`
  - `record StripeSessionCart.Totals(int tokens, int cents, Integer packageId)` — `packageId` non-null only when one distinct package.
  - `static List<Line> parse(Map<String,String> metadata)` — throws `IllegalArgumentException` on anything malformed.
  - `static Totals totals(List<Line> lines, IntFunction<Optional<StoreTable.TokenPackageRow>> packages)` — throws `IllegalArgumentException` for an unknown package; `ArithmeticException` on int overflow.
- Consumes: `StoreTable.TokenPackageRow(int id, String name, int tokens, int priceCents, int bonusTokens, String stripePriceId, boolean featured, boolean active, int sortOrder)` with `totalTokens()` = tokens + bonusTokens.

- [ ] **Step 1: Write the failing test**

```java
package io.elderos.service.store;

import io.elderos.database.tables.StoreTable.TokenPackageRow;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.IntFunction;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class StripeSessionCartTest {

	private static final IntFunction<Optional<TokenPackageRow>> PACKAGES = id -> switch (id) {
		case 1 -> Optional.of(new TokenPackageRow(1, "Pouch", 1000, 1000, 0, null, false, true, 0));
		case 2 -> Optional.of(new TokenPackageRow(2, "Sack", 5000, 4500, 500, null, true, true, 1));
		case 3 -> Optional.of(new TokenPackageRow(3, "Old", 100, 100, 0, null, false, false, 2));
		default -> Optional.empty();
	};

	@Test
	void parsesItemsMetadata() {
		assertEquals(List.of(new StripeSessionCart.Line(1, 2), new StripeSessionCart.Line(2, 1)),
				StripeSessionCart.parse(Map.of("accountId", "7", "items", "1:2, 2:1")));
	}

	@Test
	void parsesLegacyPackageId() {
		assertEquals(List.of(new StripeSessionCart.Line(2, 1)),
				StripeSessionCart.parse(Map.of("accountId", "7", "packageId", "2")));
	}

	@Test
	void missingQuantityMeansOne() {
		assertEquals(List.of(new StripeSessionCart.Line(1, 1)), StripeSessionCart.parse(Map.of("items", "1")));
	}

	@Test
	void rejectsMalformedMetadata() {
		assertThrows(IllegalArgumentException.class, () -> StripeSessionCart.parse(Map.of()));
		assertThrows(IllegalArgumentException.class, () -> StripeSessionCart.parse(null));
		assertThrows(IllegalArgumentException.class, () -> StripeSessionCart.parse(Map.of("items", "abc:1")));
		assertThrows(IllegalArgumentException.class, () -> StripeSessionCart.parse(Map.of("items", "1:0")));
		assertThrows(IllegalArgumentException.class, () -> StripeSessionCart.parse(Map.of("items", "1:-3")));
		assertThrows(IllegalArgumentException.class, () -> StripeSessionCart.parse(Map.of("items", "1:2:3")));
		assertThrows(IllegalArgumentException.class, () -> StripeSessionCart.parse(Map.of("items", "0:1")));
	}

	@Test
	void totalsAcrossSeveralPackages() {
		var t = StripeSessionCart.totals(List.of(new StripeSessionCart.Line(1, 2), new StripeSessionCart.Line(2, 1)), PACKAGES);
		assertEquals(2 * 1000 + 5500, t.tokens());
		assertEquals(2 * 1000 + 4500, t.cents());
		assertNull(t.packageId());
	}

	@Test
	void singlePackageKeepsItsIdWhateverTheQuantity() {
		var t = StripeSessionCart.totals(List.of(new StripeSessionCart.Line(2, 3)), PACKAGES);
		assertEquals(3 * 5500, t.tokens());
		assertEquals(3 * 4500, t.cents());
		assertEquals(2, t.packageId());
	}

	@Test
	void inactivePackagesStillCreditBecauseTheCustomerPaid() {
		assertEquals(100, StripeSessionCart.totals(List.of(new StripeSessionCart.Line(3, 1)), PACKAGES).tokens());
	}

	@Test
	void unknownPackageIsRejected() {
		assertThrows(IllegalArgumentException.class,
				() -> StripeSessionCart.totals(List.of(new StripeSessionCart.Line(99, 1)), PACKAGES));
	}

	@Test
	void overflowIsRejected() {
		IntFunction<Optional<TokenPackageRow>> huge = id -> Optional.of(
				new TokenPackageRow(id, "Huge", Integer.MAX_VALUE, 100, 0, null, false, true, 0));
		assertThrows(ArithmeticException.class,
				() -> StripeSessionCart.totals(List.of(new StripeSessionCart.Line(1, 2)), huge));
	}
}
```

- [ ] **Step 2: Run it to verify it fails**

Run (in `$HUB`): `JAVA_HOME="C:/Users/omarn/.jdks/openjdk-25.0.1" ./gradlew test --tests "io.elderos.service.store.StripeSessionCartTest"`
Expected: compilation FAILS with `cannot find symbol ... StripeSessionCart`.

- [ ] **Step 3: Write the implementation**

```java
package io.elderos.service.store;

import io.elderos.database.tables.StoreTable;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.IntFunction;

/**
 * Reads which Eldercoin packages a Stripe Checkout session paid for (from the metadata
 * create-checkout wrote: {@code items = "id:qty,id:qty"}, or legacy {@code packageId}) and
 * works out what to credit. Pure: no database, no Stripe calls.
 */
public final class StripeSessionCart {

	public record Line(int packageId, int quantity) {}

	/** packageId is set only when the session contains a single distinct package. */
	public record Totals(int tokens, int cents, Integer packageId) {}

	private static final int MAX_LINE_QUANTITY = 1000;

	private StripeSessionCart() {}

	public static List<Line> parse(Map<String, String> metadata) {
		if (metadata == null) {
			throw new IllegalArgumentException("Session has no metadata");
		}
		List<Line> lines = new ArrayList<>();
		String items = metadata.get("items");
		String legacy = metadata.get("packageId");
		if (items != null && !items.isBlank()) {
			for (String pair : items.split(",")) {
				String[] parts = pair.trim().split(":");
				if (parts.length > 2) {
					throw new IllegalArgumentException("Bad items entry: " + pair);
				}
				int id = Integer.parseInt(parts[0].trim());
				int qty = parts.length == 2 ? Integer.parseInt(parts[1].trim()) : 1;
				lines.add(checked(id, qty));
			}
		} else if (legacy != null && !legacy.isBlank()) {
			lines.add(checked(Integer.parseInt(legacy.trim()), 1));
		}
		if (lines.isEmpty()) {
			throw new IllegalArgumentException("No packages in session metadata");
		}
		return lines;
	}

	public static Totals totals(List<Line> lines, IntFunction<Optional<StoreTable.TokenPackageRow>> packages) {
		int tokens = 0;
		int cents = 0;
		Set<Integer> distinct = new HashSet<>();
		for (Line line : lines) {
			StoreTable.TokenPackageRow pkg = packages.apply(line.packageId())
					.orElseThrow(() -> new IllegalArgumentException("Unknown package " + line.packageId()));
			tokens = Math.addExact(tokens, Math.multiplyExact(pkg.totalTokens(), line.quantity()));
			cents = Math.addExact(cents, Math.multiplyExact(pkg.priceCents(), line.quantity()));
			distinct.add(line.packageId());
		}
		return new Totals(tokens, cents, distinct.size() == 1 ? lines.get(0).packageId() : null);
	}

	private static Line checked(int id, int qty) {
		if (id <= 0 || qty < 1 || qty > MAX_LINE_QUANTITY) {
			throw new IllegalArgumentException("Bad package line " + id + ":" + qty);
		}
		return new Line(id, qty);
	}
}
```

(`NumberFormatException` from `Integer.parseInt` is an `IllegalArgumentException`, so non-numeric entries are rejected too.)

- [ ] **Step 4: Run it to verify it passes**

Run: `JAVA_HOME="C:/Users/omarn/.jdks/openjdk-25.0.1" ./gradlew test --tests "io.elderos.service.store.StripeSessionCartTest"`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add src/main/java/io/elderos/service/store/StripeSessionCart.java src/test/java/io/elderos/service/store/StripeSessionCartTest.java
git commit -m "feat(store): parse and total Stripe session carts

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```

---

## Task 2: Hub — webhook credits each session exactly once

**Files:**
- Modify: `$HUB/src/main/java/io/elderos/database/tables/StoreTable.java` (add `creditStripeSession`)
- Modify: `$HUB/src/main/java/io/elderos/service/store/StripeApiServer.java` (`handleWebhook`, `handleCheckoutCompleted`)
- Create (local verification script, not committed): `C:/Users/omarn/AppData/Local/Temp/claude/s/209764557936/scratchpad/webhook_check.py`

**Interfaces:**
- Consumes: `StripeSessionCart.parse/totals` (Task 1); `StoreService.get().getTokenPackage(int) -> Optional<StoreTable.TokenPackageRow>`; `StoreService.get().updateDonatorRank(long)`; `SqlExecutor.inTransaction(SqlConsumer<Connection>)`.
- Produces: `static boolean StoreTable.creditStripeSession(long accountId, StripeSessionCart.Totals totals, String sessionId, String paymentIntent)` — true if this call credited the session, false if it was already recorded.

- [ ] **Step 1: Add `creditStripeSession` to `StoreTable`**

Add these imports if missing: `io.elderos.service.store.StripeSessionCart`, `java.sql.Connection`, `java.sql.PreparedStatement`, `java.sql.ResultSet`, `java.sql.Types`. Add next to `recordTokenPurchase`:

```java
	/**
	 * Records a paid Stripe Checkout session and credits it, at most once per session
	 * (token_purchases.stripe_session_id is UNIQUE). Coins and money spent are added in the same
	 * transaction as the row, so a re-delivered webhook can never credit twice.
	 *
	 * @return true if this call credited the session; false if it was already recorded
	 */
	public static boolean creditStripeSession(long accountId, StripeSessionCart.Totals totals,
											  String sessionId, String paymentIntent) {
		boolean[] credited = {false};
		SqlExecutor.inTransaction(con -> {
			Long purchaseId = null;
			try (PreparedStatement ps = con.prepareStatement(
					"INSERT INTO \"token_purchases\" (\"account_id\", \"package_id\", \"tokens_credited\", \"amount_cents\", " +
							"\"stripe_session_id\", \"stripe_payment_intent\", \"status\") " +
							"VALUES (?, ?, ?, ?, ?, ?, 'completed') " +
							"ON CONFLICT (\"stripe_session_id\") DO NOTHING RETURNING \"id\"")) {
				ps.setLong(1, accountId);
				if (totals.packageId() == null) {
					ps.setNull(2, Types.INTEGER);
				} else {
					ps.setInt(2, totals.packageId());
				}
				ps.setInt(3, totals.tokens());
				ps.setInt(4, totals.cents());
				ps.setString(5, sessionId);
				ps.setString(6, paymentIntent);
				try (ResultSet rs = ps.executeQuery()) {
					if (rs.next()) {
						purchaseId = rs.getLong(1);
					}
				}
			}
			if (purchaseId == null) {
				return; // already credited
			}
			try (PreparedStatement ps = con.prepareStatement(
					"UPDATE \"accounts\" SET \"eldercoin_balance\" = \"eldercoin_balance\" + ?, \"spent\" = \"spent\" + ? WHERE \"id\" = ?")) {
				ps.setInt(1, totals.tokens());
				ps.setLong(2, totals.cents());
				ps.setLong(3, accountId);
				if (ps.executeUpdate() != 1) {
					throw new IllegalStateException("Account " + accountId + " not found");
				}
			}
			credited[0] = true;
		});
		return credited[0];
	}
```

- [ ] **Step 2: Rewrite `handleCheckoutCompleted` and the webhook's failure handling in `StripeApiServer`**

Replace the whole `handleCheckoutCompleted(Event event)` method with this version, which **throws** on failure:

```java
	/**
	 * Handle checkout.session.completed: credit the session's Eldercoins exactly once.
	 * Throws if the session cannot be credited, so the webhook answers 500 and Stripe retries
	 * (safe: crediting is idempotent per session).
	 */
	private void handleCheckoutCompleted(Event event) {
		var deserializer = event.getDataObjectDeserializer();
		// getObject() is empty when the event's API version differs from the SDK's; fall back.
		Session session;
		try {
			session = (Session) deserializer.getObject().orElseGet(() -> {
				try {
					return deserializer.deserializeUnsafe();
				} catch (Exception e) {
					throw new IllegalStateException("Cannot read checkout session from event " + event.getId(), e);
				}
			});
		} catch (ClassCastException e) {
			throw new IllegalStateException("Event " + event.getId() + " does not contain a checkout session", e);
		}

		if (!"paid".equals(session.getPaymentStatus())) {
			log.warn("[Stripe] Session {} completed but not paid (status {}); not crediting",
					session.getId(), session.getPaymentStatus());
			return;
		}

		Map<String, String> metadata = session.getMetadata();
		String accountIdStr = metadata == null ? null : metadata.get("accountId");
		if (accountIdStr == null) {
			throw new IllegalStateException("Session " + session.getId() + " has no accountId");
		}
		long accountId = Long.parseLong(accountIdStr);

		StripeSessionCart.Totals totals = StripeSessionCart.totals(
				StripeSessionCart.parse(metadata), StoreService.get()::getTokenPackage);

		boolean credited = StoreTable.creditStripeSession(accountId, totals, session.getId(), session.getPaymentIntent());
		if (credited) {
			StoreService.get().updateDonatorRank(accountId);
			log.debug("[Stripe] Session {} credited {} Eldercoins to account {}", session.getId(), totals.tokens(), accountId);
		} else {
			log.debug("[Stripe] Session {} was already credited; ignoring", session.getId());
		}
	}
```

In `handleWebhook`, the event must only be marked processed after it succeeded, and a failure must answer 500. Replace this block:

```java
			// Process the event
			log.info("[Stripe] Webhook received: {} ({})", event.getType(), eventId);
			if ("checkout.session.completed".equals(event.getType())) {
				handleCheckoutCompleted(event);
			}
			// Mark event as processed
			processedEvents.put(eventId, System.currentTimeMillis());
```

with:

```java
			// Process the event; an exception propagates to the catch below (500 -> Stripe retries)
			log.debug("[Stripe] Webhook received: {} ({})", event.getType(), eventId);
			if ("checkout.session.completed".equals(event.getType())) {
				handleCheckoutCompleted(event);
			}
			// Mark event as processed only after it succeeded
			processedEvents.put(eventId, System.currentTimeMillis());
```

(Keep the blank lines/formatting of the surrounding code; the existing outer `catch (Exception e)` already logs and writes `500 webhook_error`.) Make sure `StoreTable` and `StripeSessionCart` resolve (same package for `StripeSessionCart`; `StoreTable` is already imported).

- [ ] **Step 3: Compile and run the whole suite**

Run: `JAVA_HOME="C:/Users/omarn/.jdks/openjdk-25.0.1" ./gradlew test`
Expected: BUILD SUCCESSFUL, all tests pass (101 existing + 9 from Task 1 = 110).

- [ ] **Step 4: Verify on a local Hub with signed webhook events**

Local setup (secrets never printed):
1. `cp "C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/Elderos-Hub/assets/hub_configurations.yaml" assets/hub_configurations.yaml` (git-ignored).
2. In that copy, set the `database:` → `password:` to the value of `password =` in `C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/Elderos-Server/database/postgres.conf` (the main Hub yaml's DB password is stale), and set `stripe:` → `webhook_secret: "whsec_local_e2e"`; if `stripe.secret_key` is blank set it to `"sk_test_local_dummy"` (route registration only needs it non-blank; the webhook never calls Stripe). Use a small Python script that edits the YAML lines in place, reading the DB password into an env var — never echo it.
3. `JAVA_HOME="C:/Users/omarn/.jdks/openjdk-25.0.1" ./gradlew shadowJar` then start `"C:/Users/omarn/.jdks/openjdk-25.0.1/bin/java" -jar build/libs/hub.jar --autostart=DATABASE_API,API_SERVICES` in the background and wait until `curl http://localhost:8084/worlds` returns 200.

Write `webhook_check.py` in the scratchpad:

```python
"""Signed checkout.session.completed events against the LOCAL Hub. Never point at production."""
import hashlib, hmac, json, os, secrets, subprocess, time, urllib.error, urllib.request

API = "http://localhost:8084"
SECRET = "whsec_local_e2e"
PSQL = "C:/Program Files/PostgreSQL/18/bin/psql.exe"
ENV = dict(os.environ, PGPASSWORD=os.environ["DBPW"])

def sql(q):
    return subprocess.run([PSQL, "-h", "127.0.0.1", "-U", "elderos_user", "-d", "elderos_main", "-tAc", q],
                          env=ENV, capture_output=True, text=True, check=True).stdout.strip()

def send(event):
    payload = json.dumps(event)
    t = str(int(time.time()))
    sig = hmac.new(SECRET.encode(), f"{t}.{payload}".encode(), hashlib.sha256).hexdigest()
    req = urllib.request.Request(API + "/api/stripe/webhook", data=payload.encode(), method="POST",
                                 headers={"Content-Type": "application/json", "Stripe-Signature": f"t={t},v1={sig}"})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code

def event(session_id, account, items, paid=True):
    return {"id": "evt_local_" + secrets.token_hex(6), "object": "event", "api_version": "2024-06-20",
            "created": int(time.time()), "type": "checkout.session.completed",
            "data": {"object": {"id": session_id, "object": "checkout.session",
                                "payment_status": "paid" if paid else "unpaid", "payment_intent": "pi_local",
                                "metadata": {"accountId": str(account), "items": items}}}}

acc = int(sql("select min(id) from accounts"))
pk = [int(x) for x in sql("select id from token_packages order by id limit 2").split()]
coins = {int(r.split("|")[0]): int(r.split("|")[1]) for r in sql("select id, tokens + coalesce(bonus_tokens,0) from token_packages").split()}
bal = lambda: int(sql(f"select eldercoin_balance from accounts where id = {acc}"))
ok = True
def check(label, cond, detail):
    global ok
    ok &= bool(cond)
    print(("PASS " if cond else "FAIL ") + label + " - " + detail)

b0 = bal()
s1 = "cs_test_local_" + secrets.token_hex(6)
items = f"{pk[0]}:2,{pk[1]}:1"
expect = coins[pk[0]] * 2 + coins[pk[1]]
check("multi-package session credited in full", send(event(s1, acc, items)) == 200 and bal() == b0 + expect,
      f"balance {b0} -> {bal()} (expected +{expect})")
rows = sql(f"select count(*), max(tokens_credited), max(coalesce(package_id, -1)) from token_purchases where stripe_session_id = '{s1}'")
check("one row, total coins, no package id", rows == f"1|{expect}|-1", rows)
b1 = bal()
check("same session, new event id: not credited again", send(event(s1, acc, items)) == 200 and bal() == b1, f"balance {bal()}")
s2 = "cs_test_local_" + secrets.token_hex(6)
check("unpaid session not credited", send(event(s2, acc, f"{pk[0]}:1", paid=False)) == 200 and bal() == b1, f"balance {bal()}")
check("unknown package answers 500 so Stripe retries", send(event("cs_test_local_" + secrets.token_hex(6), acc, "999999:1")) == 500, "")
sql(f"update accounts set eldercoin_balance = {b0} where id = {acc}")
raise SystemExit(0 if ok else 1)
```

Run it with the DB password in `DBPW` (read from `postgres.conf` inline, not echoed):
`DBPW=$(grep -E '^\s*password\s*=' "C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/Elderos-Server/database/postgres.conf" | head -1 | sed -E 's/^\s*password\s*=\s*//; s/^"//; s/"\s*$//') py -I "C:/Users/omarn/AppData/Local/Temp/claude/s/209764557936/scratchpad/webhook_check.py"`
Expected: 5 `PASS` lines, exit 0. (The script restores the test account's balance at the end; the `token_purchases` rows stay — they are local test data.)

Then stop the local Hub (by its task/PID), `rm -f assets/hub_configurations.yaml assets/ai-knowledge/query-log.tsv`, and confirm `git status --short` shows only the two modified Java files.

- [ ] **Step 5: Commit**

```bash
git add src/main/java/io/elderos/database/tables/StoreTable.java src/main/java/io/elderos/service/store/StripeApiServer.java
git commit -m "fix(stripe): credit each checkout session exactly once

The webhook wrote one token_purchases row per package although
stripe_session_id is UNIQUE, so the second package of a cart failed after
its coins were added and later packages were never credited; errors were
swallowed with a 200, and a re-sent event after a restart credited again.
Now one row per session (ON CONFLICT DO NOTHING) and the coins/spent are
added in the same transaction, only for paid sessions; failures answer
500 so Stripe retries. Reads the session even when the event's API
version differs from the SDK's.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```

---

## Task 3: Hub — `checkout-status` endpoint and `salesCount`

**Files:**
- Create: `$HUB/src/main/java/io/elderos/service/store/StoreJson.java`
- Test: `$HUB/src/test/java/io/elderos/service/store/StoreJsonTest.java`
- Modify: `$HUB/src/main/java/io/elderos/database/tables/StoreTable.java`
- Modify: `$HUB/src/main/java/io/elderos/service/store/StripeApiServer.java`
- Modify: `$HUB/src/main/java/io/elderos/service/store/StoreApiServer.java` (`handleConfig`)

**Interfaces:**
- Produces:
  - `static JsonObject StoreJson.checkoutStatus(Integer tokensCredited, int balance)` → `{success:true, credited:bool, tokensCredited:int, balance:int}` (`credited:false, tokensCredited:0` when `tokensCredited == null`).
  - `static void StoreJson.addSalesCounts(JsonArray products, Map<String,Integer> counts)` — sets `salesCount` (default 0) on every product object with an `id`.
  - `static boolean StoreJson.isValidSessionId(String id)` — non-null, 1–100 chars, `[A-Za-z0-9_]` only.
  - `static Integer StoreTable.findCreditedTokensForSession(String sessionId, long accountId)` — `tokens_credited` or `null`.
  - `static Map<String,Integer> StoreTable.getSalesCountsBySlug()`.
  - Route `GET /api/stripe/checkout-status?session_id=…` (Bearer auth).

- [ ] **Step 1: Write the failing test**

```java
package io.elderos.service.store;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class StoreJsonTest {

	@Test
	void creditedStatus() {
		JsonObject o = StoreJson.checkoutStatus(5500, 12000);
		assertTrue(o.get("success").getAsBoolean());
		assertTrue(o.get("credited").getAsBoolean());
		assertEquals(5500, o.get("tokensCredited").getAsInt());
		assertEquals(12000, o.get("balance").getAsInt());
	}

	@Test
	void notYetCreditedStatus() {
		JsonObject o = StoreJson.checkoutStatus(null, 300);
		assertFalse(o.get("credited").getAsBoolean());
		assertEquals(0, o.get("tokensCredited").getAsInt());
		assertEquals(300, o.get("balance").getAsInt());
	}

	@Test
	void salesCountsAreAddedWithZeroDefault() {
		JsonArray products = JsonParser.parseString(
				"[{\"id\":\"fire-cape\"},{\"id\":\"full-void\"},{\"name\":\"no id\"}]").getAsJsonArray();
		StoreJson.addSalesCounts(products, Map.of("fire-cape", 4));
		assertEquals(4, products.get(0).getAsJsonObject().get("salesCount").getAsInt());
		assertEquals(0, products.get(1).getAsJsonObject().get("salesCount").getAsInt());
		assertFalse(products.get(2).getAsJsonObject().has("salesCount"));
	}

	@Test
	void sessionIdValidation() {
		assertTrue(StoreJson.isValidSessionId("cs_test_a1B2c3"));
		assertFalse(StoreJson.isValidSessionId(null));
		assertFalse(StoreJson.isValidSessionId(""));
		assertFalse(StoreJson.isValidSessionId("cs_test'; drop table"));
		assertFalse(StoreJson.isValidSessionId("c".repeat(101)));
	}
}
```

- [ ] **Step 2: Run it to verify it fails**

Run: `JAVA_HOME="C:/Users/omarn/.jdks/openjdk-25.0.1" ./gradlew test --tests "io.elderos.service.store.StoreJsonTest"`
Expected: compilation FAILS (`cannot find symbol StoreJson`).

- [ ] **Step 3: Write `StoreJson`**

```java
package io.elderos.service.store;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.util.Map;
import java.util.regex.Pattern;

/** Pure JSON helpers for the store and Stripe endpoints. */
public final class StoreJson {

	private static final Pattern SESSION_ID = Pattern.compile("[A-Za-z0-9_]{1,100}");

	private StoreJson() {}

	public static JsonObject checkoutStatus(Integer tokensCredited, int balance) {
		JsonObject o = new JsonObject();
		o.addProperty("success", true);
		o.addProperty("credited", tokensCredited != null);
		o.addProperty("tokensCredited", tokensCredited == null ? 0 : tokensCredited);
		o.addProperty("balance", balance);
		return o;
	}

	public static void addSalesCounts(JsonArray products, Map<String, Integer> counts) {
		for (JsonElement el : products) {
			if (!el.isJsonObject()) continue;
			JsonObject p = el.getAsJsonObject();
			if (!p.has("id") || p.get("id").isJsonNull()) continue;
			p.addProperty("salesCount", counts.getOrDefault(p.get("id").getAsString(), 0));
		}
	}

	public static boolean isValidSessionId(String id) {
		return id != null && SESSION_ID.matcher(id).matches();
	}
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `JAVA_HOME="C:/Users/omarn/.jdks/openjdk-25.0.1" ./gradlew test --tests "io.elderos.service.store.StoreJsonTest"`
Expected: PASS (4 tests).

- [ ] **Step 5: Add the two `StoreTable` queries**

```java
	/** tokens_credited for a session that belongs to this account, or null. */
	public static Integer findCreditedTokensForSession(String sessionId, long accountId) {
		return SqlExecutor.queryOne(
				"SELECT \"tokens_credited\" FROM \"token_purchases\" WHERE \"stripe_session_id\" = ? AND \"account_id\" = ?",
				rs -> rs.getInt("tokens_credited"),
				sessionId, accountId
		);
	}

	/** Number of item purchases per product slug (one row per unit bought). */
	public static Map<String, Integer> getSalesCountsBySlug() {
		Map<String, Integer> out = new HashMap<>();
		SqlExecutor.queryMany(
				"SELECT \"product_slug\", COUNT(*) AS \"n\" FROM \"item_purchases\" " +
						"WHERE \"product_slug\" IS NOT NULL GROUP BY \"product_slug\"",
				rs -> out.put(rs.getString("product_slug"), rs.getInt("n"))
		);
		return out;
	}
```

(Add `java.util.HashMap`/`java.util.Map` imports if missing. Check `SqlExecutor.queryOne` returns `null` when there is no row — read `SqlExecutor.java:29-42`; if it throws instead, wrap with `queryMany(...).stream().findFirst().orElse(null)`.)

- [ ] **Step 6: Add the route in `StripeApiServer`**

Register it in **both** `registerRoutes(HttpServer)` and `start(...)`, next to the webhook:

```java
		server.createContext("/api/stripe/checkout-status", handler::handleCheckoutStatus);   // in registerRoutes
		server.createContext("/api/stripe/checkout-status", this::handleCheckoutStatus);      // in start
```

Handler (place after `handleCreateCheckout`):

```java
	/**
	 * GET /api/stripe/checkout-status?session_id=cs_...
	 * Header: Authorization: Bearer <token>
	 * Whether this account's Checkout session has been credited yet (the web success page polls it).
	 */
	private void handleCheckoutStatus(HttpExchange ex) throws IOException {
		setCorsHeaders(ex);
		if (handlePreflight(ex)) return;
		try {
			if (!"GET".equalsIgnoreCase(ex.getRequestMethod())) {
				writeError(ex, 405, "method_not_allowed", "Only GET allowed");
				return;
			}
			long accountId = authenticate(ex);
			if (accountId < 0) return;

			String sessionId = null;
			String query = ex.getRequestURI().getRawQuery();
			if (query != null) {
				for (String part : query.split("&")) {
					if (part.startsWith("session_id=")) {
						sessionId = java.net.URLDecoder.decode(part.substring("session_id=".length()), StandardCharsets.UTF_8);
					}
				}
			}
			if (!StoreJson.isValidSessionId(sessionId)) {
				writeError(ex, 400, "invalid_session_id", "A valid session_id is required");
				return;
			}
			Integer tokens = StoreTable.findCreditedTokensForSession(sessionId, accountId);
			int balance = StoreService.get().getBalance(accountId);
			writeJson(ex, 200, StoreJson.checkoutStatus(tokens, balance).toString());
		} catch (Exception e) {
			log.error("[Stripe] checkout-status failed", e);
			writeError(ex, 500, "internal_error", "Could not check the payment");
		}
	}
```

Make sure `setCorsHeaders` allows `GET` (it sets `Access-Control-Allow-Methods`; if it only lists `POST, OPTIONS`, change it to `GET, POST, OPTIONS`).

- [ ] **Step 7: Add `salesCount` in `StoreApiServer.handleConfig`**

Right after `JsonObject config = loadStoreConfigFromFile();` and its null check, add:

```java
			// Sales per product for "Top sellers" and "Best sellers" sorting
			if (config.has("products") && config.get("products").isJsonArray()) {
				try {
					StoreJson.addSalesCounts(config.getAsJsonArray("products"), StoreTable.getSalesCountsBySlug());
				} catch (Exception e) {
					log.warn("[Store] Could not load sales counts: {}", e.getMessage());
					StoreJson.addSalesCounts(config.getAsJsonArray("products"), java.util.Map.of());
				}
			}
```

- [ ] **Step 8: Full suite**

Run: `JAVA_HOME="C:/Users/omarn/.jdks/openjdk-25.0.1" ./gradlew test`
Expected: all pass (114).

- [ ] **Step 9: Verify on a local Hub**

Start a local Hub exactly as in Task 2 Step 4 (config copy with local DB password, `webhook_secret: "whsec_local_e2e"`, non-blank `secret_key`). Then, with a throwaway account (register through `POST /api/auth/register`, which returns `201` with `token`; read its id with psql):
1. `curl -s http://localhost:8084/api/store/config` → every product has a numeric `salesCount`.
2. Send one signed `checkout.session.completed` for that account (reuse `webhook_check.py`'s `send`/`event` helpers in a short script) with a fresh `cs_test_local_…` id.
3. `GET /api/stripe/checkout-status?session_id=<that id>` with the account's Bearer token → `credited:true`, `tokensCredited` equal to the package coins, `balance` equal to the DB balance.
4. Same request with a different account's token → `credited:false`.
5. `session_id=bad'id` → `400 invalid_session_id`; no token → `401`.
Stop the Hub, delete `assets/hub_configurations.yaml` and `assets/ai-knowledge/query-log.tsv`.

- [ ] **Step 10: Commit**

```bash
git add src/main/java/io/elderos/service/store/StoreJson.java src/test/java/io/elderos/service/store/StoreJsonTest.java src/main/java/io/elderos/database/tables/StoreTable.java src/main/java/io/elderos/service/store/StripeApiServer.java src/main/java/io/elderos/service/store/StoreApiServer.java
git commit -m "feat(store): checkout-status endpoint and product sales counts

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```

---

## Task 4: Website — Store site shell, API client, deploy wiring, preview server

**Files (all under `$WEB`):**
- Create: `Store/.htaccess`, `Store/index.html`, `Store/checkout-success.html`, `Store/checkout-cancel.html`, `Store/css/store.css` (base layout only in this task), `Store/js/config.js`, `Store/js/store-api.js`
- Create: `Store/assets/` (copied files, below)
- Create: `tools/store-e2e/serve.py`
- Modify: `.cpanel.yml`, `CLAUDE.md`

**Interfaces:**
- Produces (global `StoreApi`):
  - `StoreApi.ApiError` (`status`, `code`, `message`)
  - `StoreApi.config()` → `{config:{products, banners, limited_event, tokenPackages, …}}`
  - `StoreApi.balance()` → `{eldercoins_balance}`
  - `StoreApi.limitedEvent()` → `{event}`; `StoreApi.limitedStats()` → `{stats}`
  - `StoreApi.purchaseBatch(items)` → `{newBalance, message}`
  - `StoreApi.createCheckout(items)` → `{checkoutUrl}`
  - `StoreApi.checkoutStatus(sessionId)` → `{credited, tokensCredited, balance}`
  - `StoreApi.openLogin()`, `StoreApi.takeSessionExpiredFlag()`
  - Any `401` with `invalid_token`/`missing_token` on an authed call: sets the expired flag, calls `Auth.logout()` (which reloads), throws `ApiError(401, 'session_expired', …)`.
- Produces (DOM ids used by later tasks — exact, listed in `index.html` below).

- [ ] **Step 1: Copy assets**

```bash
cd "$WEB"
L="C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/Elderos-Launcher/src/main/resources/images/eldercoins"
mkdir -p Store/assets/eldercoins
cp Account/assets/logo.png Account/assets/discord-icon.png Store/assets/
cp Account/assets/favicon.ico Store/assets/ 2>/dev/null || cp Home/assets/favicon.ico Store/assets/
for i in 1 2 3 5 6; do cp "$L/package_$i.png" Store/assets/eldercoins/; done
cp "$L/packag_4.png" Store/assets/eldercoins/package_4.png   # misspelled in the launcher
cp "$L/coins.png" Store/assets/eldercoins/coins.png
cp "$L/coins.png" Store/assets/coin.png
ls -R Store/assets
```

Expected: `logo.png`, `discord-icon.png`, `favicon.ico`, `coin.png`, and `eldercoins/` with `package_1.png`…`package_6.png`, `coins.png`. Open two of the copied images with the Read tool to confirm they are the launcher's coin art.

- [ ] **Step 2: `Store/.htaccess`**

```apache
# Elderos Store site (store.elderos.io)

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
    Header always set Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://api.elderos.io; connect-src 'self' https://api.elderos.io; frame-ancestors 'none';"

    <FilesMatch "\.(css|js|png|ico)$">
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
    # Stripe return pages
    RewriteRule ^checkout/success/?$ checkout-success.html [L]
    RewriteRule ^checkout/cancel/?$ checkout-cancel.html [L]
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

- [ ] **Step 3: `Store/js/config.js` and `Store/js/store-api.js`**

`config.js`:

```js
/*
 * Store site settings. API base comes from /shared/auth.js (Auth.API_BASE):
 * https://api.elderos.io in production, http://localhost:8084 on localhost.
 */
window.STORE_CONFIG = {
    STATS_POLL_MS: 30000,
    CAROUSEL_MS: 6000,
    CHECKOUT_POLL_MS: 2000,
    CHECKOUT_POLL_TRIES: 30,
};
```

`store-api.js`:

```js
/*
 * Elderos store — Hub API client. Needs /shared/auth.js (Auth).
 * Every string from the API is shown with textContent by the callers; nothing is parsed as HTML.
 */
const StoreApi = (() => {
    'use strict';

    const NETWORK_MESSAGE = "Couldn't reach Elderos. Please try again.";
    const GENERIC_MESSAGE = 'Something went wrong. Please try again.';
    const EXPIRED_KEY = 'elderos_store_session_expired';

    class ApiError extends Error {
        constructor(status, code, message) {
            super(message);
            this.status = status;
            this.code = code;
        }
    }

    async function call(path, options) {
        const opts = options || {};
        const method = opts.method || 'GET';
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
            sessionStorage.setItem(EXPIRED_KEY, '1');
        } catch (e) {
            // storage disabled: the page still reloads logged out
        }
        Auth.logout(); // clears the shared cookie, then reloads this page
    }

    function takeSessionExpiredFlag() {
        try {
            const set = sessionStorage.getItem(EXPIRED_KEY) === '1';
            sessionStorage.removeItem(EXPIRED_KEY);
            return set;
        } catch (e) {
            return false;
        }
    }

    function openLogin() {
        const link = document.getElementById('nav-login-link');
        if (link) link.click();
    }

    return {
        ApiError,
        takeSessionExpiredFlag,
        openLogin,
        config: () => call('/api/store/config'),
        balance: () => call('/api/store/balance', { auth: true }),
        limitedEvent: () => call('/api/store/limited-event', { auth: Auth.isLoggedIn() }),
        limitedStats: () => call('/api/store/limited-event/stats', { auth: Auth.isLoggedIn() }),
        purchaseBatch: (items) => call('/api/store/purchase-batch', { method: 'POST', body: { items }, auth: true }),
        createCheckout: (items) => call('/api/stripe/create-checkout', {
            method: 'POST', body: { items, returnTo: 'web' }, auth: true,
        }),
        checkoutStatus: (sessionId) => call('/api/stripe/checkout-status?session_id=' + encodeURIComponent(sessionId), { auth: true }),
    };
})();
```

- [ ] **Step 4: `Store/index.html` (complete markup; later tasks only add behaviour and CSS)**

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Elderos — Store</title>
    <meta name="description" content="Buy Elderos items and Eldercoins.">
    <link rel="icon" type="image/png" href="/assets/logo.png">
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=Outfit:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/shared/shared.css?v=1">
    <link rel="stylesheet" href="/shared/navbar.css?v=8">
    <link rel="stylesheet" href="/shared/footer.css?v=1">
    <link rel="stylesheet" href="/css/store.css?v=1">
    <script src="/shared/lockdown-check.js?v=3"></script>
</head>
<body>
    <div class="ambient-bg"></div>
    <div id="navbar"></div>

    <main class="store-main">
        <div class="banner" id="session-banner" data-state="neutral" hidden>
            <strong>Your session expired</strong>
            <span>Please log in again.</span>
        </div>
        <div class="banner" id="cart-note" data-state="neutral" hidden></div>

        <header class="store-header">
            <h1 class="store-title">Elderos <span>Store</span></h1>
            <div class="store-actions">
                <button type="button" class="balance-pill" id="balance-pill" hidden>
                    <img src="/assets/coin.png" alt="" class="coin-icon">
                    <span class="balance-amount" id="balance-amount">0</span>
                    <small class="balance-label" id="balance-label">Eldercoins</small>
                </button>
                <button type="button" class="cart-btn cart-btn-items" id="items-cart-btn" aria-expanded="false" aria-controls="items-cart">
                    Items <span class="cart-count" id="items-cart-count" hidden></span>
                </button>
                <button type="button" class="cart-btn cart-btn-coins" id="coins-cart-btn" aria-expanded="false" aria-controls="coins-cart" hidden>
                    Coins <span class="cart-count" id="coins-cart-count" hidden></span>
                </button>
            </div>
        </header>

        <nav class="store-tabs" id="store-tabs" role="tablist" aria-label="Store sections"></nav>

        <div class="store-state" id="store-loading">Loading the store…</div>
        <div class="store-state" id="store-error" hidden>
            <p id="store-error-text"></p>
            <button type="button" class="btn" id="store-retry">Retry</button>
        </div>

        <section class="store-view" id="view-featured" hidden>
            <div class="carousel" id="carousel" hidden>
                <div class="carousel-track" id="carousel-track"></div>
                <div class="carousel-dots" id="carousel-dots"></div>
            </div>
            <div class="featured-layout">
                <div>
                    <h2 class="section-title">New &amp; featured</h2>
                    <div class="product-grid" id="featured-row"></div>
                </div>
                <aside class="featured-side">
                    <h2 class="section-title">Featured</h2>
                    <div class="mini-list" id="side-featured"></div>
                    <h2 class="section-title">Top sellers</h2>
                    <ol class="top-sellers" id="top-sellers"></ol>
                    <p class="muted" id="top-sellers-empty" hidden>No sales yet.</p>
                </aside>
            </div>
        </section>

        <section class="store-view" id="view-limited" hidden>
            <div class="urgency" id="limited-urgency" hidden></div>
            <div class="event-card">
                <img class="event-icon" id="event-icon" alt="" hidden>
                <div class="event-text">
                    <h2 id="event-name"></h2>
                    <p id="event-description"></p>
                </div>
                <div class="countdown" id="event-countdown" aria-live="off"></div>
            </div>
            <div class="event-stats" id="event-stats"></div>
            <div class="product-grid" id="limited-grid"></div>
            <div id="event-purchases-wrap" hidden>
                <h2 class="section-title">Your event purchases</h2>
                <ul class="event-purchases" id="event-purchases"></ul>
            </div>
        </section>

        <section class="store-view" id="view-category" hidden>
            <div class="filter-bar">
                <input type="search" id="filter-search" placeholder="Search items" aria-label="Search items">
                <select id="filter-world" aria-label="World">
                    <option value="all">All worlds</option>
                    <option value="economy">Economy</option>
                    <option value="pvp">PvP</option>
                    <option value="league">League</option>
                </select>
                <select id="filter-sort" aria-label="Sort">
                    <option value="default">Default</option>
                    <option value="price-asc">Price: low to high</option>
                    <option value="price-desc">Price: high to low</option>
                    <option value="best">Best sellers</option>
                </select>
                <span class="filter-count" id="filter-count"></span>
            </div>
            <div class="product-grid" id="category-grid"></div>
            <p class="muted" id="category-empty" hidden>No items match.</p>
        </section>

        <section class="store-view" id="view-eldercoins" hidden>
            <div class="coins-hero">
                <h2>Power up your experience</h2>
                <ul class="coins-points">
                    <li><strong>Account-bound</strong><span>Eldercoins go straight to your Elderos account.</span></li>
                    <li><strong>Instant delivery</strong><span>Your coins arrive as soon as the payment clears.</span></li>
                    <li><strong>Secure payment</strong><span>Card payments are handled by Stripe.</span></li>
                </ul>
            </div>
            <div class="package-grid" id="package-grid"></div>
            <p class="muted" id="packages-empty" hidden>Eldercoin packages aren't available right now.</p>
        </section>
    </main>

    <aside class="cart-panel" id="items-cart" hidden aria-label="Items cart">
        <div class="cart-panel-head"><h2>Items cart</h2><button type="button" class="icon-btn" data-close-cart aria-label="Close">×</button></div>
        <ul class="cart-lines" id="items-cart-lines"></ul>
        <p class="muted" id="items-cart-empty">Your cart is empty.</p>
        <div class="cart-summary" id="items-cart-summary">
            <div><span>Total</span><strong id="items-cart-total"></strong></div>
            <div id="items-cart-after-row"><span>Balance after</span><strong id="items-cart-after"></strong></div>
        </div>
        <p class="cart-short" id="items-cart-short" hidden><span id="items-cart-short-text"></span> <button type="button" class="text-link" id="items-cart-getcoins">Get coins</button></p>
        <button type="button" class="btn btn-block" id="items-checkout-btn">Checkout</button>
    </aside>

    <aside class="cart-panel cart-panel-coins" id="coins-cart" hidden aria-label="Coins cart">
        <div class="cart-panel-head"><h2>Coins cart</h2><button type="button" class="icon-btn" data-close-cart aria-label="Close">×</button></div>
        <ul class="cart-lines" id="coins-cart-lines"></ul>
        <p class="muted" id="coins-cart-empty">Your cart is empty.</p>
        <div class="cart-summary" id="coins-cart-summary">
            <div><span>Total</span><strong id="coins-cart-total"></strong></div>
            <div><span>You get</span><strong id="coins-cart-coins"></strong></div>
        </div>
        <p class="form-error" id="coins-cart-error" hidden></p>
        <button type="button" class="btn btn-block btn-coins" id="coins-pay-btn">Pay with card</button>
    </aside>

    <div class="modal" id="product-modal" hidden role="dialog" aria-modal="true" aria-labelledby="pm-name">
        <div class="modal-card product-modal-card">
            <button type="button" class="icon-btn modal-close" id="pm-close" aria-label="Close">×</button>
            <div class="pm-media"><img id="pm-image" alt=""><span class="discount-badge" id="pm-discount" hidden></span></div>
            <h2 id="pm-name"></h2>
            <p class="pm-description" id="pm-description"></p>
            <div class="pm-pills"><span class="pill" id="pm-category"></span><span class="pill" id="pm-world"></span></div>
            <div class="pm-price" id="pm-price"></div>
            <div class="qty">
                <button type="button" class="qty-btn" id="pm-qty-minus" aria-label="Fewer">−</button>
                <span class="qty-value" id="pm-qty">1</span>
                <button type="button" class="qty-btn" id="pm-qty-plus" aria-label="More">+</button>
            </div>
            <p class="pm-limit" id="pm-limit-note" hidden></p>
            <div class="pm-total">Total: <strong id="pm-total"></strong></div>
            <p class="cart-short" id="pm-short" hidden><span id="pm-short-text"></span> <button type="button" class="text-link" id="pm-getcoins">Get coins</button></p>
            <div class="btn-row">
                <button type="button" class="btn" id="pm-add">Add to cart</button>
                <button type="button" class="btn btn-secondary" id="pm-buy">Buy now</button>
            </div>
        </div>
    </div>

    <div class="modal" id="checkout-modal" hidden role="dialog" aria-modal="true" aria-labelledby="checkout-title">
        <div class="modal-card">
            <button type="button" class="icon-btn modal-close" id="checkout-close" aria-label="Close">×</button>
            <div id="checkout-form">
                <h2 id="checkout-title">Checkout</h2>
                <ul class="cart-lines" id="checkout-lines"></ul>
                <div class="cart-summary">
                    <div><span>Total</span><strong id="checkout-total"></strong></div>
                    <div><span>Your balance</span><strong id="checkout-balance"></strong></div>
                    <div><span>Balance after</span><strong id="checkout-after"></strong></div>
                </div>
                <p class="form-error" id="checkout-error" hidden></p>
                <div class="btn-row">
                    <button type="button" class="btn" id="checkout-confirm">Confirm purchase</button>
                    <button type="button" class="btn btn-secondary" id="checkout-cancel">Cancel</button>
                </div>
            </div>
            <div id="checkout-done" hidden>
                <h2>Purchase complete!</h2>
                <p>Your items have been delivered to your account.</p>
                <button type="button" class="btn" id="checkout-done-close">Keep shopping</button>
            </div>
        </div>
    </div>

    <div id="footer"></div>

    <script src="/shared/auth.js?v=2"></script>
    <script src="/shared/navbar.js?v=19"></script>
    <script src="/shared/footer.js?v=6"></script>
    <script src="/js/config.js?v=1"></script>
    <script src="/js/store-api.js?v=1"></script>
</body>
</html>
```

(The remaining `<script>` tags are added by the tasks that create those files, in this order: `store-model.js`, `carts.js`, `products.js`, `featured.js`, `limited.js`, `eldercoins.js`, `cart-panels.js`, `checkout.js`, `store.js` — `store.js` always last.)

- [ ] **Step 5: `Store/checkout-success.html` and `Store/checkout-cancel.html`**

`checkout-success.html`:

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Elderos — Payment received</title>
    <meta name="robots" content="noindex">
    <link rel="icon" type="image/png" href="/assets/logo.png">
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=Outfit:wght@300;400;500;600;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/shared/shared.css?v=1">
    <link rel="stylesheet" href="/shared/navbar.css?v=8">
    <link rel="stylesheet" href="/shared/footer.css?v=1">
    <link rel="stylesheet" href="/css/store.css?v=1">
    <script src="/shared/lockdown-check.js?v=3"></script>
</head>
<body>
    <div class="ambient-bg"></div>
    <div id="navbar"></div>
    <main class="store-main result-main">
        <section class="result-card" id="result-card">
            <h1 id="result-title">Payment received</h1>
            <p id="result-text">Adding your Eldercoins…</p>
            <p class="muted" id="result-reference" hidden></p>
            <div class="btn-row" id="result-actions" hidden>
                <a class="btn" href="/#featured" id="result-store">Back to store</a>
                <a class="btn btn-secondary" href="/#featured" id="result-spend">Spend your coins</a>
            </div>
            <button type="button" class="btn" id="result-login" hidden>Log in</button>
        </section>
    </main>
    <div id="footer"></div>
    <script src="/shared/auth.js?v=2"></script>
    <script src="/shared/navbar.js?v=19"></script>
    <script src="/shared/footer.js?v=6"></script>
    <script src="/js/config.js?v=1"></script>
    <script src="/js/store-api.js?v=1"></script>
</body>
</html>
```

`checkout-cancel.html`:

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Elderos — Payment cancelled</title>
    <meta name="robots" content="noindex">
    <link rel="icon" type="image/png" href="/assets/logo.png">
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=Outfit:wght@300;400;500;600;700&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/shared/shared.css?v=1">
    <link rel="stylesheet" href="/shared/navbar.css?v=8">
    <link rel="stylesheet" href="/shared/footer.css?v=1">
    <link rel="stylesheet" href="/css/store.css?v=1">
    <script src="/shared/lockdown-check.js?v=3"></script>
</head>
<body>
    <div class="ambient-bg"></div>
    <div id="navbar"></div>
    <main class="store-main result-main">
        <section class="result-card">
            <h1>Payment cancelled</h1>
            <p id="cancel-text">You weren't charged, and your cart is saved.</p>
            <div class="btn-row">
                <a class="btn" href="/#eldercoins" id="cancel-back">Back to Eldercoins</a>
            </div>
        </section>
    </main>
    <div id="footer"></div>
    <script src="/shared/auth.js?v=2"></script>
    <script src="/shared/navbar.js?v=19"></script>
    <script src="/shared/footer.js?v=6"></script>
</body>
</html>
```

- [ ] **Step 6: Base `Store/css/store.css`**

The full stylesheet is built up across tasks; this task writes the frame (later tasks append sections under clearly marked comments — never rewrite earlier sections).

```css
/* Elderos Store — page styles. Colours come from /shared/shared.css variables. */

[hidden] { display: none !important; }

body {
    font-family: 'Outfit', sans-serif;
    display: flex;
    flex-direction: column;
    min-height: 100vh;
}

#footer { position: relative; z-index: 1; }

/* === Ambient background (same as Account/Vote) === */
.ambient-bg { position: fixed; inset: 0; z-index: 0; pointer-events: none; }
.ambient-bg::before {
    content: ''; position: absolute; top: -30%; left: -10%; width: 70%; height: 70%;
    background: radial-gradient(ellipse, rgba(249, 115, 22, 0.04) 0%, transparent 70%);
    animation: drift 30s ease-in-out infinite;
}
.ambient-bg::after {
    content: ''; position: absolute; bottom: -20%; right: -10%; width: 50%; height: 50%;
    background: radial-gradient(ellipse, rgba(59, 130, 246, 0.025) 0%, transparent 70%);
    animation: drift 25s ease-in-out infinite reverse;
}
@keyframes drift { 0%, 100% { transform: translate(0, 0) scale(1); } 50% { transform: translate(3%, 5%) scale(1.05); } }

/* === Layout === */
.store-main {
    position: relative; z-index: 1; flex: 1 0 auto;
    width: 100%; max-width: 1200px; margin: 0 auto; padding: 110px 20px 80px;
}
.store-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 18px; }
.store-title { font-family: 'Cinzel', serif; font-size: 2rem; font-weight: 700; color: var(--text); margin: 0; }
.store-title span { color: var(--gold); }
.store-actions { display: flex; align-items: center; gap: 10px; }
.store-state { text-align: center; color: var(--text-dim); padding: 60px 0; }
.store-state .btn { margin-top: 14px; }
.section-title { font-family: 'Cinzel', serif; font-size: 1rem; font-weight: 700; letter-spacing: 0.06em; color: var(--text); margin: 0 0 14px; }
.muted { color: var(--text-dim); font-size: 0.9rem; }

/* === Buttons (same as Account) === */
.btn {
    background: var(--accent); border: none; border-radius: var(--radius-sm); color: #fff; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    font-family: inherit; font-size: 0.95rem; font-weight: 600; line-height: 1.2; padding: 11px 20px;
    text-decoration: none; transition: background 0.2s ease, border-color 0.2s ease, opacity 0.2s ease;
}
.btn:hover { background: #ea680c; }
.btn:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-secondary { background: transparent; border: 1px solid var(--border-hover); color: var(--text); }
.btn-secondary:hover { background: rgba(255, 255, 255, 0.04); border-color: rgba(255, 255, 255, 0.2); }
.btn-coins { background: #8b5cf6; }
.btn-coins:hover { background: #7c3aed; }
.btn-block { width: 100%; }
.btn-row { display: flex; flex-wrap: wrap; gap: 10px; }
.icon-btn { background: rgba(255, 255, 255, 0.04); border: none; border-radius: 8px; color: var(--text-dim); cursor: pointer; font-size: 1.2rem; line-height: 1; width: 32px; height: 32px; }
.icon-btn:hover { background: rgba(255, 255, 255, 0.08); color: var(--text); }
.text-link { background: none; border: none; color: var(--accent); cursor: pointer; font: inherit; padding: 0; }
.text-link:hover { color: var(--gold); }

/* === Banners and errors (same as Account) === */
.banner { border: 1px solid var(--border-hover); border-radius: var(--radius-md); margin-bottom: 16px; padding: 12px 16px; }
.banner strong { display: block; margin-bottom: 2px; }
.banner[data-state="neutral"] { background: var(--bg-elevated); }
.form-error { background: rgba(239, 68, 68, 0.1); border-radius: var(--radius-sm); color: var(--red); font-size: 0.9rem; padding: 10px 12px; margin: 10px 0; }

/* === Checkout result pages === */
.result-main { display: flex; align-items: center; justify-content: center; }
.result-card {
    background: var(--bg-card); border: 1px solid var(--border-hover); border-radius: 16px;
    max-width: 480px; width: 100%; padding: 36px 28px; text-align: center;
}
.result-card h1 { font-family: 'Cinzel', serif; font-size: 1.6rem; margin: 0 0 10px; }
.result-card p { color: var(--text-dim); margin: 0 0 18px; line-height: 1.55; }
.result-card .btn-row { justify-content: center; }
```

- [ ] **Step 7: Preview server `tools/store-e2e/serve.py`**

```python
"""Serve Elderos-Website/Store locally the way Apache does on store.elderos.io.

usage: python serve.py <website-repo-root> [port]

- /shared/* comes from <root>/shared
- /checkout/success and /checkout/cancel map to the checkout-*.html pages
- sends Store/.htaccess's Content-Security-Policy, plus http://localhost:8084 in connect-src
  and img-src so pages can reach a local Hub (production CSP never contains localhost)
"""
import http.server
import os
import re
import sys

ROOT = os.path.abspath(sys.argv[1])
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8721
SITE = os.path.join(ROOT, "Store")

_htaccess = open(os.path.join(SITE, ".htaccess"), encoding="utf-8").read()
CSP = re.search(r'Content-Security-Policy "([^"]+)"', _htaccess).group(1)
CSP = CSP.replace("connect-src 'self'", "connect-src 'self' http://localhost:8084", 1)
CSP = CSP.replace("img-src 'self'", "img-src 'self' http://localhost:8084", 1)
ROUTES = {"/checkout/success": "checkout-success.html", "/checkout/cancel": "checkout-cancel.html"}


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=SITE, **kw)

    def translate_path(self, path):
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if clean.startswith("/shared/"):
            return os.path.join(ROOT, "shared", *clean[len("/shared/"):].split("/"))
        route = ROUTES.get(clean.rstrip("/"))
        if route:
            return os.path.join(SITE, route)
        return super().translate_path(path)

    def end_headers(self):
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    print(f"Store site on http://127.0.0.1:{PORT}", flush=True)
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
```

- [ ] **Step 8: Deploy wiring and docs**

Append to `.cpanel.yml` `tasks:` (after the Account lines, same indentation):

```yaml
    - /bin/cp -R /home/eldessdm/repositories/elderos-website/Store/. /home/eldessdm/public_html/store.elderos.io/
    - /bin/cp -R /home/eldessdm/repositories/elderos-website/shared/. /home/eldessdm/public_html/store.elderos.io/shared/
```

In `CLAUDE.md`: add `└── Store/          → store.elderos.io    — Items (Eldercoins) and Eldercoin packages (Stripe)` to the Structure tree; add a `### Store (\`Store/\`)` section under Pages:

```markdown
### Store (`Store/`)
The web store (replaces the launcher's store). One page with hash tabs (`#featured`, `#limited`, one per product category, `#eldercoins`), two localStorage carts (`elderos_store_items`, `elderos_store_coins`), and `/checkout/success` + `/checkout/cancel` for Stripe Checkout (`returnTo:"web"`). Pure helpers in `js/store-model.js` and `js/carts.js` (unit tests: `node --test tools/store-e2e/unit.test.mjs`). Product images come from `https://api.elderos.io/assets/store/…` (allowed in the CSP).
**API:** `https://api.elderos.io/api/store/*`, `/api/stripe/create-checkout`, `/api/stripe/checkout-status`.
**Tests:** `tools/store-e2e/` (headless Chrome against a local Hub).
```

and add the row `| \`Store/\` | \`/home/eldessdm/public_html/store.elderos.io/\` | store.elderos.io |` to the Deployment table.

- [ ] **Step 9: Verify the shell**

Run `py tools/store-e2e/serve.py . 8721` in the background, then:
`curl -s -D - -o /dev/null http://127.0.0.1:8721/ | grep -i content-security` (shows the CSP with localhost added), and `curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8721/checkout/success` → `200`, same for `/checkout/cancel` and `/js/store-api.js`. Open `http://127.0.0.1:8721/` in the browser tool (or headless Chrome): the navbar and footer render, "Loading the store…" shows, and the console has no errors other than the navbar's launcher-bridge probes (`localhost:47015`/`47321`). Stop the server.

- [ ] **Step 10: Commit**

```bash
git add Store tools/store-e2e/serve.py .cpanel.yml CLAUDE.md
git commit -m "feat(store): store site shell, API client and deploy wiring

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```

---

## Task 5: Website — `store-model.js` and `carts.js` (pure logic, unit-tested)

**Files:**
- Create: `$WEB/Store/js/store-model.js`, `$WEB/Store/js/carts.js`
- Test: `$WEB/tools/store-e2e/unit.test.mjs`
- Modify: `$WEB/Store/index.html` (script tags)

**Interfaces:**
- Produces (global `StoreModel`, also `module.exports`):
  - `MAX_QUANTITY` (100)
  - `basePrice(p)`, `salePrice(p)` → int
  - `isLimited(p)` → `!!(p.limited && p.limited.totalStock > 0)`
  - `categoryLabel(slug)`, `categories(products)` → ordered unique non-limited category slugs
  - `worldLabel(p)` → "All worlds" | "Economy" | "PvP" | "League" | joined labels
  - `filterProducts(products, {category, search, world, sort})`
  - `featured(products)`, `topSellers(products, n = 5)`
  - `bonusPercent(pkg)`, `packageCoins(pkg)`
  - `toMs(value)` (number or ISO string → ms or NaN), `isEventActive(event, now)`
  - `countdownParts(ms)` → `{days, hours, minutes, seconds}`, `pad2(n)`
  - `stockLevel(remaining, total)` → `'high'|'mid'|'low'|'none'`
  - `formatCoins(n)` (en-US grouping), `formatDollars(cents)` (`$12.50`)
  - `parseTab(hash, tabs)` → a tab in `tabs`, default `'featured'`
  - `safeColor(value, fallback)` → value if `/^#[0-9a-fA-F]{3,8}$/`, else fallback
- Produces (global `Carts`, also `module.exports`):
  - `Carts.MAX`, `Carts.items` (id field `productId`, key `elderos_store_items`), `Carts.coins` (id field `packageId`, key `elderos_store_coins`)
  - each cart: `lines()`, `quantity(id)`, `add(id, qty = 1)`, `set(id, qty)` (qty < 1 removes), `remove(id)`, `clear()`, `count()`, `prune(validIds: Set)` → removed ids
  - `Carts.onChange(fn)`, `Carts.notify()` (call after a cross-tab `storage` event)

- [ ] **Step 1: Write the failing unit tests `tools/store-e2e/unit.test.mjs`**

```js
// Unit tests for Store/js/store-model.js and Store/js/carts.js.
// run: node --test tools/store-e2e/unit.test.mjs   (from the Elderos-Website root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const M = require('../../Store/js/store-model.js');
const Carts = require('../../Store/js/carts.js');

const P = (o) => ({ id: 'x', name: 'X', category: 'cosmetics', priceTokens: 1000, worlds: ['all'], ...o });

test('sale price matches the Hub (ceil)', () => {
  assert.equal(M.salePrice(P({ priceTokens: 2000, discountPercent: 20 })), 1600);
  assert.equal(M.salePrice(P({ priceTokens: 1200, discountPercent: 15 })), 1020);
  assert.equal(M.salePrice(P({ priceTokens: 999, discountPercent: 33 })), Math.ceil(999 * 67 / 100));
  assert.equal(M.salePrice(P({ priceTokens: undefined, price: 800 })), 800);
  assert.equal(M.salePrice(P({ discountPercent: 0 })), 1000);
});

test('limited products and categories', () => {
  const products = [P({ id: 'a', category: 'mystery-boxes' }), P({ id: 'b', category: 'cosmetics' }),
    P({ id: 'c', category: 'cosmetics', limited: { totalStock: 50 } }), P({ id: 'd', category: 'events', limited: { totalStock: 5 } })];
  assert.equal(M.isLimited(products[2]), true);
  assert.equal(M.isLimited(P({ limited: { totalStock: 0 } })), false);
  assert.deepEqual(M.categories(products), ['mystery-boxes', 'cosmetics']);
  assert.equal(M.categoryLabel('mystery-boxes'), 'Mystery Boxes');
  assert.equal(M.categoryLabel('pet-skins'), 'Pet Skins');
});

test('filter by category, search, world and sort', () => {
  const products = [
    P({ id: 'cape', name: 'Fire Cape', category: 'untradeables', priceTokens: 1500, worlds: ['economy', 'pvp'], salesCount: 1 }),
    P({ id: 'def', name: 'Dragon Defender', category: 'untradeables', priceTokens: 800, worlds: ['pvp'], salesCount: 9 }),
    P({ id: 'torso', name: 'Fighter Torso', description: 'Strength bonus', category: 'untradeables', priceTokens: 1200, discountPercent: 15, worlds: ['economy'] }),
    P({ id: 'hat', name: 'Party hat', category: 'cosmetics' }),
    P({ id: 'lim', name: 'Limited cape', category: 'untradeables', limited: { totalStock: 3 } }),
  ];
  const ids = (list) => list.map((p) => p.id);
  assert.deepEqual(ids(M.filterProducts(products, { category: 'untradeables' })), ['cape', 'def', 'torso']);
  assert.deepEqual(ids(M.filterProducts(products, { category: 'untradeables', world: 'economy' })), ['cape', 'torso']);
  assert.deepEqual(ids(M.filterProducts(products, { category: 'untradeables', search: 'strength' })), ['torso']);
  assert.deepEqual(ids(M.filterProducts(products, { category: 'untradeables', sort: 'price-asc' })), ['def', 'torso', 'cape']);
  assert.deepEqual(ids(M.filterProducts(products, { category: 'untradeables', sort: 'price-desc' })), ['cape', 'torso', 'def']);
  assert.deepEqual(ids(M.filterProducts(products, { category: 'untradeables', sort: 'best' })), ['def', 'cape', 'torso']);
  assert.deepEqual(ids(M.filterProducts(products, { category: 'cosmetics', world: 'league' })), ['hat']);
});

test('featured and top sellers skip limited items', () => {
  const products = [P({ id: 'a', featured: true, salesCount: 2 }), P({ id: 'b', featured: true, limited: { totalStock: 1 }, salesCount: 50 }),
    P({ id: 'c', salesCount: 7 }), P({ id: 'd', salesCount: 0 })];
  assert.deepEqual(M.featured(products).map((p) => p.id), ['a']);
  assert.deepEqual(M.topSellers(products).map((p) => p.id), ['c', 'a']);
});

test('packages', () => {
  assert.equal(M.bonusPercent({ tokens: 5000, bonusTokens: 500 }), 10);
  assert.equal(M.bonusPercent({ tokens: 1000, bonusTokens: 0 }), 0);
  assert.equal(M.packageCoins({ tokens: 5000, bonusTokens: 500 }), 5500);
  assert.equal(M.formatDollars(4500), '$45.00');
  assert.equal(M.formatCoins(1234567), '1,234,567');
});

test('event window and countdown', () => {
  const now = Date.parse('2026-12-18T12:00:00Z');
  assert.equal(M.isEventActive({ startTime: '2026-12-01T00:00:00Z', endTime: '2026-12-31T00:00:00Z' }, now), true);
  assert.equal(M.isEventActive({ startTime: '2026-01-01T00:00:00Z', endTime: '2026-03-28T23:59:59Z' }, now), false);
  assert.equal(M.isEventActive({ startTime: now + 1000, endTime: now + 5000 }, now), false);
  assert.equal(M.isEventActive(null, now), false);
  assert.deepEqual(M.countdownParts(((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000), { days: 2, hours: 3, minutes: 4, seconds: 5 });
  assert.deepEqual(M.countdownParts(-5), { days: 0, hours: 0, minutes: 0, seconds: 0 });
  assert.equal(M.pad2(7), '07');
});

test('stock levels, tabs and colours', () => {
  assert.equal(M.stockLevel(40, 50), 'high');
  assert.equal(M.stockLevel(10, 50), 'mid');
  assert.equal(M.stockLevel(5, 50), 'low');
  assert.equal(M.stockLevel(0, 0), 'none');
  assert.equal(M.parseTab('#cosmetics', ['featured', 'cosmetics']), 'cosmetics');
  assert.equal(M.parseTab('#nope', ['featured', 'cosmetics']), 'featured');
  assert.equal(M.parseTab('', ['featured']), 'featured');
  assert.equal(M.safeColor('#8B5CF6', '#fff'), '#8B5CF6');
  assert.equal(M.safeColor('red;background:url(x)', '#fff'), '#fff');
});

test('carts: add, merge, cap, set, remove, count, persistence', () => {
  store.clear();
  Carts.items.add('fire-cape');
  Carts.items.add('fire-cape', 2);
  Carts.items.add('full-void', 500);
  assert.deepEqual(Carts.items.lines(), [{ productId: 'fire-cape', quantity: 3 }, { productId: 'full-void', quantity: 100 }]);
  assert.equal(Carts.items.count(), 103);
  Carts.items.set('fire-cape', 0);
  assert.equal(Carts.items.quantity('fire-cape'), 0);
  assert.equal(JSON.parse(store.get('elderos_store_items')).length, 1);
  Carts.coins.add(2, 2);
  assert.deepEqual(Carts.coins.lines(), [{ packageId: 2, quantity: 2 }]);
  Carts.items.clear();
  assert.equal(Carts.items.count(), 0);
});

test('carts: prune drops products no longer sold and reports them', () => {
  store.clear();
  Carts.items.add('a'); Carts.items.add('gone'); Carts.items.add('b');
  assert.deepEqual(Carts.items.prune(new Set(['a', 'b'])), ['gone']);
  assert.deepEqual(Carts.items.lines().map((l) => l.productId), ['a', 'b']);
});

test('carts: corrupt storage is ignored, not thrown', () => {
  store.set('elderos_store_items', '{not json');
  assert.deepEqual(Carts.items.lines(), []);
  store.set('elderos_store_items', JSON.stringify([{ productId: 'ok', quantity: 2 }, { productId: {}, quantity: 1 }, { productId: 'neg', quantity: -4 }, 'junk']));
  assert.deepEqual(Carts.items.lines(), [{ productId: 'ok', quantity: 2 }, { productId: 'neg', quantity: 1 }]);
});

test('carts: listeners fire on change', () => {
  store.clear();
  let n = 0;
  Carts.onChange(() => { n += 1; });
  Carts.coins.add(1);
  Carts.coins.remove(1);
  assert.equal(n, 2);
});
```

- [ ] **Step 2: Run to verify it fails**

Run (in `$WEB`): `node --test tools/store-e2e/unit.test.mjs`
Expected: FAIL — `Cannot find module '../../Store/js/store-model.js'`.

- [ ] **Step 3: Write `Store/js/store-model.js`**

```js
/*
 * Elderos store — pure helpers (no DOM, no network). Unit-tested in tools/store-e2e/unit.test.mjs.
 * Sale price must match the Hub's YamlProduct.discountedPrice().
 */
const StoreModel = (() => {
    'use strict';

    const MAX_QUANTITY = 100;
    const CATEGORY_LABELS = { 'mystery-boxes': 'Mystery Boxes', cosmetics: 'Cosmetics', untradeables: 'Untradeables' };
    const WORLD_LABELS = { economy: 'Economy', pvp: 'PvP', league: 'League' };

    function basePrice(p) {
        const raw = p && (p.priceTokens !== undefined && p.priceTokens !== null ? p.priceTokens : p.price);
        const v = Number(raw);
        return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
    }

    function salePrice(p) {
        const price = basePrice(p);
        const d = Number(p && p.discountPercent) || 0;
        return d > 0 ? Math.ceil(price * (100 - d) / 100) : price;
    }

    function isLimited(p) {
        return !!(p && p.limited && Number(p.limited.totalStock) > 0);
    }

    function titleCase(slug) {
        return String(slug).split('-').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
    }

    function categoryLabel(slug) {
        return CATEGORY_LABELS[slug] || titleCase(slug);
    }

    function categories(products) {
        const out = [];
        for (const p of products) {
            if (!isLimited(p) && p.category && !out.includes(p.category)) out.push(p.category);
        }
        return out;
    }

    function worldsOf(p) {
        return Array.isArray(p && p.worlds) && p.worlds.length ? p.worlds : ['all'];
    }

    function worldLabel(p) {
        const w = worldsOf(p);
        if (w.includes('all')) return 'All worlds';
        return w.map((x) => WORLD_LABELS[x] || titleCase(x)).join(' · ');
    }

    function matchesWorld(p, world) {
        if (!world || world === 'all') return true;
        const w = worldsOf(p);
        return w.includes('all') || w.includes(world);
    }

    function filterProducts(products, opts) {
        const o = opts || {};
        const q = (o.search || '').trim().toLowerCase();
        let list = products.filter((p) => !isLimited(p)
            && (!o.category || p.category === o.category)
            && matchesWorld(p, o.world)
            && (!q || String(p.name || '').toLowerCase().includes(q) || String(p.description || '').toLowerCase().includes(q)));
        if (o.sort === 'price-asc') list = list.slice().sort((a, b) => salePrice(a) - salePrice(b));
        else if (o.sort === 'price-desc') list = list.slice().sort((a, b) => salePrice(b) - salePrice(a));
        else if (o.sort === 'best') list = list.slice().sort((a, b) => (Number(b.salesCount) || 0) - (Number(a.salesCount) || 0));
        return list;
    }

    function featured(products) {
        return products.filter((p) => p.featured && !isLimited(p));
    }

    function topSellers(products, n) {
        return products.filter((p) => !isLimited(p) && (Number(p.salesCount) || 0) > 0)
            .sort((a, b) => (Number(b.salesCount) || 0) - (Number(a.salesCount) || 0))
            .slice(0, n === undefined ? 5 : n);
    }

    function bonusPercent(pkg) {
        const t = Number(pkg && pkg.tokens) || 0;
        const b = Number(pkg && pkg.bonusTokens) || 0;
        return t > 0 && b > 0 ? Math.round(b / t * 100) : 0;
    }

    function packageCoins(pkg) {
        return (Number(pkg && pkg.tokens) || 0) + (Number(pkg && pkg.bonusTokens) || 0);
    }

    function toMs(value) {
        if (typeof value === 'number') return value;
        if (typeof value === 'string' && value) return Date.parse(value);
        return NaN;
    }

    function isEventActive(event, now) {
        if (!event) return false;
        const start = toMs(event.startTime);
        const end = toMs(event.endTime);
        return Number.isFinite(end) && now < end && (!Number.isFinite(start) || now >= start);
    }

    function countdownParts(ms) {
        const t = Math.max(0, Math.floor(ms / 1000));
        return { days: Math.floor(t / 86400), hours: Math.floor((t % 86400) / 3600), minutes: Math.floor((t % 3600) / 60), seconds: t % 60 };
    }

    function pad2(n) {
        return String(n).padStart(2, '0');
    }

    function stockLevel(remaining, total) {
        if (!(total > 0)) return 'none';
        const r = remaining / total;
        if (r > 0.5) return 'high';
        if (r >= 0.15) return 'mid';
        return 'low';
    }

    function formatCoins(n) {
        return (Number(n) || 0).toLocaleString('en-US');
    }

    function formatDollars(cents) {
        return '$' + ((Number(cents) || 0) / 100).toFixed(2);
    }

    function parseTab(hash, tabs) {
        const slug = String(hash || '').replace(/^#/, '');
        return tabs.includes(slug) ? slug : 'featured';
    }

    function safeColor(value, fallback) {
        return typeof value === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(value) ? value : fallback;
    }

    return {
        MAX_QUANTITY, basePrice, salePrice, isLimited, categoryLabel, categories, worldLabel, filterProducts,
        featured, topSellers, bonusPercent, packageCoins, toMs, isEventActive, countdownParts, pad2,
        stockLevel, formatCoins, formatDollars, parseTab, safeColor,
    };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = StoreModel;
```

- [ ] **Step 4: Write `Store/js/carts.js`**

```js
/*
 * Elderos store — the two carts, saved in localStorage so they survive reloads and logins.
 * Items are paid in Eldercoins (purchase-batch); coin packages are paid by card (Stripe Checkout).
 */
const Carts = (() => {
    'use strict';

    const MAX = 100;
    const listeners = [];

    function clamp(q) {
        return Math.min(MAX, Math.max(1, Math.floor(q)));
    }

    function notify() {
        listeners.forEach((fn) => fn());
    }

    function createCart(key, idField) {
        function validId(v) {
            return typeof v === 'string' ? v.length > 0 : Number.isInteger(v) && v > 0;
        }

        function lines() {
            let raw;
            try {
                raw = JSON.parse(localStorage.getItem(key) || '[]');
            } catch (e) {
                return [];
            }
            if (!Array.isArray(raw)) return [];
            return raw
                .filter((l) => l && typeof l === 'object' && validId(l[idField]) && Number.isFinite(Number(l.quantity)))
                .map((l) => ({ [idField]: l[idField], quantity: clamp(Number(l.quantity)) }));
        }

        function write(next) {
            try {
                localStorage.setItem(key, JSON.stringify(next));
            } catch (e) {
                // storage full or disabled: the cart just isn't saved
            }
            notify();
        }

        const cart = {
            lines,
            quantity(id) {
                const line = lines().find((l) => l[idField] === id);
                return line ? line.quantity : 0;
            },
            add(id, qty) {
                const n = qty === undefined ? 1 : qty;
                const next = lines();
                const line = next.find((l) => l[idField] === id);
                if (line) line.quantity = clamp(line.quantity + n);
                else next.push({ [idField]: id, quantity: clamp(n) });
                write(next);
            },
            set(id, qty) {
                if (!(qty >= 1)) {
                    cart.remove(id);
                    return;
                }
                const next = lines();
                const line = next.find((l) => l[idField] === id);
                if (line) line.quantity = clamp(qty);
                else next.push({ [idField]: id, quantity: clamp(qty) });
                write(next);
            },
            remove(id) {
                write(lines().filter((l) => l[idField] !== id));
            },
            clear() {
                write([]);
            },
            count() {
                return lines().reduce((sum, l) => sum + l.quantity, 0);
            },
            prune(validIds) {
                const all = lines();
                const removed = all.filter((l) => !validIds.has(l[idField])).map((l) => l[idField]);
                if (removed.length) write(all.filter((l) => validIds.has(l[idField])));
                return removed;
            },
        };
        return cart;
    }

    return {
        MAX,
        items: createCart('elderos_store_items', 'productId'),
        coins: createCart('elderos_store_coins', 'packageId'),
        onChange(fn) {
            listeners.push(fn);
        },
        notify,
    };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Carts;
```

- [ ] **Step 5: Run the unit tests**

Run: `node --test tools/store-e2e/unit.test.mjs`
Expected: all 11 tests pass.

- [ ] **Step 6: Add the script tags to `Store/index.html`**

After `<script src="/js/store-api.js?v=1"></script>` add:

```html
    <script src="/js/store-model.js?v=1"></script>
    <script src="/js/carts.js?v=1"></script>
```

In `Store/checkout-success.html` add the same two lines after `store-api.js`.

- [ ] **Step 7: Commit**

```bash
git add Store/js/store-model.js Store/js/carts.js tools/store-e2e/unit.test.mjs Store/index.html Store/checkout-success.html
git commit -m "feat(store): store model helpers and saved carts with unit tests

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```

---

## Task 6: Website — page start-up, tabs, header, product cards, category view, details window

**Files:**
- Create: `$WEB/Store/js/products.js`, `$WEB/Store/js/store.js`
- Modify: `$WEB/Store/css/store.css` (append "Header / tabs", "Product cards", "Category view", "Modal" sections), `$WEB/Store/index.html` (script tags)

**Interfaces:**
- Consumes: `StoreApi.*`, `StoreModel.*`, `Carts.*` (Tasks 4–5).
- Produces (global `Store`, defined in `store.js`, loaded last):
  - `Store.state` → `{ products, banners, packages, eventConfig, limited, balance, tabs, tab }` (`balance` is `null` when logged out; `limited` is the `/limited-event` `event` object or `null`)
  - `Store.el(tag, className, text)` → element (text via `textContent`)
  - `Store.productById(id)`, `Store.packageById(id)`
  - `Store.go(tab)` (sets `location.hash`), `Store.reload({quiet})` (refetch config/limited/balance; `quiet` keeps the current view and modals), `Store.reloadLimited()`, `Store.refreshBalance()`, `Store.setBalance(n)`, `Store.note(text)` (shows `#cart-note`)
  - Calls, when present, `Featured.show()/hide()`, `Limited.show()/hide()`, `Eldercoins.show()`, `CartPanels.render()`, `Checkout.init()` — later tasks define these globals; `store.js` must guard each with `typeof X !== 'undefined'`.
- Produces (global `Products`):
  - `Products.card(p)` → `<article class="product-card" data-product-id>`; `Products.mini(p)` → compact row element
  - `Products.showCategory(slug)`, `Products.updateButtons()`, `Products.openDetails(p)`
  - `Products.limitedInfo(p)` → `{remaining, total, max, owned}` or `null`
  - `Products.maxAddable(p)` → how many more the cart may take (0 = none)

- [ ] **Step 1: Write `Store/js/products.js`**

```js
/*
 * Elderos store — product cards, the category view and the product details window.
 * Text from the API is always set with textContent.
 */
const Products = (() => {
    'use strict';

    const BADGES = ['HOT', 'NEW', 'BEST', 'SALE', 'LIMITED'];
    const $ = (id) => document.getElementById(id);
    let current = null;      // product shown in the details window
    let qty = 1;
    let lastFocus = null;

    function limitedInfo(p) {
        if (!StoreModel.isLimited(p)) return null;
        const live = Store.state.limited && Array.isArray(Store.state.limited.products)
            ? Store.state.limited.products.find((x) => x.id === p.id) : null;
        const l = (live && live.limited) || p.limited || {};
        const total = Number(l.totalStock) || 0;
        return {
            total,
            remaining: l.remainingStock !== undefined ? Number(l.remainingStock) || 0 : total,
            max: Number(l.maxPerPerson) || 0,
            owned: Number(l.userPurchased) || 0,
        };
    }

    function maxAddable(p) {
        const inCart = Carts.items.quantity(p.id);
        let room = StoreModel.MAX_QUANTITY - inCart;
        const info = limitedInfo(p);
        if (info) {
            room = Math.min(room, info.remaining - inCart);
            if (info.max > 0) room = Math.min(room, info.max - info.owned - inCart);
        }
        return Math.max(0, room);
    }

    function buttonState(p) {
        const info = limitedInfo(p);
        const inCart = Carts.items.quantity(p.id);
        if (info && info.remaining <= 0 && inCart === 0) return { label: 'Sold out', disabled: true, kind: 'soldout' };
        if (info && info.max > 0 && info.owned >= info.max) return { label: `Owned (${info.owned}/${info.max})`, disabled: true, kind: 'owned' };
        if (inCart > 0) return { label: `In cart ×${inCart}`, disabled: maxAddable(p) === 0, kind: 'incart' };
        return { label: 'Add to cart', disabled: maxAddable(p) === 0, kind: 'add' };
    }

    function priceBlock(p) {
        const wrap = Store.el('div', 'price');
        const sale = StoreModel.salePrice(p);
        if (sale !== StoreModel.basePrice(p)) {
            wrap.appendChild(Store.el('s', 'price-old', StoreModel.formatCoins(StoreModel.basePrice(p))));
        }
        const coin = Store.el('img', 'coin-icon');
        coin.src = '/assets/coin.png';
        coin.alt = '';
        wrap.appendChild(coin);
        wrap.appendChild(Store.el('span', 'price-now', StoreModel.formatCoins(sale)));
        return wrap;
    }

    function image(src, className) {
        const img = Store.el('img', className);
        img.alt = '';
        img.loading = 'lazy';
        if (typeof src === 'string' && src) img.src = src;
        img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
        return img;
    }

    function card(p) {
        const el = Store.el('article', 'product-card');
        el.dataset.productId = p.id;
        el.tabIndex = 0;
        el.style.setProperty('--glow', StoreModel.safeColor(p.productColor, '#3b82f6'));
        el.setAttribute('aria-label', p.name || 'Product');

        const top = Store.el('div', 'card-badges');
        const badge = String(p.badge || '').toUpperCase();
        if (BADGES.includes(badge)) top.appendChild(Store.el('span', `badge badge-${badge.toLowerCase()}`, badge));
        const info = limitedInfo(p);
        if (info && info.max > 0) top.appendChild(Store.el('span', 'badge badge-max', `MAX ${info.max}`));
        if (Number(p.bonusAmount) > 0) top.appendChild(Store.el('span', 'badge badge-bonus', `+${StoreModel.formatCoins(p.bonusAmount)} bonus`));
        el.appendChild(top);

        const media = Store.el('div', 'card-media');
        media.appendChild(Store.el('div', 'card-glow'));
        media.appendChild(image(p.imageUrl, 'card-icon'));
        el.appendChild(media);

        el.appendChild(Store.el('h3', 'card-name', p.name || ''));
        if (info) {
            const level = StoreModel.stockLevel(info.remaining, info.total);
            const stock = Store.el('div', `stock stock-${level}`);
            const bar = Store.el('div', 'stock-bar');
            const fill = Store.el('span');
            fill.style.width = `${info.total > 0 ? Math.round(info.remaining / info.total * 100) : 0}%`;
            bar.appendChild(fill);
            stock.appendChild(bar);
            stock.appendChild(Store.el('span', 'stock-text', level === 'low' ? `Only ${info.remaining} left!` : `${info.remaining} left`));
            el.appendChild(stock);
        }
        el.appendChild(priceBlock(p));

        const btn = Store.el('button', 'btn card-btn');
        btn.type = 'button';
        applyButton(btn, p);
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (maxAddable(p) > 0) Carts.items.add(p.id, 1);
        });
        el.appendChild(btn);

        el.addEventListener('click', () => openDetails(p));
        el.addEventListener('keydown', (e) => {
            if ((e.key === 'Enter' || e.key === ' ') && e.target === el) {
                e.preventDefault();
                openDetails(p);
            }
        });
        return el;
    }

    function applyButton(btn, p) {
        const s = buttonState(p);
        btn.textContent = s.label;
        btn.disabled = s.disabled;
        btn.dataset.kind = s.kind;
    }

    function mini(p) {
        const row = Store.el('button', 'mini-item');
        row.type = 'button';
        row.appendChild(image(p.imageUrl, 'mini-icon'));
        row.appendChild(Store.el('span', 'mini-name', p.name || ''));
        row.appendChild(priceBlock(p));
        row.addEventListener('click', () => openDetails(p));
        return row;
    }

    function updateButtons() {
        document.querySelectorAll('.product-card').forEach((cardEl) => {
            const p = Store.productById(cardEl.dataset.productId);
            const btn = cardEl.querySelector('.card-btn');
            if (p && btn) applyButton(btn, p);
        });
        if (current && !$('product-modal').hidden) renderDetails();
    }

    // --- Category view ---
    function showCategory(slug) {
        const grid = $('category-grid');
        const opts = {
            category: slug,
            search: $('filter-search').value,
            world: $('filter-world').value,
            sort: $('filter-sort').value,
        };
        const list = StoreModel.filterProducts(Store.state.products, opts);
        grid.replaceChildren(...list.map(card));
        $('filter-count').textContent = `${list.length} item${list.length === 1 ? '' : 's'}`;
        $('category-empty').hidden = list.length > 0;
    }

    function bindFilters() {
        const rerender = () => {
            if (Store.state.tab && !['featured', 'limited', 'eldercoins'].includes(Store.state.tab)) showCategory(Store.state.tab);
        };
        $('filter-search').addEventListener('input', rerender);
        $('filter-world').addEventListener('change', rerender);
        $('filter-sort').addEventListener('change', rerender);
    }

    // --- Details window ---
    function openDetails(p) {
        current = p;
        qty = 1;
        lastFocus = document.activeElement;
        renderDetails();
        $('product-modal').hidden = false;
        $('pm-close').focus();
    }

    function closeDetails() {
        $('product-modal').hidden = true;
        current = null;
        if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    }

    function renderDetails() {
        const p = current;
        if (!p) return;
        const room = maxAddable(p);
        qty = Math.max(1, Math.min(qty, Math.max(room, 1)));
        const modal = $('product-modal');
        modal.style.setProperty('--glow', StoreModel.safeColor(p.productColor, '#3b82f6'));
        const img = $('pm-image');
        if (typeof p.imageUrl === 'string' && p.imageUrl) img.src = p.imageUrl;
        else img.removeAttribute('src');
        const d = Number(p.discountPercent) || 0;
        $('pm-discount').hidden = d <= 0;
        $('pm-discount').textContent = `${d}% OFF`;
        $('pm-name').textContent = p.name || '';
        $('pm-description').textContent = p.description || '';
        $('pm-category').textContent = StoreModel.categoryLabel(p.category || '');
        $('pm-world').textContent = StoreModel.worldLabel(p);
        $('pm-price').replaceChildren(priceBlock(p));
        $('pm-qty').textContent = String(qty);
        $('pm-qty-minus').disabled = qty <= 1;
        $('pm-qty-plus').disabled = qty >= room;
        const info = limitedInfo(p);
        const note = $('pm-limit-note');
        if (info && info.max > 0) {
            note.textContent = `Limit ${info.max} per person · you own ${info.owned}`;
            note.hidden = false;
        } else {
            note.hidden = true;
        }
        const total = StoreModel.salePrice(p) * qty;
        $('pm-total').textContent = `${StoreModel.formatCoins(total)} Eldercoins`;
        const balance = Store.state.balance;
        const cartTotal = cartItemsTotal() + total;
        const short = balance !== null && cartTotal > balance;
        $('pm-short').hidden = !short;
        if (short) $('pm-short-text').textContent = `You need ${StoreModel.formatCoins(cartTotal - balance)} more Eldercoins.`;
        const s = buttonState(p);
        $('pm-add').disabled = room === 0;
        $('pm-buy').disabled = room === 0;
        $('pm-add').textContent = s.kind === 'soldout' || s.kind === 'owned' ? s.label : 'Add to cart';
    }

    function cartItemsTotal() {
        return Carts.items.lines().reduce((sum, l) => {
            const p = Store.productById(l.productId);
            return sum + (p ? StoreModel.salePrice(p) * l.quantity : 0);
        }, 0);
    }

    function bindDetails() {
        $('pm-close').addEventListener('click', closeDetails);
        $('product-modal').addEventListener('click', (e) => {
            if (e.target === $('product-modal')) closeDetails();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !$('product-modal').hidden) closeDetails();
        });
        $('pm-qty-minus').addEventListener('click', () => { qty -= 1; renderDetails(); });
        $('pm-qty-plus').addEventListener('click', () => { qty += 1; renderDetails(); });
        $('pm-add').addEventListener('click', () => {
            if (!current || maxAddable(current) === 0) return;
            Carts.items.add(current.id, qty);
            closeDetails();
        });
        $('pm-buy').addEventListener('click', () => {
            if (!current || maxAddable(current) === 0) return;
            Carts.items.add(current.id, qty);
            closeDetails();
            if (typeof Checkout !== 'undefined') Checkout.openItems();
        });
        $('pm-getcoins').addEventListener('click', () => {
            closeDetails();
            Store.go('eldercoins');
        });
    }

    function init() {
        bindFilters();
        bindDetails();
    }

    return { init, card, mini, showCategory, updateButtons, openDetails, limitedInfo, maxAddable, cartItemsTotal };
})();
```

- [ ] **Step 2: Write `Store/js/store.js`**

```js
/*
 * Elderos store — page start-up, data loading, tabs (hash routes) and the header.
 * Loaded last. Feature modules (Featured, Limited, Eldercoins, CartPanels, Checkout) are optional
 * globals so this file works before every task has landed. They are top-level consts, which are
 * global but NOT properties of window, so each is checked with typeof directly.
 */
const Store = (() => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const FIXED_TABS = ['featured', 'limited', 'eldercoins'];
    const state = {
        products: [], banners: [], packages: [], eventConfig: null, limited: null,
        balance: null, tabs: ['featured'], tab: null,
    };
    let loaded = false;

    function el(tag, className, text) {
        const n = document.createElement(tag);
        if (className) n.className = className;
        if (text !== undefined && text !== null) n.textContent = String(text);
        return n;
    }

    function productById(id) {
        return state.products.find((p) => p.id === id) || null;
    }

    function packageById(id) {
        return state.packages.find((p) => p.id === id) || null;
    }

    function note(text) {
        const n = $('cart-note');
        n.textContent = text;
        n.hidden = !text;
    }

    async function refreshBalance() {
        if (!Auth.isLoggedIn()) {
            state.balance = null;
        } else {
            try {
                const data = await StoreApi.balance();
                state.balance = Number(data.eldercoins_balance) || 0;
            } catch (e) {
                if (e.code === 'session_expired') throw e;
                // keep the last known balance
            }
        }
        renderHeader();
    }

    function setBalance(n) {
        state.balance = Number(n) || 0;
        renderHeader();
    }

    async function loadLimited() {
        state.limited = null;
        if (!StoreModel.isEventActive(state.eventConfig, Date.now())) return;
        try {
            const data = await StoreApi.limitedEvent();
            state.limited = data.event || null;
        } catch (e) {
            if (e.code === 'session_expired') throw e;
            state.limited = null;
        }
    }

    function pruneCarts() {
        const removedItems = Carts.items.prune(new Set(state.products.map((p) => p.id)));
        const removedCoins = Carts.coins.prune(new Set(state.packages.map((p) => p.id)));
        const removed = removedItems.length + removedCoins.length;
        if (removed > 0) note(`${removed} item${removed === 1 ? ' is' : 's are'} no longer sold and ${removed === 1 ? 'was' : 'were'} removed from your cart.`);
    }

    async function reload(options) {
        const quiet = !!(options && options.quiet);
        if (!quiet) {
            $('store-loading').hidden = false;
            $('store-error').hidden = true;
            document.querySelectorAll('.store-view').forEach((v) => { v.hidden = true; });
        }
        try {
            const data = await StoreApi.config();
            const c = data.config || {};
            state.products = Array.isArray(c.products) ? c.products.filter((p) => p && typeof p.id === 'string') : [];
            state.banners = Array.isArray(c.banners) ? c.banners : [];
            state.packages = Array.isArray(c.tokenPackages) ? c.tokenPackages.filter((p) => p && Number.isInteger(p.id) && p.active !== false) : [];
            state.eventConfig = c.limited_event || null;
            await loadLimited();
            await refreshBalance();
            pruneCarts();
            buildTabs();
            loaded = true;
            $('store-loading').hidden = true;
            route();
            if (typeof CartPanels !== 'undefined') CartPanels.render();
        } catch (e) {
            if (e.code === 'session_expired') return;
            $('store-loading').hidden = true;
            if (!quiet || !loaded) {
                $('store-error-text').textContent = e.message || "Couldn't load the store.";
                $('store-error').hidden = false;
            }
        }
    }

    async function reloadLimited() {
        try {
            await loadLimited();
        } catch (e) {
            return;
        }
        if (state.tab === 'limited' && typeof Limited !== 'undefined') Limited.show();
        Products.updateButtons();
    }

    function buildTabs() {
        const tabs = ['featured'];
        if (state.limited) tabs.push('limited');
        StoreModel.categories(state.products).forEach((slug) => {
            if (!FIXED_TABS.includes(slug)) tabs.push(slug);
        });
        tabs.push('eldercoins');
        state.tabs = tabs;

        const nav = $('store-tabs');
        nav.replaceChildren(...tabs.map((slug) => {
            const b = el('button', 'store-tab');
            b.type = 'button';
            b.setAttribute('role', 'tab');
            b.dataset.tab = slug;
            const label = slug === 'featured' ? 'Featured' : slug === 'limited' ? 'Limited'
                : slug === 'eldercoins' ? 'Eldercoins' : StoreModel.categoryLabel(slug);
            b.appendChild(el('span', null, label));
            if (slug === 'limited') b.appendChild(el('span', 'tab-dot'));
            b.addEventListener('click', () => go(slug));
            return b;
        }));
    }

    function go(tab) {
        if (location.hash === '#' + tab) route();
        else location.hash = tab;
    }

    function route() {
        if (!loaded) return;
        const tab = StoreModel.parseTab(location.hash, state.tabs);
        const previous = state.tab;
        state.tab = tab;
        document.querySelectorAll('.store-tab').forEach((b) => {
            const on = b.dataset.tab === tab;
            b.setAttribute('aria-selected', on ? 'true' : 'false');
            b.classList.toggle('active', on);
        });
        if (previous === 'featured' && tab !== 'featured' && typeof Featured !== 'undefined') Featured.hide();
        if (previous === 'limited' && tab !== 'limited' && typeof Limited !== 'undefined') Limited.hide();

        $('view-featured').hidden = tab !== 'featured';
        $('view-limited').hidden = tab !== 'limited';
        $('view-eldercoins').hidden = tab !== 'eldercoins';
        $('view-category').hidden = FIXED_TABS.includes(tab);

        if (tab === 'featured' && typeof Featured !== 'undefined') Featured.show();
        else if (tab === 'limited' && typeof Limited !== 'undefined') Limited.show();
        else if (tab === 'eldercoins' && typeof Eldercoins !== 'undefined') Eldercoins.show();
        else if (!FIXED_TABS.includes(tab)) Products.showCategory(tab);
        renderHeader();
    }

    function renderHeader() {
        const pill = $('balance-pill');
        pill.hidden = state.balance === null;
        $('balance-amount').textContent = StoreModel.formatCoins(state.balance || 0);
        $('balance-label').textContent = state.tab === 'eldercoins' ? 'Buy more' : state.balance === 0 ? 'Get coins' : 'Eldercoins';

        const items = Carts.items.count();
        const itemsBadge = $('items-cart-count');
        itemsBadge.hidden = items === 0;
        itemsBadge.textContent = items > 99 ? '99+' : String(items);

        const coins = Carts.coins.count();
        const coinsBadge = $('coins-cart-count');
        coinsBadge.hidden = coins === 0;
        coinsBadge.textContent = coins > 99 ? '99+' : String(coins);
        $('coins-cart-btn').hidden = coins === 0 && state.tab !== 'eldercoins';
    }

    function onCartsChanged() {
        renderHeader();
        Products.updateButtons();
        if (typeof Eldercoins !== 'undefined') Eldercoins.updateButtons();
        if (typeof CartPanels !== 'undefined') CartPanels.render();
    }

    function init() {
        if (StoreApi.takeSessionExpiredFlag()) $('session-banner').hidden = false;
        Products.init();
        if (typeof CartPanels !== 'undefined') CartPanels.init();
        if (typeof Checkout !== 'undefined') Checkout.init();
        $('balance-pill').addEventListener('click', () => go('eldercoins'));
        $('store-retry').addEventListener('click', () => reload());
        window.addEventListener('hashchange', route);
        Carts.onChange(onCartsChanged);
        window.addEventListener('storage', (e) => {
            if (e.key === 'elderos_store_items' || e.key === 'elderos_store_coins') Carts.notify();
        });
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && loaded) refreshBalance().catch(() => undefined);
        });
        reload();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    return {
        state, el, productById, packageById, go, reload, reloadLimited, refreshBalance, setBalance, note,
    };
})();
```

- [ ] **Step 3: Script tags**

In `Store/index.html`, after `carts.js` add:

```html
    <script src="/js/products.js?v=1"></script>
    <script src="/js/store.js?v=1"></script>
```

(`store.js` must stay the last script; later tasks insert their tags **before** it.)

- [ ] **Step 4: Append CSS sections to `Store/css/store.css`**

```css
/* === Header / tabs === */
.balance-pill {
    display: inline-flex; align-items: center; gap: 8px; cursor: pointer;
    background: var(--bg-card); border: 1px solid var(--border-hover); border-radius: 999px;
    color: var(--text); font-family: inherit; padding: 7px 14px 7px 8px;
}
.balance-pill:hover { border-color: var(--gold); }
.coin-icon { width: 18px; height: 18px; object-fit: contain; vertical-align: middle; }
.balance-pill .coin-icon { width: 22px; height: 22px; }
.balance-amount { font-weight: 700; color: var(--gold); }
.balance-label { color: var(--text-dim); font-size: 0.72rem; letter-spacing: 0.06em; text-transform: uppercase; }
.cart-btn {
    position: relative; cursor: pointer; font-family: inherit; font-weight: 600; font-size: 0.9rem;
    border-radius: var(--radius-sm); padding: 9px 14px; color: #fff; border: none;
}
.cart-btn-items { background: var(--accent); }
.cart-btn-coins { background: #8b5cf6; }
.cart-count {
    display: inline-block; min-width: 20px; margin-left: 6px; padding: 1px 6px; border-radius: 999px;
    background: rgba(0, 0, 0, 0.35); font-size: 0.75rem; text-align: center;
}
.store-tabs { display: flex; gap: 6px; overflow-x: auto; border-bottom: 1px solid var(--border-hover); margin-bottom: 24px; scrollbar-width: none; }
.store-tabs::-webkit-scrollbar { display: none; }
.store-tab {
    position: relative; background: none; border: none; border-bottom: 2px solid transparent; color: var(--text-dim);
    cursor: pointer; font-family: inherit; font-size: 0.95rem; font-weight: 500; padding: 10px 14px; white-space: nowrap;
}
.store-tab:hover { color: var(--text); }
.store-tab.active { color: var(--text); border-bottom-color: var(--accent); }
.tab-dot { display: inline-block; width: 7px; height: 7px; margin-left: 6px; border-radius: 50%; background: var(--red); vertical-align: middle; animation: pulse 1.6s ease-in-out infinite; }
@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }

/* === Product cards === */
.product-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 16px; }
.product-card {
    --glow: #3b82f6;
    position: relative; display: flex; flex-direction: column; gap: 8px; cursor: pointer;
    background: var(--bg-card); border: 1px solid var(--border-hover); border-radius: 14px; padding: 14px;
    transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}
.product-card:hover, .product-card:focus-visible { transform: translateY(-3px); border-color: color-mix(in srgb, var(--glow) 55%, transparent); box-shadow: 0 10px 30px -12px var(--glow); outline: none; }
.card-badges { display: flex; flex-wrap: wrap; gap: 5px; min-height: 20px; }
.badge { border-radius: 999px; font-size: 0.66rem; font-weight: 700; letter-spacing: 0.06em; padding: 3px 8px; color: #fff; }
.badge-hot { background: #ef4444; }
.badge-new { background: #22c55e; }
.badge-best { background: #f59e0b; }
.badge-sale { background: #ec4899; }
.badge-limited { background: #a855f7; }
.badge-max { background: rgba(255, 255, 255, 0.08); color: var(--text); }
.badge-bonus { background: var(--gold-dim); color: var(--gold); }
.card-media { position: relative; display: flex; align-items: center; justify-content: center; height: 96px; }
.card-glow { position: absolute; width: 80px; height: 80px; border-radius: 50%; background: var(--glow); filter: blur(28px); opacity: 0.35; transition: transform 0.25s ease, opacity 0.25s ease; }
.product-card:hover .card-glow { transform: scale(1.25); opacity: 0.5; }
.card-icon { position: relative; width: 64px; height: 64px; object-fit: contain; image-rendering: pixelated; }
.card-name { font-size: 0.95rem; font-weight: 600; color: var(--text); margin: 0; }
.price { display: flex; align-items: center; gap: 6px; font-weight: 700; color: var(--gold); }
.price-old { color: var(--text-muted); font-weight: 500; font-size: 0.85rem; }
.card-btn { margin-top: auto; width: 100%; padding: 9px 12px; font-size: 0.85rem; }
.card-btn[data-kind="incart"] { background: transparent; border: 1px solid var(--accent); color: var(--accent); }
.card-btn[data-kind="soldout"], .card-btn[data-kind="owned"] { background: rgba(255, 255, 255, 0.06); color: var(--text-dim); }
.stock { display: grid; gap: 4px; font-size: 0.78rem; }
.stock-bar { height: 5px; border-radius: 999px; background: rgba(255, 255, 255, 0.08); overflow: hidden; }
.stock-bar span { display: block; height: 100%; }
.stock-high .stock-bar span { background: var(--green); }
.stock-mid .stock-bar span { background: #f59e0b; }
.stock-low .stock-bar span { background: var(--red); animation: pulse 1.6s ease-in-out infinite; }
.stock-low .stock-text { color: var(--red); font-weight: 600; }
.stock-text { color: var(--text-dim); }
.mini-list { display: grid; gap: 8px; margin-bottom: 24px; }
.mini-item {
    display: grid; grid-template-columns: 36px 1fr auto; align-items: center; gap: 10px; width: 100%; text-align: left;
    background: var(--bg-card); border: 1px solid var(--border-hover); border-radius: 10px; color: var(--text);
    cursor: pointer; font-family: inherit; padding: 8px 10px;
}
.mini-item:hover { border-color: rgba(255, 255, 255, 0.2); }
.mini-icon { width: 32px; height: 32px; object-fit: contain; image-rendering: pixelated; }
.mini-name { font-size: 0.88rem; }

/* === Category view === */
.filter-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 18px; }
.filter-bar input, .filter-bar select {
    background: var(--bg-input); border: 1px solid var(--border-hover); border-radius: var(--radius-sm);
    color: var(--text); font-family: inherit; font-size: 0.9rem; padding: 9px 12px;
}
.filter-bar input { flex: 1 1 220px; }
.filter-bar input:focus, .filter-bar select:focus { outline: none; border-color: var(--accent); }
.filter-count { color: var(--text-dim); font-size: 0.85rem; margin-left: auto; }

/* === Modal === */
.modal { position: fixed; inset: 0; z-index: 200; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(0, 0, 0, 0.7); backdrop-filter: blur(4px); }
.modal-card {
    --glow: #3b82f6;
    position: relative; width: 100%; max-width: 440px; max-height: calc(100vh - 40px); overflow-y: auto;
    background: var(--bg-card); border: 1px solid var(--border-hover); border-radius: 16px; padding: 28px;
}
.modal-close { position: absolute; top: 14px; right: 14px; }
.modal-card h2 { font-family: 'Cinzel', serif; font-size: 1.3rem; margin: 0 0 8px; }
.product-modal-card { text-align: center; }
#product-modal { --glow: #3b82f6; }
.pm-media { position: relative; display: flex; justify-content: center; margin: 6px 0 14px; }
.pm-media img { width: 112px; height: 112px; object-fit: contain; image-rendering: pixelated; filter: drop-shadow(0 0 24px var(--glow)); }
.discount-badge { position: absolute; top: 0; right: 24%; background: #ec4899; color: #fff; border-radius: 999px; font-size: 0.72rem; font-weight: 700; padding: 3px 8px; }
.pm-description { color: var(--text-dim); font-size: 0.92rem; line-height: 1.55; margin: 0 0 12px; }
.pm-pills { display: flex; justify-content: center; gap: 6px; margin-bottom: 14px; }
.pill { background: rgba(255, 255, 255, 0.06); border-radius: 999px; color: var(--text-dim); font-size: 0.75rem; padding: 4px 10px; }
.pm-price { display: flex; justify-content: center; margin-bottom: 14px; }
.qty { display: inline-flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.qty-btn { width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--border-hover); background: transparent; color: var(--text); cursor: pointer; font-size: 1.1rem; }
.qty-btn:disabled { opacity: 0.35; cursor: not-allowed; }
.qty-value { min-width: 28px; font-weight: 700; }
.pm-limit { color: var(--text-dim); font-size: 0.8rem; margin: 0 0 8px; }
.pm-total { margin: 6px 0 12px; color: var(--text-dim); }
.pm-total strong { color: var(--gold); }
.cart-short { color: var(--red); font-size: 0.85rem; margin: 0 0 12px; }
.product-modal-card .btn-row { justify-content: center; }
```

- [ ] **Step 5: Check it in the preview against a local Hub**

Start a local Hub as in Task 2 Step 4 (any config copy works; no Stripe needed), and `py tools/store-e2e/serve.py . 8721`. Open `http://127.0.0.1:8721/#cosmetics` with the browser tool:
- the tabs show Featured, one per category from the local config, and Eldercoins (no Limited unless the local event is active);
- the Cosmetics grid shows cards with icons, badges and prices; search "party" narrows it; World = PvP and Sort = Price high→low reorder it; the item count updates;
- clicking a card opens the details window; + / − change the quantity and total; Add to cart closes it and the Items badge shows the count; Escape closes the window;
- reload the page: the Items badge still shows the count;
- console: no errors except the navbar launcher-bridge probes.
Run `node --test tools/store-e2e/unit.test.mjs` again (still green). Stop the Hub and the server; delete `assets/hub_configurations.yaml` in the Hub worktree.

- [ ] **Step 6: Commit**

```bash
git add Store/js/products.js Store/js/store.js Store/index.html Store/css/store.css
git commit -m "feat(store): tabs, header, product cards, category filters and details window

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```

---

## Task 7: Website — Featured tab (carousel, new & featured, side column)

**Files:**
- Create: `$WEB/Store/js/featured.js`
- Modify: `$WEB/Store/index.html` (script tag before `store.js`), `$WEB/Store/css/store.css` (append "Featured")

**Interfaces:**
- Consumes: `Store.state.banners/products/tabs`, `Store.el`, `Store.go`, `Products.card/mini`, `StoreModel.featured/topSellers/formatCoins`, `window.STORE_CONFIG.CAROUSEL_MS`.
- Produces: global `Featured` with `show()` (render the tab) and `hide()` (stop the timer).

- [ ] **Step 1: Write `Store/js/featured.js`**

```js
/*
 * Elderos store — Featured tab: banner carousel, "New & featured", side Featured and Top sellers.
 */
const Featured = (() => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let timer = null;
    let index = 0;
    let paused = false;

    function ctaTarget(action) {
        const a = String(action || '');
        if (a === 'eldercoins') return 'eldercoins';
        if (a.startsWith('category:')) {
            const slug = a.slice('category:'.length);
            if (Store.state.tabs.includes(slug)) return slug;
        }
        return 'featured';
    }

    function slide(b) {
        const s = Store.el('div', 'slide');
        if (typeof b.imageUrl === 'string' && b.imageUrl) {
            const img = Store.el('img', 'slide-image');
            img.alt = '';
            img.src = b.imageUrl;
            img.addEventListener('error', () => { img.hidden = true; });
            s.appendChild(img);
        }
        const body = Store.el('div', 'slide-body');
        if (Number(b.discountPercent) > 0) {
            const off = Store.el('div', 'slide-off');
            off.appendChild(Store.el('strong', null, `${Number(b.discountPercent)}%`));
            off.appendChild(Store.el('span', null, 'OFF'));
            body.appendChild(off);
        }
        body.appendChild(Store.el('h2', 'slide-title', b.title || ''));
        if (b.description) body.appendChild(Store.el('p', 'slide-text', b.description));
        if (b.ctaText) {
            const cta = Store.el('button', 'btn slide-cta', b.ctaText);
            cta.type = 'button';
            cta.addEventListener('click', () => Store.go(ctaTarget(b.ctaAction)));
            body.appendChild(cta);
        }
        s.appendChild(body);
        return s;
    }

    function goTo(i) {
        const slides = $('carousel-track').children;
        if (!slides.length) return;
        index = (i + slides.length) % slides.length;
        Array.from(slides).forEach((s, n) => s.classList.toggle('active', n === index));
        Array.from($('carousel-dots').children).forEach((d, n) => {
            d.classList.toggle('active', n === index);
            d.setAttribute('aria-current', n === index ? 'true' : 'false');
        });
    }

    function startTimer() {
        stopTimer();
        if (reduceMotion || $('carousel-track').children.length < 2) return;
        timer = setInterval(() => { if (!paused) goTo(index + 1); }, (window.STORE_CONFIG && window.STORE_CONFIG.CAROUSEL_MS) || 6000);
    }

    function stopTimer() {
        if (timer) clearInterval(timer);
        timer = null;
    }

    function renderCarousel() {
        const banners = Store.state.banners.filter((b) => b && (b.title || b.imageUrl));
        $('carousel').hidden = banners.length === 0;
        $('carousel-track').replaceChildren(...banners.map(slide));
        $('carousel-dots').replaceChildren(...banners.map((b, n) => {
            const d = Store.el('button', 'dot');
            d.type = 'button';
            d.setAttribute('aria-label', `Banner ${n + 1}`);
            d.addEventListener('click', () => { goTo(n); startTimer(); });
            return d;
        }));
        $('carousel-dots').hidden = banners.length < 2;
        index = 0;
        goTo(0);
        startTimer();
    }

    function show() {
        renderCarousel();
        const featured = StoreModel.featured(Store.state.products);
        $('featured-row').replaceChildren(...featured.slice(0, 8).map(Products.card));
        $('side-featured').replaceChildren(...featured.slice(0, 3).map(Products.mini));
        const top = StoreModel.topSellers(Store.state.products, 5);
        $('top-sellers').replaceChildren(...top.map((p, n) => {
            const li = Store.el('li', `top-seller rank-${n + 1}`);
            li.appendChild(Store.el('span', 'top-rank', String(n + 1)));
            li.appendChild(Products.mini(p));
            li.appendChild(Store.el('span', 'top-sold', `${StoreModel.formatCoins(p.salesCount)} sold`));
            return li;
        }));
        $('top-sellers-empty').hidden = top.length > 0;
    }

    function hide() {
        stopTimer();
    }

    function init() {
        const carousel = $('carousel');
        carousel.addEventListener('mouseenter', () => { paused = true; });
        carousel.addEventListener('mouseleave', () => { paused = false; });
        carousel.addEventListener('focusin', () => { paused = true; });
        carousel.addEventListener('focusout', () => { paused = false; });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    return { show, hide };
})();
```

- [ ] **Step 2: Script tag** — in `Store/index.html` insert `<script src="/js/featured.js?v=1"></script>` immediately **before** the `store.js` tag.

- [ ] **Step 3: Append CSS**

```css
/* === Featured === */
.carousel { position: relative; border-radius: 16px; overflow: hidden; border: 1px solid var(--border-hover); margin-bottom: 28px; min-height: 220px; background: var(--bg-card); }
.slide { position: absolute; inset: 0; display: flex; align-items: center; opacity: 0; transition: opacity 0.6s ease; pointer-events: none; }
.slide.active { position: relative; opacity: 1; pointer-events: auto; }
.slide-image { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.55; }
.slide-body { position: relative; padding: 32px 36px; max-width: 560px; }
.slide-off { display: inline-flex; flex-direction: column; align-items: center; background: var(--accent); color: #fff; border-radius: 10px; padding: 6px 12px; margin-bottom: 12px; line-height: 1.1; }
.slide-off strong { font-size: 1.3rem; }
.slide-off span { font-size: 0.7rem; letter-spacing: 0.1em; }
.slide-title { font-family: 'Cinzel', serif; font-size: 1.7rem; margin: 0 0 8px; }
.slide-text { color: var(--text-dim); margin: 0 0 16px; line-height: 1.5; }
.carousel-dots { position: absolute; bottom: 12px; right: 16px; display: flex; gap: 6px; }
.dot { width: 9px; height: 9px; border-radius: 50%; border: none; background: rgba(255, 255, 255, 0.3); cursor: pointer; padding: 0; }
.dot.active { background: var(--accent); }
.featured-layout { display: grid; grid-template-columns: minmax(0, 1fr) 280px; gap: 28px; }
.top-sellers { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.top-seller { display: grid; grid-template-columns: 24px 1fr; gap: 6px; align-items: center; }
.top-rank { font-family: 'Cinzel', serif; font-weight: 700; color: var(--text-dim); text-align: center; }
.rank-1 .top-rank { color: var(--gold); }
.rank-2 .top-rank { color: var(--silver); }
.rank-3 .top-rank { color: var(--bronze); }
.top-sold { grid-column: 2; color: var(--text-dim); font-size: 0.75rem; padding-left: 4px; }
@media (prefers-reduced-motion: reduce) { .slide { transition: none; } }
```

- [ ] **Step 4: Check it in the preview** (local Hub + `serve.py`, as in Task 6 Step 5): `#featured` shows the banner carousel from the local config, rotating every 6 s and pausing on hover; dots switch slides; "Browse store" opens the Mystery Boxes tab; "New & featured" and the side "Featured" list render; Top sellers shows "No sales yet." on a fresh DB or the best sellers once purchases exist; switching tabs and back does not start a second timer (watch rotation speed). No console errors.

- [ ] **Step 5: Commit**

```bash
git add Store/js/featured.js Store/index.html Store/css/store.css
git commit -m "feat(store): featured tab with banner carousel and top sellers

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```

---

## Task 8: Website — Limited tab

**Files:**
- Create: `$WEB/Store/js/limited.js`
- Modify: `$WEB/Store/index.html` (script tag before `store.js`), `$WEB/Store/css/store.css` (append "Limited")

**Interfaces:**
- Consumes: `Store.state.limited` (`{id, name, description, startTime, endTime (epoch ms), theme:{icon, accentColor}, urgency:{enabled, thresholdHours, message}, products:[product with limited{totalStock, remainingStock, maxPerPerson, userPurchased}], stats:{itemsAvailable, totalStockLeft, playersCurrentlyShopping, itemsPurchased}, userPurchases:[{productId, productName, productImage, quantityOwned, maxAllowed}]}`), `StoreApi.limitedStats()`, `Store.reload`, `Products.card`, `StoreModel.countdownParts/pad2/safeColor/formatCoins`, `STORE_CONFIG.STATS_POLL_MS`.
- Produces: global `Limited` with `show()` and `hide()`.

- [ ] **Step 1: Write `Store/js/limited.js`**

```js
/*
 * Elderos store — Limited tab: event header with countdown, live stats, products, your purchases.
 */
const Limited = (() => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    let tick = null;
    let poll = null;

    function stop() {
        if (tick) clearInterval(tick);
        if (poll) clearInterval(poll);
        tick = null;
        poll = null;
    }

    function renderStats(stats) {
        const s = stats || {};
        const items = [
            ['Items available', s.itemsAvailable],
            ['Stock left', s.totalStockLeft],
            ['Players shopping', s.playersCurrentlyShopping],
            ['Items purchased', s.itemsPurchased],
        ];
        $('event-stats').replaceChildren(...items.map(([label, value]) => {
            const box = Store.el('div', 'event-stat');
            box.appendChild(Store.el('strong', null, StoreModel.formatCoins(value)));
            box.appendChild(Store.el('span', null, label));
            return box;
        }));
    }

    function renderCountdown(ev) {
        const end = Number(ev.endTime) || 0;
        const left = end - Date.now();
        if (left <= 0) {
            stop();
            Store.reload({ quiet: true }); // the event ended: rebuild tabs without it
            return;
        }
        const c = StoreModel.countdownParts(left);
        const parts = [[c.days, 'Days'], [c.hours, 'Hrs'], [c.minutes, 'Min'], [c.seconds, 'Sec']];
        $('event-countdown').replaceChildren(...parts.map(([v, label]) => {
            const box = Store.el('div', 'cd-part');
            box.appendChild(Store.el('strong', null, StoreModel.pad2(v)));
            box.appendChild(Store.el('span', null, label));
            return box;
        }));
        const u = ev.urgency || {};
        const threshold = (Number(u.thresholdHours) || 48) * 3600 * 1000;
        const urgent = u.enabled !== false && left <= threshold;
        $('limited-urgency').hidden = !urgent;
        if (urgent) $('limited-urgency').textContent = u.message || 'EVENT ENDING SOON!';
    }

    function renderPurchases(list) {
        const wrap = $('event-purchases-wrap');
        const rows = Array.isArray(list) ? list.filter((x) => Number(x.quantityOwned) > 0) : [];
        wrap.hidden = rows.length === 0;
        $('event-purchases').replaceChildren(...rows.map((x) => {
            const li = Store.el('li', 'event-purchase');
            if (typeof x.productImage === 'string' && x.productImage) {
                const img = Store.el('img', 'mini-icon');
                img.alt = '';
                img.src = x.productImage;
                li.appendChild(img);
            }
            li.appendChild(Store.el('span', null, x.productName || x.productId));
            li.appendChild(Store.el('strong', null, Number(x.maxAllowed) > 0 ? `${x.quantityOwned}/${x.maxAllowed}` : String(x.quantityOwned)));
            return li;
        }));
    }

    function show() {
        stop();
        const ev = Store.state.limited;
        if (!ev) {
            Store.go('featured');
            return;
        }
        const view = $('view-limited');
        view.style.setProperty('--event-accent', StoreModel.safeColor(ev.theme && ev.theme.accentColor, '#a855f7'));
        const icon = $('event-icon');
        const iconUrl = ev.theme && ev.theme.icon;
        icon.hidden = !(typeof iconUrl === 'string' && iconUrl);
        if (!icon.hidden) icon.src = iconUrl;
        $('event-name').textContent = ev.name || 'Limited event';
        $('event-description').textContent = ev.description || '';
        renderStats(ev.stats);
        $('limited-grid').replaceChildren(...(Array.isArray(ev.products) ? ev.products : [])
            .map((p) => Store.productById(p.id) || p).map(Products.card));
        renderPurchases(ev.userPurchases);
        renderCountdown(ev);
        tick = setInterval(() => renderCountdown(ev), 1000);
        poll = setInterval(async () => {
            try {
                const data = await StoreApi.limitedStats();
                if (data.stats) renderStats(data.stats);
            } catch (e) {
                // keep the last stats; the next poll tries again
            }
        }, (window.STORE_CONFIG && window.STORE_CONFIG.STATS_POLL_MS) || 30000);
    }

    function hide() {
        stop();
    }

    return { show, hide };
})();
```

- [ ] **Step 2: Script tag** — insert `<script src="/js/limited.js?v=1"></script>` immediately before the `store.js` tag.

- [ ] **Step 3: Append CSS**

```css
/* === Limited === */
#view-limited { --event-accent: #a855f7; }
.urgency { background: color-mix(in srgb, var(--red) 15%, transparent); border: 1px solid var(--red); border-radius: var(--radius-md); color: var(--red); font-weight: 700; letter-spacing: 0.08em; padding: 10px 16px; text-align: center; margin-bottom: 14px; animation: pulse 2s ease-in-out infinite; }
.event-card {
    display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 18px; margin-bottom: 16px;
    background: linear-gradient(135deg, color-mix(in srgb, var(--event-accent) 18%, var(--bg-card)), var(--bg-card));
    border: 1px solid color-mix(in srgb, var(--event-accent) 45%, transparent); border-radius: 16px; padding: 22px;
}
.event-icon { width: 56px; height: 56px; object-fit: contain; }
.event-text h2 { font-family: 'Cinzel', serif; font-size: 1.4rem; margin: 0 0 4px; color: var(--event-accent); }
.event-text p { color: var(--text-dim); margin: 0; }
.countdown { display: flex; gap: 8px; }
.cd-part { display: grid; justify-items: center; min-width: 54px; background: rgba(0, 0, 0, 0.3); border-radius: 10px; padding: 8px 6px; }
.cd-part strong { font-family: 'JetBrains Mono', monospace; font-size: 1.3rem; }
.cd-part span { color: var(--text-dim); font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.08em; }
.event-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 22px; }
.event-stat { display: grid; gap: 2px; background: var(--bg-card); border: 1px solid var(--border-hover); border-radius: 12px; padding: 12px 14px; }
.event-stat strong { font-size: 1.3rem; color: var(--event-accent); }
.event-stat span { color: var(--text-dim); font-size: 0.78rem; }
.event-purchases { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.event-purchase { display: grid; grid-template-columns: 36px 1fr auto; align-items: center; gap: 10px; background: var(--bg-card); border: 1px solid var(--border-hover); border-radius: 10px; padding: 8px 12px; }
#event-purchases-wrap { margin-top: 28px; }
```

- [ ] **Step 4: Check it in the preview**

The repo's event ended in March, so test with an **active** event in the local Hub's working copy only: in `$HUB/assets/store/store-config.yaml`, temporarily change `limited_event.startTime` to yesterday and `endTime` to 3 days from now (ISO, `Z`), and the two limited products' `limited.eventStart/eventEnd` the same way. Restart the local Hub. Then:
- the Limited tab appears with a pulsing dot; the header shows name, description, accent colour, and a ticking DD:HH:MM:SS countdown;
- with `endTime` under 48 h away the "EVENT ENDING SOON!" banner shows;
- 4 stats render; limited products show stock bars and "MAX n";
- logged in (log in via the navbar to a local test account) after buying one limited item through the details window + checkout, "Your event purchases" lists it.
Afterwards **restore** the YAML: `git -C "$HUB" checkout -- assets/store/store-config.yaml` and confirm `git -C "$HUB" status --short` is clean.

- [ ] **Step 5: Commit**

```bash
git add Store/js/limited.js Store/index.html Store/css/store.css
git commit -m "feat(store): limited event tab with countdown and live stats

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```

---

## Task 9: Website — Eldercoins tab and both cart panels

**Files:**
- Create: `$WEB/Store/js/eldercoins.js`, `$WEB/Store/js/cart-panels.js`
- Modify: `$WEB/Store/index.html` (two script tags before `store.js`), `$WEB/Store/css/store.css` (append "Eldercoins" and "Cart panels")

**Interfaces:**
- Consumes: `Store.state.packages/balance/products`, `Store.productById/packageById/el/go`, `Carts.*`, `StoreModel.*`, `Products.cartItemsTotal()`.
- Produces:
  - global `Eldercoins` — `show()`, `updateButtons()`, `packageImage(pkg)` → `<img>`
  - global `CartPanels` — `init()`, `render()`, `close()`; calls `Checkout.openItems()` / `Checkout.payWithCard()` when `Checkout` exists.

- [ ] **Step 1: Write `Store/js/eldercoins.js`**

```js
/*
 * Elderos store — Eldercoins tab: package cards (bought by card through Stripe Checkout).
 */
const Eldercoins = (() => {
    'use strict';

    const $ = (id) => document.getElementById(id);

    function packageImage(pkg) {
        const img = Store.el('img', 'package-image');
        img.alt = '';
        img.src = `/assets/eldercoins/package_${Number(pkg.id)}.png`;
        img.addEventListener('error', () => {
            if (!img.src.endsWith('/coins.png')) img.src = '/assets/eldercoins/coins.png';
        }, { once: false });
        return img;
    }

    function applyButton(btn, pkg) {
        const n = Carts.coins.quantity(pkg.id);
        btn.textContent = n > 0 ? `In cart ×${n}` : 'Add to cart';
        btn.dataset.kind = n > 0 ? 'incart' : 'add';
        btn.disabled = n >= Carts.MAX;
    }

    function card(pkg) {
        const el = Store.el('article', pkg.featured ? 'package-card featured' : 'package-card');
        el.dataset.packageId = String(pkg.id);
        const bonus = StoreModel.bonusPercent(pkg);
        if (bonus > 0) el.appendChild(Store.el('span', 'badge badge-bonus package-bonus', `+${bonus}% BONUS`));
        el.appendChild(packageImage(pkg));
        el.appendChild(Store.el('h3', 'package-name', pkg.name || 'Eldercoins'));
        const coins = Store.el('div', 'package-coins');
        coins.appendChild(Store.el('strong', null, StoreModel.formatCoins(StoreModel.packageCoins(pkg))));
        coins.appendChild(Store.el('span', null, 'Eldercoins'));
        el.appendChild(coins);
        if (Number(pkg.bonusTokens) > 0) {
            el.appendChild(Store.el('p', 'package-detail',
                `${StoreModel.formatCoins(pkg.tokens)} + ${StoreModel.formatCoins(pkg.bonusTokens)} bonus`));
        }
        el.appendChild(Store.el('div', 'package-price', StoreModel.formatDollars(pkg.priceCents)));
        const btn = Store.el('button', 'btn btn-coins package-btn');
        btn.type = 'button';
        applyButton(btn, pkg);
        btn.addEventListener('click', () => Carts.coins.add(pkg.id, 1));
        el.appendChild(btn);
        return el;
    }

    function show() {
        const packages = Store.state.packages;
        $('package-grid').replaceChildren(...packages.map(card));
        $('packages-empty').hidden = packages.length > 0;
    }

    function updateButtons() {
        document.querySelectorAll('.package-card').forEach((el) => {
            const pkg = Store.packageById(Number(el.dataset.packageId));
            const btn = el.querySelector('.package-btn');
            if (pkg && btn) applyButton(btn, pkg);
        });
    }

    return { show, updateButtons, packageImage };
})();
```

- [ ] **Step 2: Write `Store/js/cart-panels.js`**

```js
/*
 * Elderos store — the Items and Coins cart panels opened from the header.
 */
const CartPanels = (() => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const PANELS = { items: ['items-cart', 'items-cart-btn'], coins: ['coins-cart', 'coins-cart-btn'] };

    function open(which) {
        Object.entries(PANELS).forEach(([key, [panelId, btnId]]) => {
            const on = key === which && $(panelId).hidden;
            $(panelId).hidden = !on;
            $(btnId).setAttribute('aria-expanded', on ? 'true' : 'false');
        });
        render();
    }

    function close() {
        Object.values(PANELS).forEach(([panelId, btnId]) => {
            $(panelId).hidden = true;
            $(btnId).setAttribute('aria-expanded', 'false');
        });
    }

    function stepper(quantity, onChange) {
        const wrap = Store.el('div', 'qty qty-small');
        const minus = Store.el('button', 'qty-btn', '−');
        minus.type = 'button';
        minus.setAttribute('aria-label', 'Fewer');
        minus.addEventListener('click', () => onChange(quantity - 1));
        const plus = Store.el('button', 'qty-btn', '+');
        plus.type = 'button';
        plus.setAttribute('aria-label', 'More');
        plus.disabled = quantity >= Carts.MAX;
        plus.addEventListener('click', () => onChange(quantity + 1));
        wrap.append(minus, Store.el('span', 'qty-value', String(quantity)), plus);
        return wrap;
    }

    function removeButton(onRemove) {
        const b = Store.el('button', 'icon-btn line-remove', '×');
        b.type = 'button';
        b.setAttribute('aria-label', 'Remove');
        b.addEventListener('click', onRemove);
        return b;
    }

    function renderItems() {
        const lines = Carts.items.lines().map((l) => ({ ...l, product: Store.productById(l.productId) })).filter((l) => l.product);
        $('items-cart-lines').replaceChildren(...lines.map((l) => {
            const li = Store.el('li', 'cart-line');
            const img = Store.el('img', 'mini-icon');
            img.alt = '';
            if (typeof l.product.imageUrl === 'string') img.src = l.product.imageUrl;
            li.appendChild(img);
            const info = Store.el('div', 'line-info');
            info.appendChild(Store.el('span', 'line-name', l.product.name || ''));
            info.appendChild(Store.el('span', 'line-price', `${StoreModel.formatCoins(StoreModel.salePrice(l.product) * l.quantity)} coins`));
            li.appendChild(info);
            li.appendChild(stepper(l.quantity, (q) => {
                const room = Products.maxAddable(l.product) + l.quantity;
                Carts.items.set(l.productId, Math.min(q, room));
            }));
            li.appendChild(removeButton(() => Carts.items.remove(l.productId)));
            return li;
        }));
        const empty = lines.length === 0;
        $('items-cart-empty').hidden = !empty;
        $('items-cart-summary').hidden = empty;
        const total = Products.cartItemsTotal();
        $('items-cart-total').textContent = `${StoreModel.formatCoins(total)} coins`;
        const balance = Store.state.balance;
        $('items-cart-after-row').hidden = balance === null;
        if (balance !== null) $('items-cart-after').textContent = `${StoreModel.formatCoins(balance - total)} coins`;
        const short = balance !== null && total > balance;
        $('items-cart-short').hidden = !short;
        if (short) $('items-cart-short-text').textContent = `You need ${StoreModel.formatCoins(total - balance)} more Eldercoins.`;
        $('items-checkout-btn').disabled = empty || short;
        $('items-checkout-btn').textContent = balance === null ? 'Log in to checkout' : 'Checkout';
    }

    function renderCoins() {
        const lines = Carts.coins.lines().map((l) => ({ ...l, pkg: Store.packageById(l.packageId) })).filter((l) => l.pkg);
        $('coins-cart-lines').replaceChildren(...lines.map((l) => {
            const li = Store.el('li', 'cart-line');
            const img = Eldercoins.packageImage(l.pkg);
            img.className = 'mini-icon';
            li.appendChild(img);
            const info = Store.el('div', 'line-info');
            info.appendChild(Store.el('span', 'line-name', l.pkg.name || 'Eldercoins'));
            info.appendChild(Store.el('span', 'line-price', StoreModel.formatDollars(l.pkg.priceCents * l.quantity)));
            li.appendChild(info);
            li.appendChild(stepper(l.quantity, (q) => Carts.coins.set(l.packageId, q)));
            li.appendChild(removeButton(() => Carts.coins.remove(l.packageId)));
            return li;
        }));
        const empty = lines.length === 0;
        $('coins-cart-empty').hidden = !empty;
        $('coins-cart-summary').hidden = empty;
        const cents = lines.reduce((s, l) => s + l.pkg.priceCents * l.quantity, 0);
        const coins = lines.reduce((s, l) => s + StoreModel.packageCoins(l.pkg) * l.quantity, 0);
        $('coins-cart-total').textContent = StoreModel.formatDollars(cents);
        $('coins-cart-coins').textContent = `${StoreModel.formatCoins(coins)} Eldercoins`;
        $('coins-pay-btn').disabled = empty;
        $('coins-pay-btn').textContent = Auth.isLoggedIn() ? 'Pay with card' : 'Log in to pay';
    }

    function render() {
        renderItems();
        if (typeof Eldercoins !== 'undefined') renderCoins();
    }

    function init() {
        $('items-cart-btn').addEventListener('click', (e) => { e.stopPropagation(); open('items'); });
        $('coins-cart-btn').addEventListener('click', (e) => { e.stopPropagation(); open('coins'); });
        document.querySelectorAll('[data-close-cart]').forEach((b) => b.addEventListener('click', close));
        document.addEventListener('click', (e) => {
            const inside = e.target.closest && e.target.closest('.cart-panel, .cart-btn, .modal');
            if (!inside) close();
        });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
        $('items-cart-getcoins').addEventListener('click', () => { close(); Store.go('eldercoins'); });
        $('items-checkout-btn').addEventListener('click', () => {
            close();
            if (typeof Checkout !== 'undefined') Checkout.openItems();
        });
        $('coins-pay-btn').addEventListener('click', () => {
            if (typeof Checkout !== 'undefined') Checkout.payWithCard();
        });
    }

    return { init, render, close };
})();
```

- [ ] **Step 3: Script tags** — insert, immediately before the `store.js` tag:

```html
    <script src="/js/eldercoins.js?v=1"></script>
    <script src="/js/cart-panels.js?v=1"></script>
```

- [ ] **Step 4: Append CSS**

```css
/* === Eldercoins === */
.coins-hero { text-align: center; margin-bottom: 26px; }
.coins-hero h2 { font-family: 'Cinzel', serif; font-size: 1.6rem; margin: 0 0 16px; }
.coins-points { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.coins-points li { display: grid; gap: 4px; background: var(--bg-card); border: 1px solid var(--border-hover); border-radius: 12px; padding: 14px; }
.coins-points strong { color: var(--text); }
.coins-points span { color: var(--text-dim); font-size: 0.85rem; }
.package-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 16px; }
.package-card {
    position: relative; display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center;
    background: var(--bg-card); border: 1px solid var(--border-hover); border-radius: 14px; padding: 22px 16px 16px;
}
.package-card.featured { border-color: #8b5cf6; box-shadow: 0 0 30px -12px #8b5cf6; }
.package-bonus { position: absolute; top: 12px; right: 12px; }
.package-image { width: 88px; height: 88px; object-fit: contain; }
.package-name { font-size: 1rem; margin: 4px 0 0; }
.package-coins strong { display: block; font-size: 1.4rem; color: var(--gold); }
.package-coins span { color: var(--text-dim); font-size: 0.78rem; }
.package-detail { color: var(--text-dim); font-size: 0.8rem; margin: 0; }
.package-price { font-size: 1.2rem; font-weight: 700; margin: 6px 0 8px; }
.package-btn { width: 100%; margin-top: auto; }
.package-btn[data-kind="incart"] { background: transparent; border: 1px solid #8b5cf6; color: #c4b5fd; }

/* === Cart panels === */
.cart-panel {
    position: fixed; top: 86px; right: 20px; z-index: 150; width: 360px; max-height: calc(100vh - 110px); overflow-y: auto;
    background: var(--bg-card); border: 1px solid var(--border-hover); border-radius: 16px; padding: 18px;
    box-shadow: 0 20px 60px -20px rgba(0, 0, 0, 0.8);
}
.cart-panel-coins { border-color: rgba(139, 92, 246, 0.45); }
.cart-panel-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.cart-panel-head h2 { font-family: 'Cinzel', serif; font-size: 1.05rem; margin: 0; }
.cart-lines { list-style: none; margin: 0 0 12px; padding: 0; display: grid; gap: 8px; }
.cart-line { display: grid; grid-template-columns: 36px 1fr auto auto; align-items: center; gap: 8px; }
.line-info { display: grid; min-width: 0; }
.line-name { font-size: 0.88rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.line-price { color: var(--text-dim); font-size: 0.78rem; }
.qty-small .qty-btn { width: 26px; height: 26px; font-size: 0.95rem; }
.qty-small { margin: 0; gap: 6px; }
.cart-summary { display: grid; gap: 6px; border-top: 1px solid var(--border-hover); padding-top: 10px; margin-bottom: 12px; }
.cart-summary div { display: flex; justify-content: space-between; color: var(--text-dim); font-size: 0.9rem; }
.cart-summary strong { color: var(--text); }
```

- [ ] **Step 5: Check it in the preview** (local Hub has 6 packages in `token_packages`): `#eldercoins` shows the hero, 6 package cards with the launcher's images, "+X% BONUS" where bonus > 0, dollar prices; the Coins button appears in the header; Add to cart → "In cart ×1"; the Coins panel lists packages with steppers, $ total and coin total; the Items panel shows lines, total, "Balance after" when logged in, and the short message + disabled Checkout when the balance is too low; clicking outside or Escape closes panels; both carts survive a reload. No console errors.

- [ ] **Step 6: Commit**

```bash
git add Store/js/eldercoins.js Store/js/cart-panels.js Store/index.html Store/css/store.css
git commit -m "feat(store): eldercoins tab and item/coin cart panels

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```

---

## Task 10: Website — checkout (items and card) and the checkout result pages

**Files:**
- Create: `$WEB/Store/js/checkout.js`, `$WEB/Store/js/checkout-result.js`
- Modify: `$WEB/Store/index.html` (script tag before `store.js`), `$WEB/Store/checkout-success.html` (script tag), `$WEB/Store/css/store.css` (append "Checkout" + "Mobile")

**Interfaces:**
- Consumes: `StoreApi.purchaseBatch/createCheckout/checkoutStatus/openLogin`, `Carts.*`, `Store.state/setBalance/reload/reloadLimited/productById/el`, `Products.cartItemsTotal()`, `StoreModel.*`, `CartPanels.close()`, `STORE_CONFIG.CHECKOUT_POLL_MS/CHECKOUT_POLL_TRIES`.
- Produces: global `Checkout` with `init()`, `openItems()`, `payWithCard()`.

- [ ] **Step 1: Write `Store/js/checkout.js`**

```js
/*
 * Elderos store — buying items with Eldercoins (purchase-batch) and paying for coin packages
 * by card (Stripe Checkout redirect). The coin cart is only cleared once the coins arrive
 * (see checkout-result.js).
 */
const Checkout = (() => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const UNAVAILABLE = "Card payments aren't available right now.";
    let busy = false;

    function show(node, text) {
        node.textContent = text;
        node.hidden = false;
    }

    function renderItems() {
        const lines = Carts.items.lines().map((l) => ({ ...l, product: Store.productById(l.productId) })).filter((l) => l.product);
        $('checkout-lines').replaceChildren(...lines.map((l) => {
            const li = Store.el('li', 'checkout-line');
            li.appendChild(Store.el('span', null, `${l.product.name} ×${l.quantity}`));
            li.appendChild(Store.el('strong', null, StoreModel.formatCoins(StoreModel.salePrice(l.product) * l.quantity)));
            return li;
        }));
        const total = Products.cartItemsTotal();
        const balance = Store.state.balance || 0;
        $('checkout-total').textContent = `${StoreModel.formatCoins(total)} coins`;
        $('checkout-balance').textContent = `${StoreModel.formatCoins(balance)} coins`;
        $('checkout-after').textContent = `${StoreModel.formatCoins(balance - total)} coins`;
        $('checkout-confirm').disabled = lines.length === 0 || total > balance;
        return lines;
    }

    function openItems() {
        if (!Auth.isLoggedIn()) {
            StoreApi.openLogin();
            return;
        }
        if (typeof CartPanels !== 'undefined') CartPanels.close();
        $('checkout-form').hidden = false;
        $('checkout-done').hidden = true;
        $('checkout-error').hidden = true;
        const lines = renderItems();
        if (lines.length === 0) return;
        $('checkout-modal').hidden = false;
        $('checkout-confirm').focus();
    }

    function close() {
        $('checkout-modal').hidden = true;
    }

    async function confirm() {
        if (busy) return;
        busy = true;
        const button = $('checkout-confirm');
        button.disabled = true;
        $('checkout-error').hidden = true;
        try {
            const items = Carts.items.lines();
            const data = await StoreApi.purchaseBatch(items);
            Carts.items.clear();
            Store.setBalance(data.newBalance);
            $('checkout-form').hidden = true;
            $('checkout-done').hidden = false;
            $('checkout-done-close').focus();
            Store.reloadLimited();
        } catch (e) {
            if (e.code === 'session_expired') return;
            show($('checkout-error'), e.message);
            Store.reload({ quiet: true }).then(renderItems);
        } finally {
            busy = false;
            if (!$('checkout-form').hidden) button.disabled = false;
        }
    }

    async function payWithCard() {
        if (!Auth.isLoggedIn()) {
            StoreApi.openLogin();
            return;
        }
        if (busy) return;
        const items = Carts.coins.lines();
        if (items.length === 0) return;
        busy = true;
        const button = $('coins-pay-btn');
        const error = $('coins-cart-error');
        button.disabled = true;
        error.hidden = true;
        try {
            const data = await StoreApi.createCheckout(items);
            const url = String(data.checkoutUrl || '');
            if (!url.startsWith('https://checkout.stripe.com/')) throw new StoreApi.ApiError(500, 'bad_url', UNAVAILABLE);
            window.location.assign(url); // the coin cart stays until the coins are credited
        } catch (e) {
            if (e.code === 'session_expired') return;
            const unavailable = e.status === 404 || e.code === 'stripe_not_configured' || e.code === 'web_checkout_not_configured';
            show(error, unavailable ? UNAVAILABLE : e.message);
            button.disabled = false;
        } finally {
            busy = false;
        }
    }

    function init() {
        $('checkout-confirm').addEventListener('click', confirm);
        $('checkout-cancel').addEventListener('click', close);
        $('checkout-close').addEventListener('click', close);
        $('checkout-done-close').addEventListener('click', close);
        $('checkout-modal').addEventListener('click', (e) => { if (e.target === $('checkout-modal')) close(); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('checkout-modal').hidden && !busy) close(); });
    }

    return { init, openItems, payWithCard };
})();
```

- [ ] **Step 2: Write `Store/js/checkout-result.js`**

```js
/*
 * Elderos store — /checkout/success: waits until the Hub has credited the Stripe session.
 */
(() => {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const cfg = window.STORE_CONFIG || {};
    const POLL_MS = cfg.CHECKOUT_POLL_MS || 2000;
    const TRIES = cfg.CHECKOUT_POLL_TRIES || 30;
    const SESSION_RE = /^[A-Za-z0-9_]{1,100}$/;

    function setText(title, text) {
        $('result-title').textContent = title;
        $('result-text').textContent = text;
    }

    function notFound() {
        setText("We couldn't find this payment", "We couldn't find this payment on your account.");
        $('result-actions').hidden = false;
        $('result-spend').hidden = true;
    }

    async function poll(sessionId) {
        for (let i = 0; i < TRIES; i++) {
            try {
                const data = await StoreApi.checkoutStatus(sessionId);
                if (data.credited) {
                    Carts.coins.clear();
                    setText('Eldercoins added!',
                        `+${StoreModel.formatCoins(data.tokensCredited)} Eldercoins added. New balance: ${StoreModel.formatCoins(data.balance)}.`);
                    $('result-actions').hidden = false;
                    return;
                }
            } catch (e) {
                if (e.code === 'session_expired') return;
                if (e.status === 400) {
                    notFound();
                    return;
                }
                // network or server hiccup: keep trying until the time runs out
            }
            await new Promise((r) => setTimeout(r, POLL_MS));
        }
        setText('Almost there',
            "Your payment went through, but the coins haven't arrived yet. They usually appear within a few minutes — refresh this page, or contact us with the reference below.");
        $('result-reference').textContent = `Reference: …${sessionId.slice(-8)}`;
        $('result-reference').hidden = false;
        $('result-actions').hidden = false;
        $('result-spend').hidden = true;
    }

    function init() {
        const sessionId = new URLSearchParams(location.search).get('session_id') || '';
        if (!SESSION_RE.test(sessionId)) {
            notFound();
            return;
        }
        if (!Auth.isLoggedIn()) {
            setText('Log in to see your coins', 'Your payment went through. Log in to the account you paid with to see your Eldercoins.');
            $('result-login').hidden = false;
            $('result-login').addEventListener('click', () => StoreApi.openLogin());
            return;
        }
        poll(sessionId);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
```

- [ ] **Step 3: Script tags**

`Store/index.html`: insert `<script src="/js/checkout.js?v=1"></script>` immediately before the `store.js` tag. Final order must be: `auth, navbar, footer, config, store-api, store-model, carts, products, featured, limited, eldercoins, cart-panels, checkout, store`.

`Store/checkout-success.html`: after `carts.js` add `<script src="/js/checkout-result.js?v=1"></script>`.

- [ ] **Step 4: Append CSS**

```css
/* === Checkout === */
.checkout-line { display: flex; justify-content: space-between; gap: 12px; font-size: 0.92rem; }
.checkout-line strong { color: var(--gold); }
#checkout-done { text-align: center; }
#checkout-done p { color: var(--text-dim); margin: 0 0 18px; }

/* === Mobile === */
@media (max-width: 900px) {
    .featured-layout { grid-template-columns: 1fr; }
    .event-card { grid-template-columns: auto 1fr; }
    .countdown { grid-column: 1 / -1; }
    .event-stats { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 768px) {
    .store-main { padding-top: 96px; }
    .store-title { font-size: 1.5rem; }
    .product-grid, .package-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .coins-points { grid-template-columns: 1fr; }
    .cart-panel { left: 10px; right: 10px; width: auto; top: 80px; }
    .slide-body { padding: 22px; }
    .slide-title { font-size: 1.3rem; }
}
```

- [ ] **Step 5: Check it in the preview**

Local Hub + `serve.py`, logged in as a local test account (navbar login). Give it coins with psql on the **local** DB only: `update accounts set eldercoin_balance = 20000 where username = '<test account>'`.
- Items: add two products, Checkout → the window shows lines, total, balance, balance after → Confirm → "Purchase complete!", Items badge cleared, balance pill lowered.
- Insufficient: set the balance to 0, add an item → the Items panel shows "You need N more Eldercoins" and Checkout is disabled.
- Card: with the local config's `stripe.secret_key` = `sk_test_local_dummy`, Pay with card shows an error message (Stripe rejects the dummy key → Hub `500`) and the coin cart is kept. If the main Hub config has a real `sk_test_` key, Pay with card instead redirects to `checkout.stripe.com` (don't pay; go back).
- Success page: send one signed webhook for this account (Task 2's `webhook_check.py` helpers) with session id `cs_test_local_ui1`, then open `http://127.0.0.1:8721/checkout/success?session_id=cs_test_local_ui1` → "Eldercoins added!" with the right numbers; the coin cart is now empty. `?session_id=bad id` → "We couldn't find this payment". Logged out → "Log in to see your coins".
- `/checkout/cancel` shows the cancelled message and links to `/#eldercoins`.
No console errors.

- [ ] **Step 6: Commit**

```bash
git add Store/js/checkout.js Store/js/checkout-result.js Store/index.html Store/checkout-success.html Store/css/store.css
git commit -m "feat(store): item checkout, Stripe card checkout and result pages

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```

---

## Task 11: Website — navbar "Store" link

**Files:**
- Modify: `$WEB/shared/navbar.js` (desktop right links + mobile menu)
- Modify: every page that loads `navbar.js?v=19` (bump to `v=20`), including the three new Store pages

**Interfaces:** none new. Uses the existing `activeClass(name)` helper in `navbar.js` (it decides the active link from the hostname — read `getActivePage` near the top of `navbar.js` and add `store` for `store.elderos.io` the same way `vote`/`adventurers` are handled).

- [ ] **Step 1: Add the links**

In `buildNavHTML`, in `<div class="nav-right-links">`, insert as the **first** link:

```html
                        <a href="https://store.elderos.io" class="nav-link${activeClass('store')}">Store</a>
```

In `<div class="nav-mobile-menu" id="nav-mobile-menu">`, insert after the News link:

```html
                <a href="https://store.elderos.io" class="nav-link${activeClass('store')}">Store</a>
```

In `getActivePage()` (`shared/navbar.js` near line 25), add `if (host.includes('store')) return 'store';` next to the existing `if (host.includes('vote')) return 'vote';`.

- [ ] **Step 2: Bump the version everywhere**

```bash
F=$(grep -rl "navbar.js?v=19" --include=*.html .); sed -i 's|navbar.js?v=19|navbar.js?v=20|g' $F
grep -rhoE "navbar\.js\?v=[0-9]+" --include=*.html . | sort | uniq -c
node -e "new Function(require('fs').readFileSync('shared/navbar.js','utf8')); console.log('syntax ok')"
```

Expected: every page (25 including the 3 Store pages) shows `navbar.js?v=20`; `syntax ok`.

- [ ] **Step 3: Check in the preview** — `serve.py` for Store: the navbar reads `Wiki · Hiscores · News · [logo] · Store · Adventurers · Creators · Vote`, "Store" is highlighted on the store (on localhost the active-page logic may not match the hostname — then just confirm the link is present), and the mobile menu (narrow the window below 768 px) lists Store after News.

- [ ] **Step 4: Commit**

```bash
git add -A shared/navbar.js $(git diff --name-only)
git commit -m "feat(navbar): add the Store link

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```

(Before committing, `git status --short` must show only `shared/navbar.js` and `.html` files.)

---

## Task 12: Website — end-to-end test (`tools/store-e2e/e2e.mjs`)

**Files:**
- Create: `$WEB/tools/store-e2e/e2e.mjs`, `$WEB/tools/store-e2e/README.md`

**Interfaces:**
- Consumes: the whole site; local Hub on `http://localhost:8084` started from `$HUB` with a config copy where `stripe.webhook_secret = "whsec_local_e2e"` (and `secret_key` non-blank); env `DBPW` (local DB password) for psql; `serve.py` on port 8721.

- [ ] **Step 1: Write `tools/store-e2e/e2e.mjs`**

The CDP harness (Chrome start, `send`, `evaluate`, `waitFor`, console-error capture with `IGNORE`, `step`) is the same as `tools/account-e2e/e2e.mjs` lines 1–88 and 140–150 — copy those parts verbatim, changing `DEBUG_PORT` to `9351`, the profile prefix to `store-e2e-`, and the default `SITE` to `http://127.0.0.1:8721`. Then:

```js
// ---- store-specific helpers ----
import { execFileSync } from 'node:child_process';
const API = 'http://localhost:8084';
const PSQL = 'C:/Program Files/PostgreSQL/18/bin/psql.exe';
const sql = (q) => execFileSync(PSQL, ['-h', '127.0.0.1', '-U', 'elderos_user', '-d', 'elderos_main', '-tAc', q],
  { env: { ...process.env, PGPASSWORD: process.env.DBPW }, encoding: 'utf8' }).trim();

async function signedWebhook(sessionId, accountId, items) {
  const payload = JSON.stringify({ id: 'evt_e2e_' + Math.random().toString(36).slice(2), object: 'event', api_version: '2024-06-20',
    created: Math.floor(Date.now() / 1000), type: 'checkout.session.completed',
    data: { object: { id: sessionId, object: 'checkout.session', payment_status: 'paid', payment_intent: 'pi_e2e',
      metadata: { accountId: String(accountId), items } } } });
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
if (!reg.token) { console.error('register failed', reg.message); process.exit(2); }
const accountId = Number(sql(`select id from accounts where username = '${username}'`));
const balance = () => Number(sql(`select eldercoin_balance from accounts where id = ${accountId}`));
const loginInPage = () => evaluate(`Auth.storeLogin(${js(reg.token)}, ${js(reg.account)}); location.reload(); true`);
const count = (sel) => evaluate(`document.querySelectorAll(${js(sel)}).length`);

try {
  await step('store loads logged out with tabs', async () => {
    await goto('/');
    await waitFor(`document.querySelectorAll('.store-tab').length >= 3`, 'tabs');
    const tabs = await evaluate(`[...document.querySelectorAll('.store-tab')].map(b => b.dataset.tab)`);
    if (tabs[0] !== 'featured' || tabs[tabs.length - 1] !== 'eldercoins') throw new Error('tabs: ' + tabs);
    if (!(await evaluate(`document.getElementById('balance-pill').hidden`))) throw new Error('balance shown logged out');
  });

  await step('category tab: search, world filter, sort', async () => {
    const cat = await evaluate(`Store.state.tabs.find(t => !['featured','limited','eldercoins'].includes(t))`);
    await goto('/#' + cat);
    await waitFor(`document.querySelectorAll('#category-grid .product-card').length > 0`, 'grid');
    const all = await count('#category-grid .product-card');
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
    await goto('/#featured');
    if (await text('items-cart-count') !== '2') throw new Error('badge after reload');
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
    await loginInPage();
    await sleep(500);
    await waitFor(visible('balance-pill'), 'balance pill');
    await click('items-cart-btn');
    await waitFor(visible('items-cart-short'), 'short message');
    if (!(await evaluate(`document.getElementById('items-checkout-btn').disabled`))) throw new Error('checkout enabled');
  });

  await step('item checkout succeeds and updates the balance', async () => {
    sql(`update accounts set eldercoin_balance = 1000000 where id = ${accountId}`);
    await goto('/#featured');
    await waitFor(visible('balance-pill'), 'balance');
    await evaluate(`Checkout.openItems()`);
    await waitFor(visible('checkout-modal'), 'checkout modal');
    await click('checkout-confirm');
    await waitFor(visible('checkout-done'), 'purchase complete');
    if (await evaluate(`Carts.items.count()`) !== 0) throw new Error('cart not cleared');
    const shown = await evaluate(`Number(document.getElementById('balance-amount').textContent.replace(/,/g, ''))`);
    if (shown !== balance()) throw new Error(`balance shown ${shown} vs db ${balance()}`);
  });

  await step('eldercoins tab: add two packages to the coin cart', async () => {
    await goto('/#eldercoins');
    await waitFor(`document.querySelectorAll('.package-card').length > 1`, 'packages');
    await evaluate(`document.querySelectorAll('.package-btn')[0].click(); document.querySelectorAll('.package-btn')[1].click(); true`);
    if (await evaluate(`Carts.coins.count()`) !== 2) throw new Error('coin cart');
    if (await evaluate(`document.getElementById('coins-cart-btn').hidden`)) throw new Error('coins button hidden');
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
    await goto('/checkout/success?session_id=' + session);
    await waitFor(`document.getElementById('result-title').textContent === 'Eldercoins added!'`, 'credited message', 20000);
    if (await evaluate(`Carts.coins.count()`) !== 0) throw new Error('coin cart not cleared');
    if (await signedWebhook(session, accountId, `${ids[0]}:1,${ids[1]}:1`) !== 200 || balance() !== before + expected) {
      throw new Error('re-sent webhook credited again');
    }
  });

  await step('success page with a bad session id', async () => {
    await goto('/checkout/success?session_id=bad%20id');
    await waitFor(`document.getElementById('result-title').textContent.includes("couldn't find")`, 'not found');
  });

  await step('pay with card reaches Stripe when real test keys are configured', async () => {
    await goto('/#eldercoins');
    await evaluate(`document.querySelectorAll('.package-btn')[0].click(); true`);
    const res = await evaluate(`StoreApi.createCheckout(Carts.coins.lines()).then(d => d.checkoutUrl, e => 'ERR ' + e.status + ' ' + e.code)`);
    if (String(res).startsWith('https://checkout.stripe.com/')) return;
    console.log(`  (skipped: local Hub has no real Stripe test key — ${res})`);
  });
} finally {
  sql(`update accounts set eldercoin_balance = 0 where id = ${accountId}`);
}

console.log(problems.length ? `\nConsole problems:\n${problems.join('\n')}` : '\nNo console errors.');
ws.close(); chrome.kill(); rmSync(profile, { recursive: true, force: true });
process.exit(failed || problems.length ? 1 : 0);
```

(`step`, `failed`, `goto`, `visible`, `text`, `click`, `js`, `evaluate`, `waitFor`, `sleep`, `problems`, `createHmac`, `rmSync`, `profile`, `chrome`, `ws` come from the copied harness; make sure the copied `step` sets `failed = true` on failure and prints `PASS`/`FAIL` per step, exactly as the account harness does.)

- [ ] **Step 2: Write `tools/store-e2e/README.md`**

```markdown
# Store site tests

**Unit tests** (pure logic, no browser): `node --test tools/store-e2e/unit.test.mjs`

**End-to-end** — runs `Store/` in headless Chrome against a **local** Hub and the local `elderos_main`,
with the production CSP plus `http://localhost:8084`. Never point it at production.

1. Local Hub from an Elderos-Hub checkout whose `assets/hub_configurations.yaml` points at the local DB and has
   `stripe.webhook_secret: "whsec_local_e2e"` and a non-blank `stripe.secret_key` (a real `sk_test_…` key also
   tests the Stripe redirect; a dummy is fine otherwise):
   `java -jar build/libs/hub.jar --autostart=DATABASE_API,API_SERVICES`, wait for `http://localhost:8084/worlds`.
2. `python tools/store-e2e/serve.py . 8721`
3. `DBPW=<local DB password> node tools/store-e2e/e2e.mjs "C:/Program Files/Google/Chrome/Application/chrome.exe"`

Each run registers one throwaway account (`st…`) and gives it coins in the local DB only.
The Hub allows 3 registrations per IP per hour; restart the local Hub to reset that.
To test the Limited tab, move `limited_event` dates into the future in the local Hub's
`assets/store/store-config.yaml` (and restore it afterwards).
```

- [ ] **Step 3: Run the whole suite**

1. `node --test tools/store-e2e/unit.test.mjs` → all pass.
2. Start the local Hub (config copy per README; DB password via env, never printed), `serve.py` on 8721.
3. Run `e2e.mjs` with `DBPW` set inline from `postgres.conf` (as in Task 2 Step 4).
Expected: every step `PASS`, "No console errors.", exit 0. Then run it once more with an active local event (README) to cover the Limited branch, and restore the YAML.
Stop the Hub and server; delete the Hub worktree's `assets/hub_configurations.yaml` and `assets/ai-knowledge/query-log.tsv`.

- [ ] **Step 4: Commit**

```bash
git add tools/store-e2e/e2e.mjs tools/store-e2e/README.md
git commit -m "test(store): headless end-to-end run against a local Hub

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01C9FkEbFPwq9nJMWgPUXRKG"
```

---

## After the tasks (controller, with the user)

Not implementer tasks — each needs the user's go-ahead (see spec §5 Rollout):
1. User adds the `store` DNS record in Cloudflare; Claude creates the cPanel subdomain `store.elderos.io` (docroot `/home/eldessdm/public_html/store.elderos.io`) through the user's logged-in cPanel tab.
2. Merge both branches; ask before pushing and before the Hub deploy (`py deploy.py --target hub`, dry run first; copy `Elderos-Hub/build/libs/hub.jar` to `Elderos-Deploy/files/hub/` first).
3. VPS Claude prompt: set `stripe.web_success_url` / `stripe.web_cancel_url`, confirm `token_purchases` has `UNIQUE (stripe_session_id)`, insert test `token_packages`, restart the Hub; user confirms the Stripe test-mode webhook endpoint and secret.
4. Website deploy through cPanel.
5. Live acceptance with a throwaway account and the Stripe test card `4242 4242 4242 4242`.
6. Roadmap: mark Phase 3 done; update memory.
