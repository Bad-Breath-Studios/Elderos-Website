# Wiki, part 1: builder, page layout and sample page: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A tool that builds the Elderos wiki from Markdown files into finished HTML pages in a local folder, with the OSRS wiki's page layout in the Elderos theme, and one real sample boss page for the owner to approve.

**Architecture:** Articles are Markdown files in `Elderos-Website/Wiki/articles/<category>/`. A Python package in `Elderos-Deploy/src/wiki/` parses them, renders the special blocks (info box, drop table, table, navigation box, picture), checks every link and picture, and writes static pages plus a search index. Page look lives in `Elderos-Website/Wiki/templates/`.

**Tech Stack:** Python 3 (`py`), `markdown` 3.x, `pyyaml`, `pytest`; vanilla HTML/CSS/JS.

**Spec:** `docs/superpowers/specs/2026-12-27-wiki-design.md`. This is part 1 of 3:

1. **This plan**: builder, layout, sample page, local preview only.
2. Game data: server export, icons and monster pictures from the cache, generated item and monster pages.
3. Publishing to Cloudflare, the deploy runbook step, the `CLAUDE.md` rule and `wiki-writing` skill, the switch-over from MediaWiki.

Nothing in this plan publishes anything or touches MediaWiki.

## Global Constraints

- Brand name is "Elderos", never "ElderOS".
- Two repos, one worktree each, both on branch `feature/wiki`:
  - `WEB=C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/.worktrees/website/wiki` (exists)
  - `DEP=C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/.worktrees/deploy/wiki` (Task 1 creates it)
- Never edit files in the main checkouts (`Elderos-Website/`, `Elderos-Deploy/`). Never merge or push; the owner says when.
- Website rules (`$WEB/SECURITY.md`): no inline `<script>`, no inline event handlers, text put into the page from JS goes through `textContent`.
- Never add `.ambient-bg`/`.grain` rules, a `body` background or a `--bg-page` override to `wiki.css`.
- Colours come from the `:root` variables in `shared/shared.css` (`--bg-card`, `--accent`, `--text`, `--text-dim`, `--border`, ...). Fonts: Cinzel for headings, Outfit for body.
- Page addresses: `/w/<Title_with_underscores>/` (file `w/<slug>/index.html`). Media: `/media/<category>/<slug>/<file>`.
- Article text is never trusted as HTML: raw HTML in an article is shown as text.
- Commit messages end with `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- Run Deploy tests from `$DEP`: `py -m pytest tests/<file> -v`.

## File Structure

```
$DEP/src/wiki/__init__.py     WikiError
$DEP/src/wiki/article.py      Article, slugify, parse_article, load_articles
$DEP/src/wiki/gamedata.py     Drop, Monster, Item, GameData, load_gamedata
$DEP/src/wiki/render.py       Context, markdown_html, wiki_links, inline, toc_html, page_url
$DEP/src/wiki/blocks.py       Block, split_blocks, render_block, rarity_class
$DEP/src/wiki/site.py         render_article, load_navboxes, build
$DEP/tools/publish_wiki.py    command line (preview only in this plan)
$DEP/tests/test_wiki_*.py     one test file per module

$WEB/Wiki/templates/page.html, wiki.css, wiki.js, logo.png
$WEB/Wiki/articles/bosses/The_Animated_Champion.md  (+ folder of the same name with its pictures)
$WEB/Wiki/navboxes/warriors-guild.yaml
$WEB/Wiki/data/sample.json    stand-in game data until part 2
$WEB/Wiki/README.md           article format
```

---

### Task 1: Articles (parse and load)

**Files:**
- Create: `$DEP/src/wiki/__init__.py`, `$DEP/src/wiki/article.py`
- Modify: `$DEP/requirements.txt`
- Test: `$DEP/tests/test_wiki_article.py`

**Interfaces:**
- Produces: `WikiError(ValueError)` in `src.wiki`; `Article(title, category, slug, body, entity="", summary="", media_dir=None)`; `slugify(title: str) -> str`; `parse_article(text: str, category: str, name: str) -> Article`; `load_articles(articles_dir: Path) -> list[Article]`.

- [ ] **Step 1: Create the Deploy worktree and add the dependency**

```bash
ROOT="C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos"
git -C "$ROOT/Elderos-Deploy" worktree add "$ROOT/.worktrees/deploy/wiki" -b feature/wiki main
```

Append this line to `$DEP/requirements.txt`, then run `py -m pip install -r requirements.txt` in `$DEP`:

```
markdown>=3.6
```

- [ ] **Step 2: Write the failing tests**

`$DEP/tests/test_wiki_article.py`:

```python
import pytest

from src.wiki import WikiError
from src.wiki.article import load_articles, parse_article, slugify

TEXT = "---\ntitle: The Animated Champion\nentity: The Animated Champion\nsummary: Boss of the guild.\n---\nIntro.\n\n## Fight\nText.\n"


def test_header_and_body_are_split():
    article = parse_article(TEXT, "bosses", "bosses/x.md")
    assert (article.title, article.category, article.slug) == ("The Animated Champion", "bosses", "The_Animated_Champion")
    assert (article.entity, article.summary) == ("The Animated Champion", "Boss of the guild.")
    assert article.body.startswith("Intro.")


def test_slug_keeps_case_and_swaps_spaces():
    assert slugify("Warriors' Guild (cellar)") == "Warriors'_Guild_(cellar)"


@pytest.mark.parametrize("title", ["a/b", "x?y", "<b>", "", "#top"])
def test_slug_refuses_characters_that_break_addresses(title):
    with pytest.raises(WikiError):
        slugify(title)


@pytest.mark.parametrize("text, part", [
    ("no header", "must start with a header"),
    ("---\nsummary: x\n---\nbody", "needs a title"),
    ("---\ntitle: A\ncolour: red\n---\nbody", "unknown header field colour"),
    ("---\ntitle: [\n---\nbody", "header is not valid"),
])
def test_bad_headers_name_the_file(text, part):
    with pytest.raises(WikiError, match=part) as error:
        parse_article(text, "bosses", "bosses/x.md")
    assert "bosses/x.md" in str(error.value)


def test_load_reads_every_category_and_sets_the_media_folder(tmp_path):
    (tmp_path / "bosses").mkdir()
    (tmp_path / "skills").mkdir()
    (tmp_path / "bosses" / "Champ.md").write_text("---\ntitle: Champ\n---\nx", encoding="utf-8")
    (tmp_path / "skills" / "Mining.md").write_text("---\ntitle: Mining\n---\nx", encoding="utf-8")
    articles = load_articles(tmp_path)
    assert [(a.category, a.title) for a in articles] == [("bosses", "Champ"), ("skills", "Mining")]
    assert articles[0].media_dir == tmp_path / "bosses" / "Champ"


def test_two_articles_with_the_same_title_are_refused(tmp_path):
    for category in ("bosses", "skills"):
        (tmp_path / category).mkdir()
        (tmp_path / category / "a.md").write_text("---\ntitle: Same name\n---\nx", encoding="utf-8")
    with pytest.raises(WikiError, match="both called 'Same name'"):
        load_articles(tmp_path)
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `py -m pytest tests/test_wiki_article.py -v`
Expected: FAIL, `ModuleNotFoundError: No module named 'src.wiki'`

- [ ] **Step 4: Write the code**

`$DEP/src/wiki/__init__.py`:

```python
"""The Elderos wiki builder: Markdown articles in, static HTML pages out."""


class WikiError(ValueError):
    """The wiki cannot be built; the message says what to fix."""
```

`$DEP/src/wiki/article.py`:

