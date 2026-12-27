# Sign-in from the game: tests

- `unit.test.mjs` — the sign-in part of `shared/auth.js` in a fake browser.
  `node --test tools/handoff-e2e/unit.test.mjs`
- `e2e.mjs` — the Account site in headless Chrome against `fake-hub.mjs`: signing in from the link, the menu line and
  the "Confirm it's you" box.
  `node tools/handoff-e2e/e2e.mjs [chrome.exe]` (`PYTHON=<python>` when `py` / `python3` is not the one to use)

Run both from the `Elderos-Website` root.

The page tests need ports **8084** (fake Hub), 8712 (site) and 9355 (Chrome) free, and stop everything they start. With
a real Hub on 8084 they refuse to run: they never talk to a real Hub. Chrome can reach only this machine; the one call
`navbar.js` always makes to `api.elderos.io` (site status) is answered by the fake Hub.
