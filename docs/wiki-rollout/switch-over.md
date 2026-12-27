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
3. **Are these articles right?** Staff Ranks (are the duties still correct?) and Server Rules (some old rules are not in the Terms: at most three accounts online, one account at World
   Bosses, no price manipulation, and others). And: should bosses that players can't reach yet, such as Vardorvis, have a page?

## A. Merge

**1. Merge five of the six branches. Wiki session. YES** ("clean up the wiki, but leave the Client branch").
The Client waits for step 18. In this order:

| | Project | What to watch |
|---|---|---|
| a | Deploy | First merge `main` into the branch: `main` has the CDN route for the in-app browser and its test, the branch does not. One conflict, `src/r2_client.py`: keep both sides. Run the Python tests, and `npm test` in `worker/`. |
| b | Blender | Nothing special. |
| c | Server | One conflict, `PlayerQuests.kt`: keep `main`'s `WebLinks` way of opening the page, with the new `/w/...` address. No pack rebuild because of the wiki. |
| d | Website | `main` was 11 commits ahead. About 25 files conflict, nearly all on `?v=` numbers. Every file changed on either side needs a number **higher than both**: `lockdown-check.js` is `v=6` on both sides with different content, so it becomes 7; `navbar.js` was 32 and 33, so 34. The wiki's own `page.html` must get the same numbers, `auth.js` and `navbar.css` too. |
| e | Hub | Nothing special. |

- *Good:* all tests pass, five pushes or merges are done (Deploy has no remote), and the session says the main cache needs no rebuild for this.
- *Before a worktree is removed:* the Website worktree holds work notes in `.superpowers/` and the Server worktree a copy of the map files. Git does not know either. The session keeps
  what is still needed, or asks.
- *Undo:* take back the merge with a new commit. Nothing is live yet.

## B. Lock the wiki, about a day before it opens

The wiki starts "staff only", so you can look at it before players do. The lock hides pages from normal visitors; it is not a password.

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

**7. Deploy World 1. Deploy session. YES.** World 1 restarts. The wiki is built from what is live, so the live server and `main` must be the same.
- *Good:* players can log in again. Until step 14 the Wiki button in the quest window opens a missing page on the old wiki. *Undo:* as for any server deploy.

## D. Publish, still hidden

**8. Check one setting in Cloudflare. Owner.** For `elderos.io`, "Always Use HTTPS" must be on (roughly: SSL/TLS → Edge Certificates).
- *Good:* it is on. *Undo:* switch it back. It counts for all our sites, so if it was off, talk to the deploy session before you switch it on.

**9. Deploy the CDN Worker. Deploy session. YES.** From Deploy's `main` after step 1, never from the branch. `LAUNCHER_DOWNLOADS_OPEN` must be `"false"`.
- *Good:* the launcher and the game still start and update, the in-app browser's download still answers, the installer download still gives 404. `wiki.elderos.io` still shows the old wiki.
- *Undo:* `npx wrangler rollback` in `Elderos-Deploy/worker`.

**10. Export the game's data and draw the pictures. Deploy session.** Runbook steps 1 and 2.
- *Good:* the export finishes without `-PallowBehind`, the checker shows no PROBLEM, the picture check says OK. If the export says the packs are behind, a rebuild of the main cache needs a **YES** of its
  own. *Undo:* nothing to undo; these are local files.

**11. Dry run and a look. Deploy session, then owner.** The session gives you a local preview.
- *Good:* the build ends without an error (about 2,400 pages) and you like what you see. *Undo:* nothing is published.

**12. First publish. Deploy session. YES.** Nobody else may publish at the same time. The real storage is **not tried yet**, so the session watches the check after the upload.
- *Good:* "Published", and `--list` shows one version marked live. Players see nothing yet. *Undo:* leave out step 14. There is no older version to roll back to.

**13. Write down the old address. Owner.** In Cloudflare, in the DNS records of `elderos.io`, find the record named `wiki`. Take a screenshot: type, name, target, and whether the cloud is orange or grey.
- *Good:* you have the screenshot. You need it to undo step 14.

