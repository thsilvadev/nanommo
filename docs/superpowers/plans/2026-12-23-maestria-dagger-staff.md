# Maestria 20, Dagger, Staff e duas condições Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mastery goes to 20 on a curve players can live, Dagger and Staff get full 30-point trees, and a Gambit line can hold two conditions.

**Architecture:** Skills stay data in `skill_trees.json`. The V2 simulator gains four pieces that later deliveries reuse: untargetable state, frozen state, cells on the ground and a channel. New behaviour is reached only through new effect types and statuses, so frozen inputs replay the same.

**Tech Stack:** pnpm monorepo, TypeScript, NestJS + TypeORM, Angular 18, `@nanommo/shared` engine, Node assertion scripts.

**Spec:** `docs/superpowers/specs/2026-12-23-maestria-dagger-staff-design.md`. Runs after `2026-12-23-monstros-rota-equipamento.md`.

## Global Constraints

- Edit only root JSON files, then `node scripts/sync-frontend-data.js`; commit root and mirror together.
- Seconds × 2 = ticks. Randomness only through `stream(self, domain)`, each new roll with its own domain.
- `skillRulesVersion` stays 1. Only the V2 simulator learns the new effects.
- No migration in this plan: the queue has a single one, written in the last delivery. **This plan must not reach production before it.**
- Fire Blast does not change. Mage robes do not change.
- Every new skill, status and item ships with its recipe in `vfx-recipes.ts`, SVG icon and text in both languages. Skill and status names stay in English; pt-BR sounds spoken, whole sentences per key.
- Never push, deploy or run migrations. Tests are Node scripts, run after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build` ("BUILD"). Run the listed tests once before Task 1 and note which already fail.

## Review Focus

1. **The caster dies, is stunned or wins in the middle of a Blizzard:** it stops at once, SP stays spent, no blast lands afterwards. → Task 7
2. **Everyone on one side is untouchable (invisible or frozen):** monsters wait and the fight continues; it is not called a stalemate or a defeat. → Tasks 4, 6
3. **Two conditions that name different foes in a party:** both must hold for the same foe, and nobody else is chosen. → Task 2
4. **Steal with a full bag, or the thief dies afterwards:** the item follows the normal drop rules; on death nothing is kept. → Task 5
5. **Blink or a push with the caster in a corner, or with no free cell:** no crash, no unit on top of another. → Tasks 6, 7

---

### Task 1: Mastery to 20

**Files:**
- Modify: `packages/shared/src/battle-engine/mastery-rewards.ts`; `battle.service.ts:2044`; `party/shared-battle.service.ts:142`; `mastery-window.component.ts:21`; the old curve in `weapon_xp_curve.json` if it is still read
- Test: create `apps/api/test/mastery-twenty.test.js`; update `mastery-progress.component.spec.ts` and the tests that pin 10

**Interfaces:**
- Produces: `MASTERY_LEVEL_CAP = 20`; `addMasteryXp(xp: number, amount: number): number`; `rebaseMasteryXp(oldXp: number): number` (used by the queue's migration).

- [x] **Step 1: Write the failing test:**

```js
assert.deepEqual(MASTERY_LEVEL_XP_THRESHOLDS, [0, 50, 200, 500, 1025, 1887, 2787, 3837, 5037, 6437, 8037,
  9887, 11937, 14237, 16787, 19587, 22637, 25987, 29637, 33637, 37987]);
