# Spectacle B — Blink Strike landing and cast interruption Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (user chose inline execution, no subagents). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Blink Strike lands behind → left → right → front → diagonals, or fails like a Miss; a pending cast is cancelled (no SP/cooldown spent) when its caster is stunned, silenced or pushed. Grind, party and tournament.

**Architecture:** Both rules live in the V2 simulator `packages/shared/src/battle-engine/group-simulator.ts`, gated by a new input flag `skillRulesVersion: 1` so persisted inputs replay unchanged. The three input builders set the flag for new battles. The client treats `cast_interrupted` like `cast_fizzle` and shows "Interrupted!".

**Tech Stack:** TypeScript shared engine (Mulberry32 determinism), Angular arena projection.

**Spec:** `docs/superpowers/specs/2026-12-15-tournament-spectacle-design.md` (Package B)

## Global Constraints

- Determinism: no `Math.random()`; ordering fully specified below.
- Inputs **without** `skillRulesVersion` must replay byte-identically (old queued grind battles, stored tournament matches).
- SP and cooldown stay charged only in `resolveSkill` (`group-simulator.ts:138`) — an interrupted cast never reached it.
- Changed skill behaviour ships its VFX recipe (`vfx-recipes.ts`) if `node scripts/validate-visual-effects.js` asks for one.
- Same branch as Package A; merge into local `develop` at the end; never push.

## Review Focus

- Old input without the flag: Blink still uses nearest-free-adjacent pathing, casts never interrupted → replay equality test in Task 1 and Task 2.
- Target on a grid edge/corner: out-of-bounds cells are skipped, not treated as free → test in Task 1.
- Caster adjacent to the target: the caster's own cell counts as free (it vacates it) → test in Task 1.
- Stun applied to a unit that is *not* casting: nothing recorded, no crash → test in Task 2.
- Push that moves 0 cells (blocked): not a displacement, cast continues → test in Task 2.

---

### Task 1: Blink Strike landing (#12)

**Files:**
- Modify: `packages/shared/src/battle-engine/grid.ts` (pure helper)
- Modify: `packages/shared/src/types/group-battle.ts:45,56` (`skillRulesVersion?: 0 | 1` on `BattleInputV2`; `reason?: 'blink_blocked'` on the action payload)
- Modify: `packages/shared/src/battle-engine/group-simulator.ts:163` (blinkstrike branch)
- Modify: `packages/shared/src/battle-engine/solo-adapter.ts:18`, `apps/api/src/modules/party/shared-battle.service.ts:65`, `apps/api/src/modules/tournament/tournament.service.ts:162` (add `skillRulesVersion: 1`)
- Test: `packages/shared/test/blinkstrike-landing.test.js` (create)

**Interfaces:**
- Produces: `blinkLandingOrder(caster: GridPosition, target: GridPosition): GridPosition[]` — the target's 8 neighbours in landing order, out-of-grid cells removed.

Ring (clockwise, row −1 = up): `R = [(-1,0),(-1,1),(0,1),(1,1),(1,0),(1,-1),(0,-1),(-1,-1)]`. `front = (sign(caster.row−target.row), sign(caster.column−target.column))`, `k = R.indexOf(front)`. Order of ring offsets: `k+4` behind, `k+6` left, `k+2` right, `k` front, then `k+5` back-left, `k+3` back-right, `k+7` front-left, `k+1` front-right (mod 8).

- [ ] **Step 1: Failing test**

```js
const P = (row, column) => ({ row, column });
// caster west of target (same row): front = west, behind = east
assert.deepEqual(blinkLandingOrder(P(5,2), P(5,5)), [P(5,6), P(6,5), P(4,5), P(5,4), P(6,6), P(4,6), P(6,4), P(4,4)]);
// target on the east edge: off-grid cells dropped
assert.deepEqual(blinkLandingOrder(P(5,2), P(5,9)).map(p => p.column).includes(10), false);
// simulator, flag on: behind free → lands behind; behind+left+right+front blocked → first free diagonal
// all 8 blocked → use_skill {hit:false, damage:0, reason:'blink_blocked'}, no 'move', SP spent and cooldown set
// caster adjacent in front with every other cell blocked → lands on its own cell, hit:true, no 'move' event
// flag absent → identical events to the pre-change build on a fixed seed (store expected JSON from current dist before editing)
```

- [ ] **Step 2:** Before touching the simulator, generate the legacy fixture from current `packages/shared/dist` (dagger vs dummy, fixed seed, no flag) into the test file's fixture. Then build shared and run → FAIL (`blinkLandingOrder` missing).
- [ ] **Step 3: Implement** `blinkLandingOrder` in `grid.ts`. In the simulator, when `input.skillRulesVersion === 1` and `type==='blinkstrike'`: `occupied = new Set(blocked(self).map(gridKey))`; `landing = blinkLandingOrder(self.position, target.position).find(p => !occupied.has(gridKey(p)))`. If found and different from `self.position` → move + `move` event `reason:'blinkstrike'` (unchanged shape). If none → `record(self,[target],'use_skill',{type:'action',skillId,...rankEvent,cooldown…,damage:0,damageType:'physical',hit:false,crit:false,spSpent:spCost,reason:'blink_blocked'})` and `return` before damage/status/reflect/dynamo. Flag absent → existing `findGridPathToRange` branch untouched. Add `skillRulesVersion: 1` to the three builders.
- [ ] **Step 4:** Build shared + api; run the new test, `packages/shared/test/*.test.js`, `apps/api/test/tournament-battle.test.js`, `tournament-area-skills.test.js`. Expected: all pass.
- [ ] **Step 5:** Client: a failed blink is already `use_skill` with `hit:false` → `arena-actions.ts:203` shows "Miss". Add an `arena-actions.spec.ts` case asserting it and that no dash is projected (`arena-positions.ts` only dashes on `move` with `reason:'blinkstrike'`). Run `CHROME_BIN=/snap/bin/chromium pnpm --filter @nanommo/frontend exec ng test --watch=false --include='**/arena-actions.spec.ts'`; if the browser can't start, `tsc -p apps/frontend/tsconfig.spec.json --noEmit` and note it in STATUS.
- [ ] **Step 6: Commit** `feat(engine): Blink Strike lands behind, sides, front, diagonals or misses`.

