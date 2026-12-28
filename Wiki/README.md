# Elderos Wiki

Articles for wiki.elderos.io. Edited through git only. Built by `Elderos-Deploy/tools/publish_wiki.py`.

## Folders

- `articles/<category>/<Title_with_underscores>.md`: one article. The folder name is the category (`-` shows as a space).
- `articles/<category>/<Title_with_underscores>/`: that article's pictures and GIFs. Same name as the `.md` file.
- `home.md` and `home/`: the top of the home page and its pictures. See "Home page".
- `navboxes/<name>.yaml`: a navigation box (`title`, `pages`), shared by the pages it lists. Every page must exist; this is checked when an article shows the box.
- `templates/`: the page layout, styles and search script. After a change to `wiki.css` or `wiki.js`, raise its `?v=` in `page.html`.
- `data/sample.json`: a small stand-in for the game data, used when a build is not given the real export.
- `data/scope.yaml`: hand corrections to which items and monsters get a page.
- `data/versions.yaml`: optional names for the versions of a monster.
- `data/names.yaml`: clearer names for what things are gathered from and where they are made.
- `data/pictures.yaml`: which monster picture to show when the drawn one is wrong.
- `data/redirects.yaml`: where the pages of the old wiki went.

## An article

```markdown
---
title: The Animated Champion
entity: The Animated Champion
summary: One sentence.
---
Plain Markdown. Sections start with ## and ###.
```

- `title`: required. It must start with a letter or digit. Letters, digits, spaces, `'`, `(`, `)` and `-`. It makes the address (`/w/The_Animated_Champion/`), so two pages can't share one.
  `Items` and `Monsters` are reserved for the A to Z lists.
- `entity`: optional. The monster or item this page is about; it must be in the game data.
- `summary`: optional. Shown in search, on the home page and in link previews.
- No other header fields. Put a value that contains `: ` in quotes.
- The contents box appears by itself before the first `##`, when the page has two or more headings.
- Link to a page: `[[Page title]]` or `[[Page title|shown text]]`, in text, tables and blocks. The page must exist.
  `[[Items]]` and `[[Monsters]]` are the A to Z lists, in a build that has them.
- Link to another site: `[shown text](https://...)`. A link of this kind to a page of the wiki (`/w/...`) stops the build:
  nothing would check it. `[text](#heading)` and `[text](/)`, the home page, are fine.
- A row of a table needs as many cells as the header, in a `:::table` and in a Markdown table.
- Raw HTML is not allowed; it is shown as text.

## Where the data comes from

Items, monsters, drop tables, loot boxes and recipes (what skills make and gather) come from the game server's own data, exported in `Elderos-Server`
with `gradlew :elderos:exportWikiData -Pout=<folder>` and given to the build with `--data <folder>/wiki-data.json`.
Without `--data` the build uses `data/sample.json`. Both must be `version` 3; the build refuses any other version. The
sample may lack what `scope.yaml`, `versions.yaml` and `names.yaml` name; the real export may not.

Every listed item and monster gets a page by itself (info box, examine text, then a monster's drops, or an item's
"How to get it", "Dropped by", "Found in", "Loot" and "Used in", each only when it has something to show),
and `/w/Items/` and `/w/Monsters/` list them. A hand-written article takes the generated page's place only through
its `entity:`. An article titled like an item or monster needs `entity:` with that same name; without it, or with a
different one, the build stops.

