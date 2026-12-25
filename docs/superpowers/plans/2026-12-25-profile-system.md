# Player Profile System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan
> task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `adventurers.elderos.io/<name>` a complete, always-public lookup page with topic tabs, and let
players dress their profile from presets that donator ranks unlock.

**Architecture:** The game server writes a JSON summary per player to `profile_summaries`; the Hub serves it with
live tables (boss kills, PvP, clan), a preset catalogue and a validated per-account style; the website renders
tabs and a Customise editor. Spec: `docs/superpowers/specs/2026-12-25-profile-system-design.md`.

**Tech stack:** PostgreSQL patch; Hub = Java 25, JDK `com.sun.net.httpserver`, Gson, JUnit 5; server = Kotlin,
Jackson, JUnit 5 + kotlin.test; website = vanilla HTML/CSS/JS, `node --test`, headless Chrome over DevTools.

## Global Constraints

- Brand is "Elderos". Never edit a main checkout: work only in the worktrees below, commit there, never push,
  never merge. Never restart the owner's game server (port 43594) or touch world 1.
- Worktrees (branch `feature/mount-ops` in each):
  `ROOT=C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos`
  - Database: `$ROOT/.worktrees/database/mount-ops`
  - Hub: `$ROOT/.worktrees/hub/mount-ops` (base branch `master`)
  - Server: `$ROOT/.worktrees/server/mount-ops` (base `main`; no engine code under `server/` may change)
  - Website: `$ROOT/.worktrees/website/mount-ops` (base `main`)
- JDK: `JAVA_HOME="C:/Users/omarn/.jdks/openjdk-25.0.1"` for Hub and server Gradle.
- Commit messages end with:
  `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>` and
  `Claude-Session: https://claude.ai/code/session_01C9FkEdWbZW5Pb8Ncx8MR7t`
- Never print or commit secrets (`hub_configurations.yaml`, `bridge.env`, DB passwords).
- Website: read `SECURITY.md` first. No inline scripts or inline event handlers, `escapeHtml` on every piece of
  player or API text, bump `?v=` on every changed CSS/JS reference.
- Everything is public except Marketplace, Casino and clan.
- Presets only: no uploads. No banner preset ships until its image exists.

## Contracts (every task uses these names exactly)

### C1. `profile_summaries.summary` (written by the server, `version` = 1, camelCase keys)

```json
{
  "slayer": {"tasks": 0, "streak": 0, "bestStreak": 0, "points": 0, "pointsEarned": 0},
  "clues": [{"tier": "Beginner", "done": 0}],
  "quests": {"done": 0, "total": 5, "list": [{"name": "The Silent Bell", "done": false}]},
  "regionTasks": {"done": 0, "total": 0},
  "renown": {"points": 0, "skills": [{"skill": "Mining", "tier": 0}]},
  "capes": {"mastery": ["Mining"], "max": false},
  "battlePass": {"season": "The Castaway", "level": 0, "max": 40},
  "title": {"text": "the Castaway", "colour": "#e8a03a", "before": false},
  "titles": {"unlocked": 0, "total": 0},
  "achievements": {"points": 0, "done": 0, "total": 0, "latest": {"name": "Cow Tipper", "tier": "Dragon"}},
  "collection": {"got": 0, "total": 0, "logs": [{"name": "Vorkath", "got": 0, "total": 0}]},
  "pets": {"level": 1, "form": "Kitten", "owned": 0, "total": 0},
  "castle": {"rating": 1000, "rank": "Bronze", "won": 0, "lost": 0, "streak": 0}
}
```

Any top-level key may be absent (that part failed or does not apply: `battlePass` before a season, `title` with
no active title, `achievements.latest` with none, `castle` when never fought). `renown.skills` lists all 23
skills in stat-id order; `clues` lists all six tiers in order.

### C2. `GET /api/v1/profile/{name}` additions