assert.equal(addMasteryXp(37980, 50), 37987);           // stops at the cap
assert.equal(addMasteryXp(37987, 50), 37987);
assert.equal(masteryLevelForXp(rebaseMasteryXp(21152)), 10);
assert.equal(rebaseMasteryXp(40164), 8037);             // XP piled up above the old cap is dropped
```

  Also: for every old XP from 0 to 21.152, `rebaseMasteryXp` keeps the old level, and progress inside a level keeps its percentage within one point.
- [x] **Step 2: Run it** → FAIL
- [x] **Step 3: Implement.** Thresholds become an explicit list. `masteryProgressForXp` compares with `MASTERY_LEVEL_CAP`, not with 10. The old thresholds stay as a private constant for `rebaseMasteryXp`. Both reward writers use `addMasteryXp`.
- [x] **Step 4: UI.** At the cap show "Max level" / "Nível máximo" and a full bar, never "n/0".
- [x] **Step 5:** BUILD; run it, `mastery-allocation-service.test.js`, the component spec → PASS
- [x] **Step 6: Commit** `feat(mastery): level 20 on a new curve; no XP past the cap`

### Task 2: Two conditions per line

**Files:**
- Modify: `gambit.service.ts:194-230,371`; `targeting.ts:40-82`; `gambit_catalog.json`; `gambit-editor.component.{html,ts}`; `gambit-card-model.ts:32`; `tournament-gambit.service.ts`
- Test: create `apps/api/test/gambit-two-conditions.test.js`, `gambit-editor.two-conditions.spec.ts`

**Interfaces:**
- Produces: 1 or 2 `conditions` per line, joined by AND; condition ids `foe_casting`, `self_cannot_attack`, `self_surrounded` (`params.value`, foes in adjacent cells, minimum 2).
- Consumes: the `cannot_attack` check from the monsters plan, now shared.

- [x] **Step 1: Write the failing test:**
  - 0 or 3 conditions are refused, 1 and 2 accepted; solo, party and tournament pages
  - `foe_has_status freeze` AND `foe_hp < 30%`: with one frozen healthy foe and one weak unfrozen foe, nobody is chosen; a foe with both is
  - self + foe, and ally + foe, combine
  - a `lowest`/`nearest` selector plus a filter picks among those who pass the filter; two selectors in one line are refused
  - the KO rule still allows only Fairy in a Bottle and refuses a second condition
  - `foe_casting` follows `pendingCast` and a channel; `self_cannot_attack` is false when only out of range; `self_surrounded` counts living foes
  - a line with one condition gives the same events as before for 50 seeds
- [x] **Step 2: Run it** → FAIL
- [x] **Step 3: Implement.** `foe_has_status` accepts optional `stacks` (default 1) so "3 Freeze" can be asked. Error text: "A line takes at most 2 conditions." / "Cada linha aceita até 2 condições."
- [x] **Step 4: Editor.** Button "+ And" / "+ E" under the first condition, with a remove button; both fit at 360 px wide. The Gambit card shows both joined by "and" / "e".
- [x] **Step 5:** Sync, BUILD; run it, every `gambit-*.test.js`, the editor specs → PASS
- [x] **Step 6: Commit** `feat(gambit): two conditions per line`

### Task 3: Trees with branches

**Files:**
- Modify: `skill_trees.json`, `mastery-window.component.ts`, `character.service.ts:405-420`
- Test: create `apps/api/test/skill-tree-shape.test.js`, `mastery-tree.component.spec.ts`

**Interfaces:**
- Produces: `treeLayout(skills): { nodes: Array<{ id: string; x: number; row: number }>; edges: Array<{ from: string; to: string; rank: number }> }` in shared, derived from the prerequisites and used by all eight trees: the root at `x = 0`, one row per depth, siblings and their subtrees mirrored around their parent; ids `shadow_step`, `venom_blade`, `steal`, `throatchaser`, `sand_in_the_eyes`, `ice_bolt`, `blink`, `fire_wall`, `frost_heart`, `blizzard`.

- [x] **Step 1: Write the failing test:** each tree sums 30 points; prerequisites and max ranks equal the two diagrams of the spec; thief (18), assassin (18), full ice (20) and full fire (16) allocate one point at a time without an error; with 20 points nobody can hold all ten of a tree's branches; `treeLayout` puts the root at 0, never overlaps two nodes, and its x values sum to 0 on every row whose branches have equal width; today's two-node trees are one centred column.
- [x] **Step 2: Run it** → FAIL
- [x] **Step 3: Implement** the entries without their effects (Tasks 4–7 fill them) and the tree.
- [x] **Step 4: Icon-only tree (user's request).** The spec file asserts first:
  - a node shows **only its icon**: no name, no rank, no box around a row. Name, rank, needed rank and description live in the existing tooltip (hover or keyboard focus), and `aria-label` keeps "name, Rank n / max"
  - the first skill is centred at the top; the rest hang below it, symmetric, joined by lines drawn in one SVG behind the icons; a line lights up when its requirement is met
  - state is read from the icon: locked is greyed, learned is in colour, maxed has a gold rim, a drafted point pulses
  - click adds a point as today; on touch the first tap opens the tooltip and the second adds the point
  - the header keeps level, XP and points to spend; Undo and Apply stay under the tree; the list of weapons does not change
  - icons are 48 px, 40 px below 600 px; the widest tree fits 360 px without sideways scrolling
- [x] **Step 5:** Sync, BUILD; run it, `mastery-allocation-service.test.js`, the component specs; look at all eight trees on desktop and phone → PASS
- [x] **Step 6: Commit** `feat(mastery): icon-only branching trees for Dagger and Staff`

### Task 4: Shadow Step and Reveal

**Files:** `group-simulator.ts`, `targeting.ts`, `skill_trees.json`, `status_effects.json`, `monsters.json`, `vfx-recipes.ts`; test: create `apps/api/test/shadow-step.test.js`

**Interfaces:**
- Produces: status flags `untargetable: true` and `blocksActions: ['attack', 'use_skill']` in `status_effects.json`; status `invisible`, status `ambush` (next basic attack is a critical hit); effect `{ type: 'reveal', radius: number }`.

- [x] **Step 1: Write the failing test:**
  - lasts 6/12/18/24/30 ticks; SP 20/25/30/35/40; the 120-tick cooldown starts when it ends
  - no attack or skill while invisible; potions work and do not end it; the character walks away from the foes until an edge
  - foes cannot choose it: alone, the monster stands still; in a party, it turns to someone else; a cast already aimed at it fizzles
  - damage over time ticks without revealing; area damage hits and reveals
  - on leaving, the first basic attack within 10 ticks is critical, only one
  - against Rootbound Brute the invisible player triggers Rage; Aramaian Warden uses Reveal instead, which ends invisibility within 1 cell of it and does nothing farther away
- [x] **Step 2: Run it** → FAIL
- [x] **Step 3: Implement.** Reveal: Warden line `cannot_attack → monster_skill_reveal`, SP 20, cast 2 ticks, cooldown 20 ticks.
- [x] **Step 4: Visual.** The body turns translucent for its owner and allies; the enemy side in PvP sees it vanish.
- [x] **Step 5:** Sync, BUILD; run it and both validators → PASS
- [x] **Step 6: Commit** `feat(battle): Shadow Step and Reveal`

### Task 5: The other Dagger skills

**Files:** `group-simulator.ts`, `actors.ts` (steal table), `battle.service.ts` and `party/shared-battle.service.ts` (rewards), `skill_trees.json`, `items.json`, `alchemy_recipes.json`, `status_effects.json`, `vfx-recipes.ts`; test: create `apps/api/test/dagger-skills.test.js`

**Interfaces:**
- Produces: item `deadly_poison` (offensive tonic, target Foe); status `venom_blade`, status `blind` (−40 accuracy); `stealTable: Array<{ itemId: string; weight: number }>` frozen on the monster actor; event `steal` with `itemId`.

- [x] **Step 1: Write the failing test:**
  - Blink Strike: cooldown 60/50/40/30/20 ticks, SP 10/20/30/40/50
  - Deadly Poison: 4 Herbs + 2 Viper Fangs give 10; used on a foe it deals 10 every 10 ticks for 60 ticks; shares the tonic cooldown
  - Venom Blade consumes one, lasts 120 ticks, 20% per hit to deal 10/18/26/34/42 every 10 ticks for 60; without the item the line is skipped; a stronger poison replaces a weaker one, never the reverse
  - Steal: 2/3/4/5% plus 1% per 20 Move Speed of advantage, never above 10%; cooldown 180/160/140/120 (measured, 2026-12-23: 120/100/80/60 added 13 to 17% gold/h at rank 4, the limit is 10%); one success per monster; table has no equipment, no essence, no quest item; weights are the drop chances; the normal drop roll is unchanged
  - a stolen item is granted on victory, also when the monster escaped, and never on defeat; full bag follows the drop rule
  - Throatchaser: 40/55/70% `silence` for 10 ticks. Sand in the Eyes: 40/55/70% `blind` for 12 ticks. 40 SP, cooldown 40 ticks each
- [x] **Step 2: Run it** → FAIL
- [x] **Step 3: Implement.**
- [x] **Step 4: Feed.** "You stole {item}." / "Você roubou {item}."
- [x] **Step 5:** Sync, BUILD; run it, `party-alchemy-catalog.test.js`, `alchemy-tonics-battle.test.js`, `battle-drop-capacity-isolation.test.js`, both validators → PASS
- [x] **Step 6: Commit** `feat(battle): Dagger tree`

### Task 6: Ice Bolt, Blink, Fire Wall, Frost Heart

**Files:** `group-simulator.ts`, `types/group-battle.ts`, `skill_trees.json`, `status_effects.json`, `vfx-recipes.ts`; test: create `apps/api/test/staff-skills.test.js`

**Interfaces:**
- Produces: effects `blink_away`, `ground_wall`; ground cells `{ id, cells, expiresAtTick, ownerId, team }` with events `ground_start`, `ground_end`; move reasons `blink`, `knockback`; status `frost_heart` with `immuneToDamage`, `untouchableByPush` and `blocksActions: 'all'`.

- [x] **Step 1: Write the failing test:**
  - Ice Bolt: Water, `0.6 × MATK + 15 × rank`, 1 `freeze` per hit for 30 ticks (15 s; user, 2026-12-23), cast 8, cooldown 2, 10 SP per rank
  - Blink: cast 0, cooldown 60/40, 30 SP; lands on the free cell whose nearest living foe is farthest, ties by row then column; surrounded in a corner it still lands on a free cell or does nothing
  - Fire Wall: 3 cells on the adjacent side facing the target, 16/18/20/22 ticks, cast 6, cooldown 80, SP 40/50/60/70; a foe entering, or already standing there, takes `0.2 × MATK + 10 × rank` and goes back up to 2 cells, stopping at units and edges; its cast is interrupted; it does not walk around the wall; allies pass; ranged foes are not affected at range
  - Frost Heart: 8/12/16/20/24 ticks, cast 0, cooldown 120, SP 20/25/30/35/40; zero damage from hits, area and damage over time; no attack, skill, potion or step; push and pull do nothing; other cooldowns and status timers keep running; attacks aimed at it are spent
  - Fire Ball: +10% for each Freeze on the target when it lands (1, 2 or 3), and all of them are gone (user, 2026-12-23)
- [x] **Step 2: Run it** → FAIL
- [x] **Step 3: Implement.**
- [x] **Step 4: Visual.** Wall as three flames that stay on their cells; Frost Heart as a block of ice around the body, readable at arena distance.
- [x] **Step 5:** Sync, BUILD; run it, `cast-interruption.test.js`, `area-skills.test.js`, both validators → PASS
- [x] **Step 6: Commit** `feat(battle): Ice Bolt, Blink, Fire Wall and Frost Heart`

### Task 7: Blizzard, the first channel

**Files:** the same engine files; `combat-timers.ts`, the cast bar in the arena, `vfx-recipes.ts`; test: create `apps/api/test/blizzard.test.js`

**Interfaces:**
- Produces: `channel: { skillId, center, startedAtTick, endsAtTick } | null` on `BattleActorState`; events `channel_start`, `channel_end` (cause `done` | `stun` | `silence` | `displaced` | `death`); status `blizzard`.

- [x] **Step 1: Write the failing test:**
  - 20 ticks, a blast every 2 ticks, 10 in total, first at tick 2; `0.6 × MATK + 72 × rank`, Water, 3×3 fixed on the cell where the target stood
  - SP 500/550/600/650 and the 120-tick cooldown are charged at the start and never returned
  - inside: −25% attack speed, cast time reduction and movement; gone 1 tick after leaving
  - the caster does nothing else meanwhile; stun, silence, push, pull and death end it. No Gambit line is read while it runs, items included (user, 2026-12-23: an action that started is waited for): a line above that becomes legal acts only after the last blast
  - it continues if the first target dies while another foe lives
  - value, rank 4 at MATK 360 against Fire Ball rank 5, damage per SP: 1 target 4 s = 0.40; 2 targets 5 s = 1.00; 2 targets 4 s < 1
  - mastery XP counts one action, not ten
- [x] **Step 2: Run it** → FAIL
- [x] **Step 3: Implement.** Blasts are `splash` events after one `use_skill`, as `ENGINEERING_NOTES.md:328` asks.
- [x] **Step 4: Client.** The cast bar empties during the channel. Opening the arena mid-storm shows the storm.
- [x] **Step 5:** Sync, BUILD; run it, `cast-interruption.test.js`, `area-skills.test.js`, `gambit-line-id-events.test.js`, both validators → PASS
- [x] **Step 6: Commit** `feat(battle): Blizzard and channeled skills`

### Task 8: Flaming Treant is Fire

**Files:** `monsters.json`; update `elemental-catalog.test.js:7`; `elemental-combat.test.js` keeps its own explicit elements

- [x] **Step 1:** Change the expected element to `fire` and add: Fire deals 0.5×, Water 1.5×. Run → FAIL
- [x] **Step 2:** `element: "fire"`; its description already says its bark resists fire. Sync, BUILD; run both tests and `validate-monster-catalog.js` → PASS
- [x] **Step 3: Commit** `feat(world): Flaming Treant is a Fire monster`

### Task 9: Measure, document, look

- [ ] **Step 1: Staff.** Hunt solo with the final code and compare with the prototype: ice in Caetê 3 at 37 about 23k XP/h and 5 deaths/h, fire about 14k and 12; two Brutes at 45 in 15–20 s with Blizzard. Off by more than 25%: find why before touching numbers.
- [ ] **Step 2: Dagger.** Assassin and thief at 24, 37 and 45 against today's Dagger: XP/h between 85% and 125%. Shadow Step rank 5 plus potions must not win a fight at 10 levels above that rank 0 loses in every seed. Steal adds at most 10% gold/h. Adjust SP or cooldown only, and tell the user what changed.
- [ ] **Step 3: Pace.** `node scripts/measure-progression.js` extended to mastery 20: mastery 10 between character levels 20 and 34 for every weapon; median time to level 50 within 5% of before this plan.
- [ ] **Step 4: Run every test and validator named here again**, plus the frontend production build. No new failure against the setup list.
- [ ] **Step 5: Play it** with `pnpm dev:local`: both trees, a two-condition line, each new skill once, a Blizzard held to its last blast with a potion line above waiting for it.
- [ ] **Step 6: Docs.** `STATUS.md`, `SPEC.md` (mastery curve and cap, trees, conditions), `ARCHITECTURE.md` (ground cells, channel, status flags), `VISUAL_EFFECTS.md` (persistent ground pieces).
- [ ] **Step 7: Commit** `docs: mastery 20, Dagger and Staff`
