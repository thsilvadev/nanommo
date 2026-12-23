# Fundação da progressão (níveis 1 a 15) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make levels 1–15 fast (level 5 in ~10 min, 10 in ~1 h, 15 in ~4 h of hunting) and teach one thing at a time: eat, cook, sell, flee, cure poison.

**Architecture:** Mostly catalogue changes in the root JSON files. The battle engine gains three optional data fields (poison damage, status immunity, MATK multiplier), each keeping today's behaviour when absent, so stored battles replay the same. Old saved gambit lines are translated when read; no migration.

**Tech Stack:** pnpm monorepo, TypeScript, NestJS + TypeORM, Angular 18 signals, `@nanommo/shared` battle engine, Node assertion scripts as tests.

**Spec:** `docs/superpowers/specs/2026-12-23-fundacao-progressao-design.md`

## Global Constraints

- Bread stays 1 wheat; no gathering pool changes; potion prices do not change.
- Existing characters keep level and current-level XP. No migration is written or run in this plan.
- Edit only the root JSON files, then `node scripts/sync-frontend-data.js`; commit root and mirror together.
- Combat runs on 500 ms ticks: seconds × 2.
- New engine fields are optional; absent field = today's result. Never `Math.random()` in game logic.
- Every new skill, status or battle item ships with its recipe in `vfx-recipes.ts` and passes `node scripts/validate-visual-effects.js`.
- pt-BR text must sound spoken, whole sentences per key. Skill and status names stay in English.
- Internal ids never change (`mon_giantmosquito` stays).
- Never push, deploy or run migrations. Stage only the files of the task.
- Tests are Node scripts: run with `node apps/api/test/<file>` after building. `pnpm --filter @nanommo/api test` is not a gate.

**Setup (once):** `pnpm install --frozen-lockfile`, then `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`. Before Task 1, run each test file named in this plan once and note which already fail. "BUILD" below means both builds. Write that list, and the median hours to every level from 1 to 50 measured by `scripts/measure-progression.js` on the untouched game (extend it to 50 if it stops earlier, with real gear and potions of each level), to `docs/superpowers/plans/2026-12-23-fila-baseline.md` and commit it: every later plan compares with this file.

## Review Focus

1. **A saved page nobody opened since November** (solo, party and tournament): old conditions work without opening the editor. → Task 1
2. **A craft or battle already running when the update goes live:** the craft finishes instead of being cancelled, the battle keeps its stored result. → Tasks 4, 6
3. **Antidote drunk outside battle, then a poisonous fight starts:** still protected, and unprotected right after the 3 minutes. → Task 5
4. **Bag with room for fewer than 10 antidotes:** the craft is refused before it starts; nothing is eaten or lost. → Task 6
5. **AutoFeed already on, never cooked:** stays on; if switched off it cannot be switched on again until the first cook. → Task 3

---

### Task 1: Old gambit conditions work again

**Files:**
- Create: `packages/shared/src/battle-engine/legacy-gambit.ts` (export it from `battle-engine/index.ts`)
- Modify: `apps/api/src/modules/character/character.service.ts:315`; `monsters.json` (Dire Wolf, Venom Viper, Bandit, Kwaiouá Ranger, Bone Knight)
- Modify, at the read of each page: `battle.service.ts:904`, `party/shared-battle.service.ts:43`, `tournament/tournament.service.ts:142,228,415,453,587`, `gambit/gambit.service.ts:316,357,559`, `gambit/tournament-gambit.service.ts:19`
- Modify: `apps/frontend/src/app/features/gambit/gambit-editor.component.ts:73`
- Test: create `apps/api/test/legacy-gambit-conditions.test.js`; update `gambit-sp-below.test.js`, `defense-monster-casting-passive-logs.test.js`

**Interfaces:**
- Produces: `normalizeLegacyGambitLines<T>(lines: T[]): T[]` — pure; returns the same array when nothing is legacy; never mutates.

- [ ] **Step 1: Write the failing test** with these assertions:

```js
const old = (id, value, params = true) => ({ priority: 1, id: 'x', enabled: true, conditions: [params ? { id, params: { value } } : { id, value }], action: { id: 'attack' } });
const want = (id, value) => [{ id, params: { comparator: 'lt', unit: 'percent', value } }];
for (const inline of [true, false]) {
  assert.deepEqual(normalizeLegacyGambitLines([old('self_hp_below_percent', 30, inline)])[0].conditions, want('self_hp', 30));
  assert.deepEqual(normalizeLegacyGambitLines([old('self_sp_below_percent', 20, inline)])[0].conditions, want('self_sp', 20));
  assert.deepEqual(normalizeLegacyGambitLines([old('foe_hp_below_percent', 15, inline)])[0].conditions, want('foe_hp', 15));
}
const modern = [{ priority: 1, conditions: want('self_hp', 30), action: { id: 'attack' } }];
assert.equal(normalizeLegacyGambitLines(modern), modern);
assert.ok(!fs.readFileSync('monsters.json', 'utf8').includes('below_percent'));
```

  Also simulate with `simulateBattleV2Solo`: a level 10 character hunted to < 30% HP with a normalized old line consumes `pot_hp_small`; Dire Wolf, Venom Viper, Bandit and Bone Knight each log their `use_skill` at least once in 30 seeds, against a target that lets their condition happen.

- [ ] **Step 2: Run it.** `node apps/api/test/legacy-gambit-conditions.test.js` → FAIL, `normalizeLegacyGambitLines is not a function`
- [ ] **Step 3: Implement** the function. Keep line `id`, `enabled`, `priority` and action. Missing value = 30. Apply it at every read listed; `gambit.service.ts` returns the translated lines but does not save them.
- [ ] **Step 4: Fix the data.** Starter gambit becomes `{ id: 'self_hp', params: { comparator: 'lt', unit: 'percent', value: 30 } }`. The five monster lines use the same condition in the shape the monster adapter reads (check `actors.ts`); keep each value (30, 80, 20, 10, 50) and the Ranger's `disabled: true`.
- [ ] **Step 5: Editor.** `migrateLegacyLine` uses the shared function for these three ids and keeps its other conversions.
- [ ] **Step 6:** Sync, BUILD, run the three tests and `node scripts/validate-monster-catalog.js` → PASS
- [ ] **Step 7: Close the debt.** Delete `technical_debts/retired-gambit-conditions-in-data/`; add the trap to `ENGINEERING_NOTES.md`.
- [ ] **Step 8: Commit** `fix(gambit): old HP/SP conditions work again for starters, saved pages and monsters`

### Task 2: XP curve and starting monsters

**Files:**
- Modify: `char_xp_curve.json`, `monsters.json`, mirrors
- Test: create `apps/api/test/early-progression-catalog.test.js`

- [ ] **Step 1: Write the failing test:**

```js
assert.deepEqual(curve.slice(0, 14).map(r => r.xpToNext), [45, 95, 145, 195, 470, 725, 915, 1075, 1445, 1700, 1950, 2350, 3100, 3900]);
assert.deepEqual(curve.slice(14, 20).map(r => r.xpToNext), [9713, 10090, 10482, 10890, 11313, 11752]);
let sum = 0; for (const row of curve) { sum += row.xpToNext; assert.equal(row.cumulativeXp, sum); }
assert.equal(monster('mon_thornsprout').xpReward, 110);
assert.equal(drop('mon_slime', 'part_slime_rare').chance, 0.002);
assert.equal(monster('mon_fieldbat').isAggressive, false);
assert.equal(monster('mon_mutantbee').isAggressive, false);
```

- [ ] **Step 2: Run it** → FAIL on the first assertion
- [ ] **Step 3: Edit the data.** Recompute `cumulativeXp`, and scale `estHoursAtThisLevel` / `estDaysAtThisLevel` of levels 1–14 by new ÷ old `xpToNext`.
- [ ] **Step 4:** Sync; run this test, `validate-monster-catalog.js`, `validate-world-map.js`, `solo-raid-battles.test.js` and `world-travel-gathering-flee.test.js`. If a test used Field Bat or Mutant Bee as its aggressive example, switch it to Dire Wolf.
- [ ] **Step 5: Commit** `feat(balance): faster levels 1-14 and a calmer start`

