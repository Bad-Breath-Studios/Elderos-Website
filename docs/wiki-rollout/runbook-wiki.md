<!--
For .claude/skills/deploying-elderos/. Put in place at the switch-over (switch-over.md says when), by hand:

1. runbook.md: everything below this comment, as a new section right after "## CDN Worker".
2. runbook.md, "Order across parts": "... → server → website → client/installer" becomes
   "... → server → website → wiki → client/installer".
3. runbook.md, section "CDN Worker", add: "The Worker also serves wiki.elderos.io (section "Wiki"). Before a deploy run `npm test` in `worker/`."
4. SKILL.md, table "Pick the procedure", add the row:  | wiki, publish the wiki, wiki rollback | Wiki |
5. SKILL.md, the description line: add "wiki" after "website or staff panel".
-->

## Wiki (wiki.elderos.io)

A static site: built here, stored in R2 under `wiki/<version>/`, served by the CDN Worker. **No cPanel step.** Articles come from
`Elderos-Website` **`origin/main`**, numbers from the main Server checkout, pictures from the game cache. A publish restarts nothing.
Only the deploy session publishes. Working sessions only write articles.

**When:** after every World 1 deploy, once World 1 is verified. Also after a change to `Elderos-Website/shared/` (navbar, footer): the wiki has its own copy
and gets the new one only by a publish. One publish or rollback at a time: the storage has no lock.

### 1. Export the game's data

Do this right after the World 1 deploy, while the main Server checkout is still at the commit you just deployed (write it down when you deploy) and main's packs were not rebuilt since.
If either has changed, stop and ask: the wiki would show things that are not live.

- Port 43594 must be free, as for the server deploy: the task compiles in the main checkout.
- `ls "$ROOT/Elderos-Server/.data/saves/clue-steps.json"` must say "No such file". See "Clue rewards" below.

```bash
cd "$ROOT/Elderos-Server"
git status -sb && git log -1 --oneline                  # main, no changed files (?? lines are fine), the commit you wrote down
JAVA_HOME="C:/Users/omarn/.jdks/openjdk-25.0.1" ./gradlew :elderos:exportWikiData      # writes build/wiki/wiki-data.json
py tools/check_wiki_data.py build/wiki/wiki-data.json   # prints counts and ends with OK; anything else: stop
```

**Never `-PallowBehind` for a publish.** When the export refuses:

| It says | Do |
|---|---|
| the packs are behind the code | Main's packs were not rebuilt after the last change. Then World 1 may have shipped with old packs too: check section "Server", point 3. A rebuild of the main cache needs the owner's explicit yes (rule 6). Until then, don't publish; the wiki keeps its last version. After a rebuild, deploy World 1 again and check it, then start at step 1. |
| broken types (a missing symbol, a wrong hash) | The server would not start on this either. Tell the owner. |
| no packs, or no map editor export | You are in the wrong checkout: use the main one. |
| a clue file it can't read | See "Clue rewards". |

### 2. Pictures

The art folder is `Elderos-Deploy/dist/wiki-art`. Git ignores `dist/`. Keep the folder: only new and changed pictures are drawn again. It holds its own copy
of the game cache (about 280 MB). The art tool refuses any folder inside `Elderos-Server`.

```bash
cd "$ROOT/Elderos-Website" && git pull --ff-only        # the picture list reads the files here, the publish reads origin/main
cd "$ROOT/Elderos-Deploy" && mkdir -p dist
py tools/publish_wiki.py --art-list dist/art-wanted.json --data "$ROOT/Elderos-Server/build/wiki/wiki-data.json"
"$ROOT/Elderos-Blender/scripts/wiki/wiki_art.sh" dist/art-wanted.json dist/wiki-art
py "$ROOT/Elderos-Blender/scripts/wiki/check_art.py" dist/art-wanted.json dist/wiki-art      # must say OK
```

- A full first run (2,211 icons and 290 monsters, with the copy of the game cache) took 27 seconds on 2026-12-27; a run with nothing new 6 to 22 seconds.
- One monster cannot be drawn (it has no visible model), so "1 failed" and "no picture for 0 items, 1 monsters" are normal.
- It draws from the map editor's cache (`Elderos-Server/.data/cache/mgen`). MGEN rewrites that when it starts after a pack rebuild. **New items without a
  picture** (the build prints "no picture for N items") usually mean MGEN was not started since: ask the owner to start it once, then run this step again.
- "the map editor is rewriting the game cache right now": wait a minute and try again.
- It needs the client's cache jar and the Blender converter jar. When one is missing it says which `gradlew` task makes it.

### 3. Dry run

```bash
cd "$ROOT/Elderos-Deploy"
DATA="$ROOT/Elderos-Server/build/wiki/wiki-data.json"
py tools/publish_wiki.py --data "$DATA" --art dist/wiki-art --dry-run
```

