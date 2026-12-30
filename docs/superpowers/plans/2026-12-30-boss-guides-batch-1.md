# Boss Guides, Batch 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** full wiki guides for the seven batch 1 fights, each written from our own boss code.

**Architecture:** one Markdown article per fight in `Wiki/articles/bosses/`. The wiki builder adds stats and drops from exported game data; the article holds what the data cannot say. Findings (differences from OSRS, likely bugs) go to one report for the owner, never into an article.

**Tech Stack:** Markdown with the wiki's `:::` blocks, the Python builder in `Elderos-Deploy`, read-only Kotlin sources in `Elderos-Server`.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-12-30-boss-guides-design.md`. Rules: `Wiki/README.md`, `docs/wiki-rollout/skills/wiki-writing/SKILL.md`.
- Write only in `.worktrees/website/boss-guides` (branch `feature/boss-guides`). `Elderos-Server` and `Elderos-Deploy` are read-only here, apart from the preview's own output folder.
- No text copied from another wiki. Every typed number comes from a line of our code. No placeholder numbers, exploits, staff commands or unreleased content.
- Publish nothing, merge nothing, never touch the main cache or a running server.
- Bugs are reported, not fixed.

## Article shape (every task)

`:::infobox` (Location, Max hit, Players, needs) / opening sentence with the name in bold / `## Getting in` / `## The fight` (attack table: Attack, What it does, How to avoid it; phases) / `## Strategy` / `## Drops`. The model is `Wiki/articles/bosses/The_Animated_Champion.md`.

## Per-fight steps (Tasks 2 to 8)

- [ ] Read every file in the listed code folder, plus `bosses/shared` and `bosses/instances` where the fight uses them.
- [ ] Trace the way in from code: teleport or entrance, cost, needs, private copy. If players cannot reach it, stop and report.
- [ ] List each attack: style, max hit, speed in ticks, what prayer does, how to avoid it, with `file:line`.
- [ ] Compare with OSRS. Label each difference "on purpose" (a comment or doc says so), "unclear" or "likely bug".
- [ ] Write the article. Re-check every typed number against its `file:line`.
- [ ] Build the preview (command in Task 1). Expected: no build error and the page is in the output.
- [ ] Commit: `Wiki: guide for <boss>`.

## Tasks

| Task | Article (`Wiki/articles/bosses/`) | Code (`content/bosses/`) | `entity:` |
|---|---|---|---|
| 2 | `Zulrah.md` | `zulrah` | Zulrah |
| 3 | `Vorkath.md` | `vorkath` | Vorkath |
| 4 | `Barrows.md` | `barrows` | none: shared guide |
| 5 | `Giant_Mole.md` | `giant_mole` | Giant Mole |
| 6 | `King_Black_Dragon.md` | `kbd` | King Black Dragon |
| 7 | `Scurrius.md` | `scurrius` | Scurrius |
| 8 | `Dagannoth_Kings.md` | `dagannoth_kings` | none: shared guide |

### Task 1: Baseline and data check

- [ ] Build the preview before any change; it must succeed:

```bash
cd "C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/Elderos-Deploy"
py tools/publish_wiki.py --preview C:/temp/wiki-boss-guides --website "C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/.worktrees/website/boss-guides" --data dist/wiki-data-live.json
```

- [ ] For each batch 1 boss, compare the item id of each drop row with the name beside it, and look for placeholder hitpoints or attack speeds. Report what is still wrong.

### Task 9: Hub page, final check, owner review

- [ ] Link the seven guides from `Wiki/articles/guides/Bosses.md` and add the bosses it lacks, such as Zulrah.
- [ ] Build the preview, open every new page in a browser, and check links, tables and drops.
- [ ] Give the owner the preview and one list: differences from OSRS, likely bugs, wrong drop rows. Publish nothing.