### Task 3: AutoFeed is earned by cooking

**Files:**
- Modify: `character.service.ts:467` (`setAutoFeed`), `character-summary.html:76`, `components.ts:183`, `core/locale.service.ts`
- Test: create `apps/api/test/auto-feed-unlock.test.js`

- [ ] **Step 1: Write the failing test** on `CharacterService.prototype.setAutoFeed` with a stubbed repository:
  - `enabled: true`, `cookingXp: 0`, `autoFeed: false` → rejects, status 403, code `AUTO_FEED_LOCKED`, nothing saved
  - same with `cookingXp: 5` → saved as `true`
  - `enabled: true`, `cookingXp: 0`, `autoFeed: true` → stays `true`
  - `enabled: false`, any → saved as `false`
- [ ] **Step 2: Run it** → FAIL (first case resolves)
- [ ] **Step 3: Implement.** `throw new ForbiddenException({ code: 'AUTO_FEED_LOCKED', message: 'Cook something first to unlock Auto Feed.' })`. `tryAutoFeed` does not change.
- [ ] **Step 4: Frontend.** The switch is disabled when `!autoFeed && !(cookingXp > 0)`, with the title "Cook a bread to unlock Auto Feed." / "Cozinhe um pão para destravar o Auto Feed."
- [ ] **Step 5:** BUILD; run this test, `diet-auto-feed.spec.js`, `party-diet-autofeed.test.js` → PASS
- [ ] **Step 6: Commit** `feat(diet): the first cooked food unlocks Auto Feed`

### Task 4: Sand Scorpion poison with absolute damage

**Files:**
- Modify: `packages/shared/src/battle-engine/group-simulator.ts:153`, the effect type in `types/group-battle.ts`
- Modify: `skill_trees.json` (`monsterSkills`), `monsters.json` (`mon_sandscorpion`), `vfx-recipes.ts`; create `apps/frontend/assets/ui/skill-icons/monster_skill_scorpion_sting.svg` from the Poison Sting icon
- Test: create `apps/api/test/scorpion-poison.test.js`

**Interfaces:**
- Produces: optional `damagePerTick: number` on a skill effect that applies `poison`; skill id `monster_skill_scorpion_sting`.

- [ ] **Step 1: Write the failing test.** Against a target with 0 MDEF, neutral element and no attacks: the scorpion's poison deals 13 every 10 ticks, 6 times, 78 in total; with 50% MDEF each tick deals 6; Venom Viper's poison still deals `floor(61 × 0.5) = 30`; the scorpion never casts while the target is poisoned.
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Engine.** Poison payload uses `Number(e.damagePerTick ?? Math.floor(self.matk * 0.5))`. Only the V2 simulator needs it.
- [ ] **Step 4: Data.** "Scorpion Sting": active, foe, `spCost` 20, `cooldownTicks` 20, `damageType` magical, neutral, effect `{ type: 'apply_status', applyStatus: 'poison', statusChance: 0.5, saveButtLuck: true, durationTicks: 60, damageIntervalTicks: 10, damagePerTick: 13 }`, with `effects` mirroring it and descriptions in both languages. Scorpion gambit: `foe_missing_status poison → sting`, then `always → attack`.

> Updated 2026-12-23: by the user's decision the poison deals 55 per hit (330 in total, 27 per hit at 50% MDEF), not 13 / 78 / 6.

- [ ] **Step 5: Visual.** Recipe equal to `monster_skill_poison_sting`; sound follows by the skill id check in `game-audio.service.ts` (extend it to this id).
- [ ] **Step 6:** Sync, BUILD; run this test, `persistent-status-effects.test.js`, both validators (`monster-catalog`, `visual-effects`) → PASS
- [ ] **Step 7: Commit** `feat(battle): Sand Scorpion poisons, with fixed damage`

### Task 5: Antidote is a tonic that protects for 3 minutes

