# Progression, Skills and Essences: the queue

Seven plans, all approved by the user on 2026-12-23. Run them **in this order**, each to its end before the next.

1. `2026-12-23-fundacao-progressao.md` (10 tasks): levels 1 to 15, poison, antidote, AutoFeed, Staff and Rod basics
2. `2026-12-23-monstros-rota-equipamento.md` (9): reactions, fleeing monsters, route, gear and potion levels
3. `2026-12-23-maestria-dagger-staff.md` (9): mastery 20, two conditions per line, icon-only trees, Dagger, Staff
4. `2026-12-23-essencias.md` (8): 29 essences, Dona Zefa, "Others", glow
5. `2026-12-23-rod.md` (5): healer and necromancer
6. `2026-12-23-bow-sword-greatsword-shield-rune.md` (9): five trees, curve 30 to 50, the only migration
7. `2026-12-23-sons-e-visual.md` (5): sounds and the visual pass

**Resuming?** Read `2026-12-23-fila-retomada.md` too: where plan 4 stands and its unfinished branch.

## Rules for the whole queue

- Work only on branch `feat/progression-skills-essences`, in its worktree. Stage only the files of the task. The stash is shared: never a bare `git stash`.
- Never push, deploy, run a migration against a live database or touch a live database. A throwaway local database is fine.
- **Nothing merges into `develop` before plan 6 is complete:** plan 3 changes the mastery curve and needs the migration written in plan 6. The merge into local `develop` is the last act, after plan 7; the user pushes.
- The specs hold the user's decisions. If the code contradicts one, or a measured number asks for a change the plan does not allow, bring options instead of choosing. Never touch the gathering distribution, add monsters or loosen a tree gate.
- UI in English and Portuguese; skill and status names in English; Portuguese as people speak it.
- Visuals ship inside each plan (the frontend build demands it); sounds only in plan 7.

## Where the user is needed

- Plan 7, Task 3: listens to the sounds. Plan 7, Task 4: sees the contact sheets.
- Any number outside the range a measuring task allows.

## Progress

Tick here when a plan's last commit is in, with its hash. A new session resumes at the first open box, and inside a plan at its first open step.

- [x] 1 Foundation: `57906c61` (2026-12-23)
- [x] 2 Monsters, route, gear: `9f0e1860` (2026-12-23)
- [x] 3 Mastery, Dagger, Staff: `c7c253e8` (2026-12-24)
- [ ] 4 Essences: code finished, reviewed and played at `c0a99ec4` (2026-12-24). Open only: the user's choice on balance (`STATUS.md`, top entry)
- [ ] 5 Rod
- [ ] 6 Bow, Sword, Greatsword, Shield, Rune
- [ ] 7 Sounds and visual pass
- [ ] Merge into local `develop`
