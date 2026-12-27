# Elderos wiki: replace MediaWiki with our own (design)

Date: 2026-12-27. Approved by the owner in conversation.

## Goal

Remove MediaWiki (`wiki.elderos.io`, 29 mostly outdated articles) and replace it with a wiki that is part of our
own website. Claude sessions write and update the articles as part of normal server work, so the wiki stays
correct without contributors. Only the owner and developers with git access edit it; there is no browser editor.

## Decisions

| Topic | Decision |
|-------|----------|
| Storage | Markdown files in the Website repo under `Wiki/`. Git is the history and the undo. |
| Editing | Git only. No database, no login, no editor in the staff panel. |
| Layout | The OSRS wiki's page structure (info box right, contents list, drop tables, navigation boxes) in the Elderos theme. Nothing carries over from the MediaWiki layout. |
| Media | Screenshots and GIFs taken by Claude with the test client; item icons and monster pictures rendered from the cache. |
| Unreleased content | The public wiki is one snapshot, published as a step of the World 1 deploy. No per-article draft flag. |
| Who publishes | Working sessions only prepare (write, push). The deploy session publishes. |
| Publishing | Automatic upload to Cloudflare by a tool; no cPanel click. |

## 1. Where things live

```
Elderos-Website/Wiki/
├── articles/<category>/<slug>.md     one article per file (skills, bosses, minigames, systems, guides, ...)
├── articles/<category>/<slug>/       that article's pictures and GIFs
├── templates/                        page HTML, wiki.css, wiki.js (search, contents list)
└── README.md                         article format reference

Elderos-Deploy/
├── tools/publish_wiki.py             build + publish (like publish_staff_page.py)
├── src/wiki/                         parser, blocks, page builder, search index, link check
└── tests/                            pytest for the builder
```

`publish_wiki.py --preview DIR` builds the whole wiki into a local folder and publishes nothing. Without
`--preview` it builds from Website `origin/main` and uploads.

## 2. Article format

Each article starts with a small header (title, category, optional `entity:` naming the item or monster it
describes) and continues in plain Markdown. Special blocks:

- **Info box**: picture plus key facts, shown on the right.
- **Drop table**: `drops: <monster>`; the builder fills the rows from game data. Rarity colours as on the OSRS wiki.
- **Requirements / rewards table**.
- **Navigation box**: related pages, at the bottom; defined once per group and reused.
- **Picture / GIF** with caption.

Numbers that exist in game data (stats, drops, prices, XP) are never typed into an article; the article asks for
them and the builder inserts them. Item and monster names written as wiki links get their icon automatically.

## 3. Generated pages

- A server export (in the style of the existing `::exportitems`) writes items, monsters and drop tables to data
  files. Icons and monster pictures are rendered from the cache.
- Every item and monster gets a page from that data.
- If a hand-written article has `entity:` set to the same item or monster, the two merge into one page: text
  from the article, stats and drops from the data.
- The data used at publish time is the data of the build that was just deployed.

## 4. Publishing

1. Working sessions write or update articles with the feature and push to Website `main`. Nothing public changes.
2. The deploy session, after World 1 is updated, runs `publish_wiki.py`. It builds every page to finished HTML,
   builds the search index and uploads to Cloudflare storage, served at `wiki.elderos.io`.
3. The build stops, and nothing is uploaded, on a broken wiki link, a missing picture or an unknown entity.

Publishing is all or nothing. The owner can ask for a publish outside a deploy (a typo fix); the tool first lists
which articles changed since the last publish so the owner sees what else would go live.

The step is added to the `deploying-elderos` runbook.

## 5. Look and search

- Shared navbar, footer, background and fonts from `shared/`; the pre-launch and lockdown checks keep working.
- Finished HTML per page (not rendered in the browser), so search engines can index it.
- Search box with suggestions as you type, from an index file built at publish time. No server.
- All pages follow `SECURITY.md`: no inline scripts, article text escaped by the builder, CSP on the wiki host.
- The first build step is one sample boss page (info box, drop table, GIF) for the owner to approve before the
  rest is built on it.

## 6. Keeping it current

- Root `CLAUDE.md` rule: when a merge changes something players see, update the wiki article in the same session.
- New skill `wiki-writing`: article format, tone, how to take pictures and GIFs, what must not be written
  (exploit details, unreleased story, anything the staff-page README also forbids).

## 7. Switch-over

1. Rewrite the still-correct ones of the 29 MediaWiki articles; drop the rest.
2. Point `wiki.elderos.io` at the new wiki; redirect old MediaWiki page addresses to the new pages.
3. Update the navbar and footer links (bump `?v=`) and the Hub AI's `wiki-links.json`.
4. Last, after a backup and only with the owner's yes at that moment: remove MediaWiki and its database from cPanel.

## First version

In: the wiki system (sections 1, 2, 4, 5), generated item and monster pages (3), the rules and skill (6), the
switch-over (7).

Later, as normal content work in batches: hand-written articles for custom Elderos content (skills, bosses,
minigames, systems). Each needs checking against the code.

## Open points for the plan

- Exact Cloudflare serving path for `wiki.elderos.io` (existing CDN Worker and bucket, or its own).
- Where the server export runs and how its files reach the builder at deploy time.
- How item icons and monster pictures are rendered from the cache (existing tools in Packer or Blender first).
- The list of old MediaWiki addresses to redirect.