```python
"""Wiki articles: one Markdown file each, with a small header between two --- lines."""

import re
from dataclasses import dataclass
from pathlib import Path

import yaml

from . import WikiError

_TITLE_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9 '()\-]*")
_HEADER_RE = re.compile(r"---\r?\n(.*?)\r?\n---\r?\n?(.*)", re.S)
_FIELDS = {"title", "entity", "summary"}


@dataclass
class Article:
    title: str
    category: str
    slug: str
    body: str
    entity: str = ""
    summary: str = ""
    media_dir: Path | None = None


def slugify(title: str) -> str:
    title = title.strip()
    if not _TITLE_RE.fullmatch(title):
        raise WikiError(f"title '{title}' may only use letters, digits, spaces, ' ( ) and -")
    return title.replace(" ", "_")


def parse_article(text: str, category: str, name: str) -> Article:
    match = _HEADER_RE.match(text)
    if not match:
        raise WikiError(f"{name}: must start with a header between two --- lines")
    try:
        header = yaml.safe_load(match[1]) or {}
    except yaml.YAMLError as error:
        raise WikiError(f"{name}: header is not valid: {error}") from None
    if not isinstance(header, dict) or not header.get("title"):
        raise WikiError(f"{name}: header needs a title")
    unknown = sorted(set(header) - _FIELDS)
    if unknown:
        raise WikiError(f"{name}: unknown header field {unknown[0]}")
    title = str(header["title"])
    try:
        slug = slugify(title)
    except WikiError as error:
        raise WikiError(f"{name}: {error}") from None
    return Article(title, category, slug, match[2], str(header.get("entity") or ""), str(header.get("summary") or ""))


def load_articles(articles_dir: Path) -> list[Article]:
    articles = []
    for path in sorted(articles_dir.glob("*/*.md")):
        article = parse_article(path.read_text(encoding="utf-8"), path.parent.name, f"{path.parent.name}/{path.name}")
        article.media_dir = path.with_suffix("")
        articles.append(article)
    seen: dict[str, str] = {}
    for article in articles:
        key = article.slug.lower()
        if key in seen:
            raise WikiError(f"two articles are both called '{article.title}' ({seen[key]} and {article.category})")
        seen[key] = article.category
    return articles
```

- [ ] **Step 5: Run the tests**

Run: `py -m pytest tests/test_wiki_article.py -v`
Expected: all PASS

- [ ] **Step 6: Commit**

```bash
git -C "$DEP" add requirements.txt src/wiki tests/test_wiki_article.py
git -C "$DEP" commit -m "Wiki builder: read articles"
```

---

### Task 2: Game data

Stand-in format until part 2 writes the real export. Part 2 may change the JSON; the three classes and the two lookups are what the rest of this plan relies on.

**Files:**
- Create: `$DEP/src/wiki/gamedata.py`
- Test: `$DEP/tests/test_wiki_gamedata.py`

**Interfaces:**
- Consumes: `WikiError`.
- Produces: `Drop(item: str, quantity: str, rarity: str)`; `Monster(name: str, combat: int, hitpoints: int, drops: list[Drop])`; `Item(name: str, examine: str = "", icon: str = "")`; `GameData(items, monsters)` with `.item(name) -> Item | None` and `.monster(name) -> Monster | None` (case does not matter); `load_gamedata(path: Path) -> GameData`.

- [ ] **Step 1: Write the failing tests**

`$DEP/tests/test_wiki_gamedata.py`:

```python
import json

import pytest

from src.wiki import WikiError
from src.wiki.gamedata import load_gamedata

DATA = {
    "items": [{"name": "Big bones", "examine": "Ew, it's a pile of bones."}],
    "monsters": [{"name": "The Animated Champion", "combat": 350, "hitpoints": 900,
                  "drops": [{"item": "Big bones", "quantity": "1", "rarity": "Always"}]}],
}


def write(tmp_path, data):
    path = tmp_path / "data.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    return path


def test_lookups_ignore_case_and_spaces(tmp_path):
    data = load_gamedata(write(tmp_path, DATA))
    monster = data.monster(" the animated champion ")
    assert (monster.combat, monster.hitpoints) == (350, 900)
    assert (monster.drops[0].item, monster.drops[0].rarity) == ("Big bones", "Always")
    assert data.item("BIG BONES").examine.startswith("Ew")


def test_unknown_names_give_none(tmp_path):
    data = load_gamedata(write(tmp_path, DATA))
    assert data.monster("Nobody") is None and data.item("Nothing") is None


def test_a_missing_field_names_the_file(tmp_path):
    with pytest.raises(WikiError, match="data.json: bad game data"):
        load_gamedata(write(tmp_path, {"monsters": [{"name": "X"}]}))
```

- [ ] **Step 2: Run to see them fail**

Run: `py -m pytest tests/test_wiki_gamedata.py -v`
Expected: FAIL, `No module named 'src.wiki.gamedata'`

- [ ] **Step 3: Write the code**

`$DEP/src/wiki/gamedata.py`:

```python
"""Game data the wiki shows: items, monsters and their drops. Read from one JSON file."""

import json
from dataclasses import dataclass
from pathlib import Path

from . import WikiError


@dataclass
class Drop:
    item: str
    quantity: str
    rarity: str  # "Always" or a fraction such as "1/128"


@dataclass
class Monster:
    name: str
    combat: int
    hitpoints: int
    drops: list[Drop]


@dataclass
class Item:
    name: str
    examine: str = ""
    icon: str = ""  # address of its icon picture; empty until part 2 renders icons


class GameData:
    def __init__(self, items: list[Item], monsters: list[Monster]):
        self._items = {item.name.lower(): item for item in items}
        self._monsters = {monster.name.lower(): monster for monster in monsters}

    def item(self, name: str) -> Item | None:
        return self._items.get(name.strip().lower())

    def monster(self, name: str) -> Monster | None:
        return self._monsters.get(name.strip().lower())


def load_gamedata(path: Path) -> GameData:
    raw = json.loads(path.read_text(encoding="utf-8"))
    try:
        items = [Item(**item) for item in raw.get("items", [])]
        monsters = [
            Monster(m["name"], int(m["combat"]), int(m["hitpoints"]), [Drop(**d) for d in m.get("drops", [])])
            for m in raw.get("monsters", [])
        ]
    except (KeyError, TypeError, ValueError) as error:
        raise WikiError(f"{path.name}: bad game data: {error}") from None
    return GameData(items, monsters)
```

- [ ] **Step 4: Run the tests**

Run: `py -m pytest tests/test_wiki_gamedata.py -v`
Expected: all PASS

- [ ] **Step 5: Commit**

```bash
git -C "$DEP" add src/wiki/gamedata.py tests/test_wiki_gamedata.py
git -C "$DEP" commit -m "Wiki builder: read game data"
```

---

### Task 3: Markdown, wiki links and the contents list

**Files:**
- Create: `$DEP/src/wiki/render.py`
- Test: `$DEP/tests/test_wiki_render.py`

**Interfaces:**
- Consumes: `GameData` (Task 2).
- Produces:
  - `Context(data: GameData, titles: dict[str, str], navboxes: dict[str, dict] = {}, page: str = "", media: set[str] = set(), problems: list[str] = [])` with `.problem(text: str)` which appends `"<page>: <text>"`. `titles` maps lower-case article title to slug. `page` is `"<category>/<slug>"`.
  - `page_url(slug: str) -> str` gives `/w/<slug>/`.
  - `markdown_html(text: str) -> tuple[str, list[dict]]`: HTML and the heading tokens (`level`, `id`, `name`, `children`).
  - `wiki_links(html_text: str, ctx: Context) -> str`: swaps `[[Title]]` and `[[Title|shown text]]` in already-escaped HTML.
  - `inline(text: str, ctx: Context) -> str`: escapes plain text, then `wiki_links`.
  - `toc_html(tokens: list[dict]) -> str`: the contents box, or `""` with fewer than two headings.

- [ ] **Step 1: Write the failing tests**

`$DEP/tests/test_wiki_render.py`:

```python
from src.wiki.gamedata import GameData, Item
from src.wiki.render import Context, inline, markdown_html, page_url, toc_html, wiki_links


def ctx(**kw):
    data = GameData([Item("Big bones", icon="/media/icons/big_bones.png"), Item("Dragon defender")], [])
    return Context(data, {"big bones": "Big_bones", "the animated champion": "The_Animated_Champion"},
                   page="bosses/Champ", **kw)


def test_raw_html_in_an_article_is_shown_as_text():
    html, _ = markdown_html("Hi <b>x</b>\n\n<script>alert(1)</script>\n")
    assert "<script>" not in html and "<b>" not in html
    assert "&lt;script&gt;" in html


def test_headings_get_ids_and_tables_work():
    html, tokens = markdown_html("## Drops here\n\n### Sub\n\n| a | b |\n|---|---|\n| 1 | 2 |\n")
    assert '<h2 id="drops-here">' in html and "<table>" in html
    assert tokens[0]["id"] == "drops-here" and tokens[0]["children"][0]["id"] == "sub"


def test_wiki_link_points_at_the_page_and_shows_the_item_icon():
    c = ctx()
    assert wiki_links("x [[Big bones]] y", c) == (
        'x <a class="wiki-link" href="/w/Big_bones/">'
        '<img class="link-icon" src="/media/icons/big_bones.png" alt="">Big bones</a> y')
    assert wiki_links("[[the animated champion|the boss]]", c) == (
        '<a class="wiki-link" href="/w/The_Animated_Champion/">the boss</a>')
    assert c.problems == []


def test_link_to_a_missing_page_is_a_problem_and_stays_plain_text():
    c = ctx()
    assert wiki_links("see [[Nowhere]]", c) == "see Nowhere"
    assert c.problems == ["bosses/Champ: link to 'Nowhere', which is not a page"]


def test_inline_escapes_before_linking():
    assert inline("a < b [[Big bones|<i>]]", ctx()).startswith("a &lt; b <a ")
    assert "&lt;i&gt;</a>" in inline("[[Big bones|<i>]]", ctx())


def test_contents_list_nests_and_is_empty_for_short_pages():
    _, tokens = markdown_html("## One\n\n### Inner\n\n## Two & more\n")
    html = toc_html(tokens)
    assert html.startswith('<nav class="toc"><div class="toc-title">Contents</div><ol>')
    assert '<a href="#one">One</a><ol><li><a href="#inner">Inner</a></li></ol>' in html
    assert "Two &amp; more" in html and "&amp;amp;" not in html
    assert toc_html(markdown_html("## Only one\n")[1]) == ""


def test_page_url():
    assert page_url("Big_bones") == "/w/Big_bones/"
```

