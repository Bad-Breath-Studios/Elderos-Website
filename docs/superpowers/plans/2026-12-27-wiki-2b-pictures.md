# Wiki part 2b: Item Icons and Monster Pictures Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** every generated item and monster page gets its picture, drawn from the game cache with no hand work.

**Architecture:** the wiki builder (Python, `Elderos-Deploy`) writes a list of the item and NPC ids that are in scope. A new art
tool in `Elderos-Blender` draws those from a private copy of the map editor's dat2 cache and writes PNG files plus a manifest. The
builder takes the manifest in, copies the pictures into the site and shows them in info boxes, tables, lists and search.

**Tech Stack:** Java 25 single-file programs run with the client's `cache` jar and the Blender converter jar (as
`scripts/meshy/icons.sh` does); Python 3 builder with pytest; plain CSS/JS on the website.

## Global Constraints

- Repos and worktrees (branch `feature/wiki` in each; never edit a main checkout; no merge, no push):
  `BL = .worktrees/blender/wiki`, `DEP = .worktrees/deploy/wiki`, `WEB = .worktrees/website/wiki`, all under
  `C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos` (ROOT).
- NEVER write to `ROOT/Elderos-Server/.data/cache/` (any folder in it). Never run `packCache`, `importLayer`, `importOverlays`. Never
  start, stop or restart a game server or MGEN. The art tool reads only its own private copy of `ROOT/Elderos-Server/.data/cache/mgen`.
- Pictures are never committed. They live in an art folder outside git and in the built site.
- Never type a game number into the builder, a template or an article.
- Everything from data is escaped exactly once; no inline scripts, styles or event handlers; website colours only from
  `shared/shared.css` variables; no `.ambient-bg`/`.grain` rules, `body` background or `--bg-page` override; bump `wiki.css?v=` /
  `wiki.js?v=` in `page.html` when those files change.
- Build guarantees stay: all problems collected and reported together; nothing deleted before inputs are known good.
- A build without `--art` works exactly as today (no pictures, no notes about pictures).
- A picture written by hand in an article's info box (`image:` line) always wins over the generated one.
- Brand is "Elderos". Commit trailer: `Co-Authored-By: <your model name> <noreply@anthropic.com>`.
- Do not print or read secrets files (for example `~/.elderos-packer/settings.yaml`).

## Contract: the art folder

Wanted list, written by the builder (`art-wanted.json`):

```json
{"version": 1, "items": [4151, 11802], "monsters": [8061, 50110]}
```

Both lists are sorted, without repeats. `monsters` holds NPC ids (every NPC id of every version in scope, plus each id named as a
target in `Wiki/data/pictures.yaml`).

Art folder, written by the art tool:

```
<art>/items/<id>.png        the inventory icon, 36x32, clear background, exactly as the client draws it (brightness 0.8, outline 1, shadow 0x333333)
<art>/monsters/<id>.png     the monster standing, clear background, trimmed to its bounds plus 8 px, longest side at most 480 px
<art>/art.json              the manifest
<art>/.cache/               the tool's private cache copy (never read by the builder)
```

Manifest (`art.json`):

```json
{"version": 1,
 "items": {"4151": {"file": "items/4151.png", "key": "<sha1>"}},
 "monsters": {"8061": {"file": "monsters/8061.png", "key": "<sha1>", "width": 480, "height": 391, "posed": true}},
 "failed": [{"kind": "monster", "id": 1234, "why": "no models"}]}
```

- `key` = sha1 over the tool's own version string and every cache file the picture was drawn from (definition, models, textures,
  animation frame). A picture whose key is unchanged and whose file exists is not drawn again.
- Every wanted id ends up either under `items`/`monsters` or in `failed`. Keys are decimal strings, sorted numerically; `failed` is
  sorted by kind then id. Two runs on the same cache give a byte-identical manifest and byte-identical PNG files.
- Entries for ids that are no longer wanted are removed from the manifest and their files deleted (only inside `<art>/items` and
  `<art>/monsters`).
- `posed` is false when the standing animation could not be applied (newer animation kind, or none): drawn as modelled.

Picture overrides, written by hand (`WEB/Wiki/data/pictures.yaml`):

```yaml
# NPC id: the NPC id whose picture to show instead. For fights whose look is set by code.
50100: 7286
```

## File Structure

