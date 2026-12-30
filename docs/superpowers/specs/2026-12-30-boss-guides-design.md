# Boss guides on the wiki: design

Date: 2026-12-30. Status: approved by the owner 2026-12-30.

## Goal

Every boss a player can reach has a full guide on our own wiki, so players need no other site and Eli (the in-game AI)
can answer boss questions from what we wrote. This comes before the "Eli in global chat" project, which depends on it.

## Owner decisions (2026-12-30)

- Our own guides, in our own words. No text or pictures are copied from the OSRS Wiki: its text is CC BY-NC-SA 3.0
  (non-commercial) and we run a store. Its facts may be used as a reference.
- Eli answers only from our wiki and game data, so there is no "same as OSRS" marker: each guide is complete.
- Known custom content: raids are boss fights only, and the dragon defender comes from the Animated Champion.
- Guides first, then Eli in global chat.

## What exists

- The wiki builds a page for each listed monster by itself: stats, examine text and drops, from the server's data.
- Written guides exist for General Graardor, Kree'arra and The Animated Champion. The `Bosses` page is the hub.
- Rules for articles: `Wiki/README.md` and `docs/wiki-rollout/skills/wiki-writing/SKILL.md`. They apply here in full.

## How each guide is made

1. **Can players reach it?** Check the teleport, the entrance and the private-copy list. If not, it gets no guide and goes
   on a "not reachable" list for the owner.
2. **Read our fight code.** Attacks, max hits, speeds, phases, prayers, immunities, entry rules, private copy.
3. **Compare with OSRS.** Each difference goes in a table: on purpose, or looks like a bug. The owner decides the unclear
   ones. Bugs are reported, not fixed as part of this work, and never written on the wiki.
4. **Write the guide** from our code. Where OSRS and our code disagree, the guide says what our code does.
5. **Check**: the wiki preview builds, every typed number is traced to a line of code, and nothing is a placeholder value.

## What a guide holds

- Info box: location, max hits, solo or group, requirements.
- Opening sentence: what it is and why you would fight it.
- **Getting in**: the exact command, teleport or entrance, and what it costs.
- **The fight**: attacks, phases and specials, each with how to avoid it.
- **Strategy**: what to pray, which attack styles work, what to bring, common ways to die.
- **Drops**: the automatic block. Loot decided in fight code gets a table checked against that code.

Fights with several bosses (Dagannoth Kings, Barrows, Moons of Peril) get one shared guide. The automatic page of each
boss stays. The `Bosses` page links every guide and gains the bosses it does not list, such as Zulrah.

## Order

| Batch | Bosses |
|---|---|
| 1 | Zulrah, Vorkath, Barrows and the Seventh Brother, Giant Mole, King Black Dragon, Scurrius, Dagannoth Kings |
| 2 | Commander Zilyana, K'ril Tsutsaroth, Corporeal Beast, Kalphite Queen, Kraken, Sarachnis, Thermonuclear smoke devil, Abyssal Sire, Araxxor, Amoxliatl |
| 3 | The Wilderness bosses |
| 4 | The Nightmare and Phosani's Nightmare, Tormented Demons, Demonic gorillas, Zalcano, and each of these that turns out to be reachable: Moons of Peril, Alchemical Hydra, Cerberus, Grotesque Guardians, Phantom Muspah, Duke Sucellus, the Leviathan, Vardorvis, the Whisperer, the Hueycoatl, Yama, Doom of Mokhaiotl, Skotizo, Brutus, Gemstone Crab, Mad Angel, Maggot King, Shellbane gryphon |
| Later | The raids, once their fights are finished (still being built) |

The owner reviews each batch in a local preview. Nothing is published by this work: the deploy session publishes the
wiki, with the owner's yes.

## Checks before batch 1

An earlier note lists drop rows whose item id does not match the name beside it (Graardor and K'ril hilts, Vorkath) and
boss configs with placeholder hitpoints or attack speeds. The automatic pages would repeat such mistakes, so both are
checked again for the bosses of a batch, and what is still wrong goes to the owner before that batch is published.

## Keeping it right

A change to a boss updates its guide in the same session. `wiki-writing` already asks for this.

## Not part of this

Pictures and GIFs of the fights, guides for skills or quests, fixing boss bugs, and Eli's global chat work.
