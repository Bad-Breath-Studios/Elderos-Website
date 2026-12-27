# Wiki part 2c: Items Made and Gathered Through Skills Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** items players make or gather through skills (logs, ores, fish, bars, potions, bows, runes…) get a wiki page that says how
to get them and what they are used for, read from the game's own tables.

**Architecture:** the server's wiki export gains one new list, `recipes`, with two kinds: `make` (inputs → outputs) and `gather`
(a tree, rock, spot, stall or creature → outputs). It reuses what the in-game Item Itinerary already collects and adds wiki-only
readers for the rest. The builder treats a recipe as a source: an item is in the game when a recipe gives it whose inputs are
themselves in the game. Item pages gain "How to get it" and "Used in" sections.

**Tech Stack:** Kotlin (server export, JDK 25), Python 3 builder with pytest, plain HTML/CSS.

## Global Constraints

- Worktrees (branch `feature/wiki`; never edit a main checkout; no merge, no push): `SRV = .worktrees/server/wiki`,
  `DEP = .worktrees/deploy/wiki`, `WEB = .worktrees/website/wiki`, under `C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos`.
- NEVER write to the main cache (`Elderos-Server/.data/cache/`); never run `packCache`, `importLayer`, `importOverlays`; never start,
  stop or restart a game server. The export only reads:
  `JAVA_HOME="C:/Users/omarn/.jdks/openjdk-25.0.1" ./gradlew :elderos:exportWikiData -PallowBehind` (from SRV).
- Change NO live-game behaviour. In SRV, write code only in the wiki export package
  (`plugins-game/src/main/kotlin/io/elderos/content/wiki/`), its tests, `docs/mechanics/wiki-export.md` and
  `tools/check_wiki_data.py`. In game code the only edits allowed are: `private` → `internal`, or moving a constant/table without
  changing its value, type or evaluation time. List every such edit in the report. The in-game Item Itinerary window must show
  exactly what it shows today. Game bugs you notice are listed for the owner, never fixed.
- Never type a game number or an item list by hand in the export, the builder, a template or an article. A level, XP value, amount
  or item comes from the table the game itself uses. Where the game keeps a number as a private literal inside a handler, expose
  that constant (rule above) or leave the recipe out and list it in the report.
- Only what exists in Elderos. A table that no registered script uses is not exported. A gathering source counts as in the game
  only when its object or NPC is on the map (Task 2 says how).
- The wiki never shows staff or test commands, exploit or security details, unreleased story, or content marked as placeholder or
  sample in the code (daily rewards, battle pass season, mount tack tiers): those are left out and listed for the owner.
- Everything from data is escaped exactly once; no inline scripts, styles or event handlers; website colours only from shared
  variables; bump `wiki.css?v=` / `wiki.js?v=` when those files change.
- Build guarantees stay: all problems collected and reported together; nothing deleted before inputs are known good.
- Brand is "Elderos". Commit trailer: `Co-Authored-By: <your model name> <noreply@anthropic.com>`. Do not print or read secrets files.

## Contract: `wiki-data.json` version 3

Everything of version 2 stays. `version` becomes 3 (the loader accepts only 3). New top-level list `recipes`, and two new values
for `items[].reasons`: `make`, `gather`. New in each item, after `reasons`: `"shops": ["Lumbridge General Store"]`, the names of the
shops that sell it, as the game shows them: sorted, each once, `[]` when none. Only shops whose keeper (or the object that opens them)
stands in Elderos count. The reason `shop` is there exactly when the list is not empty. No prices.

```json
{"kind": "make",
 "skills": [{"skill": "Smithing", "level": 15, "xp": 12.5}],
 "inputs": [{"itemId": 2349, "item": "Bronze bar", "amount": 1}],
 "outputs": [{"itemId": 1205, "item": "Bronze dagger", "min": 1, "max": 1, "chance": null, "leftover": false}],
 "tools": [{"itemId": 2347, "item": "Hammer"}],
 "place": "Anvil",
 "from": null,
 "notes": []}

{"kind": "gather",
 "skills": [{"skill": "Woodcutting", "level": 15, "xp": 37.5}],
 "inputs": [],
 "outputs": [{"itemId": 1521, "item": "Oak logs", "min": 1, "max": 1, "chance": null, "leftover": false}],
 "tools": [],
 "place": "",
 "from": {"kind": "object", "name": "Oak tree", "ids": [10820], "placed": true},
 "notes": []}
```