- `BL/scripts/wiki/WikiArt.java` — the art tool (one program: items and monsters), single-file Java like `scripts/meshy/Icons.java`.
- `BL/scripts/wiki/wiki_art.sh` — launcher: makes the private cache copy, finds the jars, runs the tool.
- `BL/scripts/wiki/check_art.py` — checks an art folder against a wanted list and the contract (used as the tool's test).
- `BL/scripts/wiki/README.md` — how to run it, what it reads, known limits.
- `DEP/src/wiki/art.py` — wanted list, manifest loader, picture lookup, copy into the site.
- `DEP/src/wiki/site.py`, `blocks.py`, `render.py`, `gamedata.py`, `tools/publish_wiki.py` — take pictures in and show them.
- `DEP/tests/test_wiki_art.py`, `DEP/tests/wiki_fixtures/art/` — tests and a tiny art folder (two 36x32 PNGs, one monster PNG).
- `WEB/Wiki/templates/wiki.css`, `wiki.js`, `page.html`, `WEB/Wiki/README.md`, `WEB/Wiki/data/pictures.yaml`.

---

### Task 1: Art tool — item icons

**Files:** Create `BL/scripts/wiki/WikiArt.java`, `wiki_art.sh`, `check_art.py`, `README.md`. Read first: `BL/CLAUDE.md`,
`BL/scripts/meshy/icons.sh`, `BL/scripts/meshy/Icons.java`,
`ROOT/Elderos-Client/cache/src/main/java/net/runelite/cache/item/ItemSpriteFactory.java` and its test (shows the providers).

**Interfaces — produces:**
- `wiki_art.sh <wanted.json> <art dir>`; env `CACHE` (default `ROOT/Elderos-Server/.data/cache/mgen`), `CACHE_JAR`, `JAVA` as in
  `icons.sh`. Exit 0 when every wanted id is drawn or listed in `failed`; exit 1 with a plain message on a missing cache, missing
  jar or unreadable wanted list. Prints one summary line: `Art: I icons (D drawn, K kept), M monsters (D drawn, K kept), F failed`.
- The art folder and manifest exactly as in the contract (this task: `items` and `failed`; `monsters` stays `{}` and wanted
  monsters are ignored until Task 2).
- `py check_art.py <wanted.json> <art dir>` prints `OK` or every violation and exits 1.

- [ ] **Step 1: cache copy.** The launcher copies the `CACHE` folder's files to `<art>/.cache/` when a file is missing there or
  differs in size or modified time (compare first, copy only what changed), then the tool opens only the copy. It never opens a
  file under `Elderos-Server` for writing. If MGEN rewrites the source during the copy (size changes between two looks one second
  apart), stop with a message to try again.
- [ ] **Step 2: write `check_art.py` first** (it is the test): manifest version and shape; every wanted item id present or failed;
  each file exists, is a PNG of 36x32 with an alpha channel and at least 12 non-clear pixels; no files in `items/` that the manifest
  does not name; sort order. Run it against an empty folder and see it fail for the right reason.
- [ ] **Step 3: draw icons** with the client's own `ItemSpriteFactory.createSprite(itemProvider, modelProvider, spriteProvider,
  textureProvider, itemId, quantity 1, border 1, shadowColor 0x333333, noted false)` over providers that read the cache copy. Noted
  items (those with a note template) and placeholder items resolve through the item definition the way the client does: check with
  a noted id and say in the report what the factory needs for it. An item with no inventory model goes to `failed`.
- [ ] **Step 4: keys and incremental runs.** Compute `key` as in the contract; skip unchanged pictures; remove unwanted ones.
- [ ] **Step 5: verify.** Wanted list of 40 ids chosen to cover: plain (4151 Abyssal whip), stackable coins (995), a noted item, a
  textured item, a recoloured item, custom items from each custom model range (ids 50000+, one with a model id of 100000 or more),
  an id that does not exist. Run twice: second run draws 0. Checksums of all files equal between runs after deleting the folder
  (except `.cache`). `check_art.py` says OK. Put the 40 icons side by side in one sheet at 4x (a scratch file, not committed), look
  at it with the Read tool and compare at least five with how the item looks in the game's own item sheets or the client; say in
  the report which ones you compared and how.
- [ ] **Step 6: timing.** Draw 1,400 icons (take ids from `ROOT/.worktrees/server/wiki/build/wiki/wiki-data.json`, items that have
  a reason); report seconds, failures by reason, and total size.
- [ ] **Step 7: README, commit** in BL.

### Task 2: Art tool — monster pictures

**Files:** Modify `BL/scripts/wiki/WikiArt.java`, `check_art.py`, `README.md`. Read first: `BL/scripts/meshy/CardArt.java` (the
drawing, lighting and posing to reuse — copy the code in, do not import it), `NpcDefinition` and `NpcLoader` in the client's cache
module.

**Interfaces — produces:** `monsters` entries and `monsters/<id>.png` per the contract.

- [ ] **Step 1: extend `check_art.py` first:** monster files exist, PNG with alpha, longest side at most 480, at least 2% of
  pixels non-clear, `width`/`height` match the file, `posed` is a bool.
- [ ] **Step 2: build the model from the NPC definition:** its models merged; `recolorToFind/Replace` and retextures applied;
  `widthScale`/`heightScale` applied (128 = normal). An NPC that is a multi-form holder with no models of its own goes to `failed`
  ("no models") — do not guess a form.
- [ ] **Step 3: pose** with one frame (40% in) of the NPC's standing animation, as `CardArt.pose` does. When the sequence is of the
  newer (skeletal) kind or missing: draw as modelled and set `posed: false`.
- [ ] **Step 4: textures.** `CardArt` paints only face colours. Textured faces must not come out black or missing: paint each with
  its texture's average colour (read from the texture definition/sprite), lit the same way. If true texture mapping is cheap with
  the client's classes, do that instead and say so. Faces that the client hides (render type 2 or 3 without a texture, alpha above
  150) stay hidden as in `CardArt`.
- [ ] **Step 5: view and size.** Front-quarter view: yaw 20°, pitch 10° unless a look at the results shows a better common pair
  (one pair for all). Draw at 960, trim to bounds plus padding, scale down with a good filter so the longest side is at most 480.
- [ ] **Step 6: verify.** Wanted monsters: Goblin 3029, Cow, Man, General Graardor 2215, Vorkath 8061, Zulrah 2042, Cerberus 5862,
  Kalphite Queen 963, Abyssal Sire, The Animated Champion 50110-50113, a world boss 50100, Duke Sucellus, one of the Moons, TzTok-Jad
  3127, a recoloured and a scaled NPC of your choice, a nonexistent id. Run twice (second run draws 0), delete and compare
  checksums, `check_art.py` OK. Look at every picture with the Read tool. In the report give a table: id, name, posed, textured
  faces, verdict (good / usable / bad and why).
- [ ] **Step 7: full run** over every monster id in scope (the builder's wanted list is not there yet: take every monster in the
  export with `placed` true or `dropTable` of `real` or `code`); report counts of posed, not posed, failed by reason, seconds, size.
- [ ] **Step 8: README (limits: unposed list, textures), commit** in BL.

### Task 3: Builder — wanted list and taking pictures in

**Files:** Create `DEP/src/wiki/art.py`, `DEP/tests/test_wiki_art.py`, `DEP/tests/wiki_fixtures/art/`. Modify `site.py`,
`gamedata.py`, `tools/publish_wiki.py`. Create `WEB/Wiki/data/pictures.yaml` (comment header only).

**Interfaces — produces:**
- `py tools/publish_wiki.py --art-list FILE --website DIR --data FILE` writes the wanted list for the current scope and prints
  `Art list: I items, M monsters`. It builds nothing and needs no `--preview`.
- `py tools/publish_wiki.py --preview DIR --website DIR --data FILE --art ARTDIR` builds with pictures.
- `art.wanted(data, scope, pictures) -> dict`; `art.load(folder) -> Art` (strict: version 1, shapes, files exist inside the
  folder, names match `items/<id>.png` / `monsters/<id>.png`, no path leaving the folder); `Art.item(id) -> str | None` and
  `Art.monster(id) -> Picture | None` (`url`, `width`, `height`), where urls are `/w/img/items/<id>.png` and
  `/w/img/monsters/<id>.png`; `art.load_pictures(path) -> dict[int, int]` for `pictures.yaml` (unknown ids are build problems).
- `site.build(..., art: Art | None = None)`. With art: every in-scope item id and monster id must be in the manifest or its
  `failed` list, else one build problem per kind naming up to ten ids ("run the art tool again"). Pictures are copied into
  `out/w/img/…` only for ids in scope, after all checks pass. `item.icon` is set from the art. The output line gains
  `, P pictures`; when the manifest lists failures for in-scope ids a note line follows: `Note: no picture for N items, M monsters`.
- A monster version's picture: the first of its NPC ids (lowest first) that has a picture, after applying `pictures.yaml`.
- `search.json` entries gain `i` (the icon url) for item pages that have one. Nothing else in the file changes.

- [ ] **Step 1: tests first** in `test_wiki_art.py`: wanted list content and order for the fixture data and scope; `pictures.yaml`
  targets included; strict loader refusals (wrong version, a `file` of `../x.png`, missing file, non-PNG signature, id key not a
  number); in-scope id absent from the manifest is a problem and nothing is deleted or written; failed ids build with the note;
  out-of-scope pictures are not copied; a build without `--art` is byte-identical to today's for the sample data.
- [ ] **Step 2: implement, run the whole suite** (`py -m pytest tests -q`, 578 before this task).
- [ ] **Step 3: real run:** write the wanted list from the real export
  (`ROOT/.worktrees/server/wiki/build/wiki/wiki-data.json`), run `BL/scripts/wiki/wiki_art.sh` on it into
  `C:/Users/omarn/AppData/Local/Temp/claude/s/846903789117/scratchpad/wiki-art`, build with `--art`; report both lines and timings.
- [ ] **Step 4: commit** in DEP and WEB.

### Task 4: Showing the pictures

**Files:** Modify `DEP/src/wiki/blocks.py`, `render.py`, `site.py`, tests; `WEB/Wiki/templates/wiki.css`, `wiki.js`, `page.html`,
`WEB/Wiki/README.md`. Read first: `WEB/CLAUDE.md` (Technology, Page Background, Security), `WEB/SECURITY.md`.

- [ ] **Step 1: info box.** Item pages: the icon in `.infobox-image`, shown at 3x (108x96) with `image-rendering: pixelated`.
  Monster pages: each version's box shows that version's picture with real `width`/`height` attributes and `loading="lazy"` on all
  but the first version; alt text is the monster's name plus the version label. A hand `image:` line wins for every version. No
  picture: no empty slot.
- [ ] **Step 2: icons beside item names** in drops tables, `:::dropped_by` rows for items, `:::found_in`, box loot tables, `:::table`
  cells that are a single `[[item link]]`, the Items A–Z list, and search results (from `i`, set with DOM properties, never
  `innerHTML`). Icons are 36x32 files shown at their real size in tables (a fixed 36x32 box so rows do not jump) and with
  `loading="lazy"`; `alt=""` because the name follows. The Monsters A–Z list stays text.
- [ ] **Step 3: tests** for each place: escaped urls, hand picture wins, no picture → no `<img>`, lazy rule, search field.
- [ ] **Step 4: look.** Real build with art; screenshots at 1400 and 400 px (headless Chrome, as earlier tasks: serve the output on
  a port in 8960-8969 and stop it by PID) of Vorkath, Goblin, The Animated Champion, Abyssal whip, Bag full of gems, the Items
  list, and a search result; look at each. Page weight of Vorkath (HTML plus pictures actually loaded) in the report.
- [ ] **Step 5: README** — how pictures get onto pages, the `image:` override, `pictures.yaml`, the two commands. Bump `?v=`.
  Commit in DEP and WEB.

### Task 5: Real data, by eye

- [ ] **Step 1:** full run: export file → `--art-list` → `wiki_art.sh` → build with `--art`. Record lines, counts, sizes, seconds.
- [ ] **Step 2:** look at 40 item icons and 40 monster pictures chosen across kinds (make contact sheets in scratch; every monster
  with `posed: false` must be on a sheet). List each bad one with id, name and what is wrong.
- [ ] **Step 3:** fix what the tool can fix for a whole class (view, texture colour, scale). For single monsters whose look is set
  by code, add a `pictures.yaml` line with the evidence in a comment. Do not hand-edit pictures.
- [ ] **Step 4:** report for the owner: how many pictures, what is still bad and why, what would fix it.
- [ ] **Step 5:** commit in BL, DEP, WEB as needed.