```json
{
  "worlds": {"eco": {
    "bossKills": [{"key": "vorkath", "name": "Vorkath", "kills": 12, "bestTicks": 210}],
    "pvp": {"rating": 1040, "best": 1100, "fights": 9, "wins": 5, "titles": 0, "tier": "Silver", "ranked": true},
    "summary": { },
    "summaryUpdatedAt": 1766600000000
  }},
  "style": {"banner": null, "frame": "frame_gold", "theme": "theme_ruby", "pattern": null,
            "nameStyle": null, "effect": null, "showcase": ["totalLevel", "boss:vorkath", "skill:mining"]},
  "showcaseSlots": 4,
  "clan": {"name": "Castaways", "tag": "CST", "rank": "Leader"},
  "clanPublic": true
}
```

`bossKills` is sorted by kills, highest first, bosses with 0 kills left out, `bestTicks` null when unknown.
`pvp` is null with no row; `ranked` is false under 3 fights. `summary` is null when there is no row or its
`version` is not 1. `clan` is null when the player has none or it is hidden from this viewer; `clanPublic` is
sent only to the owner and staff. `clan` and `clanPublic` are added per request, never cached.

### C3. Presets and style

`GET /api/v1/profile/presets` →

```json
{"ranks": ["NONE","SAPPHIRE","EMERALD","RUBY","DIAMOND","DRAGONSTONE","ONYX","ZENYTE","ETERNAL","ASCENDANT"],
 "showcaseSlots": {"NONE": 3, "SAPPHIRE": 4, "DRAGONSTONE": 6, "ASCENDANT": 8},
 "showcaseKeys": ["totalLevel","combatLevel","renownPoints","pvpRating","achievementPoints","clueTotal",
                  "slayerTasks","collectionTotal","castleRating","playtime"],
 "presets": [{"id": "frame_gold", "kind": "frame", "name": "Gold", "rank": "SAPPHIRE", "animated": false}]}
```

`kind` is one of `banner`, `frame`, `theme`, `pattern`, `nameStyle`, `effect`. A banner also has
`"image": "/assets/banners/<file>.jpg"`. The website maps a preset to CSS class `ps-<id with _ as ->`.
Showcase keys are the fixed ones above plus `skill:<skill key>` and `boss:<boss key>`. A rank's slot count is
the highest entry at or below it.

First catalogue (29 presets, no banners yet):

| Kind | Ids (rank) |
|---|---|
| theme | `theme_sapphire`, `theme_emerald`, `theme_ruby`, `theme_diamond`, `theme_dragonstone`, `theme_onyx`, `theme_zenyte`, `theme_eternal`, `theme_ascendant` (all SAPPHIRE); `theme_prismatic` (ASCENDANT) |
| frame | `frame_iron`, `frame_gold`, `frame_rune` (SAPPHIRE); `frame_ember`, `frame_tide` (ONYX, animated); `frame_crown` (ASCENDANT, animated) |
| nameStyle | `name_sunset`, `name_glacier` (RUBY); `name_glow` (ZENYTE); `name_royal` (ASCENDANT, animated) |
| pattern | `pattern_scales`, `pattern_runes`, `pattern_waves`, `pattern_stars` (DIAMOND); `pattern_regal` (ASCENDANT) |
| effect | `effect_embers`, `effect_snow`, `effect_sparks` (ETERNAL); `effect_motes` (ASCENDANT) |

`PUT /api/v1/profile/style` (Bearer). Body = the `style` object of C2; every field optional, null clears it.
Replies `{"success":true,"style":{...},"showcaseSlots":n}` with `Cache-Control: no-store`, or
`{"success":false,"error":code,"message":text}` with codes `unauthorized` 401, `rate_limited` 429,
`invalid_body` 400, `unknown_preset` 400, `wrong_kind` 400, `rank_too_low` 403, `too_many_slots` 400,
`bad_showcase_key` 400.

### C4. Account

`POST /api/auth/clan-visibility` body `{"public": true}`; account JSON gains `clanPublic` (boolean).

---

## Task order

Task 1 first. Then three tracks in parallel, each sequential inside: Hub (2, 3, 4), Server (5), Website
(6, 7, 8, 9, 10). Task 11 last.

