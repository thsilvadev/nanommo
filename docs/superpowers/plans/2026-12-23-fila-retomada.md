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

## Plan 4: what is left
Done and reviewed: tasks 1, 2, 3 (`ca98d4d5`) and 5 (`31d01adf`, `0b9fd177`).
- **Task 4** (active essences, "Others"): unfinished and unreviewed code in branch `wip/essences-task4-actives` (one commit on `f6711810`). Read it, bring it over and finish; never merge it blindly.
- Task 6 also takes: `essence_socket` in `CombatActionsStore`, a 200 with `intent.status` pending/failed, all five request fields unmodified; essence cooldowns on screen (`combat-timers.ts` reads `essence.reactions[].cooldownTicks`; party filters `shared-battle.service.ts:210`, `party.service.ts:167`); walk pace with a halved slow in the party and tournament views; a test that an essence cooldown crosses two fights; the refusal text of `ESSENCE_GEAR_RESERVED` when an essence, not an equip, is queued.
- Then tasks 7 and 8. Task 8 also measures Lifesteal overkill on weak monsters and the player's Greater Poison (95 per tick).

## For plan 6
Its migration must run exactly once with `rebaseMasteryXp`, before the new API serves players.
