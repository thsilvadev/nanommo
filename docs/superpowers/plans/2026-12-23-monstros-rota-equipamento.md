# Monstros com comportamento, rota e equipamento Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each monster from level 7 to 41 asks for a new answer in the Gambit, and gear, potions and map rosters make the player alternate north and south.

**Architecture:** Monster reactions become data on the passive skill, read by the V2 simulator; absent field = today's result. Monsters can leave a fight, which is neither a defeat nor a kill. Level and STR requirements are read from the item in one shared function.

**Tech Stack:** pnpm monorepo, TypeScript, NestJS + TypeORM, Angular 18, `@nanommo/shared` engine, Node assertion scripts.

**Spec:** `docs/superpowers/specs/2026-12-23-monstros-rota-equipamento-design.md`. Runs after `2026-12-23-fundacao-progressao.md`.

## Global Constraints

- No new monsters, no gathering pool changes, no migration. Never push, deploy or run migrations.
- Edit only root JSON files, then `node scripts/sync-frontend-data.js`; commit root and mirror together.
- Seconds × 2 = ticks. Randomness only through the simulator's `stream(self, domain)`; a new roll uses a new domain so old rolls do not shift.
- Battles already generated replay the same: new rules act only when the frozen input carries the new data.
- Every new skill or status ships with its recipe in `vfx-recipes.ts`, icon and text in both languages. Names stay in English; pt-BR sounds spoken, whole sentences per key.
- Monster species are never checked by id in new code.
- Gear already worn stays worn. The tournament ignores potion levels.
- Tests are Node scripts, run after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build` ("BUILD"). Run the listed tests once before Task 1 and note which already fail.

## Review Focus

1. **Bandit escapes from a raid or a party fight while another monster is alive:** the fight goes on, only the dead monster pays. → Task 6
2. **Respec with a full bag, or two clicks at once:** nothing changes and no Soul Tokens are charged. → Task 1
3. **A low-level character already owns medium potions and has them in the Gambit:** the line is skipped, the next one runs, nothing is consumed. → Task 2
4. **Silk Snare with every cell around the spider taken:** no pull, no cooldown spent, no crash. → Task 4
5. **Slow from the Treant still running when a new fight, trip or flee starts:** it counts in all three, solo and party. → Task 5

---

### Task 1: Gear levels, STR and respec

**Files:**
- Create: `packages/shared/src/equipment/requirements.ts` (export from the package index)
- Modify: `items.json`; `equipment.service.ts:341`; `party/shared-battle.service.ts:385`; `tournament.service.ts:374`; `town.service.ts:375`; `core/craft-item-tooltip.ts`; `tournament-setup.component.ts:147`
- Test: create `apps/api/test/equipment-requirements.test.js`; update `paje-piata-spitz-crafting-refinement.test.js`

**Interfaces:**
- Produces: `unmetEquipmentRequirement(item: { levelReq?: number; strReq?: number }, who: { level: number; str: number }): 'level' | 'str' | null`; item field `strReq`.

- [ ] **Step 1: Write the failing test:**
  - `levelReq` by tier is 1 / 18 / 35 / 50 for every equipment
  - `strReq` is 9 / 30 / 60 / 90 on `body_phys` and `shield`, 7 / 14 / 26 / 38 on `head_phys` and `cape_phys`, and absent everywhere else
  - the helper returns `'level'` first, then `'str'`, then `null`; exact values pass
  - only base STR counts: 29 base STR plus gear STR is refused a T2 armor
  - respec with 3 heavy pieces worn and 3 free slots moves them, keeping refinement (`instanceData`), and leaves the weapon on
  - respec with 2 free slots throws `BadRequestException`; attributes, gear and Soul Tokens are unchanged
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Implement.** The three server places use the helper. Tournament checks a new gear selection against the preset attributes. In `respecAtOracle`, inside its transaction and before `debitSoulTokens`, collect worn pieces with `strReq` above 5, count free slots with the account capacity, then move them with `inventoryService.addItem(..., manager)`. Clear pending equipment changes that bring in a heavy piece.
- [ ] **Step 4: Copy.** Tooltip row "Required STR" / "STR necessário", red when unmet, like the level row. Equip error: "You need {n} STR to wear this." / "Você precisa de {n} de STR para usar isto." Respec: "Free {n} more bag slots first. Heavy gear goes to your bag when attributes reset." / "Libere mais {n} espaços na mochila. O equipamento pesado vai para lá quando os atributos são resetados." The confirmation dialog lists the pieces that will come off.
- [ ] **Step 5:** Sync, BUILD; run both tests, `equipment-pending-full-inventory.test.js`, `town-vendor.service.test.js`, `tournament-default-gambits.test.js` → PASS
- [ ] **Step 6: Commit** `feat(equipment): tiers at 18/35/50 and STR for heavy gear`

### Task 2: Potions have a level

**Files:**
- Modify: `items.json` (`pot_hp_*`, `pot_sp_*`); `battle.service.ts:447` (`buildInventoryMap`); `party/shared-battle.service.ts` (`inventoryMap` call); `inventory.service.ts:855`; vendor and tooltip UI
- Test: create `apps/api/test/potion-level.test.js`

**Interfaces:**
- Produces: `levelReq` on consumables: small 1, medium 13, large 30; `usableInventory(map: Record<string, number>, items, level: number): Record<string, number>` in shared.

- [ ] **Step 1: Write the failing test:** a level 12 character with a medium line above a small line drinks only small and keeps every medium; at 13 it drinks medium; party members are filtered each by their own level; manual use at 12 is a `BadRequestException`; the tournament still uses its courtesy potions at any level.
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Implement.** Filter only the map given to the engine; the bag is untouched. Buying and trading stay allowed.
- [ ] **Step 4: Copy.** Vendor and tooltip show the level. Error: "You can drink this from level {n}." / "Você pode beber isto a partir do nível {n}."
- [ ] **Step 5:** Sync, BUILD; run it, `party-alchemy-manual-consumables.test.js`, `tournament-default-gambits.test.js` → PASS
- [ ] **Step 6: Commit** `feat(items): medium potions at 13, large at 30`

### Task 3: Recipes and quest that no longer fit

**Files:** `blacksmith_recipes.json`, `quests.json`; test: create `apps/api/test/craftable-tiers.test.js`

- [ ] **Step 1: Write the failing test:** every `part_*` asked by a T2 or T3 recipe belongs to a monster present in `maps.json`; the reward of `forest_ancient_teardrop` is a T3 shoe.
- [ ] **Step 2: Run it** → FAIL on `cape_*_t2`, `body_*_t3` and the quest
- [ ] **Step 3: Data.** T2 capes: `part_needlebackstalker_rare` × 1. T3 bodies: `part_kwaioua_ranger_rare` × 3. Quest: `equip_shoes_fire_t3`. T4 stays `availability: "future"`; its Cinder Golem parts wait for the expansion.
- [ ] **Step 4:** Sync, BUILD; run it → PASS
- [ ] **Step 5: Commit** `fix(craft): T2 capes and T3 armor use parts that drop`

### Task 4: Reactions as data: Mudcrawler, Giant Spider, Venom Viper

> Note 2026-12-23: by the same decision that made the Sand Scorpion's poison deadly (55 per hit), Greater Poison's damage per tick is not fixed at 30. Set it by measuring, so that the untreated poison is about the whole HP of a low-VIT character of the Viper's level and the shop Antidote clearly pays there. Its poison goes through the shared poison payload helper (`poisonPayload` in `group-simulator.ts`), so the hit on the expiry tick lands (6 hits).

**Files:**
- Modify: `group-simulator.ts` (`resolveAttack`, `resolveSkill`), `types/group-battle.ts`, `skill_trees.json` (`monsterSkills`), `monsters.json`, `status_effects.json`, `vfx-recipes.ts`, `game-audio.service.ts`
- Test: create `apps/api/test/monster-reactions.test.js`; update `persistent-status-effects.test.js`

**Interfaces:**
- Produces, on a passive monster skill:
```ts
interface MonsterReaction { trigger: 'basic_hit' | 'damaged'; chance: number; cooldownTicks?: number;
  minDistance?: number; maxDistance?: number; // grid distance to the other unit; adjacent = 1
  damageType?: 'physical'; applyStatus?: string; damagePerTick?: number; durationTicks?: number; damageIntervalTicks?: number;
  pull?: true }
