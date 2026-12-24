# Resume point (2026-12-24)

Read this after `2026-12-23-fila-indice.md`. Delete it when plans 3 and 4 are ticked there.
Ledgers with every ruling: `.superpowers/sdd/<plan>/progress.md` (git-ignored, on disk in this worktree). Prompt files: `.superpowers/sdd/common-*.md`. Helpers: `.superpowers/sdd/tools/` (`alltests.sh OUTDIR`, `boot-data.sh`, `play/` = isolated game; fix the paths in `play/env.sh` and `play/lib.js` first, and point WT at a clone of committed HEAD).

## Spend less (the user asked)
- At most 2 agents at a time. The strongest model only for the battle engine and the final review of a plan.
- A fresh agent per task, with only its brief. Do not resume an old agent whose context is already large.
- One review per task; small findings are collected for the plan's single fix wave.
- One session per plan. Close it at the plan's summary and open a new one.
- Agents never run `pnpm` in a clone whose node_modules points at this worktree: it rewrites the shims in `node_modules/.bin`.

## Plan 3: what is left
Done: tasks 1-8, measuring, final review, fix wave and its re-review, hidden loot of future fights (`7b33fdba`), "foe is casting" sees an escape (`f5e7355e`, not reviewed yet).
1. **Venom Blade.** User: PvP / high-HP skill, the design stays; 5 minutes per Deadly Poison accepted, 100% refused. Measured at 5 minutes (400 duels each, about 5 points of error):

   | chance | XP/h 45 / 50 | duel vs same build, points unspent (45 / cup) | vs Blink Strike 5 + Shadow Step 5 | same, foe has Antidote |
   |---|---|---|---|---|
   | 20% | +2 / +3% | 52 / 61% | 62 / 60% | - |
   | 30% | +3 / +4% | 56 / 65% | 66 / 66% | 49 / 45% |
   | 40% | +6 / +5% | 59 / 65% | 70 / 70% | 49 / 45% |
   | 50% | +6 / +4% | 59 / 68% | 71 / 72% | - |

   Raw output: `.superpowers/sdd/2026-12-23-maestria-dagger-staff/venom2/`. Recommended to the user: 30%. **Waits for the answer.** Then change `skill_trees.json` (`durationTicks` 600, `procChance`), both texts, the status duration if it has its own, spec, SPEC.md.
2. **Endless fights (user's decision, 2026-12-24):** after 15 minutes of fight (1,800 ticks) in the grind, solo and party, the living enemies flee, guaranteed. Nobody goes to Town: the player or party goes on in the stance they were in. Nothing drops from the monsters that fled; stolen items stay with the living thief. Today only "nobody can act" is a stalemate and the rest runs 100,000 ticks and throws. Fights already frozen replay as before (new input field). The tournament keeps its sudden death. The two existing zero-length stalemates send to Town: leave them, they would loop with no time passing.
3. **Server secret in the reward draw (approved):** branch `wip/reward-draw-secret` holds only the failing tests. Seed = HMAC with a key derived from JWT_SECRET, no new env; same draw after saving the Gambit; stored fights unchanged; secret never in client, log or row; note in ENGINEERING_NOTES. Same task: `publicLog` in `queue-entry-privacy.ts` becomes an allowlist.
4. **Play test:** Mastery window and Gambit editor were seen (`shots/p3-*` in the plan's folder, no written verdict). Not seen: every new skill in a real fight, status icons, the emptying cast bar, crafting Deadly Poison.
5. Close-out: full suite against the baseline, tsc, production build, boot check on a clean clone; STATUS.md; tick plan and index; Portuguese summary with the rulings of the ledger.

## Plan 4: what is left
Done and reviewed: tasks 1, 2, 3 (`ca98d4d5`) and 5 (`31d01adf`, `0b9fd177`).
- **Task 4** (active essences, "Others"): unfinished and unreviewed code in branch `wip/essences-task4-actives` (one commit on `f6711810`). Read it, bring it over and finish; never merge it blindly.
- Task 6 also takes: `essence_socket` in `CombatActionsStore`, a 200 with `intent.status` pending/failed, all five request fields unmodified; essence cooldowns on screen (`combat-timers.ts` reads `essence.reactions[].cooldownTicks`; party filters `shared-battle.service.ts:210`, `party.service.ts:167`); walk pace with a halved slow in the party and tournament views; a test that an essence cooldown crosses two fights; the refusal text of `ESSENCE_GEAR_RESERVED` when an essence, not an equip, is queued.
- Then tasks 7 and 8. Task 8 also measures Lifesteal overkill on weak monsters and the player's Greater Poison (95 per tick).

## For plan 6
Its migration must run exactly once with `rebaseMasteryXp`, before the new API serves players.
