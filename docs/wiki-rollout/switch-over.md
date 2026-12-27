# Wiki switch-over

From the old MediaWiki to our own wiki on `wiki.elderos.io`. Written 2026-12-27. Do the steps in order; each is one action.

- **Owner**: you. **Deploy session**: the Claude session that ships things. **Wiki session**: the working session with the `feature/wiki` branches.
- **YES** means: it needs your yes at that moment. An earlier yes does not count.
- The old wiki keeps running until step 14, and nothing of it is deleted before step 21. Until then every step can be undone.
- Commands for the deploy session are in `runbook-wiki.md`, beside this file.

## Decide first

1. **Where do the drawn pictures live?** Proposal: `Elderos-Deploy/dist/wiki-art`. Git ignores it already, and the picture tool refuses any folder inside
   `Elderos-Server`. It is about 300 MB, and like the whole project it lies in your OneDrive folder. If you don't want that synced, name a folder outside it.
2. **Does every wiki publish need your yes?** Proposal: yes at first. Later you can give a standing yes, as for the staff progress page.
3. **Should Staff Ranks also list duties? If so, which?** The article now lists only the ranks, in order.
4. **Which old server rules still count?** These were in the old wiki but not in the Terms, so they are not in the new article: at most three accounts online, one account at World
   Bosses, voting every 12 hours, no price manipulation, no politics or religion in yell, rules for gambling between players.
5. **Should bosses that players can't start yet have a page?** See "Found in the game" below.

## Found in the game: know this before you open the wiki

Found while the articles were checked against the code (2026-12-27). Nothing was changed in the game. The articles tell players about the first two.

- **God Wars doors:** nothing raises the killcount of 40 they ask for, so players only get to those bosses through a private copy.
- **Elders:** only Elder Bryndra stands on the map, so Renown can't be claimed for the skills of the other two (combat, Hunter, Runecraft and others). Academy assignments of all three do work through her.
- **Bosses only staff can start** (Vardorvis and The Whisperer, probably Yama and The Leviathan too) still have an automatic page, and it doesn't say so.
- **Zalcano's exit** sends players to the old Prifddinas, not the new one.
- **"Report" on a player** does nothing.
- **World map:** the label "Woodcutting Guild" looks like it is in an old place, west of the guild.

## A. Merge

**1. Merge five of the six branches. Wiki session. YES** ("clean up the wiki, but leave the Client branch").
The Client waits for step 18. In this order:

| | Project | What to watch |
|---|---|---|
| a | Deploy | First merge `main` into the branch: `main` has the CDN route for the in-app browser and its test, the branch does not. One conflict, `src/r2_client.py`: keep both sides (the branch's `list_keys` and `main`'s three new methods). Run the Python tests, and `npm test` in `worker/`. |
| b | Blender | Nothing special. |
| c | Server | One conflict, `PlayerQuests.kt`: take the text under this table. Run the Server build and tests after the merge. No pack rebuild because of the wiki. |
| d | Website | `main` was 11 commits ahead. About 25 files conflict, nearly all on `?v=` numbers. Take the numbers under this table, on all 25 pages. |
| e | Hub | Nothing special. |

**1c, the Server conflict.** In `PlayerQuests.kt` keep the branch's `wikiUrl` with its two constants, and make `openWiki` this:

```kotlin
fun Player.openWiki(webLinks: WebLinks, title: String) {
    val url = wikiUrl(title)
    webLinks.open(this, url)
    mes("Opened url: $url")
}
```

- Drop the branch's `client.write(UrlOpen(url))` and the `UrlOpen` import: `main`'s `NoDirectUrlOpenTest` allows that only in `WebLinks.kt`. Keep `main`'s `WebLinks` import, and its call in `QuestBook.kt`.
- In `main`'s `WebSignInTest.kt`, line 39 names an old wiki address among those that take no login code. Add `"https://wiki.elderos.io/w/The_Silent_Bell/"` beside it.

**1d, the Website numbers after the merge:**

| File | Branch | `main` | After the merge |
|---|---|---|---|
| `navbar.js` | 33 | 33 | **34** |
| `lockdown-check.js` | 6 | 6 | **7** |
| `navbar.css` | 14 | 18 | **18** |
| `auth.js` | 2 | 31 | **31** |
| `shared.css` | 4 | 3 | **4** |
| `footer.js` | 9 | 8 | **9** |

