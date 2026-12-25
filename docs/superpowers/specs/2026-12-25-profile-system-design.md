# Player profiles: full data, topic tabs and customisation

Date: 2026-12-25. Owner decisions are marked **(owner)**.

## Goal

The Adventurers page (`adventurers.elderos.io/<name>`) becomes a reliable lookup tool for any player **(owner)**:
complete account data, organised by topic, always public. On top of that, players dress their own profile from
presets, and donator ranks unlock most of the presets **(owner)**. One build **(owner)**.

## Decisions

| Topic | Decision |
|---|---|
| Purpose | Lookup tool first. Customisation never changes the stats tabs. |
| First data batch | Combat record and account progress. No character picture. |
| Privacy | Everything public. A switch only for sensitive sections: Marketplace and Casino (existing) and clan (new). |
| Layout | Tabs by topic: Overview, Skills, Combat, Progress, Marketplace, Casino. |
| Looks | Presets only, no uploads. Banners are painted images; the rest is CSS. |
| Ranks | Each donator rank keeps everything below it (ladder below). |

## Out of scope

Character picture, uploads, PvP and Leagues world data, the hiscores' boss and activity pages, quest points
(the game has none).

## Parts

Four parts, each testable alone. Deploy order: database, Hub, server, website.

### 1. Database (patch 034, local and VPS)

```sql
CREATE TABLE profile_summaries (
  realm       varchar(32) NOT NULL,
  account_id  bigint      NOT NULL,
  version     int         NOT NULL,
  summary     jsonb       NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (realm, account_id)
);
CREATE TABLE profile_styles (
  account_id  bigint PRIMARY KEY,
  style       jsonb       NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS clan_public boolean NOT NULL DEFAULT true;
```

Safe to run more than once, like the other patches.

### 2. Game server: profile summary plugin (`content/profile/`)

Builds one JSON summary per player from the server's own state and enums, and writes it through the async
database gateway (the `MonsterRecords` pattern). No engine code changes.

- **When:** at logout, and every 5 minutes for each online player (spread over ticks, never all players in one
  tick), and only when the summary text differs from the last one written.
- **Kill switch:** registered like other content, so staff can turn the writes off.
- **`version`:** starts at 1; the Hub ignores a version it does not know and shows the section as "not available
  yet".

Summary shape (`version` 1). Every list carries display names, so the Hub and website need no game tables:

```json
{
  "slayer":   {"tasks": 41, "streak": 7, "bestStreak": 12, "points": 310, "pointsEarned": 900},
  "clues":    [{"tier": "Easy", "done": 14}],
  "quests":   {"done": 3, "total": 5, "list": [{"name": "The Silent Bell", "done": true}]},
  "regionTasks": {"done": 22, "total": 120},
  "renown":   {"points": 6, "skills": [{"skill": "Mining", "tier": 3}]},
  "capes":    {"mastery": ["Mining", "Fishing"], "max": false},
  "battlePass": {"season": "The Castaway", "level": 12, "max": 40},
  "title":    {"text": "the Castaway", "colour": "#e8a03a", "before": false},
  "titles":   {"unlocked": 9, "total": 60},
  "achievements": {"points": 140, "done": 55, "total": 312,
                   "latest": {"name": "Tree Feller", "tier": 2}},
  "collection": {"got": 18, "total": 140, "logs": [{"name": "Vorkath", "got": 2, "total": 9}]},
  "pets":     {"level": 14, "form": "Starter kitten", "owned": 3, "total": 40},
  "castle":   {"rating": 1120, "rank": "Silver", "won": 20, "lost": 11, "streak": 2}
}
```

Rules: mastery capes are "claimed", not "still owned". Battle Pass shows level 0 when the player's saved season
is not the current one. Titles count paid or granted titles plus those whose requirement is met, as the in-game
window does. A part that fails to build is left out and logged; the rest is still written.

### 3. Hub (`service/profile/`)

`ProfileApiServer` is already 959 lines, so new work goes in new classes beside it.

- `GET /api/v1/profile/{name}` gains:
  - `worlds.eco.bossKills`: from `npc_kill_records`, filtered by one boss list in the Hub
    (`ProfileBosses`, lower-case names; wilderness variants folded into their boss), each with `kills`,
    `bestTicks`.
  - `worlds.eco.pvp`: from `pvp_ratings` (rating, best, fights, wins, titles, tier).
  - `worlds.eco.summary`: the stored summary, or null.
  - `summaryUpdatedAt`.
  - `clan`: name, tag, rank; null when hidden (the owner and staff still get it, with `clanPublic`).
  - `style`: the player's saved choices, already checked against their current rank.