- `skills`: zero or more; `level` 1-99 (or the skill's real cap), `xp` a number with at most one decimal, 0 when the action gives none.
  Skill names are the game's display names ("Runecraft", "Artifice").
- `inputs[].amount` ≥ 1. A cost in coins is an input (Coins). Bait is an input; a tool is not used up and goes in `tools`.
- `outputs[]`: `min`/`max` per action; `chance` is `null` when the output always comes, else the chance per action as a float in
  (0, 1) — only where the game's table states it (weights); a chance the game computes from level is `null` with a note.
  `leftover` (required) is true for a container or tool handed back and for failure results (burnt food, crushed gem),
  false for everything the action is done to get. Every recipe has at least one output that is not a leftover. The order
  of outputs means nothing.
- `place`: where it is done, as the game names it ("Anvil", "Furnace", "Range or fire", ""); from the game's own text or type name. A
  recipe whose place stands nowhere in Elderos is not in the file.
- `from` (only for `gather`): `kind` `object` or `npc`, `name` its game name, `ids` sorted, each once, `placed` true when at least one id is
  on the map.
- `notes`: short plain sentences built in Kotlin from the game's data (for example "Needs the Malevolent Masquerade unlock.").
- Order: recipes sorted by kind, first skill name, level, first output id, then inputs, then the usual way before a donator's
  extra one, so two exports are byte-identical.
- An item gets reason `make` when a `make` recipe outputs it, `gather` when a `gather` recipe with `from.placed` true outputs it.

## File Structure

- `SRV/.../content/wiki/WikiRecipes.kt` — the model, ordering, JSON writing, reasons.
- `SRV/.../content/wiki/WikiMaking.kt` — `make` recipes: from the Item Itinerary's providers plus XP from the skills' tables.
- `SRV/.../content/wiki/WikiMakingMore.kt` — `make` recipes the Itinerary does not have.
- `SRV/.../content/wiki/WikiGathering.kt` — `gather` recipes. `WikiPlacedObjects.kt` — which object ids are on the map.
- `SRV/.../wiki/WikiExportTest.kt`, `SRV/tools/check_wiki_data.py`, `SRV/docs/mechanics/wiki-export.md`.
- `DEP/src/wiki/gamedata.py` (loader v3), `scope.py` (recipes as sources), `blocks.py` (two new blocks), `generate.py`, tests,
  `tests/wiki_fixtures/wiki-data.json`.
- `WEB/Wiki/data/sample.json`, `scope.yaml`, `Wiki/README.md`, `Wiki/templates/wiki.css`.

---

### Task 1: Export — `make` recipes the game already collects

**Read first:** `SRV/CLAUDE.md`, `ROOT/.claude/skills/plugin-development/SKILL.md`, `SRV/docs/mechanics/wiki-export.md`,
`SRV/docs/mechanics/item-sources.md`, `interfaces/itinerary/ItemSource.kt`, `ItemItinerary.kt`, `providers/SkillSources.kt`,
`providers/CreationSources.kt`, `items/creation/ItemRecipe.kt`, `ItemRecipes.kt`, and the export package.

**Produces:** contract v3 (`version` 3, `recipes`, reason `make`), `WikiRecipes.kt`, `WikiMaking.kt`.

- [ ] **Step 1:** tests first in `WikiExportTest`: recipe ordering is stable; a known smithing recipe (bronze dagger) has the
  level and XP that `MetalType`/`SmithableShape` give; a herblore potion has both inputs; an item-creation recipe (a godsword) has
  its parts; an output item has reason `make`; no recipe has an input or output id that is not an item in the export.
- [ ] **Step 2:** read the Itinerary's `Recipe` sources (make its provider list reachable by visibility only). The Itinerary has no
  XP and simplifies some tables (one row per fletching product, full-dose potions only, dropped tools, dropped tanning cost): for
  smithing, crafting, fletching, herblore and cooking read the skills' own tables directly (`BarType`, `MetalType` ×
  `SmithableShape`, `Crafts.all` and the crafting enums, `Fletchings.all` incl. `set` and `craftingXp`, the herblore enums,
  `CookableFood`, pies, pizzas, wine, `KitchenMixes.all`) so that every row, XP value, tool and cost is there. Use the Itinerary
  only for what has no better table, and then say so per provider in the report.
