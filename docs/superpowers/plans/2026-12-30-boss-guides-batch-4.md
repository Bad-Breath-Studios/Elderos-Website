# Boss Guides, Batch 4 (the harder bosses) Implementation Plan

Same goal, constraints, article shape and per-fight steps as `2026-12-30-boss-guides-batch-1.md`. Extra rules:

- Code is read from `.worktrees/server/boss-guides` (level with main bd2fd2edb), read-only.
- **Reachability first.** A boss gets a guide only if a normal player can get to it on our map, traced from code and data:
  a teleport row that the window really shows (`TeleportMenuDestinations`), a door whose object is on our map, or a
  private copy. A boss with code but no way in goes on the owner's list, with what is missing.
- A boss and its harder single-player twin (The Nightmare, Phosani's Nightmare) follow batch 3's rule: the full guide on
  the first, its own numbers and differences on the second.
- Drops are temporary: `:::drops` only, no loot typed by hand and no advice built on drops.
- Writers don't commit and don't build the preview; that happens once, at the end.

| Task | Articles (`Wiki/articles/bosses/`) | Code (`content/bosses/`) |
|---|---|---|
| 1 | `The_Nightmare.md`, `Phosani's_Nightmare.md` | `nightmare` |
| 2 | `Tormented_Demon.md`, `Demonic_gorilla.md`, `Zalcano.md` | `tormented_demon`, `demonic_gorilla`, `zalcano` |
| 3 | `Cerberus.md`, `Alchemical_Hydra.md`, `Grotesque_Guardians.md`, each only if reachable | `cerberus`, `alchemical_hydra`, `grotesque_guardians` |
| 4 | `Doom_of_Mokhaiotl.md`, only if reachable | `doom_of_mokhaiotl` |
| 5 | None: a report on who else is reachable | `yama`, `vardorvis`, `whisperer`, `leviathan`, `duke_sucellus`, `muspah`, `hueycoatl`, `moons`, `skotizo`, `giant_lairs`, `brutus`, `shellbane_gryphon`, `maggot_king`, `mad_angel`, `gemstone_crab`, and Nex |
| 6 | Guides for what task 5 finds reachable, as batch 4b | |
| 7 | `guides/Bosses.md`: link the pages; preview; number check; report to the owner | |
