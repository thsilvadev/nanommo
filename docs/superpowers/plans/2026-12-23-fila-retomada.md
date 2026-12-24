# Resume point (2026-12-24)

Read this after `2026-12-23-fila-indice.md`. Delete it when plan 4 is ticked there.
Ledgers with every ruling: `.superpowers/sdd/<plan>/progress.md` (git-ignored, on disk in this worktree). Prompt files: `.superpowers/sdd/common-*.md`. Helpers: `.superpowers/sdd/tools/` (`alltests.sh OUTDIR`, `boot-data.sh`, `play/` = isolated game; fix the paths in `play/env.sh` and `play/lib.js` first, and point WT at a clone of committed HEAD).

## Spend less (the user asked)
- At most 2 agents at a time. The strongest model only for the battle engine and the final review of a plan.
- A fresh agent per task, with only its brief. Do not resume an old agent whose context is already large.
- One review per task; small findings are collected for the plan's single fix wave.
- One session per plan. Close it at the plan's summary and open a new one.
- Agents never run `pnpm` in a clone whose node_modules points at this worktree: it rewrites the shims in `node_modules/.bin`.

## Plan 3
Closed on 2026-12-24 (see `STATUS.md`). Kept from it: `.superpowers/sdd/tools/play/` runs from a copy (set PLAY and WT in `env.sh`, WT in `lib.js`); a party invite only joins when neither player is fighting, and tokens last about 15 minutes.

## Plan 4: only the balance is left
All 8 tasks are in, reviewed (nothing critical or important left) and played, at `c0a99ec4`. The measured hunting gain and the tournament duels are above the plan's limits; the table is in the top entry of `STATUS.md`. The catalogue still has the spec's numbers. When the user chooses: edit `skill_trees.json` / `items.json`, sync, run `node scripts/measure-essences.js`, tick steps 1-4 of Task 8 and the index.
Deferred minors: in a party fight a second essence of the same stack waits for the first; `town-runtime.ts` sorts the glowing characters every frame; the merged-geometry cache (`gear-merge.ts`) never evicts.
Branch `wip/essences-task4-actives` was brought over and can be deleted.

## For plan 6
Its migration must run exactly once with `rebaseMasteryXp`, before the new API serves players.
