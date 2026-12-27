# Elderos Wiki

Articles for wiki.elderos.io. Edited through git only. Built by `Elderos-Deploy/tools/publish_wiki.py`.

## Folders

- `articles/<category>/<Title_with_underscores>.md`: one article. The folder name is the category (`-` shows as a space).
- `articles/<category>/<Title_with_underscores>/`: that article's pictures and GIFs. Same name as the `.md` file.
- `navboxes/<name>.yaml`: a navigation box (`title`, `pages`), shared by the pages it lists. Every page must exist; this is checked when an article shows the box.
- `templates/`: the page layout, styles and search script. After a change to `wiki.css` or `wiki.js`, raise its `?v=` in `page.html`.
- `data/sample.json`: stand-in game data (items, monsters, drops) until the real export exists.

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
- `entity`: optional. The monster or item this page is about; it must be in the game data.
- `summary`: optional. Shown in search, on the home page and in link previews.
- No other header fields. Put a value that contains `: ` in quotes.
- The contents box appears by itself before the first `##`, when the page has two or more headings.
- Link to a page: `[[Page title]]` or `[[Page title|shown text]]`, in text, tables and blocks. The page must exist.
- Link to another site: `[shown text](https://...)`.
- Raw HTML is not allowed; it is shown as text.

## Blocks

```markdown
:::infobox Title of the box
image: file-in-the-article-folder.png
Any label: any value, links allowed
:::

:::drops Monster name
:::

:::table
Header one | Header two
cell | cell
:::

:::navbox name-of-the-yaml-file
:::

![Caption under the picture](file-in-the-article-folder.gif)
```

- Put the info box first, the navigation box last.
- Each block starts with `:::name` and ends with `:::`, both alone on their line. A block can't hold another block.
- Inside a block only `[[links]]` work: no bold, no Markdown links. For those in a table, use a normal Markdown table.
- A picture is alone on its line, with no title and no spaces in the file name. The caption can hold `[[links]]`.
- Blocks and pictures work even inside a code sample, so an article can't show this syntax.
- Drops are never typed by hand: use `:::drops`. An item links to its page when it has one.
- Other numbers (hitpoints, levels, damage) are typed for now. Take them from the Server code, never from memory.

Rarity colours in a drop table: `Always` blue, up to 1/25 green, up to 1/100 yellow, up to 1/1000 orange, rarer red.
Anything that is not `Always` or a fraction stays grey.

## Pictures

Take them in game. Info box picture: at most 600 px wide, no interface over it. GIF: at most 480 px wide, 3 to 5 seconds,
under 3 MB.

## Check your work

From `Elderos-Deploy`:

```bash
py tools/publish_wiki.py --preview C:/temp/wiki --website <your Website worktree>
py -m http.server 8930 -d C:/temp/wiki
```

Then open http://localhost:8930/. The preview folder must be new, empty or an earlier preview; it is replaced each time.

The build stops and says what is wrong. The old preview stays as it was. These stop it:

- A link to a page that does not exist.
- A picture file that is missing, or a picture not alone on its line.
- An unknown `:::name`, or a line starting with `:::` that is not a block.
- A block that is not closed.
- Lines inside `:::drops` or `:::navbox`.
- A monster or an `entity` that is not in the game data.
- A navigation box that does not exist.
- An info box line without `Name: value`.
- An empty table.
- A bad or unknown header field.
- Two pages with the same title.
- An article file not at `articles/<category>/<Title>.md`.
- A file not saved as UTF-8.
