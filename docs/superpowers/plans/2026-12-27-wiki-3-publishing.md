# Wiki part 3: publishing and switch-over — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan
> task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** the deploy session can publish the wiki to `wiki.elderos.io` in one command after a World 1 update, with
everything ready for the owner's switch-over. Nothing in this plan uploads, deploys, merges or pushes.

**Architecture:** the builder's output is uploaded to the existing R2 bucket under `wiki/<version>/`; a pointer object
`wiki/live.json` names the live version and is written last. The existing CDN Worker serves the host
`wiki.elderos.io` from the pointed version. Website `shared/` learns the page key `wiki`; the Hub can lock it.

**Tech Stack:** Python 3 (Deploy: `src/wiki/`, `src/r2_client.py`, boto3, pytest), TypeScript Worker
(`Elderos-Deploy/worker`, `node --test`), vanilla JS/CSS (Website), Java (Hub), Kotlin (Server, one link).

## Global Constraints

- Work only in the `feature/wiki` worktrees: DEP `.worktrees/deploy/wiki`, WEB `.worktrees/website/wiki`,
  SRV `.worktrees/server/wiki`, HUB `.worktrees/hub/wiki` (branch from `master`). Never edit a main checkout.
- NO outward action: no R2 upload, no `wrangler deploy`, no `deploy.py` run against production, no cPanel, no DNS,
  no push, no merge, no server/client start. Tests use fakes (`FakeR2` as in `tests/test_staff_page.py`).
- Never read, print or write secrets (`.env`, tokens, keys). Tools read credentials only through `load_config()`.
- Publishing is all or nothing: the pointer is written only after every object is uploaded and verified.
- The publish tool refuses the sample data: real `--data` and `--art` are required to publish.
- Every page follows `Elderos-Website/SECURITY.md`: no inline scripts or styles, all text escaped.
- The wiki never shows exploit or security details, staff or test commands, unreleased story, placeholder content.
- Brand is "Elderos". Plain English in all docs, skills and messages.
- Root `CLAUDE.md`, the root `.claude/skills/` folder and the deploy runbook are live for every session and are not in
  git: this plan only PREPARES their new text as files under WEB `docs/wiki-rollout/`; they are put in place at
  switch-over.
- Test-first. Commit per task per repo, files by name (SRV has an untracked `.data/overlays/mgen-maps/`).

## Contract: R2 layout and Worker behaviour

```
wiki/live.json                 {"version": "<id>", "publishedAt": "<ISO>", "websiteCommit": "<sha>", "dataSha256": "<hex>"}
wiki/<id>/...                  the built site exactly as the builder wrote it (index.html, w/<slug>/index.html, …)
wiki/<id>/publish.json         {"version", "publishedAt", "websiteCommit", "dataSha256", "pages": {"<slug>": "<sha256 of its index.html>"}}
wiki/<id>/redirects.json       {"<old MediaWiki title, as in index.php?title=>": "<slug>"}
```

- `<id>` is a UTC timestamp `YYYYMMDD-HHMMSS`. Versions sort by name.
- Worker, for host `wiki.elderos.io` only (name from a `[vars]` entry `WIKI_HOST`); all other hosts behave exactly
  as today:
  - GET/HEAD only. Path is percent-decoded once; a path with `..`, a backslash or a NUL gives 400.
  - `/` → `index.html`; a path ending in `/` → that folder's `index.html`; a path whose last part has no dot →
    301 to the same path with `/` added (query kept).
  - `/index.php?title=T` (and `/wiki/T`, `/index.php/T`) → 301 to `/w/<slug>/` when `redirects.json` has `T`
    (spaces and underscores equal, a run counts as one, none at the ends, first letter upper-cased), else to
    `/w/T/` when that page exists, else 301 to `/`.
  - `/T` and `/T/` (one segment without a dot, not `w`, `media`, `assets`, `shared`) → the same lookup; when it
    finds nothing, the rules above and below apply, so it ends on the 404 page. (Added in the final review.)
  - Object key `wiki/<live id>/<path>`. Missing, or a key over 1,024 bytes → the version's `404.html` with status 404.
  - `live.json` and `redirects.json` are read from R2 and kept in memory for at most 30 seconds.
  - Headers: HTML and `search.json` `Cache-Control: no-cache`; everything else `public, max-age=86400`.
    `ETag` + `If-None-Match` → 304. `X-Content-Type-Options: nosniff`, `Referrer-Policy:
    strict-origin-when-cross-origin`, HSTS, and for HTML the same CSP as `Home/.htaccess` (self, Google Fonts,
    `api.elderos.io` for connect, images self + data).
  - No pointer (nothing published yet) → 503 with a plain text line.

