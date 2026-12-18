# Store site tests

**Unit tests** (pure logic, no browser): `node --test tools/store-e2e/unit.test.mjs`

**End-to-end** — runs `Store/` in headless Chrome against a **local** Hub and the local `elderos_main`,
with the production CSP plus `http://localhost:8084`. Never point it at production.

1. Local Hub from an Elderos-Hub checkout. Copy `Elderos-Hub/assets/hub_configurations.yaml` to that checkout's
   `assets/` and edit the copy (never commit it, never print it):
   - `database.password` = the local DB password (the `password =` line of `Elderos-Server/database/postgres.conf`)
   - `stripe.secret_key: "sk_test_local_dummy"` — always overwrite; never use the production key locally
     (a real `sk_test_…` key also tests the Stripe redirect; with the dummy that step prints `SKIP`, which is not a failure)
   - `stripe.webhook_secret: "whsec_local_e2e"`
   - `stripe.web_success_url: "http://127.0.0.1:8721/checkout/success"`
   - `stripe.web_cancel_url: "http://127.0.0.1:8721/checkout/cancel"`

   Build with `./gradlew shadowJar`, then
   `java -jar build/libs/hub.jar --autostart=DATABASE_API,API_SERVICES`, and wait for `http://localhost:8084/worlds`.
2. `python tools/store-e2e/serve.py . 8721`
3. `DBPW=<local DB password> node tools/store-e2e/e2e.mjs "C:/Program Files/Google/Chrome/Application/chrome.exe"`
   (Chrome runs at 1366x900; below 1100px wide the navbar switches to the hamburger.)

Each run registers one throwaway account (`st…`) and gives it coins in the local DB only. The
"payment on another account" step inserts a temporary `token_purchases` row for an existing account and
deletes it afterwards (that account's balance is not touched).
The Hub allows 3 registrations per IP per hour; restart the local Hub to reset that.
To test the Limited tab, move `limited_event` dates into the future in the local Hub's
`assets/store/store-config.yaml` (and restore it afterwards).
