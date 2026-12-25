# Progression, Skills and Essences: the queue

Seven plans, all approved by the user on 2026-12-23. Run them **in this order**, each to its end before the next.

1. `2026-12-23-fundacao-progressao.md` (10 tasks): levels 1 to 15, poison, antidote, AutoFeed, Staff and Rod basics
2. `2026-12-23-monstros-rota-equipamento.md` (9): reactions, fleeing monsters, route, gear and potion levels
3. `2026-12-23-maestria-dagger-staff.md` (9): mastery 20, two conditions per line, icon-only trees, Dagger, Staff
4. `2026-12-23-essencias.md` (8): 29 essences, Dona Zefa, "Others", glow
5. `2026-12-23-rod.md` (5): healer and necromancer
6. `2026-12-23-bow-sword-greatsword-shield-rune.md` (9): five trees, curve 30 to 50, the only migration
7. `2026-12-23-sons-e-visual.md` (5): sounds and the visual pass

**Resuming?** Start at the first open box below. Ledgers with every ruling: `.superpowers/sdd/<plan>/progress.md` (git-ignored). Helpers: `.superpowers/sdd/tools/` (`alltests.sh OUTDIR`, `boot-data.sh`, `play/` = isolated game: copy it, then set PLAY and WT in `env.sh` and WT in `lib.js`).

## Rules for the whole queue

- Work only on branch `feat/progression-skills-essences`, in its worktree. Stage only the files of the task. The stash is shared: never a bare `git stash`.
- Never push, deploy, run a migration against a live database or touch a live database. A throwaway local database is fine.
- **Nothing merges into `develop` before plan 6 is complete:** plan 3 changes the mastery curve and needs the migration written in plan 6. The merge into local `develop` is the last act, after plan 7; the user pushes.
- The specs hold the user's decisions. If the code contradicts one, or a measured number asks for a change the plan does not allow, bring options instead of choosing. Never touch the gathering distribution, add monsters or loosen a tree gate.
- UI in English and Portuguese; skill and status names in English; Portuguese as people speak it.
- Visuals ship inside each plan (the frontend build demands it); sounds only in plan 7.

## Spend less (the user asked)
- At most 2 agents at a time. The strongest model only for the battle engine and the final review of a plan.
- A fresh agent per task, with only its brief. Do not resume an old agent whose context is already large.
- One review per task; small findings are collected for the plan's single fix wave.
- One session per plan. Close it at the plan's summary and open a new one.
- Agents never run `pnpm` in a clone whose node_modules points at this worktree: it rewrites the shims in `node_modules/.bin`.

## For plan 6
Its migration must run exactly once with `rebaseMasteryXp`, before the new API serves players.

## Where the user is needed

- Plan 7, Task 3: listens to the sounds. Plan 7, Task 4: sees the contact sheets.
- Any number outside the range a measuring task allows.

## Progress

Tick here when a plan's last commit is in, with its hash. A new session resumes at the first open box, and inside a plan at its first open step.

- [x] 1 Foundation: `57906c61` (2026-12-23)
- [x] 2 Monsters, route, gear: `9f0e1860` (2026-12-23)
- [x] 3 Mastery, Dagger, Staff: `c7c253e8` (2026-12-24)
- [x] 4 Essences: `24cb2a60` (2026-12-24)
- [x] 5 Rod: `14aa06b0` (2026-12-24)
- [x] 6 Bow, Sword, Greatsword, Shield, Rune: `10f9a080` (2026-12-24). Three numbers outside the limits wait for the user: see `STATUS.md`
- [x] 7 Sounds and visual pass: `940ec604` (2026-12-25). The user still has to hear the sounds and see the sheets
- [x] Merge into local `develop` (2026-12-25, asked by the user on 2026-12-24; not pushed)