**Files:**
- Modify: `items.json` (`antidote`), `alchemy_recipes.json`, `npc_vendor.json`, `npc_catalog.json`, `status_effects.json`
- Modify, category before effect type: `combat-timers.ts:8-10`, `group-simulator.ts:128-131`, `inventory.service.ts:851`, `core/craft-item-tooltip.ts:13`
- Modify: `group-simulator.ts` (`applyStatus`, `resolveItem`), `inventory.service.ts:921`, `vfx-recipes.ts`; create `apps/frontend/assets/ui/status/antidote_ward.svg`
- Test: create `apps/api/test/antidote-tonic.test.js`; update `party-alchemy-catalog.test.js`, `party-alchemy-manual-consumables.test.js`

**Interfaces:**
- Consumes: the scorpion's poison (Task 4)
- Produces: status `antidote_ward` `{ stackable: false, reapplication: 'refresh', statusDurationTicks: 360, polarity: 'buff', blocksStatuses: ['poison'] }`; item effect `{ type: 'cure_status', status: 'poison', grantStatus: 'antidote_ward', durationSeconds: 180 }`

- [ ] **Step 1: Write the failing test:**
  - `consumableCooldownKey(antidote, 'antidote') === 'item:tonic'`; elixirs and `pot_*` stay `item:potion`
  - in battle, drinking it removes poison, starts `item:tonic` at 20 ticks, leaves `item:potion` free, and adds the ward
  - with the ward, 30 seeds of scorpion fights never apply poison; the same seeds without it do
  - `persistStatusEffectsAtCheckpoint` then `statusEffectsForBattle` keep the remaining time; 181 s later there is no ward
  - drinking it outside battle writes `antidote_ward` with `expiresAt` = now + 180 s and removes poison
  - vendor price is 60 in both NPC files; category is `tonics` in item and recipe
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Implement.** `applyStatus` returns early when a status on the target has the incoming id in its definition's `blocksStatuses`. `cure_status` with `grantStatus` applies it after the cure. In the four cooldown places an explicit `alchemyCategory` wins; the effect type only decides when the category is absent.
- [ ] **Step 4: Data and copy.** en "Cures poison and protects against it for 3 minutes. Shares the Tonic cooldown." / pt "Cura veneno e protege contra ele por 3 minutos. Divide o tempo de espera com os outros tônicos." Item cooldown stays 10. Tournament needs no code: the limit follows the category (1 tonic).
- [ ] **Step 5: Visual.** `antidote_ward: { color: 'nature', group: 'buff', aura: [{ kind: 'orbit', tile: 'glow', n: 2, size: 0.24 }] }` and a small shield-with-drop icon in the style of the other status icons.
- [ ] **Step 6:** Sync, BUILD; run the three tests, `alchemy-tonics-battle.test.js`, `validate-visual-effects.js` → PASS
- [ ] **Step 7: Commit** `feat(alchemy): Antidote is a tonic and protects from poison for 3 minutes`

### Task 6: One craft can yield several items

**Files:**
- Modify: `alchemy_recipes.json` (antidote: `outputQuantity: 10`), `data.service.ts:352`, `town.service.ts` (`professionState`, `maxReservableOutputQuantity`, `completeCrafting`), `crafting-reservation.ts`, `recipe-version.ts`, `vendor-panel.html`
- Test: update `party-alchemy-crafting.test.js`

**Interfaces:**
- Produces: `recipeOutputQuantity(recipe): number` in `apps/api/src/modules/town/recipe-version.ts` — integer ≥ 1, default 1.

- [ ] **Step 1: Write the failing tests:**
  - 1 antidote craft: 2 `mat_herbs` + 1 `part_venomviper_common` in, 10 `antidote` out, XP counted once (8)
  - quantity 3 ends with 30 items and 24 XP; `completedQuantity` counts crafts
  - full bag with one stack of 15 antidotes (stack limit 20) and no slot freed by the ingredients: `maxCraftQuantity` is 0 and starting is refused; `pendingCraftsFit` agrees
  - the obtained-items message says 10
  - `recipeVersion` of a recipe without `outputQuantity` is the same hash as before (pin the haste_shot hash), so running crafts survive the update
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Implement.** Every place that grants or reserves 1 unit per craft uses `recipeOutputQuantity`. `recipeVersion` includes the field only when it is present. The catalogue check rejects a value that is not an integer from 1 to `maxStack`, and any value above 1 for equipment. Do not reuse the session's old `outputQuantity` field: it means number of crafts.
- [ ] **Step 4: Screen.** The recipe shows "×10" on its output, and the total when crafting several.
- [ ] **Step 5:** Sync, BUILD; run it → PASS
- [ ] **Step 6: Commit** `feat(alchemy): one Antidote craft yields 10`

