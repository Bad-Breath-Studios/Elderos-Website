---
name: wiki-writing
description: Use when writing, changing, checking or removing anything on the Elderos wiki (wiki.elderos.io, Elderos-Website/Wiki). This includes articles, their pictures and GIFs, navigation boxes, old-address redirects and the data corrections (scope.yaml, versions.yaml, names.yaml, pictures.yaml). Also when finished game work changes something players see (a boss, skill, minigame, quest, item, window or rule), because its article must be updated in the same session, and when an item or monster is missing from the wiki or shows wrong.
---

# Writing for the Elderos wiki

`Elderos-Website/Wiki/README.md` is the full reference: every header field, block, data file and build error. **Read it before
your first article.** This skill says how to work and what the reader needs.

Working sessions write. **Only the deploy session publishes**, after World 1 is updated (`deploying-elderos`, runbook section "Wiki").

## Steps

1. **Work in your Website worktree** (root `CLAUDE.md`). Search `Wiki/articles/` first: update an article before you add one.
2. **Find the facts in the code**, in the version that will be merged with your work. Not from memory, not from the OSRS wiki: Elderos differs.
3. **Write** `Wiki/articles/<category>/<Title_with_underscores>.md`.
4. **Build the preview** (below) and read the page in a browser. The build stops on a broken link or an unknown name and says what is wrong.
5. **Commit.** It goes out with your work on "clean up". In your report, name the articles and where each number came from.

## What never goes on the wiki

- Exploits, bugs players could use, and security details.
- Staff commands, test commands and developer tools. Commands every player has are fine.
- Story that is not released, and content that is not in the game yet. "Coming soon" is not an article.
- Money plans: prices of ranks, store plans, income.
- Player data: names, chats, bans, screenshots that show other players.
- Placeholder numbers. Look for "placeholder", "first guess" or "until the balancing stage" near the constant in the code. Leave the number out.
- Things that are secret on purpose, such as hidden combinations.
- Text copied from another wiki.

Only what exists in Elderos is written. If players cannot reach it now, it gets no article. If you find something that looks unreachable or
broken, tell the user; don't write around it.

## Numbers come from data blocks

- Stats, drops, chances, recipes, shops and XP: use the blocks (`:::drops`, `:::loot`, `:::made_by`, `:::used_in`, ...) and `entity:`. They follow
  the game; a typed number goes stale.
- Type a number only when no block can show it, such as the damage of a special attack. Take it from the Server code.
- Loot that a fight decides in code has no automatic table. Write a `:::table`, checked against the code. The README says which monsters need one.
- If a number from the data looks wrong, the game or the export may be wrong. Tell the user. Don't type over it.

## Titles

- The title makes the address: `The Silent Bell` is `/w/The_Silent_Bell/`. Capitals count.
- **A quest's article has exactly the quest's name in the game**, letter for letter. The Wiki button of the quest window builds the address from that
  name; any other title sends players to the "page not found" page. When a quest is renamed, rename its article too.
- An article about an item or monster needs `entity:` with the game's name. It then takes the place of the automatic page.
- After renaming an article, fix the links to it (the build names them). `redirects.yaml` is only for addresses of the old MediaWiki,
  so an old `/w/...` address stops working: rename only with a reason.

## How it should read

- Plain words, short sentences, active voice. "You need level 60", not "A level of 60 is required".
- Start with one sentence that says what it is, with the name in bold. Then what a player wants to know first: where it is, what you need, what you get.
- Say what is different from OSRS when that would surprise a player.
- No filler, no praise, no jokes only we understand, no history of changes.
- Link the first mention of anything that has a page: `[[Abyssal whip]]`.
- Write "Elderos", never "ElderOS".

A small article:

```markdown
---
title: The Animated Champion
entity: The Animated Champion
summary: One sentence for search and link previews.
---
:::infobox
Location: [[Warriors' Guild]]
:::

**The Animated Champion** is ...

## Drops

:::drops
:::
```

## The data files (`Wiki/data/`)

| File | Change it when |
|---|---|
| `scope.yaml` | an item or monster has a page and should not, or has none and should. First ask why: usually nothing in the game gives it yet, and then no page is right. |
| `versions.yaml` | the versions of a monster need better names than "Level N" |
| `names.yaml` | a source or place has a game name that says little ("Space" for a bird house spot) |
| `pictures.yaml` | the drawn picture of a monster is wrong because code sets its look |
| `redirects.yaml` | an address of the old MediaWiki should lead somewhere else |

Every line in `scope.yaml`, `names.yaml` and `pictures.yaml` gets a `# why` comment. `sample.json` is test data; leave it alone.

## Pictures and GIFs

- **Item icons and monster pictures are drawn from the game cache.** Never take or commit them by hand.
- **Take other pictures in the running game** with the skill `ingame-testing` (its rules count: your own test client, the local server only, never start or
  restart the server). `B shot` gives a PNG.
- No window over the picture, no chat, no names, no staff icon, no test items.
- Info box picture: at most 600 px wide. GIF: at most 480 px wide, 3 to 5 seconds, under 3 MB.
- The test bridge takes single pictures only. For a GIF, take several in a row, crop them the same way and join them with Python's Pillow. This way of making a
  GIF is not tried yet: look at the result before you commit it.
- Files go in a folder named like the article: `Wiki/articles/bosses/The_Animated_Champion/attack.gif`. No spaces in the name, and a caption that says what it shows.

## Preview

In Git Bash. The preview only writes its own folder and publishes nothing.

```bash
ROOT="C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos"
WT="$ROOT/.worktrees/website/<your worktree>"
cd "$ROOT/Elderos-Deploy"
py tools/publish_wiki.py --preview C:/temp/wiki-<your worktree> --website "$WT" --data dist/wiki-data-live.json
py -m http.server 8930 -d C:/temp/wiki-<your worktree>   # then open http://localhost:8930/ ; stop it when you are done
```

- Other sessions preview too: keep your own folder name, and pick another port if 8930 is taken.
- `dist/wiki-data-live.json` is the game data of the last publish; the deploy session keeps it there. It does not know items or monsters that are newer. For those,
  export from **your own Server worktree** and give that file (`docs/mechanics/wiki-export.md` in Elderos-Server says what the worktree needs):

  ```bash
  cd "$ROOT/.worktrees/server/<your worktree>"
  JAVA_HOME="C:/Users/omarn/.jdks/openjdk-25.0.1" ./gradlew :elderos:exportWikiData -PallowBehind   # writes build/wiki/wiki-data.json
  ```

  `-PallowBehind` is for a preview only, never for a publish. Don't export in the main checkout: it compiles there, and that breaks a local server that
  runs from it. Never rebuild the main cache for this.
- Without `--data` the build uses a tiny sample. Good enough to check the layout, not the links.
- Without `--art` there are no drawn pictures. If `dist/wiki-art` exists, add `--art dist/wiki-art`; if the build then says a picture is missing, leave `--art` out.
  Don't run the art tool on that folder: it deletes the pictures your list does not name.

## Before you say it is done

- [ ] The build passed, and you read the finished page, not only the Markdown.
- [ ] Every fact is checked in the code, and your report says where.
- [ ] Nothing from "What never goes on the wiki" is in it.
- [ ] A quest article's title equals the quest's name.
- [ ] You published nothing.