- [ ] **Step 3:** `SkillSources.kt` types seven levels by hand (cannonball 35, gold tiara 42, molten glass 1, pie shell, pizza 35,
  cake 40, chocolate cake 50). The export must not repeat them: take each from the skill's own constant (expose it), or leave the
  recipe out and list it.
- [ ] **Step 4:** item creation: `ItemRecipes.all` with all skills and XP, tools, costs, `where`, the slayer unlock as a note; a
  recipe's revert is its own `make` recipe when the game really gives the parts back. Add `BURNING_CLAWS` and `VENATOR_BOW`
  (`ItemCreationScript.kt`).
- [ ] **Step 5:** JSON writing, reasons, `check_wiki_data.py` (shape, ids exist, order, version 3), docs. Run the export twice:
  byte-identical; checker OK; main packs checksums unchanged. Report counts per skill and ten spot checks (recipe, value, source
  file:line).
- [ ] **Step 6:** commit in SRV.

### Task 2: Export — gathering

**Read first:** the survey in the workspace (`survey-recipes.md`), `WikiExport.kt` (`placedNpcs`), `docs/js5-packs.md` (map files),
`docs/mechanics/npc-spawns.md`.

**Produces:** `WikiGathering.kt`, `WikiPlacedObjects.kt`, reason `gather`.

