# Boss Guides, Batch 3 (Wilderness) Implementation Plan

Same goal, constraints, article shape and per-fight steps as `2026-12-30-boss-guides-batch-1.md`. Extra rules:

- Code is read from `.worktrees/server/boss-guides` (branch `feature/boss-guides`), read-only.
- Entrances, exits and shared kills: `content/areas/wilderness/bosses/`. How the Wilderness works for players
  (corruption, wards, teleport limits): `content/areas/wilderness/`. Link to the wiki's page on it; don't repeat it.
- A boss and its single-player twin share a cave door. The group boss's article holds the full guide. The twin gets its
  own article with its own numbers, what differs, and a link to the full guide.
- Drops are temporary: `:::drops` only, no loot typed by hand and no advice built on drops.

| Task | Articles (`Wiki/articles/bosses/`) | Code (`content/bosses/`) |
|---|---|---|
| 1 | `Callisto.md`, `Artio.md`, `Scorpia.md` | `callisto`, `scorpia` |
| 2 | `Venenatis.md`, `Spindel.md` | `venenatis` |
| 3 | `Vet'ion.md`, `Calvar'ion.md` | `vetion` |
| 4 | `Chaos_Elemental.md`, `Chaos_Fanatic.md`, `Crazy_archaeologist.md` | `chaos_elemental`, `chaos_fanatic`, `crazy_archaeologist` |
| 5 | `guides/Bosses.md`: link the ten pages; preview; number check; report to the owner | |