### Task 2: Cast interruption (#13)

**Files:**
- Modify: `packages/shared/src/types/group-battle.ts:53-60` (payload `{ type:'cast_interrupted'; skillId:string; cause:'stun'|'silence'|'displaced' }`)
- Modify: `packages/shared/src/battle-engine/group-simulator.ts` (`applyStatus` ~:60, push branch ~:186)
- Modify (client): `features/play/arena/arena-actions.ts:85,~200`, `arena/vfx/vfx-projection.ts:127`, `shared/character-animation/animation-state.ts:161`, `shared/monster-viewer/monster-animation-state.ts:79,92`, `arena-scene.component.ts:441`, `features/play/battle-logs.component.ts`, `core/locale.service.ts`
- Docs: `ARCHITECTURE.md` (dated decision), `SPEC.md` + `openspec/specs/SPEC.md` combat section, `ENGINEERING_NOTES.md` (rules flags trap)
- Test: `packages/shared/test/cast-interruption.test.js` (create)

**Interfaces:**
- Produces: event `action: 'cast_interrupted'`, `actorId` = caster, `targetIds` = `[caster]`, payload above.

- [ ] **Step 1: Failing test** (flag on, staff caster with `fire_blast` `baseCastTicks` > 0 vs foes):

```js
// stun mid-cast (shield_bash proc or a test status applied via a foe skill) → 'cast_interrupted' {cause:'stun'}, no 'use_skill' for that cast,
//   caster SP unchanged at the interrupt tick, no 'skill:fire_blast' cooldown; after stun expires a new 'cast_start' appears
// silence mid-cast → cause:'silence'; no new cast_start for fire_blast while silenced
// violent_shot push moving the caster ≥1 cell → cause:'displaced'; a push that moves 0 cells → no interrupt
// stun on a unit with no pendingCast → no 'cast_interrupted'
// monster caster interrupted the same way
// flag absent → events equal the legacy fixture captured from the current dist
```

- [ ] **Step 2:** Capture legacy fixture from current dist, build, run → FAIL.
- [ ] **Step 3: Implement** `interruptCast(unit, cause)` inside `execute`: if `skillRules && unit.pendingCast && unit.hp > 0` → `const skillId = String(actionParams(unit.pendingCast.action).skillId); unit.pendingCast = null; record(unit,[unit],'cast_interrupted',{type:'cast_interrupted',skillId,cause});`. Call it at the end of `applyStatus` when `id` is `stun`, `silence` or `silenced` (after the status is pushed), and in the push branch right after the `reason:'push'` move is recorded. Monster recast chaining at `:319` is unaffected (it only runs on resolution).
- [ ] **Step 4:** Build; run new test + all `packages/shared/test/*.test.js` + tournament API tests. Expected: pass.
- [ ] **Step 5: Client.** Treat `cast_interrupted` exactly like `cast_fizzle` in the four projection sites (closes the open cast window, drops CastLoop). In `allFeedback` push `{ text: 'Interrupted!', style: 'miss', targetId: e.actorId }`; in `arena-scene.component.ts:441` localise `'Interrupted!'` like `'Miss'`. Battle log line: "{actor}'s {skill} was interrupted" (pt: "{skill} de {actor} foi interrompida"). VFX: reuse the fizzle visual in `vfx-projection.ts`. Add an `arena-actions.spec.ts` case: cast_start then cast_interrupted → cast window ends at the interrupt tick and an "Interrupted!" feedback exists. Run as in Task 1 Step 5; run `node scripts/validate-visual-effects.js`.
- [ ] **Step 6:** Docs: ARCHITECTURE decision "2026-12-15 — casts are interruptible (skillRulesVersion 1)"; SPEC combat rules (Blink landing order + interruption); ENGINEERING_NOTES: "new engine rules go behind a `*RulesVersion` input flag and must be added to solo-adapter, shared-battle.service and tournament.service builders".
- [ ] **Step 7: Commit** `feat(engine): stun, silence and push interrupt casts without spending them`.

### Task 3: Verify, status, merge (A + B)

- [ ] **Step 1:** Full gate: `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && for f in packages/shared/test/*.test.js apps/api/test/tournament-*.test.js apps/api/test/battle-tickrate-500ms.test.js; do node $f || echo FAIL $f; done` (skip `*.postgres.test.js`); `pnpm --filter @nanommo/frontend build --configuration production`. Expected: no FAIL lines (known-stale tests listed in CLAUDE.md excepted and named in STATUS).
- [ ] **Step 2:** STATUS.md entry for Package B (commands + results; "no migration; old inputs replay unchanged").
- [ ] **Step 3:** Commit; then in the main checkout (`/home/thiagopereira/Documents/Projetos/nanommo`, on `develop`, after checking `git status` is clean of my paths): `git merge --no-ff worktree-tournament-spectacle-design -m "Merge branch 'worktree-tournament-spectacle-design' into develop"`. **Do not push.**