### Task 7: Staff and Rod

**Files:**
- Modify: `packages/shared/src/equipment/hands.ts`; `battle.service.ts:1088`, `party/shared-battle.service.ts:41`, `tournament/tournament-loadout.ts:210`
- Modify: `group-simulator.ts:195`, `skill_trees.json` (`fire_ball`, `wisp_flow`)
- Test: create `apps/api/test/staff-rod-basic-attack.test.js`; update `rod-staff-balance.test.js`, `mastery-skill-simulator.test.js:103`

**Interfaces:**
- Produces: `basicAttackForWeapons(weaponTypes: string[]): { basicAttackDamageType: 'ranged' | 'melee'; basicAttackRange: number }` — bow → ranged, 8; everything else → melee, 0.

- [ ] **Step 1: Write the failing test:**
  - the helper for staff, rod, rod + rune, bow and `[]`
  - in the engine, a staff user with ATK 10 and MATK 500 hits for ATK-sized damage reduced by DEF and unaffected by MDEF
  - none of the three service files still contains `'magic' : 'melee'`
  - Fire Ball rank 5 raw damage = `MATK × 0.8 + 100`; a skill definition without `matkMultiplier` gives the old number
  - `wisp_flow.prerequisite` is `{ skillId: 'light_of_heaven', rank: 1 }`; with 2 points, LoH 1 + Wisp 1 is accepted; LoH 5 + Wisp 5 is still valid
- [ ] **Step 2: Run it** → FAIL
- [ ] **Step 3: Implement.** `magic_damage` raw = `self.matk * Number(e.matkMultiplier ?? 1) + Number(e.flatPerRank ?? 0) * rank`. Fire Ball: `matkMultiplier: 0.8`, `flatPerRank: 20`. Update both languages of its description. Fire Blast does not change. The engine keeps supporting `'magic'` basics for stored battles.
- [ ] **Step 4:** Check the arena and tooltips for code that assumed staff basics are magical: `grep -rn "'magic'" apps/frontend/src/app`.
- [ ] **Step 5:** Sync, BUILD; run the three tests, `weapon-basic-range.test.js`, `tournament-default-gambits.test.js`, `mastery-allocation-service.test.js` → PASS
- [ ] **Step 6: Commit** `fix(battle): Staff and Rod hit physically; softer Fire Ball; earlier Light Wisp`

### Task 8: Giant Carapanã

**Files:** `monsters.json`, `items.json` (`part_giantmosquito_common`, `part_giantmosquito_rare`), mirrors, `docs/item-catalog.md`, titles in `apps/frontend/assets/ui/items/manifest.json`

- [ ] **Step 1: Rename the visible text.** "Giant Mosquito" → "Giant Carapanã"; "Giant Mosquito Wing" → "Giant Carapanã Wing"; "Iridescent Mosquito Wing" → "Iridescent Carapanã Wing"; descriptions follow. Leave ids, dated logs and `party/legacy-rewards.json` alone.
- [ ] **Step 2: Check.** `grep -rni "mosquito" monsters.json items.json | grep -v giantmosquito` → no output. Sync; run `validate-monster-catalog.js` and `party-alchemy-catalog.test.js` → PASS
- [ ] **Step 3: Commit** `feat(world): Giant Mosquito is now Giant Carapanã`

### Task 9: Four one-time tips

**Files:**
- Create: `apps/frontend/src/app/features/play/lesson-tips.ts`, `lesson-tips.spec.ts`, `lesson-tip.component.ts`
- Modify: `play.component.html` (one element), `core/locale.service.ts`

