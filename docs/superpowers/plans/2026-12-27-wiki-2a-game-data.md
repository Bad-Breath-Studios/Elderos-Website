# Wiki, part 2a: game data export and generated pages: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The wiki gets a page for every item and monster that exists in Elderos, generated from the game's own data, with true drop chances; a hand-written article merges with its generated page.

**Architecture:** A headless tool in the game server writes one JSON file (items, monsters grouped by name into versions, drops with their real chance per kill, loot boxes). The Python builder from part 1 reads that file, applies the scope rule ("only what exists in Elderos"), and generates pages with the same blocks hand-written articles use. No pictures yet: part 2b renders item icons and monster pictures.

**Tech Stack:** Kotlin on Java 21 bytecode (Gradle, `JAVA_HOME=C:/Users/omarn/.jdks/openjdk-25.0.1`), Python 3 (`py`, `pytest`, `markdown`, `pyyaml`), vanilla HTML/CSS/JS.

**Spec:** `docs/superpowers/specs/2026-12-27-wiki-design.md` (section 3, and "Carried over from part 1"). Owner decision 2026-12-27: generated pages cover **only what exists in Elderos**, not everything in the cache.

This plan gives each task an exact contract and concrete test cases, not finished code: the server side has to be written against code the plan author has only surveyed. Implementers read the named files first and write the code test-first.

## Global Constraints

- Brand name is "Elderos", never "ElderOS".
- Three repos, one worktree each, all on branch `feature/wiki`; never edit a main checkout; never merge or push:
  - `SRV=C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/.worktrees/server/wiki` (Task 1 creates it from `main`)
  - `DEP=C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/.worktrees/deploy/wiki` (exists)
  - `WEB=C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/.worktrees/website/wiki` (exists)
- **Never write to the main cache** (`Elderos-Server/.data/cache/packs` in the main checkout) and never run `packCache`, `importLayer` or `importOverlays`. The export only reads. If reading the packs from a worktree needs them copied, copy them into the worktree's own `.data` (read the Server `CLAUDE.md` for how worktrees get their packs) and never touch the main ones.
- Never restart or touch the owner's game server (world 1).
- Read `Elderos-Server/CLAUDE.md` and the `plugin-development` skill before writing server code. Never `log.info()` where the project forbids it; follow the existing command and tool patterns.
- Numbers the game knows are never typed into an article or a template. Everything on a generated page comes from the export.
- Article text and exported text are never trusted as HTML: everything is escaped once before it reaches a page.
- Page addresses `/w/<Title_with_underscores>/`; one shared address space for articles, items and monsters.
- Website rules (`$WEB/SECURITY.md`, `$WEB/CLAUDE.md`): no inline scripts or event handlers; JS writes text through `textContent`; `wiki.css` never adds `.ambient-bg`/`.grain` rules, a `body` background or a `--bg-page` override; colours from `shared/shared.css` variables; bump `wiki.css?v=` / `wiki.js?v=` in `page.html` when those files change.
- The wiki never shows staff or test commands, exploit or security details, or unreleased story. The export must not include NPCs or items that are staff tools, test fixtures or templates (for example item 65534 `template_for_transform`).
- Deploy tests: `py -m pytest tests -q` from `$DEP` (246 passing before this plan). They must stay green after every task.

## The export contract (`wiki-data.json`)

One UTF-8 JSON file, `version` 2 (raised after the final review; the builder refuses any other version and asks for a new export). Field names exactly as below. The exporter stays simple: raw numbers, no formatting, no scope decisions beyond the flags.