- [ ] **Step 2: Run to see them fail**

Run: `py -m pytest tests/test_wiki_render.py -v`
Expected: FAIL, `No module named 'src.wiki.render'`

- [ ] **Step 3: Write the code**

`$DEP/src/wiki/render.py`:

```python
"""Markdown to HTML, [[wiki links]] and the contents list."""

import re
from dataclasses import dataclass, field
from html import escape, unescape

import markdown

from .gamedata import GameData

_LINK_RE = re.compile(r"\[\[([^\]|]+)(?:\|([^\]]+))?\]\]")


@dataclass
class Context:
    """What rendering one article needs, and where it reports what is wrong."""
    data: GameData
    titles: dict[str, str]  # lower-case article title -> slug
    navboxes: dict[str, dict] = field(default_factory=dict)
    page: str = ""  # "<category>/<slug>" of the article being rendered
    media: set[str] = field(default_factory=set)  # file names in the article's own folder
    problems: list[str] = field(default_factory=list)

    def problem(self, text: str) -> None:
        self.problems.append(f"{self.page}: {text}")


def page_url(slug: str) -> str:
    return f"/w/{slug}/"


def markdown_html(text: str) -> tuple[str, list[dict]]:
    md = markdown.Markdown(extensions=["tables", "toc"], extension_configs={"toc": {"toc_depth": "2-3"}})
    # Without these two, raw HTML in an article comes out escaped, as text.
    md.preprocessors.deregister("html_block")
    md.inlinePatterns.deregister("html")
    return md.convert(text), md.toc_tokens


def wiki_links(html_text: str, ctx: Context) -> str:
    """Swap [[Title]] and [[Title|shown text]] in HTML whose text is already escaped."""
    def swap(match: re.Match) -> str:
        target = unescape(match[1]).strip()
        label = (match[2] or match[1]).strip()
        slug = ctx.titles.get(target.lower())
        if slug is None:
            ctx.problem(f"link to '{target}', which is not a page")
            return label
        item = ctx.data.item(target)
        icon = f'<img class="link-icon" src="{escape(item.icon)}" alt="">' if item and item.icon else ""
        return f'<a class="wiki-link" href="{page_url(slug)}">{icon}{label}</a>'
    return _LINK_RE.sub(swap, html_text)


def inline(text: str, ctx: Context) -> str:
    return wiki_links(escape(text), ctx)


def _toc_items(tokens: list[dict]) -> str:
    out = []
    for token in tokens:
        name = escape(unescape(token["name"]))
        children = f"<ol>{_toc_items(token['children'])}</ol>" if token["children"] else ""
        out.append(f'<li><a href="#{escape(token["id"])}">{name}</a>{children}</li>')
    return "".join(out)


def toc_html(tokens: list[dict]) -> str:
    count = sum(1 + len(token["children"]) for token in tokens)
    if count < 2:
        return ""
    return f'<nav class="toc"><div class="toc-title">Contents</div><ol>{_toc_items(tokens)}</ol></nav>'
```

- [ ] **Step 4: Run the tests**

Run: `py -m pytest tests/test_wiki_render.py -v`
Expected: all PASS

- [ ] **Step 5: Commit**

```bash
git -C "$DEP" add src/wiki/render.py tests/test_wiki_render.py
git -C "$DEP" commit -m "Wiki builder: Markdown, wiki links, contents list"
```

---

### Task 4: Special blocks

An article opens a block with `:::name argument` on its own line and closes it with `:::`. A picture is a normal Markdown image on its own line: `![caption](file.gif)`.

**Files:**
- Create: `$DEP/src/wiki/blocks.py`
- Test: `$DEP/tests/test_wiki_blocks.py`

**Interfaces:**
- Consumes: `Context`, `inline` (Task 3); `WikiError`.
- Produces: `Block(name: str, arg: str, lines: list[str])`; `placeholder(index: int) -> str`; `split_blocks(body: str) -> tuple[str, list[Block]]` (the body with each block swapped for its placeholder on a line of its own); `render_block(block: Block, ctx: Context) -> str`; `rarity_class(rarity: str) -> str` (one of `always`, `common`, `uncommon`, `rare`, `very-rare`, `unknown`).

- [ ] **Step 1: Write the failing tests**

`$DEP/tests/test_wiki_blocks.py`:

```python
import pytest

from src.wiki import WikiError
from src.wiki.blocks import Block, placeholder, rarity_class, render_block, split_blocks
from src.wiki.gamedata import Drop, GameData, Monster
from src.wiki.render import Context


def ctx():
    champion = Monster("The Animated Champion", 350, 900, [
        Drop("Big bones", "1", "Always"), Drop("Dragon defender", "1", "1/30")])
    return Context(GameData([], [champion]), {"big bones": "Big_bones", "warriors' guild": "Warriors'_Guild"},
                   navboxes={"guild": {"title": "Warriors' Guild", "pages": ["Big bones", "Warriors' Guild"]}},
                   page="bosses/Champ", media={"champ.png", "slam.gif"})


def test_blocks_and_pictures_become_placeholders():
    body, blocks = split_blocks("Intro\n:::infobox Champ\nimage: champ.png\n\nCombat level: 350\n:::\n"
                                "![The slam](slam.gif)\nOutro\n")
    assert blocks == [Block("infobox", "Champ", ["image: champ.png", "Combat level: 350"]),
                      Block("image", "slam.gif", ["The slam"])]
    assert body.split("\n") == ["Intro", "", placeholder(0), "", "", placeholder(1), "", "Outro"]


def test_an_unclosed_block_is_refused():
    with pytest.raises(WikiError, match="block 'drops' is never closed"):
        split_blocks(":::drops Champ\n")


def test_infobox_has_title_picture_and_rows():
    html = render_block(Block("infobox", "Champ", ["image: champ.png", "Location: [[Warriors' Guild]]"]), ctx())
    assert html.startswith('<aside class="infobox"><div class="infobox-title">Champ</div>')
    assert '<img src="/media/bosses/Champ/champ.png" alt="Champ" loading="lazy">' in html
    assert '<tr><th>Location</th><td><a class="wiki-link" href="/w/Warriors\'_Guild/">' in html


def test_a_missing_picture_is_a_problem():
    c = ctx()
    render_block(Block("image", "nope.png", ["x"]), c)
    assert c.problems == ["bosses/Champ: picture 'nope.png' is not in the article's folder"]


def test_drop_table_comes_from_game_data():
    html = render_block(Block("drops", "the animated champion", []), ctx())
    assert '<table class="wiki-table drop-table">' in html
    assert '<td><a class="wiki-link" href="/w/Big_bones/">Big bones</a></td><td>1</td>' in html
    assert '<td>Dragon defender</td><td>1</td><td class="rarity rarity-uncommon">1/30</td>' in html
    assert 'class="rarity rarity-always">Always</td>' in html


def test_drops_of_an_unknown_monster_is_a_problem():
    c = ctx()
    assert render_block(Block("drops", "Nobody", []), c) == ""
    assert c.problems == ["bosses/Champ: drops of 'Nobody': no such monster in the game data"]


def test_plain_table_uses_the_first_line_as_headers():
    html = render_block(Block("table", "", ["Skill | Level", "Attack | 65", "[[Big bones]] | <1"]), ctx())
    assert "<thead><tr><th>Skill</th><th>Level</th></tr></thead>" in html
    assert "<tr><td>Attack</td><td>65</td></tr>" in html and "&lt;1" in html


def test_navbox_lists_its_pages():
    html = render_block(Block("navbox", "guild", []), ctx())
    assert html.startswith('<nav class="navbox"><div class="navbox-title">Warriors&#x27; Guild</div>')
    assert html.count('class="wiki-link"') == 2


def test_figure_has_a_caption():
    html = render_block(Block("image", "slam.gif", ["The slam"]), ctx())
    assert html == ('<figure class="wiki-figure"><img src="/media/bosses/Champ/slam.gif" alt="The slam" '
                    'loading="lazy"><figcaption>The slam</figcaption></figure>')


def test_unknown_block_is_a_problem():
    c = ctx()
    render_block(Block("sparkles", "", []), c)
    assert c.problems == ["bosses/Champ: unknown block ':::sparkles'"]


@pytest.mark.parametrize("rarity, name", [
    ("Always", "always"), ("1/5", "common"), ("1/25", "common"), ("1/30", "uncommon"), ("3/100", "uncommon"),
    ("1/128", "rare"), ("1/1,000", "rare"), ("1/5000", "very-rare"), ("Varies", "unknown"), ("0/5", "unknown"),
])
def test_rarity_classes(rarity, name):
    assert rarity_class(rarity) == name
```