- The rule: a file changed on both sides gets one above the higher side, also when both have the same number (their content differs). A file changed on one side keeps that side's number. If `main` has moved on since
  2026-12-27, work the numbers out again.
- They go on all 25 pages that load the navbar (`lockdown-check.js` is on 15 of them) and into `CLAUDE.md`. One of the 25 is `Wiki/templates/page.html`: `main` does not have it, so git shows no conflict there
  and it must be changed by hand. The staff pages have an `auth.js` of their own (`v=26`, `v=3`): leave those.
- Check: `git grep -hoE "(navbar|auth|footer|lockdown-check)\.js\?v=[0-9]+|(navbar|shared)\.css\?v=[0-9]+" -- "*.html" | sort | uniq -c` shows one number per file, besides those two of the staff pages.

- *Good:* all tests pass, five pushes or merges are done (Deploy has no remote), and the session says the main cache needs no rebuild for this.
- *Before a worktree is removed:* the Website worktree holds work notes in `.superpowers/` and the Server worktree a copy of the map files. Git does not know either. The session keeps
  what is still needed, or asks.
- *Undo:* take back the merge with a new commit. Nothing is live yet.

## B. Lock the wiki, about a day before it opens

The wiki starts "staff only", so you can look at it before players do. The lock hides pages from normal visitors; it is not a password.
**From step 5 until you unlock in step 17, players see no Wiki link in the menu**, although the old wiki still runs until step 14.

**2. Deploy the Hub. Deploy session. YES.** Logins pause for about 30 seconds.
- *Good:* the tool says `updated`. *Undo:* deploy the Hub jar from before; the session keeps a copy of it first.

**3. Tick the wiki as staff only. Owner.** Staff panel → Ashpire → Pre-launch → Staff-only Pages. Before step 5 it may just be called "wiki". The live Hub probably has its own saved
list, and then the wiki starts **not** ticked.
- *Good:* the tick stays after a reload of the page. *Undo:* untick it.

**4. Check the lock. Deploy session.** `curl -s https://api.elderos.io/api/v1/public/site-status`
- *Good:* `wiki` is in `lockedPages`. **If not, stop here.** Nothing to undo.

**5. Deploy the website. Owner in cPanel, or the deploy session. YES.** This ships everything on the Website's `main`, so look at the list first.
- *Good:* a private browser window (not logged in) shows no Wiki link in the menu; you, logged in as staff, do see it. *Undo:* take back the commit and deploy again.

**6. Wait about a day. Everybody.** Browsers remember the list of locked pages for up to a day. A visitor with an old list could see the wiki for a moment before being sent away.

## C. Ship the game side

**7. Deploy World 1. Deploy session. YES.** Worlds 1 and 2 restart. The wiki is built from what is live, and its articles were checked against the new code, so nothing is
published before that code is live. Before this deploy the session checks that main's packs are not behind the code. If they are, a rebuild needs its own **YES** first.
- *Good:* players can log in again. Until step 14 the Wiki button in the quest window opens a missing page on the old wiki. *Undo:* as for any server deploy.

## D. Publish, still hidden

**8. Check one setting in Cloudflare. Owner.** For `elderos.io`, "Always Use HTTPS" must be on (roughly: SSL/TLS → Edge Certificates).
- *Good:* it is on. *Undo:* switch it back. It counts for all our sites, so if it was off, talk to the deploy session before you switch it on.

**9. Deploy the CDN Worker. Deploy session. YES.** From Deploy's `main` after step 1, never from the branch. `LAUNCHER_DOWNLOADS_OPEN` must be `"false"`.
- *Good:* the launcher and the game still start and update, the installer download still gives 404, and, if the Chromium bundle was uploaded before, its download still answers. `wiki.elderos.io` still shows the old wiki.
- *Undo:* `npx wrangler rollback` in `Elderos-Deploy/worker`.

**10. Export the game's data and draw the pictures. Deploy session.** Runbook steps 1 and 2.
- *Good:* the export finishes without `-PallowBehind`, the checker shows no PROBLEM, the picture check says OK. If the export says the packs are behind, a rebuild of the main cache needs a **YES** of its
  own; after it, World 1 is deployed again and checked (step 7, **YES**), and this step starts over. *Undo:* nothing to undo; these are local files.