- `GET /api/v1/profile/presets`: the preset catalogue (id, kind, name, rank needed, asset or CSS class).
  One JSON resource in the Hub is the only place presets are defined.
- `PUT /api/v1/profile/style` (logged in): saves choices. Refuses an unknown preset, a preset above the
  account's donator rank, more showcase slots than the rank allows, or a showcase key that is not in the
  fixed list. Rate limited like the bio.
- `clanPublic` is read and set by the same account endpoints that already carry `marketPublic` and
  `casinoPublic` (`AuthApiServer`), with a third switch on the Account page's Profile panel.

Showcase keys are a fixed list resolved by the website from data it already has: a skill, a boss, total level,
combat level, Renown points, PvP rating, achievement points, clue total, Slayer tasks, collection log total,
Castle Royale rating, playtime.

### 4. Website (`Adventurers/`)

`profile.js` is 1,209 lines; it is split by tab so each file has one job: `profile.js` (load, header, tabs),
`tab-overview.js`, `tab-skills.js`, `tab-combat.js`, `tab-progress.js`, `tab-market.js`, `tab-casino.js`,
`style.js` (applies a style), `editor.js` (Customise). Existing Marketplace and Casino behaviour is moved, not
changed.

- **Overview:** header, showcase, level totals, top 5 boss kills, achievement and quest totals, Renown points,
  clan.
- **Skills:** the current skills grid.
- **Combat:** boss kills with best times (ticks shown as m:ss.s), Slayer, clues by tier, PvP rating,
  Castle Royale.
- **Progress:** achievements, quests, Renown per skill, mastery capes, Battle Pass, collection log, pets,
  titles.
- A section with no data says why: "No kills yet", or "Updates the next time this player logs in" when the
  summary is missing.
- World switch: shown only when a second world has data.
- Tabs are hash links (`#combat`), so a tab can be shared.
- The landing page (no name) is unchanged.

**Customise editor.** A button on your own profile opens a side panel: banner, frame, colour theme, background
pattern, name style, effect, showcase slots. The page behind it is the live preview. Locked presets are shown
with the rank they need and link to the store. Save calls `PUT /style`; Cancel restores the saved style.

**Motion and phones.** Effects and animated presets are off under `prefers-reduced-motion`, and page effects
are off below 700px.

## Customisation ladder **(owner approved)**

| Who | Unlocks |
|---|---|
| Everyone | Bio, 3 showcase slots, active in-game title beside the name, clan shown or hidden |
| Sapphire | Plain avatar frames, choice of colour themes, 4 showcase slots |
| Emerald | Banners, first set (still) |
| Ruby | Name styles: gradients |
| Diamond | Background patterns |
| Dragonstone | 6 showcase slots, second banner set |
| Onyx | Animated frames |
| Zenyte | Animated banners, glowing name |
| Eternal | Page effects (embers, snow, sparks) |
| Ascendant | An exclusive preset of every kind, animated name, 8 showcase slots |

First set: 6 banners (3 first set, 2 second set, 1 Ascendant), 6 frames, 5 patterns, 4 name styles, 3 effects,
one colour theme per rank colour. Banners are painted images, each a paid generation the owner confirms first;
"animated" banners are a still image with a CSS light sweep. Until an image exists its preset is left out of the
catalogue.

Donator rank comes from `accounts.donator_rank`. Ranks are not lost, so a saved style stays valid; if a preset
is ever removed, the Hub drops it from the style it returns.

## Errors

- Unknown player: the existing 404 page.
- Summary missing or unknown version: sections show the "next login" note; the rest of the page works.
- Style save refused: the editor shows the Hub's message and keeps the panel open.
- Preset catalogue fails to load: the profile renders with the default style and no Customise button.

## Testing

- **Server:** unit tests for the summary builder's pure parts (Renown bits, Battle Pass season rule, title
  count); in game on the session's own test world: play, wait, check the row.
- **Hub:** unit tests for style validation (rank ladder, slot counts, unknown ids) and the boss list folding.
- **Website:** node unit tests for the pure helpers (tick time format, showcase resolving, style applying);
  headless browser run against a local Hub with seeded accounts of three ranks, at 1280px and 360px, covering
  every tab, the editor, a locked preset, and reduced motion.

## Docs to update

Website `CLAUDE.md` (Adventurers section), Hub API notes, server `docs/mechanics/` (new `profile-summary.md`:
how to add a section), the deploy skill is unchanged.