- [ ] **Step 2: Run to see them fail**

Run: `py -m pytest tests/test_wiki_blocks.py -v`
Expected: FAIL, `No module named 'src.wiki.blocks'`

- [ ] **Step 3: Write the code**

`$DEP/src/wiki/blocks.py`:

```python
"""The special blocks of an article: info box, drop table, table, navigation box, picture."""

import re
from dataclasses import dataclass
from html import escape

from . import WikiError
from .render import Context, inline

_OPEN_RE = re.compile(r":::(\w+)[ \t]*(.*)")
_IMAGE_RE = re.compile(r"!\[(.*)\]\(([^)\s]+)\)")
_FRACTION_RE = re.compile(r"(\d+)/(\d+)")


@dataclass
class Block:
    name: str
    arg: str
    lines: list[str]


def placeholder(index: int) -> str:
    return f"WIKIBLOCK{index}END"


def split_blocks(body: str) -> tuple[str, list[Block]]:
    """Take the blocks out of the Markdown; each leaves its placeholder as a paragraph of its own."""
    out: list[str] = []
    blocks: list[Block] = []
    current: Block | None = None

    def close(block: Block) -> None:
        blocks.append(block)
        out.extend(["", placeholder(len(blocks) - 1), ""])

    for line in body.splitlines():
        stripped = line.strip()
        if current is not None:
            if stripped == ":::":
                close(current)
                current = None
            elif stripped:
                current.lines.append(stripped)
            continue
        opened = _OPEN_RE.fullmatch(stripped)
        image = _IMAGE_RE.fullmatch(stripped)
        if opened:
            current = Block(opened[1], opened[2].strip(), [])
        elif image:
            close(Block("image", image[2], [image[1]]))
        else:
            out.append(line)
    if current is not None:
        raise WikiError(f"block '{current.name}' is never closed with :::")
    return "\n".join(out), blocks


def rarity_class(rarity: str) -> str:
    if rarity.strip().lower() == "always":
        return "always"
    match = _FRACTION_RE.fullmatch(rarity.replace(",", "").replace(" ", ""))
    if not match or int(match[1]) == 0:
        return "unknown"
    one_in = int(match[2]) / int(match[1])
    if one_in <= 25:
        return "common"
    if one_in <= 100:
        return "uncommon"
    if one_in <= 1000:
        return "rare"
    return "very-rare"


def _img(name: str, alt: str, ctx: Context) -> str:
    if name not in ctx.media:
        ctx.problem(f"picture '{name}' is not in the article's folder")
        return ""
    return f'<img src="/media/{escape(ctx.page)}/{escape(name)}" alt="{escape(alt)}" loading="lazy">'


def _infobox(block: Block, ctx: Context) -> str:
    rows, picture = [], ""
    for line in block.lines:
        key, colon, value = line.partition(":")
        if not colon:
            ctx.problem(f"info box line '{line}' needs 'Name: value'")
        elif key.strip().lower() == "image":
            picture = _img(value.strip(), block.arg, ctx)
        else:
            rows.append(f"<tr><th>{escape(key.strip())}</th><td>{inline(value.strip(), ctx)}</td></tr>")
    image = f'<div class="infobox-image">{picture}</div>' if picture else ""
    return (f'<aside class="infobox"><div class="infobox-title">{escape(block.arg)}</div>{image}'
            f'<table>{"".join(rows)}</table></aside>')


def _item_cell(name: str, ctx: Context) -> str:
    return inline(f"[[{name}]]", ctx) if name.lower() in ctx.titles else escape(name)


def _drops(block: Block, ctx: Context) -> str:
    monster = ctx.data.monster(block.arg)
    if monster is None:
        ctx.problem(f"drops of '{block.arg}': no such monster in the game data")
        return ""
    rows = "".join(
        f'<tr><td>{_item_cell(drop.item, ctx)}</td><td>{escape(drop.quantity)}</td>'
        f'<td class="rarity rarity-{rarity_class(drop.rarity)}">{escape(drop.rarity)}</td></tr>'
        for drop in monster.drops)
    return ('<table class="wiki-table drop-table"><thead><tr><th>Item</th><th>Quantity</th><th>Rarity</th></tr>'
            f'</thead><tbody>{rows}</tbody></table>')


def _cells(line: str) -> list[str]:
    return [cell.strip() for cell in line.split("|")]


def _table(block: Block, ctx: Context) -> str:
    if not block.lines:
        ctx.problem("table has no lines")
        return ""
    head = "".join(f"<th>{inline(cell, ctx)}</th>" for cell in _cells(block.lines[0]))
    rows = "".join(
        "<tr>" + "".join(f"<td>{inline(cell, ctx)}</td>" for cell in _cells(line)) + "</tr>"
        for line in block.lines[1:])
    return f'<table class="wiki-table"><thead><tr>{head}</tr></thead><tbody>{rows}</tbody></table>'


def _navbox(block: Block, ctx: Context) -> str:
    box = ctx.navboxes.get(block.arg)
    if box is None:
        ctx.problem(f"navigation box '{block.arg}' does not exist")
        return ""
    links = " · ".join(inline(f"[[{page}]]", ctx) for page in box["pages"])
    return (f'<nav class="navbox"><div class="navbox-title">{escape(box["title"])}</div>'
            f'<div class="navbox-links">{links}</div></nav>')


def _figure(block: Block, ctx: Context) -> str:
    caption = block.lines[0] if block.lines else ""
    picture = _img(block.arg, caption, ctx)
    if not picture:
        return ""
    return f'<figure class="wiki-figure">{picture}<figcaption>{inline(caption, ctx)}</figcaption></figure>'


_RENDERERS = {"infobox": _infobox, "drops": _drops, "table": _table, "navbox": _navbox, "image": _figure}


def render_block(block: Block, ctx: Context) -> str:
    renderer = _RENDERERS.get(block.name)
    if renderer is None:
        ctx.problem(f"unknown block ':::{block.name}'")
        return ""
    return renderer(block, ctx)
```

- [ ] **Step 4: Run the tests**

Run: `py -m pytest tests/test_wiki_blocks.py -v`
Expected: all PASS

- [ ] **Step 5: Commit**

```bash
git -C "$DEP" add src/wiki/blocks.py tests/test_wiki_blocks.py
git -C "$DEP" commit -m "Wiki builder: info box, drop table, table, navigation box, picture"
```

---

### Task 5: Build the whole site, and the command

**Files:**
- Create: `$DEP/src/wiki/site.py`, `$DEP/tools/publish_wiki.py`
- Test: `$DEP/tests/test_wiki_site.py`

**Interfaces:**
- Consumes: `load_articles`, `Article` (Task 1); `GameData` (Task 2); `Context`, `markdown_html`, `wiki_links`, `toc_html`, `page_url` (Task 3); `split_blocks`, `render_block`, `placeholder` (Task 4).
- Produces:
  - `render_article(article: Article, ctx: Context) -> str`: the article's HTML; the contents box sits before the first `<h2`.
  - `load_navboxes(folder: Path) -> dict[str, dict]`: `<name>.yaml` files with `title` and `pages`; a missing folder gives `{}`.
  - `build(wiki_dir: Path, shared_dir: Path, data: GameData, out: Path) -> int`: number of article pages written. Raises `WikiError` listing every problem and writes nothing when there is one.
  - Output: `w/<slug>/index.html`, `index.html`, `search.json`, `media/<category>/<slug>/…`, `assets/…` (every non-HTML file of `templates/`), `shared/…`, and the marker file `.wiki-build`.
  - Template tokens in `templates/page.html`: `{{title}}`, `{{description}}`, `{{category}}`, `{{content}}`.
  - Command: `py tools/publish_wiki.py --preview DIR [--website DIR] [--data FILE]`.