**11. Dry run and a look. Deploy session, then owner.** The session gives you a local preview.
- *Good:* the build ends without an error (about 2,400 pages) and you like what you see. *Undo:* nothing is published.

**12. First publish. Deploy session. YES.** Nobody else may publish at the same time. The real storage is **not tried yet**, so the session watches the check after the upload.
- *Good:* "Published", and `--list` shows one version marked live. Players see nothing yet. *Undo:* leave out step 14. There is no older version to roll back to.
- If every page later says "not found", the live version may have lost files: the runbook, "Roll back", says how to repair it.

**13. Write down the old address. Owner.** In Cloudflare, in the DNS records of `elderos.io`, find the record named `wiki`. Take a screenshot: type, name, target, and whether the cloud is orange or grey. If there is more than one `wiki` record, screenshot them all.
- *Good:* you have the screenshot. You need it to undo step 14.

**14. Attach `wiki.elderos.io` to the Worker. Owner. YES, by doing it.** The names on the buttons may differ a little; this was written without looking at your dashboard.
1. Go to Workers (roughly: Workers & Pages, or Compute) and open `elderos-cdn`.
2. Open its settings, find the part about domains (roughly: Settings → Domains & Routes → Add → Custom domain), and type `wiki.elderos.io`. Don't confirm yet.
3. In a second tab, open the DNS records and delete the `wiki` record (all of them, if there are more). The address now works nowhere, so go on at once: some networks remember a missing name for
   some minutes. That is why the form is open first.
4. Back in the first tab, confirm. Cloudflare makes the new DNS record and the certificate by itself. If it says a record for this name already exists, one is still there: go back to 3.
- Don't touch `cdn.elderos.io` in that list: the launcher needs it.
- *Good:* after some minutes, `https://wiki.elderos.io/` shows the new wiki to you as staff, and a private window is sent to elderos.io.
- *Undo:* remove the custom domain from the Worker, then make the DNS record (or records) from your screenshot again, and untick Wiki in the staff panel, or the menu link stays hidden. The old wiki is back. See "The way back".

**15. Check everything while it is locked. Deploy session and owner.** The list "After switch-over" below, all but the unlocked part of point 3.
- *Good:* all points pass. *Undo:* if something is badly wrong, undo step 14.

## E. Make it the normal way of working

**16. Put the three texts in place. Wiki or deploy session. YES.** Every session follows them from that moment, and the folders are not in git, so make a copy of the old files first.
- `CLAUDE-rule.md` → into the root `CLAUDE.md`, after "Staff progress page".
- `skills/wiki-writing/` → to `.claude/skills/wiki-writing/`.
- `runbook-wiki.md` → into `.claude/skills/deploying-elderos/` (the comment at its top says where).
- *Good:* a new session lists the skill `wiki-writing`. *Undo:* put the copies back.

## F. Open it

**17. Unlock the wiki. Owner. YES, by doing it.** Untick Wiki in the same place as step 3.
- *Good:* `site-status` no longer lists `wiki`, and a private window can read the wiki. A browser that remembers the lock may need one reload. *Undo:* tick it again.

**18. Merge the Client branch and release the client. Wiki session, then deploy session. YES, one for each.** This makes the Wiki buttons in the game client open our pages. It is **not tried in a running client yet**, so
try it with a test client first.
- **First check that the Chromium bundle is on the CDN** (runbook, "Browser bundle", point 3). If not, do that section first; it needs its own **YES**.
- This release ships everything on the Client's `master`, so look at the list first.
- *Good:* after a launcher restart, the Wiki button on an Abyssal whip opens our page. *Undo:* release the client from before.
- Until a player has the new client, their Wiki buttons open the OSRS wiki. That does no harm.
- After you lock or unlock the wiki, a running client can need 30 minutes to notice.

**19. Give the Hub's AI its list of pages. Deploy session, then VPS session. YES.** Optional, and only when the wiki is open. The deploy session makes the list again from the live data and commits it. The VPS session keeps a copy of the old `wiki-links.json` and `action-links.json` (same folder), copies the new ones to the Hub on the VPS and reloads the AI's knowledge (runbook, "The Hub AI's list of pages").
- *Good:* the Hub's log shows about 2,500 `wiki_links` after the reload. *Undo:* put the old files back and reload.