### Task 1: Database patch 034

**Files:** Create `patches/034_profiles.sql` in the Database worktree; add both tables and the column to
`elderos_main_schema.sql` in the style of the neighbouring entries; one line in `README.md` if it lists patches.

- [ ] Write the patch: header comment (what, "Safe to run more than once"), `BEGIN;`, then

```sql
CREATE TABLE IF NOT EXISTS profile_summaries (
    realm       varchar(32) NOT NULL,
    account_id  bigint      NOT NULL,
    version     int         NOT NULL,
    summary     jsonb       NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (realm, account_id)
);
CREATE TABLE IF NOT EXISTS profile_styles (
    account_id  bigint PRIMARY KEY,
    style       jsonb       NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS "clan_public" boolean NOT NULL DEFAULT true;
DO $$ BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'elderos_user') THEN
        GRANT SELECT, INSERT, UPDATE ON profile_summaries, profile_styles TO elderos_user;
    END IF;
END $$;
COMMIT;
```

- [ ] Check no other branch or worktree already has a `033_*.sql` (`git -C <Database main> branch -a`,
  `ls $ROOT/.worktrees/database/*/patches | grep 034`); if one does, report it and stop.
- [ ] Commit. Do **not** run the patch: the controller applies it to the local database in Task 11.

### Task 2: Hub — rank order, preset catalogue, style validation (pure)

**Files (Hub worktree, package `io.elderos.service.profile`):**
Create `DonatorRanks.java`, `ProfilePresets.java`, `ProfileStyle.java`,
`src/main/resources/data/profile-presets.json`; tests `DonatorRanksTest`, `ProfilePresetsTest`,
`ProfileStyleTest` under `src/test/java/io/elderos/service/profile/`.

**Produces:**
- `enum DonatorRanks { NONE, SAPPHIRE, EMERALD, RUBY, DIAMOND, DRAGONSTONE, ONYX, ZENYTE, ETERNAL, ASCENDANT }`
  with `static DonatorRanks of(String raw)` (case-insensitive; null, blank or unknown = `NONE`) and
  `boolean atLeast(DonatorRanks other)`.
- `ProfilePresets`: loads `/data/profile-presets.json` once (the `ItemDefinitionCache` pattern);
  `record Preset(String id, String kind, String name, DonatorRanks rank, boolean animated, String image)`;
  `static Preset find(String id)`, `static int showcaseSlots(DonatorRanks rank)`,
  `static boolean isShowcaseKey(String key)`, `static JsonObject catalogueJson()` (shape C3).
  The JSON file holds exactly the C3 catalogue.
- `ProfileStyle`: `static Result validate(JsonObject body, DonatorRanks rank)` where
  `record Result(JsonObject style, String errorCode, String message)` (style null on error), and
  `static JsonObject clean(JsonObject stored, DonatorRanks rank)` which drops unknown presets, presets above the
  rank and extra or invalid showcase keys, and always returns all seven fields (null or `[]` when unset).

Validation rules: body must be an object under 4,096 bytes; the six preset fields are null or a string id whose
preset exists (`unknown_preset`), has that field's kind (`wrong_kind`) and whose rank the account has
(`rank_too_low`); `showcase` is an array of distinct strings, at most `showcaseSlots(rank)` (`too_many_slots`),
each a fixed key, or `skill:` / `boss:` followed by `[a-z_]{1,40}` (`bad_showcase_key`); any other type is
`invalid_body`.

- [ ] Write the failing tests first. Cases: `of("sapphire")`, `of(null)`, `of("bogus")`, ordering of all ten;
  the catalogue has 29 presets, unique ids, every kind valid, no banner; slots 3/4/4/4/4/6/6/6/6/8 down the
  ranks; validate accepts an empty object and a full valid style for ASCENDANT; refuses `frame_ember` for RUBY
  (`rank_too_low`), `theme_ruby` in the `frame` field (`wrong_kind`), `nope` (`unknown_preset`), 4 slots for
  NONE (`too_many_slots`), `skill:Mining!` (`bad_showcase_key`), a number in `frame` (`invalid_body`),
  duplicate showcase keys (`bad_showcase_key`); `clean` drops a removed preset and trims slots.