- [ ] **Step 1: Write the failing tests**

`$DEP/tests/test_wiki_site.py`:

```python
import json

import pytest

from src.wiki import WikiError
from src.wiki.gamedata import Drop, GameData, Monster
from src.wiki.site import build, load_navboxes

TEMPLATE = "<title>{{title}}</title><meta content=\"{{description}}\"><i>{{category}}</i><main>{{content}}</main>"
CHAMP = ("---\ntitle: The Champion\nsummary: A \"big\" boss.\n---\n:::infobox The Champion\nimage: champ.png\n:::\n"
         "Intro, see [[Big bones]].\n\n## Fight\nText.\n\n## Drops\n:::drops The Champion\n:::\n:::navbox guild\n:::\n")
BONES = "---\ntitle: Big bones\nsummary: Bones.\n---\nBury them.\n"


def data():
    return GameData([], [Monster("The Champion", 1, 1, [Drop("Big bones", "1", "Always")])])


def make(tmp_path, champ=CHAMP):
    wiki = tmp_path / "Wiki"
    for folder in ("templates", "articles/bosses/The_Champion", "articles/items", "navboxes"):
        (wiki / folder).mkdir(parents=True)
    (wiki / "templates" / "page.html").write_text(TEMPLATE, encoding="utf-8")
    (wiki / "templates" / "wiki.css").write_text("css", encoding="utf-8")
    (wiki / "articles" / "bosses" / "The_Champion.md").write_text(champ, encoding="utf-8")
    (wiki / "articles" / "bosses" / "The_Champion" / "champ.png").write_bytes(b"png")
    (wiki / "articles" / "items" / "Big_bones.md").write_text(BONES, encoding="utf-8")
    (wiki / "navboxes" / "guild.yaml").write_text("title: Guild\npages:\n  - The Champion\n  - Big bones\n", encoding="utf-8")
    shared = tmp_path / "shared"
    shared.mkdir()
    (shared / "navbar.js").write_text("js", encoding="utf-8")
    return wiki, shared


def test_build_writes_pages_media_assets_and_search(tmp_path):
    wiki, shared = make(tmp_path)
    out = tmp_path / "out"
    assert build(wiki, shared, data(), out) == 2
    page = (out / "w" / "The_Champion" / "index.html").read_text(encoding="utf-8")
    assert "<title>The Champion</title>" in page and "<i>Bosses</i>" in page
    assert 'content="A &quot;big&quot; boss."' in page
    assert '<a class="wiki-link" href="/w/Big_bones/">Big bones</a>' in page
    assert 'class="wiki-table drop-table"' in page and 'class="navbox"' in page
    assert "WIKIBLOCK" not in page
    assert page.index('class="infobox"') < page.index('class="toc"') < page.index('<h2 id="fight">')
    assert (out / "media" / "bosses" / "The_Champion" / "champ.png").read_bytes() == b"png"
    assert (out / "assets" / "wiki.css").exists() and not (out / "assets" / "page.html").exists()
    assert (out / "shared" / "navbar.js").exists()
    assert json.loads((out / "search.json").read_text(encoding="utf-8")) == [
        {"t": "Big bones", "u": "/w/Big_bones/", "c": "Items", "s": "Bones."},
        {"t": "The Champion", "u": "/w/The_Champion/", "c": "Bosses", "s": 'A "big" boss.'}]


def test_home_page_lists_every_article_by_category(tmp_path):
    wiki, shared = make(tmp_path)
    build(wiki, shared, data(), tmp_path / "out")
    home = (tmp_path / "out" / "index.html").read_text(encoding="utf-8")
    assert "<title>Elderos Wiki</title>" in home
    assert home.index("<h2>Bosses</h2>") < home.index('href="/w/The_Champion/"') < home.index("<h2>Items</h2>")
    assert '<span class="home-summary">Bones.</span>' in home


def test_every_problem_is_listed_and_nothing_is_written(tmp_path):
    wiki, shared = make(tmp_path, CHAMP.replace("[[Big bones]]", "[[Nowhere]]").replace("champ.png", "gone.png"))
    with pytest.raises(WikiError) as error:
        build(wiki, shared, data(), tmp_path / "out")
    text = str(error.value)
    assert "link to 'Nowhere'" in text and "picture 'gone.png'" in text
    assert not (tmp_path / "out").exists()


def test_an_old_build_is_replaced_but_a_strange_folder_is_left_alone(tmp_path):
    wiki, shared = make(tmp_path)
    out = tmp_path / "out"
    build(wiki, shared, data(), out)
    (out / "stale.txt").write_text("x", encoding="utf-8")
    build(wiki, shared, data(), out)
    assert not (out / "stale.txt").exists()
    other = tmp_path / "documents"
    other.mkdir()
    (other / "keep.txt").write_text("x", encoding="utf-8")
    with pytest.raises(WikiError, match="is not an earlier wiki build"):
        build(wiki, shared, data(), other)
    assert (other / "keep.txt").exists()


def test_navbox_file_needs_title_and_pages(tmp_path):
    (tmp_path / "bad.yaml").write_text("title: X\n", encoding="utf-8")
    with pytest.raises(WikiError, match="bad.yaml: needs a title and a list of pages"):
        load_navboxes(tmp_path)
    assert load_navboxes(tmp_path / "missing") == {}
```

- [ ] **Step 2: Run to see them fail**

Run: `py -m pytest tests/test_wiki_site.py -v`
Expected: FAIL, `No module named 'src.wiki.site'`

- [ ] **Step 3: Write `site.py`**

`$DEP/src/wiki/site.py`:

```python
"""Build the whole wiki into a folder of static files."""

import json
import re
import shutil
from html import escape
from pathlib import Path

import yaml

from . import WikiError
from .article import Article, load_articles
from .blocks import placeholder, render_block, split_blocks
from .gamedata import GameData
from .render import Context, markdown_html, page_url, toc_html, wiki_links

MARKER = ".wiki-build"
_TOKEN_RE = re.compile(r"\{\{(\w+)\}\}")


def render_article(article: Article, ctx: Context) -> str:
    body, blocks = split_blocks(article.body)
    html_text, tokens = markdown_html(body)
    html_text = wiki_links(html_text, ctx)
    for index, block in enumerate(blocks):
        html_text = html_text.replace(f"<p>{placeholder(index)}</p>", render_block(block, ctx))
    toc = toc_html(tokens)
    return html_text.replace("<h2", toc + "<h2", 1) if toc else html_text


def load_navboxes(folder: Path) -> dict[str, dict]:
    boxes = {}
    for path in sorted(folder.glob("*.yaml")) if folder.is_dir() else []:
        box = yaml.safe_load(path.read_text(encoding="utf-8"))
        if not isinstance(box, dict) or not box.get("title") or not isinstance(box.get("pages"), list):
            raise WikiError(f"{path.name}: needs a title and a list of pages")
        boxes[path.stem] = {"title": str(box["title"]), "pages": [str(page) for page in box["pages"]]}
    return boxes


def _fill(template: str, **values: str) -> str:
    """One pass, so text put into the page is never searched for tokens itself."""
    return _TOKEN_RE.sub(lambda match: values[match[1]], template)


def _label(category: str) -> str:
    return category.replace("-", " ").capitalize()


def _home(articles: list[Article]) -> str:
    parts = []
    for category in sorted({article.category for article in articles}):
        rows = "".join(
            f'<li><a class="wiki-link" href="{page_url(a.slug)}">{escape(a.title)}</a>'
            f'<span class="home-summary">{escape(a.summary)}</span></li>'
            for a in sorted(articles, key=lambda a: a.title.lower()) if a.category == category)
        parts.append(f'<h2>{escape(_label(category))}</h2><ul class="home-list">{rows}</ul>')
    return "".join(parts)


def _write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")


def build(wiki_dir: Path, shared_dir: Path, data: GameData, out: Path) -> int:
    if out.exists() and any(out.iterdir()) and not (out / MARKER).exists():
        raise WikiError(f"{out} is not an earlier wiki build; pick an empty or new folder")
    template = (wiki_dir / "templates" / "page.html").read_text(encoding="utf-8")
    articles = load_articles(wiki_dir / "articles")
    navboxes = load_navboxes(wiki_dir / "navboxes")
    titles = {article.title.lower(): article.slug for article in articles}

    problems: list[str] = []
    rendered: list[tuple[Article, str]] = []
    for article in articles:
        media = {path.name for path in article.media_dir.iterdir()} if article.media_dir.is_dir() else set()
        ctx = Context(data, titles, navboxes, f"{article.category}/{article.slug}", media)
        rendered.append((article, render_article(article, ctx)))
        problems += ctx.problems
    if problems:
        raise WikiError("The wiki was not built:\n" + "\n".join(f"- {problem}" for problem in problems))

    if out.exists():
        shutil.rmtree(out)
    _write(out / MARKER, "")
    for article, content in rendered:
        _write(out / "w" / article.slug / "index.html", _fill(
            template, title=escape(article.title), description=escape(article.summary),
            category=escape(_label(article.category)), content=content))
        if article.media_dir.is_dir():
            shutil.copytree(article.media_dir, out / "media" / article.category / article.slug)
    _write(out / "index.html", _fill(
        template, title="Elderos Wiki", description="The official wiki of Elderos.", category="Wiki",
        content=_home(articles)))
    search = [{"t": a.title, "u": page_url(a.slug), "c": _label(a.category), "s": a.summary}
              for a in sorted(articles, key=lambda a: a.title.lower())]
    _write(out / "search.json", json.dumps(search, ensure_ascii=False))
    (out / "assets").mkdir()
    for path in (wiki_dir / "templates").iterdir():
        if path.is_file() and path.suffix != ".html":
            shutil.copy2(path, out / "assets" / path.name)
    shutil.copytree(shared_dir, out / "shared")
    return len(articles)
```