```
- Consumes: `antidote_ward` and `damagePerTick` from the foundation plan.

- [ ] **Step 1: Write the failing test:**
  - Sticky Mud: 50% on `basic_hit`, status `sticky_mud`, −10 Attack Speed per stack, 20 ticks, never above 5 stacks
  - Silk Snare: 20% on `damaged` with `minDistance: 2`, cooldown 20 ticks. The attacker lands on the nearest free cell beside the spider, its cast is interrupted with cause `displaced`, and a `move` event has reason `pull`. No free cell: nothing happens and the cooldown is not spent. A melee attacker is never pulled
  - Greater Poison: 15% on `damaged`, `maxDistance: 1`, physical; `poison` with 30 damage every 10 ticks for 60 ticks; never applied through `antidote_ward`
  - poison ticks, reflected damage and area splash never trigger a reaction
  - an input frozen before this change (Silk Prey, Poison Sting) gives the same events
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Implement** one `react(trigger, owner, other, context)` called after a basic hit and after direct damage, only while both are alive.
- [ ] **Step 4: Data.** Skill ids `monster_skill_sticky_mud`, `monster_skill_silk_snare`, `monster_skill_greater_poison`. The Spider drops Silk Prey, the Viper drops the Poison Sting line; both old definitions stay for replays.
- [ ] **Step 5: Visual.** Recipes for the three skills and `sticky_mud`; the pull draws a silk line from spider to target. Look at each in `vfx-bench.mjs --serve`.
- [ ] **Step 6:** Sync, BUILD; run both tests, `status-timeline-projection.test.js`, `validate-monster-catalog.js`, `validate-visual-effects.js` → PASS
- [ ] **Step 7: Commit** `feat(battle): Sticky Mud, Silk Snare and Greater Poison`

### Task 5: Flaming Pound holds you

**Files:**
- Modify: `group-simulator.ts:256-259`, `skill_trees.json`, `status_effects.json`, `party/shared-battle.service.ts:62,261`, `vfx-recipes.ts`
- Test: create `apps/api/test/flaming-pound-slow.test.js`

**Interfaces:**
- Produces: status `heavy_slow` `{ stackable: false, reapplication: 'refresh', statusDurationTicks: 50, moveSpeedPenalty: 70, polarity: 'debuff' }`; optional `alsoApplyStatus: string` on the Flaming Pound effect.

- [ ] **Step 1: Write the failing test:** at 30% chance, Burn and `heavy_slow` always start on the same tick and last 50; the roll is still one; an input without `alsoApplyStatus` applies only Burn at its own chance; solo flee with move speed 116 against 81 goes from about 91% to about 9%; **party flee gives the same drop**; the status survives the fight and lowers the next dodge and world speed until it expires; `slow` and `heavy_slow` together take 70, not 120.
- [ ] **Step 2: Run it** → FAIL (party flee ignores statuses today)
- [ ] **Step 3: Implement.** In the party, both flee places subtract the move penalties of the member's current statuses, as `battle.service.ts` does solo; extract that function instead of copying it. The strongest of `slow` and `heavy_slow` wins there, in `approach` and in `calculateWorldMoveSpeed`; other statuses keep adding.
- [ ] **Step 4: Copy.** "Basic attacks that hit have a 30% chance to inflict Burn and Heavy Slow for 25 seconds. Heavy Slow takes 70 Move Speed." / "Ataques básicos que acertam têm 30% de chance de causar Burn e Heavy Slow por 25 segundos. O Heavy Slow tira 70 de velocidade."
- [ ] **Step 5:** Sync, BUILD; run it, `solo-raid-travel.test.js`, both validators → PASS
- [ ] **Step 6: Commit** `feat(battle): Flaming Pound burns and slows; party flee counts slows`

### Task 6: Monsters that run

**Files:**
- Modify: `group-simulator.ts`, `targeting.ts`, `types/group-battle.ts`, `group-rewards.ts`, `battle.service.ts:1128`, `party/shared-battle.service.ts:94-120`, `monsters.json`, chat, history and arena playback
- Test: create `apps/api/test/monster-flee.test.js`

**Interfaces:**
- Produces: monster gambit action `{ type: 'flee', prepareTicks: number }`; events `flee_start`, `flee_cancel` (cause `stun` | `silence` | `displaced`), `flee_fail`, `flee_success`; `escapedActorIds: string[]` on `BattleResultV2`.

- [ ] **Step 1: Write the failing test:**
  - Bandit starts below 10% HP, Ranger below 15%; one attempt per fight, even when cancelled
  - the attempt resolves after `prepareTicks`; it does not attack while preparing; stun, silence and push cancel it
  - chance is `calculateFleeChancePercent(monster speed, fastest living opponent speed, 5)`, with current slows on both sides
  - death during preparation is a normal kill
  - lone monster escapes: outcome `win`, no XP, gold, drops or quest progress; no 2% loss; the encounter sequence advances
  - raid or party: the escaped one leaves, the fight continues, only killed monsters pay
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Implement.** An escaped unit leaves `units` and `actors` at the end of its tick, so targeting, victory and splash stop seeing it; its last state stays in `actorsAfter`. Rewards, kill counters and quest counts skip `escapedActorIds`.
- [ ] **Step 4: Measure the preparation.** With T2 gear at level 27, find the `prepareTicks` (start at 8) with which the dagger, sword and greatsword kill the Bandit in 40–70% of preparations. Record the number in the spec.
- [ ] **Step 5: Client.** Preparation shows as a cast bar "Fleeing" / "Fugindo"; on success the monster runs off the arena. Feed: "{monster} got away." / "{monster} escapou."
- [ ] **Step 6:** Sync, BUILD; run it, `solo-raid-battles.test.js`, `solo-raid-engine.test.js`, `gambit-line-id-events.test.js`, `validate-monster-catalog.js` → PASS
- [ ] **Step 7: Commit** `feat(battle): Bandit and Kwaiouá Ranger try to escape`

### Task 7: Brute's Rage and Arcanist's Moonhush

**Files:** `targeting.ts`, `monsters.json`, `skill_trees.json`, `vfx-recipes.ts`; test: create `apps/api/test/monster-fallback-line.test.js`

**Interfaces:**
- Produces: monster condition `{ type: 'cannot_attack' }`: true when choosing for the attack queue returns no line. Out of range counts as able to attack.

- [ ] **Step 1: Write the failing test:**
  - a disarmed Brute uses Rage, which removes the disarm; one that is only out of range does not
  - with every foe untargetable (candidates empty) the condition is true: no mention of disarm or invisible in the code
  - silenced or without 50 SP, no Rage
  - Moonhush: 4-tick cast, 50% `silence` for 10 ticks, cooldown 40; an interrupted cast applies nothing and spends nothing; a silenced target's pending cast is interrupted
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Implement.** Brute: `always → attack`, then `cannot_attack → monster_skill_rage`. Arcanist: `foe_missing_status silence → monster_skill_moonhush` (30 SP), then attack.
- [ ] **Step 4:** Recipe and text for Moonhush. Sync, BUILD; run it and both validators → PASS
- [ ] **Step 5: Commit** `feat(battle): Brute rages when it cannot attack; Arcanist silences`

### Task 8: The route

**Files:** `maps.json`, `scripts/validate-world-map.js`; update `party-alchemy-catalog.test.js` (expected raid list), `solo-raid-battles.test.js`, `solo-raid-travel.test.js`, `grind-monster-expansion-chat-journal.test.js`; test: create `apps/api/test/route-gates.test.js`

- [ ] **Step 1: Write the failing test** with this table (weights sum to 100; gathering unchanged):

| Map | Level | Monsters |
|---|---|---|
| gods_bridge | 13 | mudflatcrocodile 65, bandit 35 |
| ipora_beach_0 | 14 | sandscorpion 45, bandit 35, mudflatcrocodile 20 |
| ipora_beach_1 | 16 | bandit 45, saltfangcrab 35, sandscorpion 20 |
| wastelands_0 | 20 | giantmosquito 35, ridgebreaker 35, needlebackstalker 30 |
| wastelands_1 | 23 | bandit 50, giantmosquito 40, needlebackstalker 10 |
| wastelands_2 | 26 | rootboundbrute 35, giantmosquito 35, bandit 20, ridgebreaker 10 |
| kwaioua_forest_0 | 24 | rootboundbrute 45, venomviper 20, kwaiouaranger 20, giantspider 15 (was 40/25/20/15) |
| kwaioua_forest_1 | 27 | rootboundbrute 45, kwaiouaranger 25, venomviper 20, giantspider 10 |
| kwaioua_forest_2 | 24 | rootboundbrute 55, giantspider 25, venomviper 20 (was 40/35/25) |
| kwaioua_forest_6 | 33 | rootboundbrute 35, kwaiouaranger 35, giantmantis 30 |
| caete_5 | 36 | flamingtreant 35, kwaiouaranger 35, rootboundbrute 30 |
| caete_3 | 39 | moonleafarcanist 40, flamingtreant 35, kwaiouaranger 25 |
| kwaioua_forest_7 | 42 | as today |
| kwaioua_forest_4 | 45 | today's list of kwaioua_forest_6 |

  *2026-12-23, Task 9: forest_0 and forest_2 reweighted after measuring. With an Antidote, level 17 got through the first weights.*

  Also: raids live in `maps.json` → `monsters[].raid.candidates`. Exactly 8 have chance 5: in Menace Hills 3 the Dire Wolf's raider changes from `mon_fieldbat` to `mon_direwolf`; the other seven stay on the same main monster and map (Bandit + Dire Wolf and Ridgebreaker + Sand Scorpion in Wastelands 2 included). New rows get `candidates` with the map's own monsters at 0. Every monster with a map today still has one.
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Data**, sync, BUILD; run the four tests, `validate-world-map.js`, `validate-monster-catalog.js`, `validate-party-catalog.js` → PASS
- [ ] **Step 4: Commit** `feat(world): route with dangerous passages`

### Task 9: Measure, document, look

- [ ] **Step 1: Measure the gates** by hunting each map, solo, with real gear (T1 to 17, T2 from 18, T3 from 35) and the potion levels. Deaths per hour for dagger, sword, greatsword and bow: Gods Bridge ≥ 8 at 11 and ≤ 1 at 14; Wastelands 0 ≥ 4 at 17 for three of the four and ≤ 1 at 20; Kwaiouá 0 ≥ 4 at 17 for three of the four and Kwaiouá 2 for two of the four (the dagger gets through), both ≤ 2 at 20; Caetê 5 costs at least 30% more potions than Caetê 4 at 30. If one misses, change that map's weights, keep the strong monster at 30% or more, and tell the user.
- [ ] **Step 2: Measure the pace.** Update `MAP_BY_LEVEL` in `scripts/measure-progression.js` to the new route. Level 15 between 3h30 and 4h45; levels 20–45 at most 10% slower than before this plan. Adjust `xpToNext` of 10–14 for the first, `xpReward` of route monsters for the second.
- [ ] **Step 3: Run every test and validator named here again**, plus the frontend production build. No new failure against the setup list.
- [ ] **Step 4: Play it** with `pnpm dev:local`: equip refused by STR; respec with a full bag and with room; Bandit escaping; the pull; Heavy Slow, then a flee.
- [ ] **Step 5: Docs.** `STATUS.md`, `SPEC.md` (requirements, potions, reactions, monster flee, route), `ARCHITECTURE.md` (reactions as data, escaped units), `ENGINEERING_NOTES.md` (party flee ignored statuses).
- [ ] **Step 6: Commit** `docs: monsters, route and equipment`
