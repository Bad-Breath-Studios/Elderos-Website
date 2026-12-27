<!--
For the root CLAUDE.md. Put everything below this comment under "Roadmap (living document)", right after
"### Staff progress page (keep it current)". Do it at the switch-over, not before (switch-over.md says when).
-->

### Wiki (keep it current)

Players read `wiki.elderos.io`. Its articles are files in `Elderos-Website/Wiki/`. Item and monster pages, stats, drops
and recipes come from the game's own data by themselves; the articles around them are ours to write. When your work
changes something players see (a boss, a skill, a minigame, a quest, a window, a rule), do this in the same session:

1. Look in `Elderos-Website/Wiki/articles/` for an article about it. Update it, or add one if players need more than
   the automatic page tells them. The skill `wiki-writing` has the format and what must never go on the wiki (exploit or
   security details, staff or test commands, unreleased story, money plans, player data, placeholder numbers).
2. Write it in your Website worktree, build the preview, and commit it. It is merged and pushed with the rest of your
   work when the user says "clean up", so the article and the change reach `main` together.
3. **Never publish the wiki from a working session.** The deploy session publishes it after World 1 is updated and
   checked, so players never read about something that is not live yet. There is no cPanel step.

If nothing on the wiki has to change, say so in your report in a few words. A change to `Elderos-Website/shared/` (navbar,
footer) reaches the wiki only when it is published the next time: tell the user that too.