- [ ] **Step 4: Run the tests**

Run: `py -m pytest tests/test_wiki_site.py -v`
Expected: all PASS

- [ ] **Step 5: Write the command**

`$DEP/tools/publish_wiki.py`:

```python
"""Build the Elderos wiki.

  py tools/publish_wiki.py --preview DIR                 build the whole wiki into DIR; publishes nothing
  py tools/publish_wiki.py --preview DIR --website DIR   read the articles from another Website checkout

Then look at it:  py -m http.server 8930 -d DIR   and open http://localhost:8930/
Publishing to wiki.elderos.io is not built yet (part 3 of the wiki work).
"""

import argparse
import sys
from pathlib import Path

DEPLOY = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(DEPLOY))

from src.wiki import WikiError  # noqa: E402
from src.wiki.gamedata import load_gamedata  # noqa: E402
from src.wiki.site import build  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Build the Elderos wiki")
    parser.add_argument("--preview", type=Path, help="build into this folder and publish nothing")
    parser.add_argument("--website", type=Path, default=DEPLOY.parent / "Elderos-Website",
                        help="the Website checkout to read (default: the main one)")
    parser.add_argument("--data", type=Path, help="game data file (default: Wiki/data/sample.json)")
    args = parser.parse_args()
    if not args.preview:
        print("Publishing is not built yet. Use --preview DIR.", file=sys.stderr)
        return 2
    wiki = args.website / "Wiki"
    try:
        count = build(wiki, args.website / "shared", load_gamedata(args.data or wiki / "data" / "sample.json"),
                      args.preview)
    except (WikiError, OSError) as error:
        print(error, file=sys.stderr)
        return 1
    print(f"Built {count} pages into {args.preview}")
    print(f"Look at it:  py -m http.server 8930 -d \"{args.preview}\"   then http://localhost:8930/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
```

- [ ] **Step 6: Run every wiki test, then the whole suite**

Run: `py -m pytest tests -q`
Expected: all PASS (the older Deploy tests too)

- [ ] **Step 7: Commit**

```bash
git -C "$DEP" add src/wiki/site.py tools/publish_wiki.py tests/test_wiki_site.py
git -C "$DEP" commit -m "Wiki builder: build the site, search index, preview command"
```

---

### Task 6: Page template, styles and search

Read `$WEB/SECURITY.md` first. The layout to match is an OSRS wiki article: title on top, intro text with the info box floated right, the contents box before the first section, bordered tables, a navigation box at the bottom. Colours and fonts are ours.

**Files:**
- Create: `$WEB/Wiki/templates/page.html`, `$WEB/Wiki/templates/wiki.css`, `$WEB/Wiki/templates/wiki.js`, `$WEB/Wiki/templates/logo.png`

**Interfaces:**
- Consumes: template tokens `{{title}}`, `{{description}}`, `{{category}}`, `{{content}}`; `search.json` entries `{t, u, c, s}`; classes written by the builder: `infobox`, `infobox-title`, `infobox-image`, `toc`, `toc-title`, `wiki-table`, `drop-table`, `rarity rarity-<always|common|uncommon|rare|very-rare|unknown>`, `navbox`, `navbox-title`, `navbox-links`, `wiki-figure`, `wiki-link`, `link-icon`, `home-list`, `home-summary`.
- Produces: element ids `wiki-search`, `wiki-results` used by `wiki.js`.

- [ ] **Step 1: Copy the logo**

```bash
mkdir -p "$WEB/Wiki/templates" && cp "$WEB/Vote/assets/logo.png" "$WEB/Wiki/templates/logo.png"
```

- [ ] **Step 2: Write `page.html`**

Before writing, read the current `?v=` numbers of the five shared files from `$WEB/Vote/index.html` and use those (they are `shared.css?v=3`, `navbar.css?v=14`, `footer.css?v=2`, `lockdown-check.js?v=5`, `auth.js?v=2`, `navbar.js?v=31`, `footer.js?v=8` on 2026-12-27).

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{{title}} — Elderos Wiki</title>
    <meta name="description" content="{{description}}">
    <meta property="og:title" content="{{title}} — Elderos Wiki">
    <meta property="og:description" content="{{description}}">
    <meta property="og:type" content="article">
    <link rel="icon" type="image/png" href="/assets/logo.png">
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@400;500;600;700&family=Outfit:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/shared/shared.css?v=3">
    <link rel="stylesheet" href="/shared/navbar.css?v=14">
    <link rel="stylesheet" href="/shared/footer.css?v=2">
    <link rel="stylesheet" href="/assets/wiki.css?v=1">
    <script src="/shared/lockdown-check.js?v=5"></script>
</head>
<body>
    <div class="ambient-bg"></div>
    <div class="grain"></div>

    <div id="navbar"></div>

    <div class="wiki-wrapper">
        <div class="wiki-bar">
            <a class="wiki-home" href="/">Elderos Wiki</a>
            <div class="wiki-search">
                <input id="wiki-search" type="search" placeholder="Search the wiki" autocomplete="off" aria-label="Search the wiki">
                <ul id="wiki-results" hidden></ul>
            </div>
        </div>
        <main class="wiki-page">
            <div class="wiki-crumb">{{category}}</div>
            <h1 class="wiki-title">{{title}}</h1>
            <div class="wiki-content">{{content}}</div>
        </main>
    </div>

    <div id="footer"></div>

    <script src="/shared/auth.js?v=2"></script>
    <script src="/shared/navbar.js?v=31"></script>
    <script src="/shared/footer.js?v=8"></script>
    <script src="/assets/wiki.js?v=1"></script>
</body>
</html>
```

- [ ] **Step 3: Write `wiki.css`**

```css
/* Elderos Wiki: article layout. Colours and the page background come from /shared/shared.css. */

body { font-family: 'Outfit', sans-serif; }

.wiki-wrapper { max-width: 1180px; margin: 0 auto; padding: 120px 20px 60px; }

/* --- Bar: home link + search --- */
.wiki-bar { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 14px; }
.wiki-home { font-family: 'Cinzel', serif; font-weight: 700; letter-spacing: 0.06em; color: var(--gold); text-decoration: none; }
.wiki-search { position: relative; width: min(360px, 100%); }
#wiki-search {
    width: 100%; padding: 9px 12px; font: inherit; color: var(--text);
    background: var(--bg-input); border: 1px solid var(--border-hover); border-radius: var(--radius-sm);
}
#wiki-search:focus { outline: none; border-color: var(--accent); }
#wiki-results {
    position: absolute; top: calc(100% + 4px); left: 0; right: 0; z-index: 20; list-style: none;
    background: var(--bg-elevated); border: 1px solid var(--border-hover); border-radius: var(--radius-sm);
    max-height: 340px; overflow-y: auto;
}
#wiki-results a { display: flex; justify-content: space-between; gap: 12px; padding: 8px 12px; color: var(--text); text-decoration: none; }
#wiki-results a:hover, #wiki-results a.active { background: var(--accent-soft); }
#wiki-results .result-category { color: var(--text-dim); font-size: 0.8rem; }
#wiki-results .result-none { padding: 8px 12px; color: var(--text-dim); }