---

### Task 1: Builder ready for publishing (DEP, WEB)

**Files:** DEP `src/wiki/*.py`, `tests/`; WEB `Wiki/templates/*`, `Wiki/data/redirects.yaml`, `Wiki/README.md`.

**Produces:** in every build: `404.html`, `redirects.json` (from `Wiki/data/redirects.yaml`; every target slug must
exist or the build stops), `publish-info.json` with `pages` (slug → sha256 of the page's HTML). No `.wiki-build`
marker or other dot-file is part of what a publish would upload: `site.py` exposes
`published_files(out_dir) -> list[Path]`.

- [ ] **Step 1:** the items the part-1 review left for publishing: picture file names URL-encoded in generated
  HTML (`a#b.png`, spaces); Markdown links to `/w/...` in articles are a build problem (use `[[...]]`); only
  pictures an article really shows are copied from its folder (as 2b did for generated pages); table rows with the
  wrong number of cells and every header/navigation-box file error are all reported, not only the first.
- [ ] **Step 2:** `404.html` in the theme (title "Page not found", search box, link home); `redirects.yaml` loader
  (strict, unknown slug = problem) → `redirects.json`; `publish-info.json`; `published_files`.
- [ ] **Step 3:** search box: closes on tab-out and Escape, reopens on focus, `role="combobox"` / `listbox` /
  `option` with `aria-expanded`, `aria-activedescendant`; arrow keys and Enter still work. External JS only.
- [ ] **Step 4:** tests for each; sample and real build still pass; two builds byte-identical. Commit.

### Task 2: Worker serves the wiki host (DEP `worker/`)

**Files:** `worker/src/index.ts` (+ a new `worker/src/wiki.ts`), `worker/wrangler.toml` (`WIKI_HOST` var only; no
route: the owner attaches the domain in the dashboard), `worker/test/*.test.mjs`.

- [ ] **Step 1:** tests first, with an in-memory bucket: every rule of the contract above (index, slash redirect,
  decode, traversal 400, old MediaWiki addresses, 404 page, 304, headers per type, 30-second pointer memory, no
  pointer → 503, HEAD), slugs with `'`, `(`, `)` and `+`; and that every existing CDN test still passes unchanged
  for other hosts (a wiki key is never served through the CDN host; `wiki/` stays 404 there).
- [ ] **Step 2:** implement. `npm test` in `worker/`. Do NOT run `wrangler deploy` or `wrangler login`.
- [ ] **Step 3:** `worker/README` section: what the wiki host does and how to roll back. Commit.

### Task 3: Publish tool (DEP)

**Files:** `tools/publish_wiki.py`, `src/wiki/publish.py`, `src/r2_client.py` (add `list_keys(prefix)`; nothing
else changes for existing callers), `tests/test_wiki_publish.py`.

**Interfaces:** `publish_wiki.py --data FILE --art DIR [--website-repo DIR] [--dry-run]` publishes;
`--list` shows versions and the live one; `--rollback [ID]` points back (default: the one before live);
`--preview` keeps working without credentials. Exit code 0 only when the pointer was written.

- [ ] **Step 1:** source = Website `origin/main` after a fetch, read with `git archive` into a temp folder (the
  working tree is never read or changed), exactly `Wiki/` and `shared/`. `--website DIR` (a checkout, as today) stays
  for `--preview` only.
- [ ] **Step 2:** build → stop on any build problem; refuse without `--data`/`--art`; run the export checker when
  it is reachable (`--checker PATH`, optional) and stop if it fails.
- [ ] **Step 3:** before uploading, print which articles changed since the live version (added / changed / removed
  slugs from `publish.json`, counts for generated pages, names for written ones). `--dry-run` stops here.
- [ ] **Step 4:** upload `published_files` to `wiki/<id>/` in parallel with the right content type (`mimetypes`,
  utf-8 for text) and cache header; verify by listing that every key exists with the right size; only then write
  `wiki/live.json`. Any failure → delete the partial version, leave the pointer alone, exit non-zero with
  "Not published: …".
- [ ] **Step 5:** keep the live version and the two before it; delete older versions after a successful publish.
  `--rollback` refuses an id that does not exist.
- [ ] **Step 6:** tests with `FakeR2` for every path above, including a failure in the middle of the upload and a
  failed verify. Commit.

### Task 4: `wiki` page key, links, lock (WEB, HUB, SRV)

- [ ] **Step 1 (WEB):** `shared/navbar.js` `getActivePage()` and `pageKey()` get `wiki`; the Wiki links (desktop,
  mobile, `shared/footer.js`) open in the same tab, carry `data-page-link="wiki"` and light up on the wiki;
  `shared/lockdown-check.js` knows `wiki`; `shared/shared.css` rule `pl-lock-wiki`. The wiki template loads
  `lockdown-check.js`. Bump `?v=` for every changed shared file on every page that loads it (and in the wiki
  template); update the counts in `Elderos-Website/CLAUDE.md` and add a Wiki section there. Other in-site links to
  the old wiki (`Home/pages/contact.html`, `getting-started.html`) point at real new pages or the wiki home.
- [ ] **Step 2 (HUB):** `LOCKABLE_PAGES` gains `wiki`, and `wiki` joins the default locked list, so the wiki is
  staff-only until the owner unlocks it in the staff panel. Staff panel Pre-launch list shows it (find where the
  list is rendered; Website `Staff/` if it is hard-coded there). Hub tests.
- [ ] **Step 3 (SRV):** the quest window's wiki link (`quests/PlayerQuests.kt:19`,
  `https://wiki.elderos.io/index.php?title=`) points at the new address form `/w/<slug>/` using the builder's slug
  rule (document the rule in one place; a test pins three titles). This is the plan's only game-code behaviour
  change.