**14. Attach `wiki.elderos.io` to the Worker. Owner. YES, by doing it.** The names on the buttons may differ a little; this was written without looking at your dashboard.
1. In the DNS records, delete the `wiki` record. From now on the address does not work for a moment.
2. Go to Workers (roughly: Workers & Pages, or Compute) and open `elderos-cdn`.
3. Open its settings and find the part about domains (roughly: Settings → Domains & Routes → Add → Custom domain).
4. Enter `wiki.elderos.io` and confirm. Cloudflare makes the new DNS record and the certificate by itself. If it says a record for this name already exists, the old one is still there: go back to 1.
- Don't touch `cdn.elderos.io` in that list: the launcher needs it.
- *Good:* after some minutes, `https://wiki.elderos.io/` shows the new wiki to you as staff, and a private window is sent to elderos.io.
- *Undo:* remove the custom domain from the Worker, then make the DNS record from your screenshot again. The old wiki is back.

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
- *Good:* after a launcher restart, the Wiki button on an Abyssal whip opens our page. *Undo:* release the client from before.
- Until a player has the new client, their Wiki buttons open the OSRS wiki. That does no harm.
- After you lock or unlock the wiki, a running client can need 30 minutes to notice.

**19. Give the Hub's AI its list of pages. VPS session. YES.** Optional, and only when the wiki is open. Copy `wiki-links.json` to the Hub on the VPS and reload the AI's knowledge (runbook, "The Hub AI's list of pages").
- *Good:* the Hub's log shows about 2,500 `wiki_links` after the reload. *Undo:* put the old file back and reload.

**20. Tell the staff. Wiki session.** One line on the staff progress page and the roadmap.
- *Good:* the page shows it. *Undo:* take the line out and publish that page again.

## G. Last: remove the old wiki

**21. Back up MediaWiki. Owner or deploy session.** Wait until the new wiki has run well for a while; two weeks is a good time. Save the MediaWiki folder and an export of its database from cPanel to your own machine.
- *Good:* both files are there, are not empty, and open. This changes nothing on the server.

**22. Remove MediaWiki and its database. Owner, or a session with your YES at that moment.** Check twice that it is the wiki's folder and the wiki's database: the other sites are on the same cPanel account.
- *Good:* the new wiki and all other sites still work.
- *Undo:* only from the backup of step 21. After this, the undo of step 14 no longer works by itself.

## Known and fine for now

- **Quest buttons.** The Wiki button of all five quests (A Strange Shore, The Silent Bell, The Midnight Bell, Recipe for Disaster, The Other Survivor) opens our "page not found" page until those articles are written. While
  the wiki is locked it sends players to elderos.io.
- **Clue rewards** are not on the wiki until World 1's `clue-steps.json` can be fetched from the VPS.
- **A new navbar or footer** shows on the wiki only after the next wiki publish.
- **Staff** get the OSRS wiki from the client's buttons while ours is locked.

## After switch-over

1. **Old addresses.** Each must lead to the new page:

   | Old address | Must open |
   |---|---|
   | `https://wiki.elderos.io/index.php?title=Curio` | `/w/Curios/` |
   | `https://wiki.elderos.io/index.php?title=Kree` | `/w/Kree'arra/` |
   | `https://wiki.elderos.io/index.php/Server_Rules` | `/w/Server_Rules/` |

   An old address that is not in our list opens the home page.
2. **Search.** Type "whip" in the search box: Abyssal whip appears and opens. A page that does not exist, such as `/w/Nothing/`, shows our "page not found" page with a search box.
3. **Lock.** Locked: a private window is sent to elderos.io, staff see the page with a "Staff only" note. Unlocked: a private window can read it. Test both once.
4. **Plain `http://`.** `http://wiki.elderos.io/` jumps to `https://`.
5. **The CDN.** The launcher still updates the game.
6. **Rollback rehearsal.** After the second publish (the first has nothing to go back to): `--list`, `--rollback`, look at the wiki, then go forward again with `--rollback <newest id>`. Nobody publishes meanwhile. **YES** first.
7. **Phone.** Open one item and one monster page on a phone.