- [ ] Run: `"$WT/gradlew" -p "$WT" test --tests "io.elderos.service.profile.*"` → fails to compile.
- [ ] Implement, run again → all pass. Commit.

### Task 3: Hub — data access (tables, boss list)

**Files:** Create `database/tables/ProfileSummaryTable.java`, `ProfileStyleTable.java`, `ClanTable.java`,
`BossKillTable.java`; `service/profile/ProfileBosses.java`; tests `ProfileBossesTest`. Modify
`service/hiscores/TournamentRanking.java` (make `tier(int)` public, add a single-account lookup).

**Consumes:** `SqlExecutor.queryOne/queryMany/executeUpdate`; jsonb is written with `?::jsonb` and read with
`rs.getString` + `JsonParser`.

**Produces:**
- `ProfileSummaryTable.find(long accountId)` → `record Row(int version, String summaryJson, long updatedAtMs)`
  or null, `realm = 'economy'`.
- `ProfileStyleTable.find(long accountId)` → `JsonObject` or null; `save(long accountId, JsonObject style)`
  (upsert, `updated_at = now()`).
- `ClanTable.of(long accountId)` → `record Membership(String name, String tag, int rank)` or null
  (`clan_members` join `clans`); `rankName(int)` → Recruit, Member, Officer, Leader;
  `isPublic(long)`, `setPublic(long, boolean)` on `accounts.clan_public`.
- `BossKillTable.kills(long accountId)` → `List<Kill(String npcName, long kills, Integer bestTicks)>` for the
  account's economy character (the `PlayerLevels.JSON_OF_A` sub-select), all rows.