**20. Tell the staff. Wiki session.** One line on the staff progress page and the roadmap.
- *Good:* the page shows it. *Undo:* take the line out and publish that page again.

## The way back

If the new wiki has to go away again, this works at any time **until step 22**:

1. Undo step 14: remove the custom domain from the Worker and make the old DNS record again.
2. Untick Wiki in the staff panel, or the menu link stays hidden.
3. If step 19 was done: the VPS session puts the old `wiki-links.json` and `action-links.json` back on the Hub and reloads the AI's knowledge. Otherwise the AI sends players to addresses the old wiki does not have.

Then the old wiki is back. The quest buttons open missing pages on it, because they use the new addresses. Clients released in step 18 open the OSRS wiki after a restart; until then they may still open our new addresses. Neither does harm.

## G. Last: remove the old wiki

**21. Back up MediaWiki. Owner or deploy session.** Wait until the new wiki has run well for a while; two weeks is a good time. Save the MediaWiki folder and an export of its database from cPanel to your own machine.
- *Good:* both files are there, are not empty, and open. This changes nothing on the server.

**22. Remove MediaWiki and its database. Owner, or a session with your YES at that moment.** Check twice that it is the wiki's folder and the wiki's database: the other sites are on the same cPanel account.
- *Good:* the new wiki and all other sites still work.
- *Undo:* only from the backup of step 21. After this, the undo of step 14 and "The way back" no longer work by themselves.

## Known and fine for now

- **Quest buttons.** The Wiki button of all five quests (A Strange Shore, The Silent Bell, The Midnight Bell, Recipe for Disaster, The Other Survivor) opens our "page not found" page until those articles are written. While
  the wiki is locked it sends players to elderos.io.
- **Clue rewards** are not on the wiki until World 1's `clue-steps.json` can be fetched from the VPS.
- **A new navbar or footer** shows on the wiki only after the next wiki publish.
- **Staff** get the OSRS wiki from the client's buttons while ours is locked.
- **The Hub AI's link names** in `manual/action-links.json` are corrected in the repo to pages that exist, but a Hub deploy does not send that file: the VPS keeps the old one until step 19. Until then a
  one-word name such as `wiki.elderos.io/vorkath` opens the right page, and one with dashes such as `/god-wars-dungeon` shows our "page not found" page with a search box.

## After switch-over

1. **Old addresses.** Each must lead to the new page:

   | Old address | Must open |
   |---|---|
   | `https://wiki.elderos.io/index.php?title=Curio` | `/w/Curios/` |
   | `https://wiki.elderos.io/index.php?title=Kree` | `/w/Kree'arra/` |
   | `https://wiki.elderos.io/index.php/Server_Rules` | `/w/Server_Rules/` |
   | `https://wiki.elderos.io/Curio` | `/w/Curios/` |
   | `https://wiki.elderos.io/Server_Rules` | `/w/Server_Rules/` |

   An old address that is not in our list opens the page of that name. Without one, the long forms open the home page, and the short form (`/Donating`) our "page not found" page.
2. **Search.** Type "whip" in the search box: Abyssal whip appears and opens. A page that does not exist, such as `/w/Nothing/`, shows our "page not found" page with a search box.
3. **Lock.** Locked: a private window is sent to elderos.io, staff see the page with a "Staff only" note. Unlocked: a private window can read it. Test both once.
4. **Plain `http://`.** `http://wiki.elderos.io/` jumps to `https://`.
5. **The CDN.** The launcher still updates the game.
6. **Rollback rehearsal.** After the second publish (the first has nothing to go back to): `--list`, `--rollback`, look at the wiki, then go forward again with `--rollback <newest id>`. Nobody publishes meanwhile. **YES** first.
7. **Phone.** Open one item and one monster page on a phone.
8. **Follow-up when the wiki is open for good. Working session, then deploy session. YES for the merge and push of this `shared/` change, for the website deploy and for the wiki publish.** Take `wiki` out of the default lists in `shared/navbar.js` and `shared/lockdown-check.js`,
   with new `?v=` numbers on every page that loads them. Until then a new visitor sees no Wiki link until the first status check has answered.