- [ ] **Step 4:** tests (`node --test` suites that exist for shared code; Hub; Server). Commit per repo.

### Task 5: The old articles (WEB)

- [ ] **Step 1:** list the 29 MediaWiki articles from the live site (read-only, public pages) and save their text
  under the scratchpad, not in the repo.
- [ ] **Step 2:** for each: is it still true? Check every claim against the code or the export. Table in the
  report: title, verdict (rewrite / covered by a generated page / drop), why.
- [ ] **Step 3:** rewrite the still-true ones as articles in `Wiki/articles/…` in our format (README), with
  `[[links]]`; numbers the game knows come from data blocks, never typed. No pictures copied from the old wiki.
- [ ] **Step 4:** `Wiki/data/redirects.yaml`: every old title → its new page (written or generated), or the wiki
  home when dropped. Build passes. Commit.

### Task 6: Rules, skill, runbook, Hub link list, rollout sheet (WEB `docs/wiki-rollout/`, DEP)

- [ ] **Step 1:** `docs/wiki-rollout/CLAUDE-rule.md`: the root `CLAUDE.md` section "Wiki (keep it current)", modelled
  on the staff-page rule: when a merge changes something players see, update or add its article in the same session
  (Website worktree, commit, push); never publish from a working session; the deploy session publishes.
- [ ] **Step 2:** `docs/wiki-rollout/skills/wiki-writing/SKILL.md`: when to use, article format (points at
  `Wiki/README.md`), tone, data blocks, the data files (`scope.yaml`, `versions.yaml`, `pictures.yaml`,
  `names.yaml`, `redirects.yaml`), pictures and GIFs with the test client, the preview command, and what must never
  be written. Frontmatter as the other project skills (`name`, `description: Use when …`).
- [ ] **Step 3:** `docs/wiki-rollout/runbook-wiki.md`: the section for the `deploying-elderos` runbook — after
  World 1 is verified: export in the main Server checkout (no `-PallowBehind`), checker, art run, `publish_wiki.py
  --dry-run`, then publish; what to do when the export refuses; rollback; clue rewards stay off until the clue file
  can be fetched; a navbar/footer change needs a wiki publish too.
- [ ] **Step 4 (DEP):** `publish_wiki.py --wiki-links OUT` writes the Hub AI's `wiki-links.json` (entity name →
  `/w/<slug>/`) from the build; a test. The runbook says where to commit it.
- [ ] **Step 5:** `docs/wiki-rollout/switch-over.md` for the owner, in order, each line one action and who does
  it: merge order of the five repos, Hub deploy, Worker deploy, attach `wiki.elderos.io` to the Worker in the
  Cloudflare dashboard (exact clicks), first publish, check list, put the three root files in place, backup then
  removal of MediaWiki and its database (owner's yes at that moment). Commit.

### Task 7: Dry run end to end

- [ ] **Step 1:** fresh export → checker → art → `publish_wiki.py` against a local fake bucket folder (a test
  double behind the same interface; no network), then serve that folder through the Worker code locally (node
  harness or `wrangler dev --local` with a local bucket; no login) and fetch: home, an item, a monster, a slug with
  brackets, a picture, search.json, a missing page, three old MediaWiki addresses, a rollback.
- [ ] **Step 2:** lock check in a headless browser against a stub status answer: locked → redirect for visitors,
  page for staff.
- [ ] **Step 3:** report with every command and result; list what could not be tried without the real Cloudflare
  account. Commit nothing but fixes to tests/docs.