/* --- Article panel --- */
.wiki-page {
    background: var(--bg-card); border: 1px solid var(--border-hover); border-radius: var(--radius-md);
    padding: 28px 32px 36px;
}
.wiki-crumb { color: var(--text-dim); font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.12em; }
.wiki-title {
    font-family: 'Cinzel', serif; font-size: 2rem; font-weight: 600; color: var(--text);
    padding-bottom: 8px; margin-bottom: 16px; border-bottom: 1px solid var(--border-hover);
}
.wiki-content { font-size: 0.98rem; line-height: 1.65; color: #cfcfd6; }
.wiki-content::after { content: ""; display: block; clear: both; }
.wiki-content p { margin: 0 0 14px; }
.wiki-content h2 {
    font-family: 'Cinzel', serif; font-size: 1.4rem; font-weight: 600; color: var(--text);
    margin: 28px 0 12px; padding-bottom: 5px; border-bottom: 1px solid var(--border-hover);
}
.wiki-content h3 { font-size: 1.1rem; font-weight: 600; color: var(--text); margin: 20px 0 8px; }
.wiki-content ul, .wiki-content ol { margin: 0 0 14px 24px; }
.wiki-content a, .wiki-link { color: var(--accent); text-decoration: none; }
.wiki-content a:hover { text-decoration: underline; }
.wiki-content code { font-family: 'JetBrains Mono', monospace; font-size: 0.88em; background: var(--bg-elevated); padding: 1px 5px; border-radius: 4px; }
.link-icon { width: 20px; height: 20px; object-fit: contain; vertical-align: -4px; margin-right: 4px; image-rendering: pixelated; }

/* --- Info box (right of the intro) --- */
.infobox {
    float: right; clear: right; width: 300px; margin: 0 0 18px 24px;
    background: var(--bg-surface); border: 1px solid var(--border-hover); border-radius: var(--radius-sm);
    font-size: 0.9rem; overflow: hidden;
}
.infobox-title { font-family: 'Cinzel', serif; font-weight: 600; text-align: center; color: var(--gold); background: var(--bg-elevated); padding: 9px 10px; }
.infobox-image { padding: 14px; text-align: center; border-bottom: 1px solid var(--border-hover); }
.infobox-image img { max-width: 100%; max-height: 320px; }
.infobox table { width: 100%; border-collapse: collapse; }
.infobox th, .infobox td { padding: 6px 10px; border-top: 1px solid var(--border); text-align: left; vertical-align: top; }
.infobox tr:first-child th, .infobox tr:first-child td { border-top: none; }
.infobox th { width: 42%; color: var(--text-dim); font-weight: 500; }

/* --- Contents box --- */
.toc {
    display: table; min-width: 220px; margin: 0 0 18px; padding: 10px 16px 12px;
    background: var(--bg-surface); border: 1px solid var(--border-hover); border-radius: var(--radius-sm); font-size: 0.9rem;
}
.toc-title { font-weight: 600; color: var(--text); margin-bottom: 6px; }
.toc ol { margin: 0 0 0 18px; }
.toc ol ol { margin-left: 16px; }

/* --- Tables --- */
.wiki-table, .wiki-content > table { border-collapse: collapse; margin: 0 0 18px; font-size: 0.92rem; }
.wiki-table th, .wiki-table td, .wiki-content > table th, .wiki-content > table td { border: 1px solid var(--border-hover); padding: 7px 12px; text-align: left; }
.wiki-table th, .wiki-content > table th { background: var(--bg-elevated); color: var(--text); font-weight: 600; }
.drop-table { min-width: 420px; }
.rarity { font-family: 'JetBrains Mono', monospace; font-size: 0.85rem; }
.rarity-always    { background: rgba(96, 165, 250, 0.16); color: #93c5fd; }
.rarity-common    { background: rgba(34, 197, 94, 0.14);  color: #86efac; }
.rarity-uncommon  { background: rgba(251, 191, 36, 0.14); color: #fcd34d; }
.rarity-rare      { background: rgba(249, 115, 22, 0.16); color: #fdba74; }
.rarity-very-rare { background: rgba(239, 68, 68, 0.16);  color: #fca5a5; }

/* --- Pictures and GIFs --- */
.wiki-figure {
    display: table; margin: 4px 0 18px; padding: 6px; max-width: 100%;
    background: var(--bg-surface); border: 1px solid var(--border-hover); border-radius: var(--radius-sm);
}
.wiki-figure img { display: block; max-width: 100%; height: auto; }
.wiki-figure figcaption { display: table-caption; caption-side: bottom; padding: 6px 4px 0; font-size: 0.85rem; color: var(--text-dim); }

/* --- Navigation box (bottom of the page) --- */
.navbox { clear: both; margin-top: 30px; border: 1px solid var(--border-hover); border-radius: var(--radius-sm); overflow: hidden; font-size: 0.9rem; }
.navbox-title { font-family: 'Cinzel', serif; font-weight: 600; text-align: center; color: var(--gold); background: var(--bg-elevated); padding: 7px 10px; }
.navbox-links { padding: 9px 14px; text-align: center; background: var(--bg-surface); }

/* --- Home page lists --- */
.home-list { list-style: none; margin-left: 0 !important; columns: 2; column-gap: 32px; }
.home-list li { break-inside: avoid; padding: 4px 0; }
.home-summary { display: block; color: var(--text-dim); font-size: 0.85rem; }

/* --- Small screens: the info box takes the full width above the text --- */
@media (max-width: 760px) {
    .wiki-wrapper { padding: 100px 10px 40px; }
    .wiki-page { padding: 18px 14px 24px; }
    .wiki-bar { flex-direction: column; align-items: stretch; }
    .wiki-search { width: 100%; }
    .infobox { float: none; width: 100%; margin: 0 0 16px; }
    .wiki-table, .wiki-content > table { display: block; overflow-x: auto; }
    .drop-table { min-width: 0; }
    .home-list { columns: 1; }
}
```

- [ ] **Step 4: Write `wiki.js`**

```javascript
/* Elderos Wiki: search suggestions. The list of pages is /search.json, built with the wiki. */
(function () {
    'use strict';

    var input = document.getElementById('wiki-search');
    var list = document.getElementById('wiki-results');
    if (!input || !list) return;

    var pages = null;   // [{t: title, u: address, c: category, s: summary}]
    var shown = [];
    var active = -1;

    function load() {
        if (pages !== null) return;
        pages = [];
        fetch('/search.json')
            .then(function (response) { return response.ok ? response.json() : []; })
            .then(function (data) { pages = Array.isArray(data) ? data : []; update(); })
            .catch(function () { pages = []; });
    }

    function matches(query) {
        var starts = [], contains = [], inSummary = [];
        pages.forEach(function (page) {
            var title = page.t.toLowerCase();
            if (title.indexOf(query) === 0) starts.push(page);
            else if (title.indexOf(query) > 0) contains.push(page);
            else if ((page.s || '').toLowerCase().indexOf(query) >= 0) inSummary.push(page);
        });
        return starts.concat(contains, inSummary).slice(0, 8);
    }

    function update() {
        var query = input.value.trim().toLowerCase();
        list.textContent = '';
        active = -1;
        shown = query && pages ? matches(query) : [];
        if (!query) { list.hidden = true; return; }
        if (!shown.length) {
            var none = document.createElement('li');
            none.className = 'result-none';
            none.textContent = 'No pages found';
            list.appendChild(none);
        }
        shown.forEach(function (page) {
            var item = document.createElement('li');
            var link = document.createElement('a');
            var title = document.createElement('span');
            var category = document.createElement('span');
            link.href = page.u;
            title.textContent = page.t;
            category.className = 'result-category';
            category.textContent = page.c;
            link.appendChild(title);
            link.appendChild(category);
            item.appendChild(link);
            list.appendChild(item);
        });
        list.hidden = false;
    }

    function mark(index) {
        var links = list.querySelectorAll('a');
        if (!links.length) return;
        active = (index + links.length) % links.length;
        links.forEach(function (link, i) { link.classList.toggle('active', i === active); });
    }

    input.addEventListener('focus', load);
    input.addEventListener('input', function () { load(); update(); });
    input.addEventListener('keydown', function (event) {
        if (event.key === 'ArrowDown') { event.preventDefault(); mark(active + 1); }
        else if (event.key === 'ArrowUp') { event.preventDefault(); mark(active - 1); }
        else if (event.key === 'Escape') { list.hidden = true; }
        else if (event.key === 'Enter' && shown.length) {
            window.location.href = shown[active >= 0 ? active : 0].u;
        }
    });
    document.addEventListener('click', function (event) {
        if (!event.target.closest('.wiki-search')) list.hidden = true;
    });
}());
```

- [ ] **Step 5: Commit**

```bash
git -C "$WEB" add Wiki/templates
git -C "$WEB" commit -m "Wiki: page template, article styles, search box"
```

(The page is checked by eye in Task 7, once there is an article to show.)

---

### Task 7: The sample page, the format guide and the owner's look

The sample is a real page: **The Animated Champion**, the Warriors' Guild cellar boss. Facts come from the code, not from memory.

**Files:**
- Create: `$WEB/Wiki/articles/bosses/The_Animated_Champion.md`, `$WEB/Wiki/articles/bosses/The_Animated_Champion/champion.png`, `$WEB/Wiki/articles/bosses/The_Animated_Champion/attack.gif`, `$WEB/Wiki/articles/guides/Warriors'_Guild.md`, `$WEB/Wiki/navboxes/warriors-guild.yaml`, `$WEB/Wiki/data/sample.json`, `$WEB/Wiki/README.md`

**Interfaces:**
- Consumes: the article format (Tasks 1, 4), the command (Task 5), the template (Task 6).

- [ ] **Step 1: Collect the facts**

Read, in the main Server checkout (read only):
- `Elderos-Server/docs/superpowers/specs/2026-12-23-warriors-guild-design.md`
- `WarriorsRules.kt` (find it with Glob `Elderos-Server/**/WarriorsRules.kt`) and the Champion's fight code beside it.

Write down: how to reach the boss, what a player needs to enter, each form of the boss (NPC ids 50110-50113) with hitpoints and combat level, each attack and how to avoid it, and the drops with their real chances. Only bones and defenders drop today.

- [ ] **Step 2: Write the stand-in game data**

`$WEB/Wiki/data/sample.json`, with the numbers from Step 1 in place of the ones shown (the shape is what matters):

```json
{
  "items": [
    {"name": "Big bones", "examine": "Ew, it's a pile of bones."},
    {"name": "Dragon defender", "examine": "A pointy off-hand knife."}
  ],
  "monsters": [
    {
      "name": "The Animated Champion",
      "combat": 350,
      "hitpoints": 900,
      "drops": [
        {"item": "Big bones", "quantity": "1", "rarity": "Always"},
        {"item": "Dragon defender", "quantity": "1", "rarity": "1/30"}
      ]
    }
  ]
}
```

- [ ] **Step 3: Take the picture and the GIF**

Use the `ingame-testing` skill with Claude's own test client on Claude's own world (never World 1, never restart the owner's server). Spawn the boss with `::champion`.
- `champion.png`: the boss standing, cropped close, no interface over it, at most 600 px wide.
- `attack.gif`: 3 to 5 seconds of its most recognisable attack, at most 480 px wide and under 3 MB (lower the frame rate or the colours to get there).

Save both into `$WEB/Wiki/articles/bosses/The_Animated_Champion/`. If the worktree's packs do not hold the boss yet, say so and stop: do not rebuild the main cache.

- [ ] **Step 4: Write the article**

`$WEB/Wiki/articles/bosses/The_Animated_Champion.md`. Every number comes from Step 1; the layout below is fixed, the sentences are yours. Short sentences, second person, present tense, like the OSRS wiki.

```markdown
---
title: The Animated Champion
entity: The Animated Champion
summary: The solo boss in the cellar of the Warriors' Guild. It drops the dragon defender.
---
:::infobox The Animated Champion
image: champion.png
Location: [[Warriors' Guild]] cellar
Combat level: 350
Hitpoints: 900
Players: Solo
Notable drop: Dragon defender
:::

**The Animated Champion** is the boss at the end of the [[Warriors' Guild]]. (Two or three sentences: what it is, why a player fights it.)

## Requirements

:::table
Requirement | Details
(one row per requirement from the code)
:::

## The fight

(One short paragraph per form of the boss, in order.)

![The Champion's slam: step away when it raises its arms](attack.gif)

### Attacks

:::table
Attack | What it does | How to avoid it
(one row per attack from the code)
:::

## Drops

:::drops The Animated Champion
:::

:::navbox warriors-guild
:::
```

- [ ] **Step 5: Write the second page and the navigation box**

A wiki link must point at a page that exists, so the guild gets a short page too. `$WEB/Wiki/articles/guides/Warriors'_Guild.md`:

```markdown
---
title: Warriors' Guild
summary: Animate armour for tokens, fight the giants upstairs for defenders, then face the Animated Champion.
---
The **Warriors' Guild** is one loop. (One paragraph each, from the design spec: the six armour machines and tokens;
the giants' floor and defenders; the cellar and [[The Animated Champion]].)

:::navbox warriors-guild
:::
```

`$WEB/Wiki/navboxes/warriors-guild.yaml`:

```yaml
title: Warriors' Guild
pages:
  - Warriors' Guild
  - The Animated Champion
```

- [ ] **Step 6: Write the format guide**

`$WEB/Wiki/README.md`:

````markdown
# Elderos Wiki

Articles for wiki.elderos.io. Edited through git only. Built by `Elderos-Deploy/tools/publish_wiki.py`.

## Folders

- `articles/<category>/<Title_with_underscores>.md`: one article. The folder name is the category.
- `articles/<category>/<Title_with_underscores>/`: that article's pictures and GIFs.
- `navboxes/<name>.yaml`: a navigation box (`title`, `pages`), shared by the pages it lists.
- `templates/`: the page layout, styles and search script.
- `data/sample.json`: stand-in game data until the real export exists.

## An article

```markdown
---
title: The Animated Champion        (required; letters, digits, spaces, ' ( ) -)
entity: The Animated Champion       (optional; the monster or item this page is about)
summary: One sentence.              (shown in search and on the home page)
---
Plain Markdown. Sections start with ## and ###.
```

- Link to a page: `[[Page title]]` or `[[Page title|shown text]]`.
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

Put the info box first, the navigation box last. Numbers the game knows (stats, drops) are never typed by hand:
use `:::drops`.

## Check your work

```bash
py tools/publish_wiki.py --preview C:/temp/wiki --website <your Website worktree>     # from Elderos-Deploy
py -m http.server 8930 -d C:/temp/wiki                                                # then open http://localhost:8930/
```

The build stops and lists every broken link, missing picture and unknown monster.
````

- [ ] **Step 7: Build the preview**

```bash
PREVIEW="C:/Users/omarn/OneDrive/Desktop/Development/RSPS/Elderos/.worktrees/wiki-preview"
cd "$DEP" && py tools/publish_wiki.py --preview "$PREVIEW" --website "$WEB"
```

Expected: `Built 2 pages into …`. If it lists problems, fix the articles and build again.

- [ ] **Step 8: Look at it**

Start `py -m http.server 8930 -d "$PREVIEW"` in the background. With the browser tools open `http://localhost:8930/w/The_Animated_Champion/` and check, at 1400 px and at 400 px wide:

- navbar and footer show; the page background matches the other sites;
- the info box sits right of the intro (full width on the phone size), picture inside it;
- the contents box sits before "Requirements" and its links jump to the sections;
- the drop table has coloured rarity cells; the GIF plays, with its caption;
- the navigation box is at the bottom and its link opens the guild page;
- typing "champ" in the search box suggests the page, and Enter opens it;
- the browser console has no errors (CSP errors about `localhost` API calls from the navbar are expected locally).

Fix what is wrong in `wiki.css` or `page.html`, rebuild, look again. Stop the server you started when done.

- [ ] **Step 9: Commit**

```bash
git -C "$WEB" add Wiki
git -C "$WEB" commit -m "Wiki: sample page (The Animated Champion), guild page, format guide"
```

- [ ] **Step 10: Show the owner**

Tell the owner the two commands that show the page (build, then `py -m http.server`), attach screenshots of the desktop and phone widths, and ask whether the layout is approved. Parts 2 and 3 start only after that answer. Do not merge.