- `ProfileBosses.fold(List<Kill>)` → `List<Boss(String key, String name, long kills, Integer bestTicks)>`
  sorted by kills descending: only known bosses, variants summed into their boss (kills added, best time =
  the lower non-null). The boss list is copied from the game server, read-only:
  `$ROOT/Elderos-Server/plugins-game/src/main/kotlin/io/elderos/content/achievements/AchievementKills.kt`
  (`BOSSES`, and its folding of Artio/Spindel/Calvar'ion) with display names from
  `.../content/skills/slayer/SlayerBosses.kt`. `key` = lower-case name, spaces to `_`, other punctuation
  removed.
- `TournamentRanking.of(long accountId)` → `record Standing(int rating, int best, int fights, int wins,
  int titles)` or null.

- [ ] Failing tests for `ProfileBosses.fold`: unknown monster dropped; Artio + Callisto summed, best time is
  the lower; null best times; order by kills; `key` of "King Black Dragon" is `king_black_dragon`, of
  "Kree'arra" is `kreearra`.
- [ ] Implement everything; run the profile and hiscores tests; commit. The tables have no unit tests (the Hub's
  tests never touch a database); Task 11 exercises them.

### Task 4: Hub — endpoints

**Files:** Modify `service/profile/ProfileApiServer.java`, `service/auth/AuthApiServer.java`, `CLAUDE.md`
(the API section that lists the market and casino profile endpoints). Create
`service/profile/ProfileExtras.java` for the new response building, so `ProfileApiServer` only gains dispatch
lines and calls.

**Consumes:** Tasks 2 and 3. **Produces:** contracts C2, C3, C4.

- [ ] CORS: add `PUT` to `Access-Control-Allow-Methods` in `ProfileApiServer.setCorsHeaders`.
- [ ] Dispatch: match `GET /api/v1/profile/presets` **before** the `{username}` branch (reply
  `ProfilePresets.catalogueJson()`, `public, max-age=300`); match `PUT /api/v1/profile/style`.
- [ ] `buildEcoWorld`: replace the two `null` lines with `bossKills`, and add `pvp`, `summary`,
  `summaryUpdatedAt` (C2). Keep `progress` out. If the player has no skill rows `eco` stays absent, as today.
- [ ] Cached part of the profile JSON also gets `style` (`ProfileStyle.clean` of the stored style, or the
  all-null style) and `showcaseSlots`. Rank comes from `accounts.donator_rank` through `DonatorRanks.of`.
- [ ] Per request (the `injectLikedByViewer` pattern, response `no-store` when anything was injected): `clan`
  when public, or when the viewer is the owner or `StaffTable.isStaff(viewer)`; `clanPublic` for owner and
  staff only.
- [ ] `PUT /style`: auth and rate limit as the bio handler; read at most 4,096 bytes; `ProfileStyle.validate`
  against the rank read from the database (not the token); save; drop the profile cache entry; reply C3.
- [ ] `AuthApiServer`: `/api/auth/clan-visibility` in **both** route lists, handler
  `handleVisibility(ex, ClanTable::setPublic)`, `clanPublic` in `accountToJson` (same try/catch as casino).
- [ ] `"$WT/gradlew" -p "$WT" clean build` passes. Update the Hub `CLAUDE.md` endpoint list. Commit.

### Task 5: Server — profile summary plugin

**Files (Server worktree, `plugins-game/src/main/kotlin/io/elderos/content/profile/`):** Create
`ProfileRules.kt` (pure), `ProfileCollector.kt` (reads a `Player`), `ProfileStore.kt` (database),
`ProfileScript.kt`; test `plugins-game/src/test/kotlin/io/elderos/content/profile/ProfileRulesTest.kt`; modify
`content/switches/Switch.kt`; create `docs/mechanics/profile-summary.md` and link it in `CLAUDE.md`.

Read first: `docs/plugin-quick-reference.md`, `docs/mechanics/kill-switches.md`, and the precedent
`content/interfaces/journal/custom/AccountProgress.kt`.

- [ ] `ProfileRules` (pure, no `Player`): `const val VERSION = 1`, `const val EVERY = 500` (ticks),
  `fun due(cycle: Int, slot: Int): Boolean = (cycle + slot) % EVERY == 0`,
  `fun colourHex(rgb: Int): String` (`"#%06x"`), `fun passLevel(savedSeasonPlusOne: Int, current: Int?,
  level: Int): Int?` (null when `current` is null, 0 when the saved season is another one),
  `fun castle(fought: Int, build: () -> Map<String, Any>): Map<String, Any>?` (null when never fought), and
  `fun part(name: String, into: MutableMap<String, Any>, build: () -> Any?)` which runs `build`, puts a non-null
  result under `name`, and on an exception leaves the key out and returns the error to the caller to log.
- [ ] Failing tests for those, then implement.
- [ ] `ProfileCollector` (`@Singleton`, injects `BattlePass`, `StatTypeList`): `fun collect(player): Map<String,
  Any>` building C1 with nested `LinkedHashMap`/`List` so the keys stay camelCase (the injected `ObjectMapper`
  turns data-class properties into snake_case; map keys are left alone). Reads, all on a plain `Player`:
  - slayer: `SlayerState.load(player)` → `tasksDone, streak, bestStreak, points, pointsEarned`
  - clues: `ClueTier.entries` with `tier.title`, `ClueState.completed(player, tier)`
  - quests: `Quests.all`, `quest.name`, `player.questCompleted(quest)`
  - regionTasks: `RegionTasks.all.count { RegionTaskState.done(player, it) }`, `RegionTasks.all.size`
  - renown: `RenownState.points(player)`, `RenownState.tier(player, stat)` for 0 until `RenownState.SKILLS`,
    names from `statTypes.types[stat]?.displayName`
  - capes: `SkillMastery.STATS.filter { SkillMastery.claimed(player, it) }` as names; `max` = every one of the
    23 `player.statBase` values is 99 or more (do **not** call `CapeState.earned`, it writes)
  - battlePass: `pass.number`, `PassSeasons.of(n).title`, `ProfileRules.passLevel(player.vars[PassVarps.season],
    n, pass.state(player).level)`; never call `pass.refusal`
  - title/titles: `PlayerTitles.active(player)`, `TitleRules.text(title, PlayerTitles.female(player))`,
    `title.colour`, `before = !title.behind`; `Title.entries.count { PlayerTitles.unlocked(player, it) }`
  - achievements: `player.achievementPointsLifetime`, `player.achievementTiersDoneTotal`,
    `Achievement.totalTiers`; `latest` from `player.achievementLatest` with the decoder used by
    `AchievementWindowModel.latest` (read how `AchievementWindow.kt` builds `m` and reuse it; if that needs
    window state, decode the packed value directly: ordinal = (v - 1) / 8, tier = (v - 1) % 8)
  - collection: `CollectionLog.entries` → `log.title`, `player.clogObtained(log)`, `log.items.size`;
    `player.clogTotalObtained`, `CollectionLog.totalItems`
  - pets: `CompanionState.level(player)`, `CompanionState.form(player)?.displayName ?: "Kitten"`,
    `CompanionState.spliced(player).size`, `PetDefinition.entries.size`
  - castle: `BattleRecord.rating/rank/won/lost/streak` (confirm the "fought" field name in the rating class)
  Each top-level key goes through `ProfileRules.part`, so one failing system never blocks the rest.
- [ ] `ProfileStore` (`@Singleton`, injects `GameDbManager`, `Realm`): realm key
  `realm.config.worldType.name.lowercase()` read lazily; checks `to_regclass('profile_summaries')` once and
  does nothing while the table is missing; `fun save(accountId: Long, json: String, at: Instant)` through the
  `MonsterRecords.write` pattern with

```sql
INSERT INTO profile_summaries (realm, account_id, version, summary, updated_at)
VALUES (?, ?, ?, ?::jsonb, ?)
ON CONFLICT (realm, account_id) DO UPDATE SET
    version = EXCLUDED.version, summary = EXCLUDED.summary, updated_at = EXCLUDED.updated_at
WHERE profile_summaries.updated_at <= EXCLUDED.updated_at
```

- [ ] `ProfileScript`: on `GameLifecycle.LateCycle`, for each player in `PlayerList` where
  `ProfileRules.due(clock.cycle, player.slotId)`; on `onPlayerLogout`. Both skip `isBot` and `isLent`, skip when
  `switches.isOff(SwitchList.profileSummary)`, serialise with the injected `@Json ObjectMapper`, and skip the
  write when the JSON equals the last one written for that account (a `HashMap<Int, Int>` of hash codes,
  cleared at logout).
- [ ] `Switch.kt`: `val profileSummary = Switch("profile_summary", "Profile summaries", SwitchCategory.Economy)`
  and add it to `all`.
- [ ] `"$WT/gradlew" -p "$WT" :plugins-game:compileKotlin :plugins-game:test --tests
  "io.elderos.content.profile.*" --offline` passes.
- [ ] Doc `profile-summary.md` in the house style (H1, package line, "Adding a section", "Rules", "Testing"),
  linked from the tree in `CLAUDE.md`. Commit.

### Task 6: Website — pure helpers

**Files (Website worktree):** Create `Adventurers/js/profile-model.js` (the `StoreModel` export pattern: an IIFE
assigned to `ProfileModel`, `module.exports` at the bottom) and `tools/adventurers-e2e/unit.test.mjs`.

**Produces `ProfileModel`:**
- `TABS = ['overview','skills','combat','progress','market','casino']`, `parseTab(hash)` (unknown → `overview`)
- `ticksToTime(ticks)` → `"2:06.0"` (0.6 s a tick; null or 0 → `"—"`)
- `bossIcon(key)` → `/shared/sprites/bosses/<file>.png` from an explicit map of the 18 icons, else null
- `presetClass(id)` → `ps-frame-gold`; `safeColour(value, fallback)` (`#rgb`…`#rrggbbaa` only)
- `slotsFor(rank, catalogue)`; `unlocked(preset, rank, catalogue)`
- `showcase(key, data, skills)` → `{label, value, icon}` or null, for every fixed key and `skill:` / `boss:`,
  reading C2 (`clueTotal` = sum of `summary.clues[].done`, and so on)
- `formatNumber`, `formatShort`, `formatPlaytime` moved from `profile.js`

- [ ] Failing tests first (`node --test tools/adventurers-e2e/unit.test.mjs`): each function, including
  `ticksToTime(210) === '2:06.0'`, `parseTab('#combat')`, `parseTab('#x')`, an unknown boss icon, a rejected
  colour, `showcase('boss:vorkath', …)`, `showcase('skill:mining', …)`, a key whose data is missing → null,
  slot counts for NONE / RUBY / DRAGONSTONE / ASCENDANT.
- [ ] Implement, pass, commit.

### Task 7: Website — split the page and build the topic tabs

**Files:** Modify `Adventurers/index.html`, `css/profile.css`, `.htaccess`. Replace `js/profile.js` with
`js/profile.js` (core: config, shared helpers on `window.Profile`, landing page, 404, fetch, header, tab bar,
hash routing), `js/tab-overview.js`, `tab-skills.js`, `tab-combat.js`, `tab-progress.js`, `tab-market.js`,
`tab-casino.js`. Each tab file registers `Profile.tabs.<name> = { render(box, data), load?(box, data) }`.

- [ ] Asset URLs become absolute (`/js/…`, `/css/…`), every new file with `?v=1`, `profile.css` and
  `profile.js` versions bumped, scripts loaded in order: model, core, tabs.
- [ ] `.htaccess` CSP: remove `'unsafe-inline'` from `script-src` after replacing the inline `onerror`
  handlers (avatars) with listeners; add `Strict-Transport-Security` as the other sites have it. Do not
  change `img-src` (banners will live in `Adventurers/assets/`).
- [ ] One `Profile.isOwner(data)` helper; `fetchPart` takes the name from `data.username`.
- [ ] Tab bar = `ProfileModel.TABS`; hash links, `hashchange` handled, tab opened from the URL hash on load.
  World switch: rendered only when more than one of `worlds.eco/pvp/leagues` has data (never today).
  Marketplace and Casino move unchanged into their files and still load on first open.
- [ ] **Overview:** showcase row placeholder `<div id="showcase"></div>` (Task 8 fills it), level tiles (total,
  combat, total XP, overall rank), top 5 boss kills, achievements done/total and points, quests done/total,
  Renown points, clan (name, tag, rank; "Only you can see this" note when `clanPublic === false`).
- [ ] **Skills:** the current grid.
- [ ] **Combat:** boss table (icon, name, kills, best time via `ticksToTime`), Slayer tiles, clues by tier, PvP
  (tier, rating, best, fights, wins; "Unranked" when `ranked` is false), Castle Royale.
- [ ] **Progress:** achievements (bar + latest), quests (list with done marks), Renown per skill (skill icon +
  tier in roman numerals, the existing `ROMAN`), mastery capes (23 skill icons, claimed lit), Battle Pass
  (season, level bar), collection log (overall bar + per-log rows), pets, titles (count + active title).
- [ ] Empty states: per section "Nothing yet"; when `summary` is null, one note on Combat and Progress:
  "Updates the next time this player logs in."; summary age shown as "Updated 5 minutes ago" from
  `summaryUpdatedAt`.
- [ ] CSS: reuse `.section`, `.quick-stats`, `.kc-grid`, `.progress-*`; new rules prefixed `.pf-`; works at
  360px (tabs scroll sideways below 640px instead of the two-column grid).
- [ ] Check by hand in headless Chrome with a stubbed API response (a fixture JSON of C2 saved under
  `tools/adventurers-e2e/fixtures/profile.json`): every tab renders, no console errors. Commit.

### Task 8: Website — style, presets and showcase

**Files:** Create `Adventurers/js/style.js`, `Adventurers/css/presets.css`; modify `index.html`,
`profile.js` (fetch the catalogue once, call `ProfileStyleView.apply`), `tab-overview.js` (showcase).

- [ ] `ProfileStyleView.apply(style, catalogue)`: sets one class per kind on `#profile-root`
  (`ps-theme-ruby`, `ps-frame-gold`, …) and removes the previous ones; never touches `rank-*` on `<body>`;
  a banner sets a background image on `.profile-header` from the catalogue's `image`; an unknown id is ignored.
  If the catalogue fails to load the page keeps the default look.
- [ ] `presets.css`, all scoped under `#profile-root.ps-…`: 10 themes (each sets the five `--rank-*`
  variables; prismatic animates hue), 6 frames (a wrapper around `.profile-avatar`, since the avatar clips),
  4 name styles on `.profile-username`, 5 patterns on the page backdrop (CSS gradients, no images), 4 effects
  (a fixed, pointer-events-none layer of CSS-animated particles, at most 24 elements).
- [ ] `@media (prefers-reduced-motion: reduce)`: no animation anywhere in `presets.css`.
  `@media (max-width: 700px)`: effects hidden.
- [ ] Showcase: `ProfileModel.showcase` for each key in `style.showcase`, cards in `#showcase`; hidden when
  empty and the viewer is not the owner; the owner sees "Pin your best stats" with the Customise button.
- [ ] Visual check of every preset with the fixture at 1280px and 360px. Commit.

### Task 9: Website — Customise editor

**Files:** Create `Adventurers/js/editor.js`, `Adventurers/css/editor.css`; modify `index.html`, `profile.js`.

- [ ] A "Customise" button in the header for the owner only (and only when the catalogue loaded). It opens a
  side panel (full-screen sheet below 700px) with one group per kind plus Showcase.
- [ ] Each preset is a swatch button; picking one applies it to the page at once (live preview through
  `ProfileStyleView.apply`), "None" clears the kind. A locked preset shows its rank icon
  (`/shared/sprites/donator-ranks/<RANK>.png`) and "Unlocks at <Rank>", is not selectable, and links to
  `https://store.elderos.io`.
- [ ] Showcase picker: the allowed number of slots, each a select of the fixed keys, the player's skills and
  the bosses they have killed; extra slots shown locked with the rank that opens them.
- [ ] Save → `PUT /api/v1/profile/style` with the bio call's auth pattern; on success toast and close; on
  refusal show the Hub's `message` and stay open. Cancel and Escape restore the saved style. Focus is trapped
  in the panel and returned to the button on close.
- [ ] Commit.

### Task 10: Website — Account clan switch and docs

**Files:** Modify `Account/index.html` (a `clan-setting` block after `casino-setting`, ids `clan-public`,
`clan-public-note`, `clan-error`), `Account/js/dashboard.js` (`renderClan`, `bindVisibility('clan')`, bump its
`?v=`), `CLAUDE.md` (Adventurers section: tabs, files, endpoints, presets, tests).

- [ ] Implement, check the Account page still loads with the fixture account JSON, commit.

### Task 11: Integration (controller, not a subagent)

- [ ] Apply patch 034 to the **local** database only.
- [ ] Build and start a local Hub from the Hub worktree (`--autostart=DATABASE_API,API_SERVICES`, config copied
  from the main checkout, never committed); start the session's own world 2 from the Server worktree.
- [ ] Log a test client in on world 2, play briefly, log out; confirm a `profile_summaries` row and read it.
- [ ] `tools/adventurers-e2e/serve.py` + `e2e.mjs` (copy the store harness; add
  `Emulation.setDeviceMetricsOverride` and `Emulation.setEmulatedMedia`): every tab, the editor, a locked
  preset refused by the Hub, clan hidden from a stranger and shown to the owner, 1280px and 360px, reduced
  motion. Console errors fail the run.
- [ ] Fix what it finds, re-run, then report to the owner with screenshots. Merges, the live database patch,
  deploys and paid banner images each wait for the owner's yes.