- [ ] **Step 1: placed objects.** Find which object (loc) ids stand on the map by reading the map location files from the same
  packs the export already opens (read-only). Elderos maps differ from OSRS, so this decides what exists. If a full read costs more
  than about 20 seconds, cache nothing and say so; if it cannot be done read-only, stop and report (do not fall back to "assume
  placed"). Test: a tree id known to stand in the home area is placed; an id that stands nowhere is not.
- [ ] **Step 2: tests first** for one entry of each kind below, checked against the table's own values.
- [ ] **Step 3: readers**, each from the game's table: trees (`content.tree` object params: level, XP in whole units, product) and
  bird nests where the table is reachable; rocks (`content.mining_rock`), pay-dirt, shooting star tiers; `Fish` × `FishingMethod`
  with the spot-to-method link taken from the game (expose the map in `Fishing.kt` by a value-preserving move), tool in `tools`,
  bait in `inputs`, spots as NPCs (`placed` from `placedNpcs`); aerial and drift net; Hunter `Prey.ALL` and the other hunter enums
  (read fields, never call the random `loot`), bird houses; `Crops` (seed as input, produce as output, plant/check/harvest XP in
  notes when they differ), saplings, tithe; Thieving pickpockets (NPC, placed), stalls and chests (objects) with `chance` from the
  weights; pickable crops; `RuneType` and `CombinationRune` are `make` recipes at an altar (essence in, runes out) — put them in
  `WikiMakingMore.kt` if Task 3 has not started, else leave a note for it.
- [ ] **Step 4:** leave out with a line in the report: slimy eel (dormant), sources whose item choice is in handler code (gem
  rocks, big net, minnows, karambwan, leaping fish, berries, milk, wool, eggs), anything not registered.
- [ ] **Step 5:** export twice, checker, counts per skill, how many gather sources are not placed (list the first 30 by name), ten
  spot checks. Commit.

### Task 3: Export — the rest of making

**Produces:** `WikiMakingMore.kt`.

- [ ] **Step 1: tests first** for one entry of each table.
- [ ] **Step 2: readers:** runes (if not done); tars; barbarian mixes and anvil; dairy churning; brews; sawmill planks (coins as
  input); light sources; magic item-making enums joined to the spell registry for level and XP (enchant tiers, bolt enchants,
  charge orbs, plank make, string jewellery, lunar tan, bake pie) with runes as inputs; hunter `MakingItems.all` and `fittings`;
  Artifice `Variants.all` and `TieredItems.all` except mount tack (placeholder numbers); Renown tools (bought with Renown points:
  a `make` recipe with a note, no item input); spinning, weaving, tanning if Task 1 missed them.
- [ ] **Step 3:** tables that are private inside handlers (cannonballs if still open, firelighters, forestry songs, dough): expose
  by visibility where it is a table; logic-only recipes (stew, kebab, cake, pie shell, flour, superglass, humidify, bones to
  bananas, Slayer helmet assembly, god books) are left out and listed.
- [ ] **Step 4:** loot tables that the export prints as "not an item" (activity carts and caskets such as `wintertodt_cart`,
  `tempoross`, `rewards_guardian`): export them as boxes without an item (`itemId: null`, `item` = the table's display name) only
  if that needs no contract change beyond allowing `null`; else list them for a later plan.
- [ ] **Step 5:** export twice, checker, counts, spot checks, docs complete (`wiki-export.md`: what is covered, what is not and
  why). Commit.

### Task 4: Builder — recipes as sources

**Read first:** `DEP/src/wiki/gamedata.py`, `scope.py`, tests; the contract above.

**Produces:** `GameData.recipes` (`Recipe` with `kind`, `skills`, `inputs`, `outputs`, `tools`, `place`, `source`, `notes`),
`recipes_for(item_id)`, `uses_of(item_id)`; scope rule.

- [ ] **Step 1: tests first:** loader refuses version 2 and bad shapes; scope fixed point — an item is in scope when it has a
  reachable source: a drop from a monster in scope, a box in scope, a shop, custom, code, a `gather` recipe whose source is placed,
  or a `make` recipe all of whose inputs and tools are in scope; cycles (A from B, B from A, neither otherwise obtainable) stay
  out; a noted or unnoted pair does not count as making each other; order of items/recipes does not change the result;
  `include_items`/`exclude_items` still win; excluded items do not make their products reachable.
- [ ] **Step 2:** implement; fixtures and `WEB/Wiki/data/sample.json` to version 3 (the sample gains one make and one gather
  recipe for items it already has).
- [ ] **Step 3:** real build with the new export: report item pages before and after, and the 40 highest-value newly in-scope
  items and 40 random ones with their source, for a sanity look. Whole suite green. Commit DEP and WEB.

### Task 5: Pages — "How to get it" and "Used in"

**Read first:** `WEB/CLAUDE.md` (Technology, Page Background, Security), `WEB/SECURITY.md`, `WEB/Wiki/README.md`, `blocks.py`.

- [ ] **Step 1:** two blocks, used by generated item pages and available to written articles: `:::made_by` (every recipe that
  gives the item: a table with skill and level, XP, materials with amounts and icons, tools, place, amount made, chance where set;
  gather rows name the source; rows ordered by level) and `:::used_in` (every recipe that uses the item as input or tool: product
  with icon, skill and level). Long lists (more than 30 rows) are complete, in a collapsed `<details>` after the first 30.
- [ ] **Step 2:** generated item pages show: info box, examine, `:::made_by` under the heading "How to get it" together with the
  existing "Dropped by" and "Found in" sections, then "Used in". A section with nothing to show is left out. Unreachable recipes
  (an input not in scope, a source not placed) are not shown.
- [ ] **Step 3:** tests for each: escaping, ordering, icons only for items with a page, links only to pages that exist, no block
  output when empty.
- [ ] **Step 4:** look: real build with art, screenshots at 1400 and 400 px of Oak logs, Bronze bar, Rune platebody, Prayer
  potion(4), Nature rune, Magic shortbow, Abyssal whip (unchanged apart from "Used in"), and one item with a long "Used in" list.
- [ ] **Step 5:** README; bump `?v=`; commit DEP and WEB.

### Task 6: Real data end to end

- [ ] **Step 1:** export → wanted list → art → build. Record lines, counts, timings.
- [ ] **Step 2:** truth check of 40 item pages across all skills against the server tables (level, XP, materials, source), as a
  table with file:line. Leak check of all new text (staff/test/placeholder words).
- [ ] **Step 3:** `scope.yaml`: remove hand includes that the recipes now cover; add excludes for items that recipes bring in but
  that are not real for players, each with a `# why`. Report every change.
- [ ] **Step 4:** report for the owner in plain words: what is covered, what is still missing and why, game-data oddities found.
- [ ] **Step 5:** commit.
