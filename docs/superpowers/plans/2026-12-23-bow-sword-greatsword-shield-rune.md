# Bow, Sword, Greatsword, Shield and Rune Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The last five trees reach 30 points, the queue gets its single migration, and the road from 30 to 50 keeps its length.

**Architecture:** Skills are data; the engine gains Root, a skill-immunity flag, a slow projectile, taunt, damage sharing and a one-shot damage amplifier, all as statuses or effect types. Whirlwind reuses Blizzard's channel.

**Tech Stack:** pnpm monorepo, TypeScript, NestJS + TypeORM, Angular 18 + three.js, `@nanommo/shared` engine, Node assertion scripts.

**Spec:** `docs/superpowers/specs/2026-12-23-rod-armas-e-sons-design.md`, sections "Entrega 6", "Imunidades de chefe" and "Fecho da fila". Runs after `2026-12-23-rod.md`.

## Global Constraints

- Edit only root JSON files, then `node scripts/sync-frontend-data.js`; commit root and mirror together.
- Seconds × 2 = ticks. Each new roll has its own `stream(self, domain)`.
- A fight frozen before this change gives the same events: new fields are optional, absent means today's result.
- SP costs, casts, cooldowns and multipliers come from the spec, exactly. No new rule for recovering SP: potions are the fuel.
- `elemental_infusion` is the **only** source of Fire, Water, Earth or Wind on a weapon. A weapon has one element at most; the last applied wins.
- Every new skill and status ships with its recipe in `vfx-recipes.ts`, SVG icon and text in both languages. Skill and status names stay in English; pt-BR sounds spoken, whole sentences per key.
- The migration is written and tested on a throwaway local database, never run against a live one. Never push or deploy.
- Tests are Node scripts, run after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build` ("BUILD"). Run the listed tests once before Task 1 and note which already fail.

## Review Focus

1. **A target healed to exactly 20% HP during the Execute cast:** 0 damage, SP spent, and the log says why. → Task 3
2. **The taunting tank dies, or stands out of reach of a rooted foe:** the foe goes back to its own Gambit at once and never freezes. → Task 5
3. **Guardian Link in a circle (A guards B, B guards A), or a guard at 1 HP:** damage is shared once, no loop, and the guard can die from it. → Task 5
4. **Overload followed by a heal, buff or basic attack:** it is not spent and expires in 10 s. → Task 6
5. **Running the migration twice, or on a character without mastery rows:** same result, no error. → Task 8

---

### Task 1: Root and monster ranks

**Files:** `status_effects.json`, `group-simulator.ts`, `targeting.ts`, `battle-engine/group-flee.ts`, `battle/raid.ts`, `battle.service.ts:1788`, `party/shared-battle.service.ts:261`, `monsters.json` types, `vfx-recipes.ts`; test: create `apps/api/test/root-and-ranks.test.js`

**Interfaces:**
- Produces: status `root`; `fleeChance(...)` is 0 for a rooted runner, player or monster; `MonsterDefinition.rank?: 'miniboss' | 'boss'`; `isImmune(target, effect: string): boolean` and `durationFactor(target, status): 1 | 0.5` in shared, from one table.

- [ ] **Step 1: Write the failing test:**
  - rooted: no step, no charge, no Blink Strike; basic attacks in reach, casts and items go on; a running cast is not interrupted; push and pull still move it
  - a rooted Bandit always fails to escape; a rooted player's flee attempt has 0% and says why
  - `miniboss`: immune to Time Rune, Necromastery, Steal, Pickpocket, push and pull. `boss`: also Stun, Root, Silence, Disarm and Provoke; Slow, Freeze and Blind last half, rounded up; Execute deals half
  - no monster in `monsters.json` has a rank yet; raid monsters stay common
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Implement.** An immune hit shows "Immune" / "Imune" over the target.
- [ ] **Step 4: Visual.** Roots climb around the feet and stay for the whole status.
- [ ] **Step 5:** Sync, BUILD; run it, the monster-flee test of the monsters plan, both validators → PASS
- [ ] **Step 6: Commit** `feat(battle): Root, and the immunities of future bosses`

### Task 2: Bow

**Files:** `skill_trees.json`, `group-simulator.ts`, `vfx-recipes.ts`; test: create `apps/api/test/bow-tree.test.js`

**Interfaces:**
- Produces: ids `concentration`, `arrow_rain`, `pinning_shot`, `hunters_mark`, `piercing_shot`; statuses `concentrated`, `hunters_mark`; projectile `{ cells, nextCellTick, ownerId, hitIds }` with events `projectile_start`, `projectile_end`.

- [ ] **Step 1: Write the failing test:**
  - Concentration: +3/4/5 DEX and AGI to the party for 600 ticks, derived stats recomputed, reveals invisible foes within 1 cell; SP 50/100/150
  - Arrow Rain: 0.8/0.9/1/1.1/1.2 × ATK in 3×3 around the target; 33 SP, cast 4, cooldown 30
  - Pinning Shot: 0.6/0.7/0.8/0.9 × ATK and Root 4/6/8/10 ticks; 20 SP, cast 2, cooldown 30; never interrupts
  - Hunter's Mark: the target takes +8/12/16% from everyone for 60 ticks, `pure` excluded; the stronger one counts
  - Piercing Shot: 1.4/1.6/1.8/2/2.2 × **MATK**, magical, +10% per cell flown before the hit; travels 1 cell per tick along the line fixed at release, until the edge; hits each foe once; a foe that leaves its cell in time is missed; 33 SP, cast 6, cooldown 24; Fearless Focus does not add to it
  - the projectile goes on after its archer dies and ends with the fight
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Implement.** The line follows `gridLine(from, through)`, a deterministic walk; ties go to the lower row.
- [ ] **Step 4:** Sync, BUILD; run it, `skill-tree-shape.test.js`, `area-skills.test.js`, both validators → PASS
- [ ] **Step 5: Commit** `feat(battle): Bow tree`

### Task 3: Sword

**Files:** the same; test: create `apps/api/test/sword-tree.test.js`

**Interfaces:**
- Produces: ids `riposte`, `rupture`, `sunder`, `execute`, `rally`; statuses `riposte`, `sunder`, `rally`.

- [ ] **Step 1: Write the failing test:**
  - Power Strike costs 40 SP and applies 1 Bleed on hit, with Swordsmanship's damage per tick
  - Riposte: 8/10/12/14 ticks; the next melee basic attack aimed at you deals 0 and its attacker takes **its own** ATK as physical damage against its own DEF; spent once; ranged hits and skills ignore it; Lifesteal and on-hit effects of the parried blow do not happen; 20 SP, cast 0, cooldown 40
  - Rupture: 0.35/0.4/0.45/0.5/0.6 × ATK per Bleed, then clears them; no Bleed: the line is skipped; 26 SP, cast 2, cooldown 30
  - Sunder: no damage; −8/12/16/20 DEF for 30 ticks, DEF never below 0; 20 SP, cast 2, cooldown 40
  - Execute: 4/6/8/10 × ATK if the target is **below** 20% when it lands, else 0; 40 SP either way, cast 6, cooldown 20
  - Rally: a kill by the owner gives the party +10/15/20% attack speed for 30 ticks, carried into the next fight; no stacking
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Implement.** Failed Execute shows "Too healthy!" / "Vida demais!".
- [ ] **Step 4:** Sync, BUILD; run it, `skill-tree-shape.test.js`, both validators → PASS
- [ ] **Step 5: Commit** `feat(battle): Sword tree`

### Task 4: Greatsword

**Files:** the same; test: create `apps/api/test/greatsword-tree.test.js`

**Interfaces:**
- Consumes: `channel` of the Blizzard task. Produces: ids `whirlwind`, `earthbreaker`, `blood_rage`, `last_stand`, `reaper`; status flag `skillImmune: true`.

- [ ] **Step 1: Write the failing test:**
  - Whirlwind: 12 ticks, blows at ticks 4, 8 and 12, 0.8/0.95/1.1/1.25/1.4 × ATK in 3×3 around the wielder; meanwhile **no skill has any effect on them**: no damage, status, push or pull, from foe or ally (Violent Shot lands and does nothing); basic attacks and running damage over time still hurt; no basic attack, step or potion; ends early by death (a channel is one action: no Gambit line runs meanwhile, decided by the user on 23/12/2026); 25 SP, cooldown 120
  - Earthbreaker: 0.5/0.6/0.7/0.8 × ATK and Stun 3/4/5/6 ticks on every foe in 3×3; interrupts casts; 30 SP, cast 2, cooldown 60
  - Blood Rage: 120 ticks; damage dealt × (1 + 0.2/0.3/0.4/0.5/0.6 × share of HP missing); damage taken × 1.15; 20 SP, cooldown 120
  - Last Stand: the first lethal blow of a fight leaves 1 HP and nothing kills for 6/10 ticks; healing works; resolved before Fairy
  - Reaper: 1.2/1.4/1.6/1.8 × ATK; a kill heals 15% of max HP; 25 SP, cast 3, cooldown 40
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Sync, BUILD; run it, `blizzard.test.js`, both validators → PASS
- [ ] **Step 5: Commit** `feat(battle): Greatsword tree`

### Task 5: Shield

**Files:** the same plus `targeting.ts`; test: create `apps/api/test/shield-tree.test.js`

**Interfaces:**
- Produces: ids `provoke`, `guardian_link`, `bulwark`, `shield_charge`, `shield_throw`; status `provoked` `{ byActorId }`; status `guarded` `{ byActorId, share }`.

- [ ] **Step 1: Write the failing test:**
  - Provoke: foes in 3×3 choose only the caster for attacks and foe skills for 8/12/16 ticks; casts already running keep their target; the caster gets +5/10/15 DEF for the same time; ends if the caster dies or turns untargetable; 40/50/60 SP, cooldown 50
  - Guardian Link: for 120 ticks 10/20/30/40% of the damage an ally would take, after mitigation, goes to the guard as `pure`; never shared twice; 30 SP, cast 2, cooldown 120
  - Bulwark: clears and blocks Stun and Root, and blocks push and pull, for 8/12/16 ticks; 30/40/50 SP, cooldown 120; a stunned tank cannot cast it
  - Shield Charge: straight run up to 6 cells, stops beside the target, 0.4 × ATK + 0.4/0.55/0.7/0.85/1 × DEF; blocked path or Root: skipped, nothing spent; 26 SP, cast 0, cooldown 40
  - Shield Throw: 0.5 × ATK + 0.6/0.8/1/1.2/1.4 × DEF, physical, up to 7 cells, Stun of 1 tick that interrupts casts; 20 SP, cast 2, cooldown 30
  - DEF in both counts gear, refinement and buffs
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Sync, BUILD; run it, `cast-interruption.test.js`, both validators → PASS
- [ ] **Step 5: Commit** `feat(battle): Shield tree`

### Task 6: Rune

**Files:** the same plus `elements.ts`; `SPEC.md`; test: create `apps/api/test/rune-tree.test.js`

**Interfaces:**
- Produces: ids `null_rune`, `mana_burn`, `elemental_infusion`, `overload`, `time_rune`; statuses `null_rune`, `infused` `{ element }`, `overload` `{ bonus }`, `overheated`.

- [ ] **Step 1: Write the failing test:**
  - Null Rune on self or an ally: clears debuffs, then no magic damage, Silence or debuff for 8/12/16 ticks; physical damage and pushes still work; 130 SP, cast 0, cooldown 120
  - Mana Burn: removes up to 30/60/90/120 SP and deals that amount as magic damage; an empty target takes 0; 52 SP, cast 2, cooldown 40
  - Elemental Infusion: the rank chosen in the line gives fire/water/earth/wind to basic attacks for 120 ticks and replaces any other weapon element; needs that rank learned; physical skills stay neutral; 26 SP, cooldown 10
  - a catalogue check fails if any item, essence or skill other than this one gives those four elements to a weapon; shoes keep their body affinity
  - Overload: the next **damaging** skill within 20 ticks deals +30/45/60/75%; then `overheated` blocks skills for 8 ticks, items and attacks allowed; every blast of a channel gets the bonus; 40 SP, cast 0, cooldown 60
  - Time Rune on self, ally or foe: running skill cooldowns lose 4/8/12/16/20 ticks; never its own, once-per-fight ones or items; 40 SP, cooldown 120
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Implement.** The editor names the Infusion ranks "Fire", "Water", "Earth", "Wind" instead of numbers. Time Rune asks for the target: self, ally or foe.
- [ ] **Step 4:** Sync, BUILD; run it, `elemental-combat.test.js`, `gambit-skill-rank.test.js`, both validators → PASS
- [ ] **Step 5: Commit** `feat(battle): Rune tree`

### Task 7: Balance and the 30 to 50 curve

**Files:** `scripts/measure-progression.js`, `char_xp_curve.json`; update the tests that pin the curve

- [ ] **Step 1: Teach the script** the real mastery at each level, both branches per weapon, an SP potion line for physical classes, and gold spent on potions.
- [ ] **Step 2: Compare at 45**, Kwaiouá 7, with SP potions, against the spec: Bow Rain 25k, magic Bow 31k, Rupture 45k, Execute 46k, Whirlwind 42k, Reaper 45k, Sword with the Shield's attack branch 48k. Off by more than 25%: find why before touching numbers.
- [ ] **Step 3: Dagger, Staff and Rod** with their final trees. The best build of each weapon stays between 60% and 140% of the median; the Rod is judged in a party. Fix with damage or cooldown; an SP change goes to the user.
- [ ] **Step 4: SP potions** pay for themselves: gold per hour with them is positive for every physical weapon from level 30.
- [ ] **Step 5: Party and tournament.** Provoke keeps two foes off a Staff; Null Rune beats the Arcanist; no class wins more than 65% of duels against the average of the others at 45.
- [ ] **Step 6: Curve.** Only levels 30 to 49 of `char_xp_curve.json` may change. Goal: median hours to 50 between 90% and 105% of the hours measured **before the queue started** (`2026-12-23-fila-baseline.md`); no single level gets more than 15% longer; the curve keeps rising. When in doubt, choose the easier number: the user asked for caution.
- [ ] **Step 7:** Sync, BUILD; run the curve tests → PASS
- [ ] **Step 8: Commit** `feat(balance): levels 30 to 50 keep their length`

### Task 8: The migration

**Files:** create `apps/api/src/database/migrations/<next timestamp>-MasteryTwentyReset.ts`; test: create `apps/api/test/mastery-twenty-migration.test.js`

**Also in this migration (from plan 3, 2026-12-23):** an index on `battle_queue_entries ("characterId", "mapId", "startAt")`, with the matching `@Index` on the entity. It serves the "last fight of this map" lookup of commit `1b8984d6`; without it a character with 100,000 fights costs 270-460 ms.

**Interfaces:**
- Consumes: `rebaseMasteryXp` of the mastery plan, with its result written as literal numbers in the SQL.

- [ ] **Step 1: Write the failing test** on a throwaway local database: every weapon's `skillRanks` is `{}` and `spentSkillPoints` 0; XP is converted so level and percentage stay; a level 10 lands on 8.037; levels, gold and items are untouched; unstarted fights are deleted and rebuilt at startup, started ones and history stay; a second run changes nothing; characters are told once: "The skill trees grew. Your points came back: spend them again." / "As árvores de skills cresceram. Seus pontos voltaram: distribua de novo."
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Implement**, following `1800900000000-ResetRodMasteryRanks.ts`. The second run is safe because a marker row, not the XP itself, tells whether it ran. `down()` throws.
- [ ] **Step 4:** BUILD; run it → PASS. **Do not run it anywhere else.**
- [ ] **Step 5: Commit** `feat(db): mastery reset for the new trees (not executed)`

### Task 9: Document, look

- [ ] **Step 1: Run every test and validator named here again**, plus the frontend production build. No new failure against the setup list.
- [ ] **Step 2: Play it** with `pnpm dev:local`: one two-condition Gambit per weapon that uses its trick from the spec.
- [ ] **Step 3: Guide.** The in-game guide explains SP potions for physical classes and one trick per weapon.
- [ ] **Step 4: Docs.** `STATUS.md`, `SPEC.md` (five trees, Root, the single-element rule, boss immunities), `ARCHITECTURE.md` (projectiles, skill immunity, damage sharing), the deploy order of the migration.
- [ ] **Step 5: Commit** `docs: the last five trees`