It runs the checker, builds, looks at the real storage (it reads the R2 settings in `.env`, but writes nothing) and lists the pages that would be added, changed or removed.
Read the notes: every "Note:" line should have a reason you know.
Changes to pictures, the home page and assets are not in the counts. A new navbar or page layout changes every page, so then all pages count as changed.
A build that stops names the article: fix it in a Website worktree, merge, and start again at step 2. To look at the pages first:

```bash
py tools/publish_wiki.py --preview C:/temp/wiki --data "$DATA" --art dist/wiki-art
netstat -ano | grep ':8930 .*LISTEN'                    # must print nothing; else use another free port in the next line
py -m http.server 8930 -d C:/temp/wiki                  # http://localhost:8930/ ; stop it afterwards
```

On Windows a second server on a used port starts without an error, and the browser goes on showing the other session's folder.

### 4. Publish (after the owner's yes, rule 4)

```bash
py tools/publish_wiki.py --data "$DATA" --art dist/wiki-art
cp "$DATA" dist/wiki-data-live.json                     # only after "Published": what the wiki shows now
```

About 4,900 files go up. The live version changes only after all of them are uploaded and checked, so a failed publish changes nothing for visitors.
**The real storage is not tried yet**: on the first publish, watch the check after the upload. The time is not known; into a local folder it took 9 to 15 seconds, build included.

- "Not published: ..." : nothing changed for visitors. Read the reason, then run `--list`.
- "may or may not be live": run `--list` before anything else.
- `--no-checker` skips the check of the export. Don't use it.

**Verify:** `py tools/publish_wiki.py --list` shows the new version with `<- live`. After at most 30 seconds, open the home page, one item, one monster and one changed article, and search
for something. While the wiki is locked you need to be logged in as staff.

### Only an article changed

The owner may ask for a publish without a World 1 deploy (a wrong sentence, a navbar change). Then use the data of the last publish, not a new export:
steps 3 and 4 with `DATA=dist/wiki-data-live.json` (and without the `cp`). First check which articles go out with it: `--list` shows the Website commit of the live version, then

```bash
git -C "$ROOT/Elderos-Website" fetch && git -C "$ROOT/Elderos-Website" log --oneline <that commit>..origin/main -- Wiki shared
```

If one of them is about something that is not live yet, don't publish; tell the owner. The build also stops when an article names something the old data does not have.

### Roll back

```bash
py tools/publish_wiki.py --list            # the versions, newest first
py tools/publish_wiki.py --rollback        # back to the version the live one replaced
py tools/publish_wiki.py --rollback <ID>   # back to exactly this one
```

- It changes one small file; visitors see it within 30 seconds. The Worker is not deployed again. It needs the owner's yes, like a publish.
- Plain `--rollback` goes to the version the live one replaced. To go forward again after a rollback, give the id. `--list` marks a version that was "never live, or rolled back from".
- The first version has nothing to go back to: the tool refuses.
- A publish keeps the live version and the two before it, sometimes one more. `--delete-version <ID>` removes one that is not live, such as leftovers of a failed publish.
- A fault in the Worker is something else: `npx wrangler rollback` in `worker/`. That also takes back changes to the CDN, so look at what else was in that deploy.

**Every page says "not found"?** The live version may have lost files, which can happen when two publishes or rollbacks overlap. Run `--list`. If the line with `<- live` says
`NOT COMPLETE`, or the last line is "The live version ... is not in the storage: the wiki is down.", then after the owner's yes run `--rollback <ID>` with a version that is not marked
`NOT COMPLETE`. If there is none, publish again (after a new yes). While the live version is `NOT COMPLETE`, the mark "never live, or rolled back from" can also stand at the good version before it: its record is
in the damaged one. Afterwards `--delete-version` removes the damaged one.

### Clue rewards

The game gives no clue loot of a tier until staff have made steps for it, and the wiki follows that through World 1's `clue-steps.json`. **Nothing fetches that file
from the VPS yet, so clue rewards stay off the wiki.** The build says "clue drops are left out for: ..." each time; that is right. A `clue-steps.json` in the main checkout would be the
owner's local test, not World 1's: if there is one, don't export with it. Ask the owner.

### The Hub AI's list of pages

`Elderos-Hub/assets/ai-knowledge/manual/wiki-links.json` tells the Hub's AI which names have a wiki page. Make it again when pages were added or removed:

```bash
cd "$ROOT/Elderos-Website" && git pull --ff-only
cd "$ROOT/Elderos-Deploy"
py tools/publish_wiki.py --wiki-links "<your Hub worktree>/assets/ai-knowledge/manual/wiki-links.json" --data dist/wiki-data-live.json
```

- Commit it in a Hub worktree; it goes to `master` like any other change.
- **A Hub deploy does not bring it to the VPS**: that sends only `hub.jar`, and the Hub reads this file from its own `assets` folder. The owner's VPS session copies it there and then
  reloads the AI's knowledge in the Hub's AI screen (no restart needed).
- Don't put it on the VPS while the wiki is locked: the AI would send players to a page they can't open.
- It is not urgent. On 2026-12-27 the list had 2,502 names and the AI knew only 17 of them as topics.