```json
{
  "version": 2,
  "generated": "2026-12-27",
  "heldClueTiers": ["elite", "master"],
  "items": [
    {
      "id": 4151, "name": "Abyssal whip", "examine": "A weapon from the abyss.",
      "custom": false,
      "value": 120001, "highAlch": 72000, "lowAlch": 48000,
      "weight": 0.453, "stackable": false, "tradeable": true,
      "slot": "Weapon",
      "bonuses": {"attackStab": 0, "attackSlash": 82, "attackCrush": 0, "attackMagic": 0, "attackRanged": 0,
                  "defenceStab": 0, "defenceSlash": 0, "defenceCrush": 0, "defenceMagic": 0, "defenceRanged": 0,
                  "meleeStrength": 82, "rangedStrength": 0, "magicDamage": 0, "prayer": 0},
      "attackSpeed": 4,
      "requirements": [{"skill": "Attack", "level": 70}],
      "reasons": ["drop"]
    }
  ],
  "monsters": [
    {
      "id": 415, "name": "Abyssal demon", "examine": "A denizen of the Abyss!",
      "custom": false,
      "combat": 124, "hitpoints": 150, "size": 1,
      "levels": {"attack": 97, "strength": 67, "defence": 135, "ranged": 1, "magic": 1},
      "attackBonuses": {"melee": 0, "stab": 0, "slash": 0, "crush": 0, "magic": 0, "ranged": 0, "meleeStrength": 0, "rangedStrength": 0, "magicDamage": 0},
      "defenceBonuses": {"stab": 20, "slash": 20, "crush": 20, "magic": 0, "light": 20, "standard": 20, "heavy": 20},
      "attackSpeed": 4, "statNotes": [], "aggressive": false,
      "immunities": {"poison": false, "venom": false, "venomPoisonOnly": false, "cannon": false, "thrall": false},
      "weakness": {"element": "Fire", "percent": 40},
      "slayer": {"level": 85, "xp": 150.0, "categories": ["Abyssal demons"]},
      "placed": true,
      "dropTable": "real", "moreLoot": false,
      "drops": [
        {"itemId": 25775, "item": "Abyssal ashes", "min": 1, "max": 1, "perKill": 1.0, "kind": "always", "noted": false, "label": "ALWAYS"},
        {"itemId": 4151, "item": "Abyssal whip", "min": 1, "max": 1, "perKill": 0.001953125, "kind": "main", "noted": false, "label": "RARE"},
        {"itemId": 13507, "item": "Ensouled abyssal head", "min": 1, "max": 1, "perKill": 0.04, "kind": "tertiary", "noted": false, "label": ""}
      ]
    }
  ],
  "boxes": [
    {"itemId": 50450, "item": "Mystery box", "table": "mystery_box", "clueTier": null,
     "loot": [{"itemId": 995, "item": "Coins", "min": 1000, "max": 5000, "perRoll": 0.25, "noted": false}]}
  ]
}
```

Rules:

- **items**: every item `ItemListExport.isListed` would list, minus noted items (`isCert`) and minus ids that are templates or test fixtures. `slot`, `bonuses`, `attackSpeed` are `null` for items that cannot be worn; `bonuses` is `null` when every bonus is 0 and the item is not wearable. `weight` in kilograms. `tradeable` from the real rule (`TradeRules.canTrade`), not the raw flag. `custom` = id 50000-59999. `reasons` lists why a player can get it, any of: `"drop"` (in any monster's drops), `"loot"` (in any box's loot), `"shop"` (sold by a shop), `"custom"`, `"code"` (a fight gives it in code). An empty list means the exporter found no source. `"drop"` and `"loot"` count every monster and box in the file; whether players can get to that monster or box is the builder's scope rule, computed to a fixed point: monsters, then boxes, then items. `"shop"`, `"custom"` and `"code"` are enough by themselves.
- **monsters**: one entry per NPC id that has a combat level above 0 and a real name. `placed` = the NPC stands on the map (the editor's spawn data as the server loads it). `dropTable` is `"real"`, `"remains"` (remains-only table), `"code"` (code decides the loot: a table that is shared out by what each player did, or no table at all; `drops` is empty) or `"none"` (falls back to bones, or leaves nothing: `drops` then holds what really drops, possibly empty). Drops are looked up by the **exact id**, never by name. `perKill` comes from `DropEngine.rates(table, 0.0)` (`perRoll`, which already includes the roll count); rows held by `DropGate` at startup are left out the same way the live game leaves them out. `kind` is `"always"`, `"main"` or `"tertiary"`. `label` is the table's rarity label, `""` when none. `slayer.xp` is the real value (the param is stored x10). `slayer` is `null` when the monster is on no task and has no level requirement. `weakness` is `null` when none.
- **monsters, stats**: `hitpoints` and `attackSpeed` can be `null`. Where a fight sets them in code, the export takes them from the fight's own constants; when no single number is true (health that grows with the players, two speeds) the field is `null` and `statNotes` holds plain sentences built from those constants. A `null` `hitpoints` always has a note; `attackSpeed` is also `null`, without a note, for what never attacks by itself. `attackBonuses.melee` is what melee attacks use. `defenceBonuses.light`, `standard` and `heavy` replace the single `ranged`. `immunities.venomPoisonOnly` is what the Monster Viewer calls "Poison only"; it is never true together with `venom`. `moreLoot`: the fight gives more in code than `drops` has.
- **heldClueTiers**: the clue tiers staff have not finished (`beginner` to `master`); the live game and the export leave out what they drop.
- **boxes**: every loot table that belongs to an item (boxes, chests, caskets), from `LootEngine.rates(table, 0.0)`. `perRoll` is per box opened: the number of rolls is counted in. `clueTier` is the tier whose reward casket the box is, else `null`; a casket is on the wiki exactly when its tier is not in `heldClueTiers`.
- Item names inside `drops` and `loot` are the un-noted item's name; `noted` says whether it comes as a note.
- Sorted by id (items, monsters) and by item id (boxes), so two exports of the same build are byte-identical except `generated`.

## File Structure

```
$SRV/…/WikiExport*.kt                 the export (location decided in Task 1 by the existing tool pattern)
$SRV/docs/mechanics/wiki-export.md    how to run it, what it writes
$DEP/src/wiki/gamedata.py             REWRITTEN: load wiki-data.json, classes, lookups
$DEP/src/wiki/scope.py                which items and monsters get a page; include/exclude file
$DEP/src/wiki/titles.py               page title for every item and monster; clashes
$DEP/src/wiki/numbers.py              rarity and quantity text
$DEP/src/wiki/generate.py             generated monster and item articles (Markdown + blocks)
$DEP/src/wiki/blocks.py               MODIFIED: drops v2, auto info box, versions
$DEP/src/wiki/site.py                 MODIFIED: generated pages, index pages, home, search
$DEP/tools/publish_wiki.py            MODIFIED: --data takes wiki-data.json
$DEP/tests/…                          one test file per module, fixtures in tests/wiki_fixtures/
$WEB/Wiki/data/sample.json            REWRITTEN in the new format (small, hand-made, used when --data is not given)
$WEB/Wiki/data/scope.yaml             include / exclude lists
$WEB/Wiki/templates/wiki.css, wiki.js version switcher, item info box, index pages
$WEB/Wiki/README.md                   new blocks and rules
```

---

### Task 1: The export tool (game server)

**Files:** create the worktree `$SRV`; new Kotlin files for the export; `$SRV/docs/mechanics/wiki-export.md`; tests beside the existing server tests.

**Interfaces — Produces:** a command that writes `wiki-data.json` to a given folder following the contract above, run without a player and without the world loop. Preferred form: a Gradle task `:elderos:exportWikiData` taking `--out <dir>` (pattern: the `packCache` / `importWorldMap` JavaExec tasks in `elderos/build.gradle.kts` with a Clikt main class), built on the small injector `GameServerCachePacker` uses plus the YAML, drop and loot modules.

- [ ] **Step 1: Worktree and survey.** `git -C <ROOT>/Elderos-Server worktree add <ROOT>/.worktrees/server/wiki -b feature/wiki main`. Read `Elderos-Server/CLAUDE.md`, `docs/js5-packs.md`, and: `content/other/commands/ItemListExport.kt`, `api/drops/DropEngine.kt`, `DropLuck.kt`, `DropTableRepository.kt`, `CompiledDropTable.kt`, `api/death/NpcDeath.kt` (the bones fallback), `content/skills/prayer/Remains.kt` (`leaves_nothing.txt`), `api/loot/LootEngine.kt`, `content/interfaces/lootviewer/LootCatalogue.kt`, `content/monsters/MonsterViewer.kt` (`sendDetails`, `isAggressive`), `content/skills/slayer/SlayerNpcIndex.kt`, `TradeRules`, `server/install/GameServerCachePacker.kt` (the headless injector), `api/config/refs/BaseParams.kt`. Find how the server knows which NPCs stand on the map (the editor's spawn data; see `docs/mechanics/npc-spawns.md`) and how shops list their stock (`StoreService`).
- [ ] **Step 2: Decide headless or in-game, by trying.** Build the smallest headless main that loads item and NPC types and the drop tables from the worktree's packs **without** `prepareGame` (it can write to the packs) and prints three known values: item 4151's name, NPC 415's hitpoints, and the number of drop tables. If that works within the read-only rule, continue headless. If a needed piece (spawn data, shops, `DropGate` holds, slayer index) truly cannot be loaded without running scripts, export that piece through the fallback: an admin-only command `::exportwiki` beside `ItemListExport` that writes the same file from the running server (run only on Claude's own test world). Write down in the report which pieces load which way and why. Do not mix silently: the docs file says exactly how the deploy session produces the file.
- [ ] **Step 3: Tests first** (pure functions, no cache needed): building one item entry from a hand-made type (wearable with bonuses and two requirements; a plain stackable; `tradeable` taken from the trade rule); building one monster entry (defaults: unset levels are 1 and hitpoints 10 in the type; slayer xp divided by 10; `weakness` null; `slayer` null); turning a hand-made `CompiledDropTable` into drop rows with `kind` and `perKill` (always row = 1.0; weight 1 of 512 with one roll = 1/512; tertiary rate 25 = 0.04; two rolls double `perKill`); `dropTable` = `remains` / `none` cases including the bones fallback and `leaves_nothing`; JSON writer escapes quotes and backslashes and writes entries sorted by id; `reasons` for an item in a drop, in a box, in a shop, custom, and in none.
- [ ] **Step 4: Implement**, then run the export against the worktree's packs and validate the real file with a small script committed under `$SRV/tools/` (or a test): it parses as JSON; `version` is 1; no duplicate ids; every `drops[].itemId` and `loot[].itemId` exists in `items` or is reported; every `perKill` is > 0; no item named `null`; item 65534 absent; counts printed (items, monsters, placed monsters, monsters with a real table, boxes, items with at least one reason). Compare five entries by hand against the live code or data files and put the comparison in the report: an item with bonuses (4151), a monster with a real table (415), a remains-only monster, a custom monster with a table (50060 or 50095), one box.
- [ ] **Step 5: Docs and commit.** `docs/mechanics/wiki-export.md`: the command, where the file goes, that it only reads, what is not covered (loot decided in code: Barrows chest, Moons chest, Zalcano, Nex share, Nightmare group rolls, awakened revenants, shared Wilderness kills; those pages get a hand-checked table in their article). Run the server's own tests for the touched module. Commit.

### Task 2: Game data loader (builder)

**Files:** rewrite `$DEP/src/wiki/gamedata.py`; `tests/test_wiki_gamedata.py`; `tests/wiki_fixtures/wiki-data.json` (a small hand-made file in the contract format: about 6 items, 6 monster ids across 3 names, 1 box); rewrite `$WEB/Wiki/data/sample.json` in the new format with The Animated Champion's real numbers (from the Task 1 export if it exists by then, else carried from the old sample), and update `tools/publish_wiki.py` so `--data` names a `wiki-data.json`.

**Interfaces — Produces:**
- `Item` (all contract fields, snake_case attributes), `Drop(item_id, item, min, max, per_kill, kind, noted, label)`, `MonsterVersion` (one NPC id's fields), `Box`.
- `Monster(name, versions: list[Version])` where a `Version(label, ids, …stats…, drops)` groups ids of the same name whose stats and drops are identical; labels are `"Level 124"`, with `" (2)"`, `" (3)"` added when two different versions share a level; versions sorted by combat level then first id.
- `GameData.item(name) -> Item | None`, `.item_by_id(id)`, `.monster(name) -> Monster | None`, `.box(name)`, `.items`, `.monsters`, `.boxes`, and `.dropped_by(item_id) -> list[(Monster, Version, Drop)]`, `.found_in(item_id) -> list[Box]`. Name lookups ignore case and outer spaces. Two **items** sharing a name: `item(name)` returns the one with the lowest id and `GameData.duplicate_item_names` lists the rest (Task 4 gives them titles).
- `load_gamedata(path) -> GameData`: every structural fault (not JSON, wrong `version`, missing field, wrong type such as a number where text is expected) is a `WikiError` naming the file and the entry (`items[12]` or the id).

Tests: grouping (three ids, two identical → two versions; identical stats but different drops → separate versions; label clash); `dropped_by` and `found_in`; duplicate item names; each structural fault; the old part 1 tests for lookups still pass in the new format. Existing callers (`blocks._drops`, `site.build` entity check) keep working until Task 3 changes them: keep `monster.drops` meaning the first version's drops if that is the least change, and say so.

### Task 3: Numbers and the drops block

**Files:** create `$DEP/src/wiki/numbers.py`; modify `blocks.py`; tests.

**Interfaces — Produces:**
- `rarity_text(per_kill: float, kind: str) -> str`: `"Always"` for kind `always`; else `"1/N"` with N = 1/per_kill shown as a whole number when it is within 0.5% of one, with one decimal below 100 (`1/12.8`), whole above; `per_kill >= 1` for a non-always row gives `"2.5 per kill"` style text.
- `rarity_class(text_or_per_kill)` keeps the part 1 classes and learns decimals and the per-kill form (per kill ≥ 1 → `always`).
- `quantity_text(min, max, noted) -> str`: `"1"`, `"5–10"`, thousands separators (`"1,000–5,000"`), `" (noted)"` suffix.
- `:::drops Name` renders three tables when present, in order, each under a small heading: "Always", "Drops", "Tertiary"; rows sorted by chance (most common first) then name; a monster with several versions whose drops differ gets one set of tables per version under the version label; a version with no drops renders the sentence "Drops nothing." and remains-only versions render normally. `:::drops Name | Level 124` shows one version. Item names link to their page when the item has one (Task 4 supplies the title lookup through `Context`).
- `:::loot Box name` renders a box's loot table the same way (chance per roll).

Tests: each formatting case above; the block for a one-version monster, a two-version monster with different drops, an unknown version label (problem), an unknown box (problem); escaping of item names.

### Task 4: Scope and titles

**Files:** create `$DEP/src/wiki/scope.py`, `$DEP/src/wiki/titles.py`, `$WEB/Wiki/data/scope.yaml`; tests.

**Interfaces — Produces:**
- `scope.yaml`: `include_items: [names or ids]`, `exclude_items: […]`, `include_monsters: […]`, `exclude_monsters: […]`, each with a comment line saying why an entry is there. Starts with empty lists plus the known code-spawned fights the export cannot see as placed (fill from the Task 1 report).
- `in_scope_items(data, scope) -> list[Item]`: an item gets a page when it has at least one `reason` or is in `include_items`, and is not in `exclude_items`.
- `in_scope_monsters(data, scope) -> list[Monster]`: a monster **version** is kept when any of its ids is `placed` or has `dropTable == "real"` or its name is in `include_monsters`; a monster gets a page when at least one version is kept; `exclude_monsters` wins. Only kept versions are shown.
- An unknown name or id in `scope.yaml` is a build problem (so the file cannot rot).
- `Titles`: gives every in-scope item and monster a page title that passes part 1's `slugify`, deterministically: characters outside the allowed set are mapped (`&` → `and`, `+` → ` plus `, `/` → ` or `, `.` and `,` and `:` and `!` and `?` dropped, accents folded, runs of spaces collapsed); a hand-written article's title always wins its address; an item and a monster with the same title become `Name (item)` and `Name (monster)`; two items with the same name become `Name (id 1234)`; any clash left after that is a build problem naming both. `Titles.for_item(id)`, `.for_monster(name)`, `.page_for(name) -> title | None` (used by drops tables and `[[links]]`).

Tests: each inclusion rule; exclusion wins; unknown scope entries; every mapping; each clash rule; determinism (same input, same titles in any order).

### Task 5: Generated pages

**Files:** create `$DEP/src/wiki/generate.py`; modify `blocks.py` (auto info box, versions); tests.

**Interfaces — Produces:**
- `:::infobox` in an article whose `entity:` names a monster or item, with **no `Name: value` lines of its own for a fact the data has**, is filled from the data: monster → picture line if the article has one, then Combat level, Hitpoints, Attack speed (ticks and seconds), Aggressive, Poisonous immunity, Venom immunity, Slayer level / XP / task when present, Weakness when present, and a collapsible "Combat stats" part with levels and bonuses; item → Examine, Value, High alch, Low alch, Weight, Tradeable, Stackable, Slot, Requirements, and a bonuses part when wearable. Lines the article writes are added after the generated ones; a line whose label equals a generated label replaces it (so an article can correct or reword one row, and the README says to do that only when the game's number is not the whole story).
- A monster with several kept versions renders one info box per version inside a switcher: `<div class="versions">` with a row of `<button class="version-tab" data-version="0">Level 124</button>` and panels `<div class="version-panel" data-version="0">`; the first is shown, the rest carry the `hidden` attribute; no inline handlers (Task 7 adds the script).
- `generated_articles(data, scope, titles, hand_articles) -> list[Article]`: for every in-scope monster and item that no hand-written article claims through `entity:`, an `Article` in category `monsters` or `items`, with `entity` set, a one-sentence `summary` built from data ("Abyssal demon is a level 124 monster." / "Abyssal whip is a weapon." / "… is an item."), and a body made of the same blocks an author would write: `:::infobox`, the examine text as a quote, `## Drops` + `:::drops` for monsters, and for items `## Dropped by` (a table: monster, level, quantity, rarity; most common first) and `## Found in` (boxes) when not empty, `## Loot` + `:::loot` when the item is a box.
- A hand-written article with `entity:` gets nothing generated for that entity, and `:::dropped_by` / `:::found_in` blocks exist so its author can place those tables.
- Generated bodies go through the same `render_article` path as hand-written ones, so one renderer has one set of rules.

Tests: an auto info box for a monster and for an item (exact rows); an article line replacing a generated row; the switcher markup for two versions; a generated monster page and item page built end to end from the fixture and checked for the key markup; an item that is a box; an entity claimed by a hand article is not generated; escaping of an examine text containing `<` and `[[`.

### Task 6: The site with thousands of pages

**Files:** modify `$DEP/src/wiki/site.py`, `tools/publish_wiki.py`; tests.

**Interfaces — Produces:**
- `build(wiki_dir, shared_dir, data, out)` builds hand-written and generated pages together. All part 1 guarantees hold (every problem listed, nothing removed until inputs are known good, marker handling).
- Home page: hand-written categories listed in full as now; `items` and `monsters` shown as two links with counts to index pages `/w/Items/` and `/w/Monsters/`, each an A–Z list (a letter bar, then names in columns). A hand-written article titled "Items" or "Monsters" is a build problem.
- `search.json` holds every page; generated entries carry a short summary. Report the file's size in the build output line (`Built N pages (H written, G generated), search list K kB`).
- Speed: a build with the real export (several thousand pages) finishes in under two minutes on this machine; measure and report. If Markdown conversion per generated page is the cost, cache or bypass it for generated bodies without changing their output.
- `publish_wiki.py --preview DIR --website DIR [--data FILE]`: `--data` is the export file; without it, `Wiki/data/sample.json`. The help text says where the real export comes from.

Tests: fixture build produces hand and generated pages, the two index pages, the home counts, search entries; reserved titles; a generated page that links to an item without a page stays plain text, no problem; a hand article's `[[link]]` to a generated page resolves.

### Task 7: Look and guide (website)

**Files:** `$WEB/Wiki/templates/wiki.css`, `wiki.js`, `page.html` (version bumps), `$WEB/Wiki/README.md`, `$WEB/Wiki/articles/bosses/The_Animated_Champion.md`.

- Version switcher script in `wiki.js` (click and arrow keys, `aria-selected`, toggles `hidden`); styles for tabs, the collapsible stats part (`<details>`), item info box rows, the drops sub-headings, the A–Z index pages, the "Dropped by" table. Phone width must still work.
- The Champion article's info box drops its hand-typed numbers in favour of the auto info box, keeping only the lines the data cannot give (Location, Players, Notable drop, and Max hit, which the game does not store). Its form table and attack table stay hand-written. Check the built page still reads right.
- README: the auto info box, replacing a row, `:::drops Name | version`, `:::loot`, `:::dropped_by`, `:::found_in`, `scope.yaml`, the reserved titles, and where the data comes from.
- Verify by building the sample-data preview and looking at the Champion page, one generated monster page with two versions, one generated item page, and the Items index at 1400 px and 400 px in a browser (headless Chrome is acceptable, as in part 1). Save screenshots beside the report.

### Task 8: The real data, end to end

- Run the Task 1 export from `$SRV`, build the preview with `--data` pointing at it, and report: counts (items and monsters in scope and out, pages generated), build time, `search.json` size, total preview size.
- Open and screenshot ten pages chosen to stress the rules: a boss with a real table; a monster with many versions (Guard or Goblin, whichever is in scope); a remains-only monster; a custom monster; a custom item; a wearable with requirements; a noted-drop item; a box; an item whose name needed title mapping; the Monsters index. List anything that looks wrong and fix what belongs to this plan.
- List for the owner: the twenty monsters and twenty items most likely to be **missing** (obtainable in the game but with no `reason`, or code-spawned and not marked placed), found by comparing against the server's shops, skilling products and boss list by reading, so `scope.yaml` can be filled. Put the proposed additions in `scope.yaml` with their reason comments.
- Do not merge. Show the owner the preview.
