# Account site end-to-end test

Runs the `Account/` pages in headless Chrome against a **local** Hub and local `elderos_main`,
with the production CSP (plus `http://localhost:8084` for the local Hub). Never point it at production.

1. Start a local Hub (from an Elderos-Hub checkout with `assets/hub_configurations.yaml` pointing at the local DB):
   `java -jar build/libs/hub.jar --autostart=DATABASE_API,API_SERVICES` and wait for `http://localhost:8084/worlds` to answer.
2. `python tools/account-e2e/serve.py . 8711`
3. `node tools/account-e2e/e2e.mjs "C:/Program Files/Google/Chrome/Application/chrome.exe"`

Each run registers one throwaway account (`e2e…`). The Hub allows 3 registrations per IP per hour;
restart the local Hub to reset that. The 2FA steps wait for fresh 30-second codes, so a run takes 2–4 minutes.