A monster is listed when it stands on the map, has a real drop table or has loot its fight code decides. An item is
listed when players can get to it: a shop sells it, a fight gives it in code, it is custom, a **listed** monster drops
it, a **listed** loot box holds it, or a usable recipe gives it. The reward casket of a clue is listed when staff have finished the clues of its
tier (the export's `heldClueTiers` names the others); until then the items only it holds have no page either.
`data/scope.yaml` corrects that with four lists (`include_items`, `exclude_items`, `include_monsters`,
`exclude_monsters`), one name or id per line, each with a `# why` comment:

```yaml
include_monsters:
  - The Animated Champion  # spawned by code inside the Warriors' Guild
```

A page's heading is the game's own name ("Rune knife(p++)"). Characters an address cannot hold are replaced only in the
address and in lists.

A monster with several versions calls them "Level N" (then "Level N (2)" and so on, counting only listed ones).
`data/versions.yaml` gives them names instead, one `NPC id: name` per line. One id of a version is enough.

```yaml
50110: Steel
```

The build stops on an id the game data does not have, two different names for one version, two versions of a monster
with the same name, or a line that is not `number: text`.

## Blocks

```markdown
:::infobox Title of the box
image: file-in-the-article-folder.png
Any label: any value, links allowed
:::

:::examine
:::

:::drops
:::

:::drops Monster name | version
:::

:::loot Box item name
:::

:::dropped_by Item name
:::

:::found_in Item name
:::

:::made_by Item name
:::

:::used_in Item name
:::

:::table
Header one | Header two
cell | cell
:::

:::cards
[[Page title]] | One sentence. | file-in-the-article-folder.png
[Shown](https://example.com) | One sentence.
:::

:::navbox name-of-the-yaml-file
:::

![Caption under the picture](file-in-the-article-folder.gif)
```

- Put the info box first, the navigation box last.
- Each block starts with `:::name` and ends with `:::`, both alone on their line. A block can't hold another block.
- Inside a block only `[[links]]`, `{icon:}` and `{item:}` work: no bold, no Markdown links (except as the target of a
  card). For those in a table, use a normal Markdown table.
- A picture is alone on its line, with no title and no spaces in the file name. The caption can hold `[[links]]`.
- A picture is a `.png`, `.jpg`, `.jpeg`, `.gif` or `.webp` file. Only those the article shows are published; the build
  names the other files of its folder in a note.
- Blocks and pictures work even inside a code sample, so an article can't show this syntax. `[[links]]`, `{icon:}` and
  `{item:}` are left as written there.
- `:::examine`, `:::drops`, `:::loot`, `:::dropped_by`, `:::found_in`, `:::made_by` and `:::used_in` without a name are about the article's
  `entity:`. A title on `:::infobox` is optional then: it takes the entity's name.

| Block | Shows |
|---|---|
| `:::examine` | The examine text of the entity. Takes no name. |
| `:::drops Name` | A monster's drop tables. Add `\| Level 5` for one version only; use its name if `versions.yaml` gives one. |
| `:::loot Name` | What a loot box item holds, with the chance per opening (the box's number of rolls is counted in). |
| `:::dropped_by Name` | The monsters that drop an item: one row per monster, quantity and rarity, with the versions that have it. |
| `:::found_in Name` | The loot boxes that hold an item. |
| `:::made_by Name` | How players get an item: the shops that sell it, and how it is made and gathered: materials, tools, place or source, skill, XP, quantity, chance. |
| `:::used_in Name` | What an item is used for, as a material or as a tool: the product, the skill, the place and the amount used. |

### Icons and items in text

```markdown
{icon:file-in-the-article-folder.png} Moderator: see {item:Abyssal whip}.
```

- `{icon:file.png}` is a small picture in the line, at most 28 px high. The file is in the article's own folder, with the
  same names and kinds as other pictures, and is published like them.
- `{item:Item name}` is the item's drawn icon (in a build with `--art`) and a link to its page. The item must have a page.
  The title of its page works too ("Ring (id 5)"), for one of several items of a name.
- Both work in text, lists, headings, picture captions, Markdown tables, `:::table` cells, info box values (not labels)
  and `:::cards`. Not in the header, a block's name line or a navigation box file.
- Inside another link (a `[[link]]`'s shown text, a Markdown link, a card) only `{icon:}` works: `{item:}` is a link itself.

### Cards

`:::cards` is a grid of link cards, one per line: `target | text | picture.png`.

- The target is `[[Page title]]`, `[[Page title|shown]]` or `[Shown](https://...)` to another site. The whole card links there.
- The text is one plain sentence. It may hold `{icon:}` but no link.
- The picture is optional. It is in the article's folder and shows at the top of the card, centred in a space 96 px high:
  a small one keeps its size, a large one is made smaller.

### The automatic info box

With an `entity:`, the info box is filled from the game data (combat level, hitpoints, value, requirements and so on,
plus a closed "Combat stats" or "Bonuses" part). Don't type those. Add only lines the data can't give, such as
`Location` or `Max hit`; they follow the automatic rows.

- A line whose label matches exactly one automatic row (any case) replaces that row, in the open or the closed part.
  Use it only when the data is wrong, and say why in the commit.
- Some labels name more than one row in the closed part, and the build stops on them. Write the longer label:

| Row | Label | Too vague |
|---|---|---|
| A level | `Magic level`, `Ranged level` | `Magic`, `Ranged` |
| An attack bonus | `Attack Stab`, `Attack Magic` | `Stab`, `Slash`, `Crush`, `Magic`, `Ranged` |
| A defence bonus | `Defence Stab`, `Defence Magic` | `Stab`, `Slash`, `Crush`, `Magic` |

  A short label that names one row is fine (`Strength`, `Melee strength`, `Prayer`; `Attack` is the Attack level).
- Some bosses have no `Hitpoints` or `Attack speed` row: their fight has no single number (it grows with the players, or
  changes per phase). A sentence from the game data under the rows says it instead.
- Examine text is not an info box row. Show it with `:::examine`.
- A monster with several versions gets one tab per version. A replaced or added line shows on **every** version.

### Drops

Don't type drop tables: use `:::drops`, so they follow the game. An item links to its page when it has one. A table
is written by hand, with `:::table`, only for loot the game decides in code (so the export doesn't have it, like the
Champion's dragon defender, whose chance rises). Keep it in step with the Server code.

For some monsters the export says the fight decides the loot (Zalcano, the Barrows brothers and the world bosses, for
example). They get no drop tables: `:::drops` shows one sentence saying so. Their article must carry a `:::table`
checked against the Server code, with `{rarity}` cells for the chances.

`:::drops` adds these sentences by itself; don't write them in an article:

- "The fight also gives loot that is not in this table.": code adds to the table (Vorkath's head, for example).
- "No drops in this form.": this version drops nothing, but another version of the monster does.
- "Clue scrolls are not listed yet.": while any clue tier is held back.

### Recipes

Don't type recipes: use `:::made_by` and `:::used_in`, so they follow the game.

- Only usable recipes show. To make something, every material and tool must be a listed item. To gather it, the source
  must be on the map and every material (bait, a seed) listed; the tool need not be. With no usable recipe the block
  shows nothing, so leave out its heading too.
- `:::made_by` starts with "Sold at:" and the names of the shops, as the game shows them, when a shop sells the item. Only
  shops whose keeper stands on the map count (`shops` in the export). Prices are not told.
- `:::made_by` has up to three tables: "Made", "Gathered" and "Also comes from". The last is for what is left over from
  getting something else: a container or tool handed back, or a failure (burnt food). The export says which outputs
  are leftovers (`leftover`); their order means nothing. In a row, "Also gives" are the other products and "Left over"
  the leftovers; under "Also comes from" the products are headed "Made with it". Rows go by level. Gathered rows of one
  level keep the export's order, which has the donators' Everlasting sources last.
- `:::used_in` goes by skill, then level. Leftovers are not listed as products.
- Rows that would look the same are one row. Ways that differ only in their source or place share a row that names each.
  Different items of one name (the bird nests) are one line; "5 kinds" opens a link to each, with its examine text.
- After 30 rows the rest of a table is closed behind "Show N more"; in a cell with more than 8 lines, all after the sixth.
- In a table with chances, "Always" means just that; a "–" means a note may say more about the chance.
- The game's notes always show, each once: under its row when only that row has it, else under the table, with a
  number such as [1] in its rows unless all have it. A way that is only a note ("Costs 6 Renown points.") has no table.

#### Clearer names for sources and places

What something is gathered from, or made at, has the game's own name. Some of those say little ("Space" is a spot for a
bird house). `data/names.yaml` gives them the name the wiki shows, each with a `# why` comment. It has three lists:

```yaml
objects:  # by object id
  30565: Bird house spot  # "Space": where a bird house is put
npcs:     # by NPC id
  8523: Aerial fishing spot  # "Fishing spot" like all others, but fished with a cormorant
places:   # by the game's name, exactly as the export has it
  Hopper: Hopper (Motherlode Mine)  # the only hopper something is made at
```

- The ids are those of `from.ids` in the export; `objects` and `npcs` are apart because an object and an NPC can share an
  id. One id of a source is enough: it names the whole source, everywhere it is used.
- `places` changes only a `place` that is exactly that text.
- An NPC with a new name still links to its page. It changes nothing else: not the page of a monster, nor its title.
- Rows are put together by the name shown and everything else they show, so two sources given one name can become one line.
- Say what a player would call it, and name a place only when the map or the Server code shows it is there. Don't put
  numbers of the game in a name: they go stale.
- Don't rename NPCs that have a personal name.

The build stops on an id or place no recipe uses, a name that is the game's own already, two different names for one
source, a line listed twice, an unknown list, or a line that is not `id: name` (`place: name`).

### Chances in a table of your own

A body cell of `:::table` that starts with `{rarity}` gets the drop tables' colour: `{rarity} Always`, `{rarity} 1/25`.
Put only the chance in the cell; with other words after it, it stays grey.

Other numbers (damage, special attacks) are typed. Take them from the Server code, never from memory.

A chance up to 1/2 is written 1/N, above that as a percentage, in every table of the wiki.

Rarity colours: `Always`, and one or more `per kill` or `per opening`, are blue; a percentage counts as its chance; a chance up to 1/25 green, up to 1/100
yellow, up to 1/1000 orange, rarer red. Anything else (`Unknown`, other text) stays grey.

## Home page

`home.md`, when there is one, is the top of the home page. It is written like an article: Markdown, every block,
`[[links]]`, `{icon:}` and `{item:}`, with its pictures in `home/`.

```markdown
---
summary: One sentence.
---
Welcome. ## and ### work as in an article.
```

- The header is optional and holds only `summary`, the page's description in link previews. No `title`, no `entity`.
- Under it the home page lists all pages by category, under "All pages", then "Browse". There is no contents box.
- It is not an article: it has no page under `/w/` and is not in search or `lookup.json`. It is checked like one, and
  faults are reported as `home.md:` (header) or `home:`.
- Without `home.md` the home page is just the lists.

## Drawn pictures

Item icons and monster pictures are drawn from the game cache, not taken by hand, and are never committed. They are on
the pages of a build that is given an art folder with `--art`; without it, only the pictures in `articles/` show.

1. Write the list of wanted pictures (from `Elderos-Deploy`):

   ```bash
   py tools/publish_wiki.py --art-list C:/temp/art-wanted.json --website <your Website worktree> --data <folder>/wiki-data.json
   ```

2. Draw them (from `Elderos-Blender`; its `scripts/wiki/README.md` says more). Pictures that did not change are kept:

   ```bash
   scripts/wiki/wiki_art.sh C:/temp/art-wanted.json C:/temp/wiki-art
   ```

Then build with `--data <folder>/wiki-data.json --art C:/temp/wiki-art`. When the build says the art folder lacks
something, do both steps again.

They show by themselves:

- An item's icon: in its info box, and beside its name in drop, loot and recipe tables, `:::found_in`, the Items list and search.
  A `[[link]]` gets one only when it is all a body cell of a `:::table` holds. In text, lists, info box lines, navigation
  boxes and Markdown tables a link has no icon.
- A monster's picture: in the info box, one for each version.
- Something that could not be drawn has no picture, and its page leaves no gap. The build counts these in a note.

An `image:` line in an article's info box always wins, for every version of a monster. Leave it out when the versions
look different.

When a monster's picture is wrong because its look is set by code, name another NPC to show in `data/pictures.yaml`,
one `NPC id: NPC id` per line, each with a `# why` comment. Then do both steps again.

```yaml
50100: 7286  # the fight gives it this look
```

A version shows the picture of its lowest NPC id that has one.

## Pictures you take

Take them in game. Info box picture: at most 600 px wide, no interface over it. GIF: at most 480 px wide, 3 to 5 seconds,
under 3 MB.

## Old addresses

`data/redirects.yaml` sends the addresses of the old MediaWiki (`index.php?title=Old_title`, `/wiki/Old_title`, `/Old_title`)
to a page of this wiki, one `Old title: Page_slug` per line:

```yaml
Warriors guild: Warriors'_Guild
"2007": Items
```

- Left is the old title. Spaces and underscores are the same: the build turns them all into underscores. Capitals count, but not in the first letter.
  Put a title in quotes when it is only a number or contains `: ` or ` #`.
- Right is the page as in its address, `/w/<slug>/`. Generated pages, `Items` and `Monsters` count too.
- An old title that is not listed goes to the page of that very name. Without one it goes to the home page, or for the short
  form `/Old_title` to the "page not found" page.

The build stops on a page that does not exist, an old title listed twice, or a line that is not `Old title: Page_slug`.
A build of the sample leaves out the lines whose page it lacks. An empty file is fine.

## What a build holds besides the pages

| File | For |
|---|---|
| `404.html` | The page shown for an address that does not exist. |
| `search.json` | The search box. |
| `lookup.json` | The Wiki buttons and search of the game client: the page of an item id, an NPC id or a name. See below. |
| `redirects.json` | `{"Old_title": "Page_slug"}`, from `redirects.yaml`. |
| `publish-info.json` | `pages`: the SHA-256 of each page's `index.html`, by slug. `written`: the slugs of the hand-written articles. It tells which pages a publish changes. |

`lookup.json` looks like this:

```json
{"version": 1, "items": {"4151": "/w/Abyssal_whip/"}, "npcs": {"415": "/w/Abyssal_demon/"}, "names": {"abyssal whip": "/w/Abyssal_whip/"}}
```

- `items` and `npcs`: every id with a page, for a monster those of all its listed versions. Notes and bank placeholders have
  no line: the client asks for the plain item.
- `names`: in lower case, the title of every page but the A to Z lists, and the game's own names. A game name that two pages share
  (an item and a monster called the same) is left out; their titles still work.
- The client opens the OSRS wiki for what is not in it. It takes only addresses that start with `/w/` and end with `/`, and
  ignores a file of another `version`, or one over 2 MB. It keeps the file for 30 minutes.

Everything in the build is published, except files and folders whose name starts with a dot. Those in `shared/` and
`templates/` are not even copied.

## Check your work

From `Elderos-Deploy`:

```bash
py tools/publish_wiki.py --preview C:/temp/wiki --website <your Website worktree>
py -m http.server 8930 -d C:/temp/wiki
```

Then open http://localhost:8930/. The preview folder must be new, empty or an earlier preview; it is replaced each time.

The build stops and says what is wrong. The old preview stays as it was. Faults in article headers, navigation box files
and `redirects.yaml` are listed first, all of them; the rest is checked once those are right. These stop it:

- A link to a page that does not exist.
- A Markdown link to a page of this wiki, or one that does not start with `https://`, `http://` or `mailto:`.
- A Markdown picture from another site.
- A picture file that is missing or is not a picture, or a picture not alone on its line. The same for an `{icon:}` and a
  card's picture.
- An `{icon:}` file name with spaces or brackets, or an `{item:}` that is not a listed item with a page.
- `{item:}` inside another link, or `{icon:}`/`{item:}` in an info box label.
- A `:::cards` block without lines, a card that is not `target | text | picture.png` (the picture may be left out), a
  target that is neither a `[[link]]` nor a link to another site, or a link in a card's text.
- A `home.md` header that is not closed or holds anything but `summary`.
- An unknown `:::name`, or a line starting with `:::` that is not a block.
- A block that is not closed.
- Lines inside `:::drops`, `:::loot`, `:::dropped_by`, `:::found_in`, `:::made_by`, `:::used_in`, `:::examine` or `:::navbox`.
- A monster, item, version, box or `entity` that is not in the game data, or that the wiki does not list.
- A `scope.yaml` entry the game data does not know.
- A recipe output without `leftover`, or a recipe with nothing but leftovers.
- An item whose `make` or `gather` reason and the recipes disagree, or a recipe naming an item the data lacks. Also in the sample.
- A reserved title.
- An article titled like an item or monster that does not claim it with `entity:`.
- A name after `:::examine`.
- A fault in `versions.yaml` (an NPC id listed twice is one), and with `--art` the same in `pictures.yaml`.
- A fault in `names.yaml`, such as an id no recipe gathers from.
- An art folder that is broken, or lacks a picture the wiki needs.
- A navigation box that does not exist.
- An info box line without `Name: value`.
- An info box label that matches more than one row.
- An empty table, or a row with more or fewer cells than the header.
- A fault in `redirects.yaml`, or a redirect to a page that does not exist.
- A bad or unknown header field.
- Two pages with the same title.
- An article file not at `articles/<category>/<Title>.md`.
- A file not saved as UTF-8.