**Interfaces:**
- Produces: `type LessonId = 'hungry' | 'potions' | 'aggressive' | 'poison'`; `nextLesson(state: { hungry: boolean; hpPotions: number; caughtWhileGathering: boolean; poisoned: boolean }, seen: ReadonlySet<LessonId>): LessonId | null`; service `LessonTips` with `seen(characterId)` and `dismiss(characterId, id)`, stored like `FirstTrip` under `nanommo:lesson:<characterId>:<id>`.

- [ ] **Step 1: Write the failing spec:** order poison → aggressive → hungry → potions; `potions` fires at 9, not 10; a seen lesson never returns; two characters on one browser are independent; blocked `localStorage` still hides the tip for the session.
- [ ] **Step 2: Run** `ng test --include='**/lesson-tips.spec.ts'` from `apps/frontend` → FAIL
- [ ] **Step 3: Implement** the function, the service and a small card with a close button in the play shell. It shows one tip at a time, blocks no clicks around it and has `role="status"`. Nothing shows until the first Character and Inventory reads are in, so an empty bag while loading is not "out of potions".
- [ ] **Step 4: Copy, exactly:**
  - hungry: "You got hungry and stopped hunting. Eat something from your bag. One wheat makes one bread in the city kitchen." / "Você ficou com fome e parou de caçar. Coma algo da mochila. Com um trigo você faz um pão na cozinha da cidade."
  - potions: "Your potions are running out. Sell monster parts in the city and buy more." / "Suas poções estão acabando. Venda partes de monstro na cidade e compre mais."
  - aggressive: "This monster is aggressive and caught you while you gathered. Faster boots help you get away." / "Este monstro é agressivo e te alcançou durante a coleta. Botas mais rápidas ajudam a escapar."
  - poison: "You are poisoned. An Antidote cures it and protects you for 3 minutes. Add it to your Gambit so you drink it on your own." / "Você está envenenado. O Antídoto cura e protege por 3 minutos. Coloque no Gambit para tomar sozinho."
- [ ] **Step 5:** Run the spec, `tsc -p tsconfig.spec.json --noEmit` and the production build → PASS. Look at the card on desktop and phone widths in both languages.
- [ ] **Step 6: Commit** `feat(play): one-time tips for hunger, potions, aggressive monsters and poison`

### Task 10: Measure, document, look

- [ ] **Step 1: Measure.** `node scripts/measure-progression.js` (about 1 minute). Medians must land in: level 5, 8–13 min; level 10, 50–75 min; level 15, 210–285 min. The scorpion's poison is now included. Before this plan, with the new curve only and the gear and potion rules of delivery 2: medians 10 / 71 / 242; Rod 31 / 108 / 268, slower on purpose, do not compensate. If one misses, adjust only `xpToNext` of levels 1–14, update the Task 2 test and measure again.
- [ ] **Step 2: Antidote pays for itself.** Same hunt at levels 14 and 17 in `ipora_beach_0`, with and without an Antidote line: for dagger, sword, greatsword and bow, gold saved in potions per hour exceeds antidotes used × 60.

> Updated 2026-12-23: met after the user's decision to raise the poison to 55 per hit (Antidote stays 60g and 3 minutes): the shop Antidote saves about 710 to 1,070 g/h net on the new route.

- [ ] **Step 3: Run everything named in this plan again**, plus the frontend production build. Compare with the setup list: no new failure.
- [ ] **Step 4: Play it** with `pnpm dev:local`: new character drinks a potion alone; bread unlocks AutoFeed; Antidote craft gives 10; Staff basic hits in melee; the four tips appear once.
- [ ] **Step 5: Docs.** `STATUS.md` entry (what changed, what ran, what was not checked), `SPEC.md` (curve, poison, Antidote, Staff/Rod basics, Fire Ball, AutoFeed), `ARCHITECTURE.md` (translate-on-read decision, optional engine fields), `VISUAL_EFFECTS.md` only if a new piece was needed.
- [ ] **Step 6: Commit** `docs: progression foundation`
