# Essências Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 29 monsters drop their essence, which goes for good into one T2+ piece and gives it something that monster has.

**Architecture:** An essence is an item with an `essence` block in `items.json`. Socketed ids live in the piece's `instanceData.essences`, next to the refinement. When a fight is built, the worn essences become plain data in the combatant snapshot: stat changes, reactions and skills. The engine never looks up an essence id.

**Tech Stack:** pnpm monorepo, TypeScript, NestJS + TypeORM, Angular 18 + three.js, `@nanommo/shared` engine, Node assertion scripts.

**Spec:** `docs/superpowers/specs/2026-12-23-essencias-design.md`. Runs after `2026-12-23-maestria-dagger-staff.md`; uses its `silence`/`blind`, `reveal`, `untouchableByPush`, `ice_bolt`, steal table, and the `MonsterReaction` of the monsters plan.

## Global Constraints

- Edit only root JSON files, then `node scripts/sync-frontend-data.js`; commit root and mirror together.
- No migration. No new column.
- Seconds × 2 = ticks. Every new roll has its own `stream(self, domain)`.
- A fight frozen before this change gives the same events: every new field is optional and absent means today's result.
- Drop chance is `0.0005` for all 29, with no exception.
- Values, levels, SP, cast and cooldown come from sections 4 and 5 of the spec, exactly.
- Socketing and separating go through `BattleService.runFutureCombatMutation()`, lock the rows, and filter by `{ id, characterId }` (404 when not found).
- Names of skills and essences stay in English; pt-BR sounds spoken, whole sentences per key.
- Never push, deploy or run migrations. Tests are Node scripts, run after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build` ("BUILD"). Run the listed tests once before Task 1 and note which already fail.

## Review Focus

1. **Double click or a retried request on "confirm":** one essence is spent, once; the second call answers with an error and changes nothing. → Task 2
2. **Two identical essences on two pieces** (two daggers, or weapon and helmet through trade): the effect counts once. → Task 3
3. **Trading, mailing, storing or listing a socketed piece:** the essence arrives with it and the buyer sees it before paying. → Task 2, Task 6
4. **Saving two essences with one free bag slot:** refused before charging or destroying anything. → Task 5
5. **A Gambit line that uses a granted skill after the piece is taken off:** the line is skipped with the usual warning; the page still saves and the fight runs. → Task 4

---

### Task 1: The 29 essences as items and drops

**Files:**
- Modify: `items.json` (new `essences` list), `monsters.json`, `data.service.ts` (load and validate), `scripts/sync-frontend-data.js` if lists are named there, every place that flattens the item lists
- Modify: "Wraith Essence" → "Wraith Shroud" (`part_wraith_common`, id unchanged, both languages)
- Test: create `apps/api/test/essence-catalog.test.js`

**Interfaces:**
- Produces: item ids `essence_<monster>` (e.g. `essence_giantmosquito`, shown as "Giant Carapanã Essence"), `type: "essence"`, stackable to 20, and
```ts
interface EssenceDefinition { monsterId: string; slot: 'weapon' | 'shield' | 'rune' | 'head' | 'body' | 'shoes';
  stats?: { atk?: number; def?: number; evasion?: number; attackSpeed?: number; moveSpeed?: number };
  damageTaken?: Partial<Record<'melee' | 'ranged' | 'magic' | 'fire', number>>; // multiplier, 0.92 = -8%
  flags?: Array<'rooted' | 'halfSlow' | 'revealAdjacent' | 'rangePlusOne'>;
  skill?: { id: string; level: number } }
```

- [x] **Step 1: Write the failing test:** 29 essences, one for each monster present in some map or raid and none for `duneraider`, `mirageStalker`, `cindergolem`; slots count 7 weapon, 5 shield, 2 rune, 5 head, 6 body, 4 shoes; each monster has exactly one essence drop at `0.0005`; 17 carry a `skill` whose level is below that skill's max; the other 12 carry stats, damageTaken or flags; every value equals the spec's tables; names exist in both languages; no other item is called "Essence".
- [x] **Step 2: Run it** → FAIL
- [x] **Step 3: Implement.** Rarity `epic`, vendor price 1000g, Market allowed. Icon: the monster's face inside a coloured drop, made with `tools/item-illustrations`, not by hand. **Animated**, like `mat_bliss_stone` and `mat_divine_shard`: a looping transparent APNG per essence (the drop breathes, light runs over it), at most 80 KB each, with the still SVG for framed use. `CatalogService.itemIcon()` picks the animated file from the item's type instead of its two hard-coded ids.
- [x] **Step 4: Chat.** Finding one publishes to the world channel, once per drop, solo and party: "{name} found {item}!" / "{name} encontrou {item}!". Follow `announceCraft` with its dedupe key.
- [x] **Step 5:** Sync, BUILD; run it, `validate-monster-catalog.js`, `drop-roll-per-character-stream.test.js`, `expanded-drop-capacity.test.js` → PASS
- [x] **Step 6: Commit** `feat(items): monster essences`

### Task 2: Socketing

**Files:**
- Modify: `packages/shared/src/item-instance.ts`, `equipment.service.ts` and controller; read-only checks in `market`, `mail`, storage
- Test: create `apps/api/test/essence-socket.test.js`

**Interfaces:**
- Produces, in shared:
```ts
function essenceIds(instanceData: any): string[];
function essenceCapacity(item: any): 0 | 1 | 2;   // 0 for T1, cape, accessory and anything not equipment; 2 when twoHanded
function essenceSocketError(essence: any, item: any, instanceData: any): 'tier' | 'slot' | 'full' | 'duplicate' | null;
```
  `POST /equipment/essence/socket { essenceInventoryItemId, equipmentInventoryItemId }`.

- [x] **Step 1: Write the failing test:**
  - capacity: T1 of every slot 0; T2–T4 helmet, armor, shoes, one-handed weapon, shield, rune 1; greatsword, bow, staff 2; cape and accessory 0
  - `weapon` fits any weapon in either hand, including the second dagger, and never a shield or rune
  - an equipped piece, one reserved by `pendingEquipmentChanges`, or one in storage is refused
  - success takes one from the stack, keeps refinement and rolls, and rebuilds the future queue
  - two parallel calls with a single essence: one succeeds
  - a second essence on a full piece is refused; a greatsword takes two different ones, never two equal
  - refinement up and down keeps the essences; breaking the piece loses them
  - Market, mail and storage keep `essences`; a piece with a non-tradable quest mark stays non-tradable
- [x] **Step 2: Run it** → FAIL
- [x] **Step 3: Implement.**
- [x] **Step 4:** BUILD; run it, `paje-piata-spitz-crafting-refinement.test.js`, `player-market-mailbox-contract.test.js`, `equipment-pending-full-inventory.test.js` → PASS
- [x] **Step 5: Commit** `feat(equipment): essences go into T2+ gear`

### Task 3: Passive effects in combat

**Files:**
- Create: `packages/shared/src/essences.ts`
- Modify: `equipment.service.ts:184`, `battle.service.ts:525-670`, party and tournament snapshot builders, `group-simulator.ts`, `skill_trees.json` (new list `essenceSkills`), `status_effects.json`, `monsters.json` (Carapanã, Broken Sentinel, Needleback), `vfx-recipes.ts`
- Test: create `apps/api/test/essence-passives.test.js`

**Interfaces:**
- Produces: `resolveEssences(equipped: Array<{ item: any; instanceData: any }>, defs): EssenceLoadout` where `EssenceLoadout = { stats, damageTaken, flags, reactions, skills: Array<{ id: string; level: number; sourceItemId: string }> }`; snapshot field `essence?: EssenceLoadout`. Equal essences count once.
- `essenceSkills` entries hold `maxRank` and `byRank` values for the 16 skills that are not `ice_bolt`.

- [x] **Step 1: Write the failing test:**
  - each stat, `damageTaken` and flag of the 12 plain essences; Gravelhorn cuts melee and ranged 8% and raises magic 5%; Crab cuts Fire 20%, Burn included; damage taken multiplies with what already exists and never touches `pure`
  - Mudcrawler halves movement penalties only, not attack speed ones; Thornsprout blocks push, pull and knockback
  - Lifesteal 5%: on basic hits only, rounded down, never above max HP, nothing on a miss; the monster Carapanã heals 10%
  - Opening Spear 2/3: first basic hit on **each** foe applies (no extra damage since 2026-12-24) 3 Bleed of 10 every 10 ticks for 60; a miss does not spend it; a raid monster gets its own
  - Flaming Pound 1/3: 10%, Burn from the higher of ATK and MATK, plus the monsters plan's Heavy Slow
  - Channel 1/3: +10 MATK per enemy skill aimed at you, up to 5, 40 ticks
  - Greater Poison 5% from adjacent physical hits; Silk Snare 20% from 2+ cells, once per 20 ticks; both reuse `react()`
  - Spines 1/3: each melee basic hit taken returns 20% of the wearer's current DEF as `pure` damage, rounded down; never on ranged hits, skills or returned damage; the monster Needleback has it too
  - Rage 1/3: on disarm, clears it and lasts 10 ticks, once per 120 ticks
  - Physical Reflection 30% for 30 ticks on disarm, silence or blind, for the wearer **and** for the monster Broken Sentinel; reflected damage never reflects again
  - Warden: an invisible foe in an adjacent cell appears; Ranger: +1 cell on basic attacks and skills that are already ranged, melee unchanged
  - no essence worn: same events as before for 50 seeds, in solo, party and tournament
- [x] **Step 2: Run it** → FAIL
- [x] **Step 3: Implement.** The hard-coded `mon_brokensentinel` check becomes a reaction on the monster's passive; old frozen inputs keep the old path.
- [x] **Step 4:** Sync, BUILD; run it, `combat-snapshot-equipment-stats.test.js`, `monster-reactions.test.js`, both validators → PASS
- [x] **Step 5: Commit** `feat(battle): passive essences`

### Task 4: Active effects and the "Others" mastery

**Files:**
- Modify: `skill_trees.json`, `battle.service.ts:486-509`, `gambit.service.ts`, `gambit-editor.component.ts`, `gambit-line-warning.ts`, `mastery-window.component.ts`, `character` DTO (granted skills)
- Test: create `apps/api/test/essence-actives.test.js`, `mastery-others.component.spec.ts`

**Interfaces:**
- Consumes: `EssenceLoadout.skills`.
- Produces: `grantedSkills: Array<{ id; level; maxLevel; kind: 'active' | 'passive'; sourceItemId }>` on the character DTO. Ids: `essence_sting`, `essence_enraged_strike`, `essence_ground_slam`, `essence_moonhush`, `essence_magic_reflection`, `essence_regenerate`, `essence_pickpocket`, and the Staff's own `ice_bolt`.

- [x] **Step 1: Write the failing test:**
  - the eight skills with the exact numbers of the spec's section 5; Regenerate casts in 0 ticks, costs 150 SP, cooldown 60 ticks, heals 10%
  - Moonhush always silences for 10 ticks; Sting's Disarm lasts 10 ticks; Ground Slam stuns 6 ticks, main target only; Enraged Strike once per fight
  - Ice Bolt 1 works with a Rod; when mastery also has it, the higher level is used, never the sum
  - Pickpocket and Steal share the limit of one success per monster and use the same item table
  - they need no weapon category; silence blocks them as any skill
  - mastery XP: these skills count for the weapon in hand like any skill
  - saving a line with a granted skill needs the piece worn; after taking it off the page still loads, the line is skipped and the editor warns
- [x] **Step 2: Run it** → FAIL
- [x] **Step 3: Implement.**
- [x] **Step 4: Others.** A ninth entry in the weapon list, "Others" / "Outras". Active and passive groups, "Level 2 / 5", the numbers of that level, and "From Bone Knight Essence, in Knight Armor" / "Vem da Bone Knight Essence, na Knight Armor". No points, no Apply button. Empty: "Put an essence in your gear to see its skills here." / "Encaixe uma essência no equipamento para ver as habilidades aqui."
- [x] **Step 5:** Sync, BUILD; run it, the `gambit-*.test.js`, both specs, both validators → PASS
- [x] **Step 6: Commit** `feat(battle): active essences and the Others mastery`

### Task 5: Dona Zefa

**Files:**
- Modify: `npc_catalog.json`, `maps.json` (`map_kwaioua_taba.npcIds`), `town_scenes.json` (a free spot, `facing` to the path), `town.service.ts` and controller, `npc-visuals.ts`, `vendor-panel.html`, `vendor.store.ts`
- Test: create `apps/api/test/dona-zefa.test.js`; update `town-scenes-catalog.test.js`, `npc-visuals.spec.ts`

**Interfaces:**
- Produces: NPC `dona_zefa`, type `essence_split`; `POST /town/essence/split { inventoryItemId, keep: 'equipment' | 'essence', essenceId?: string }`. Prices T2 40.000, T3 100.000, T4 200.000 gold, in `npc_catalog.json`.

- [x] **Step 1: Write the failing test:**
  - only in Kwaiouá Taba; the piece must be unequipped, in the bag, with an essence
  - keep equipment: refinement, rolls and the other essence stay; the chosen one is destroyed; `essenceId` is required when there are two
  - keep essence: the piece is destroyed and every essence returns; it needs room for all of them, counting the slot the piece frees
  - not enough gold, wrong town, no room: nothing changes and nothing is charged
  - two parallel calls: charged once
- [x] **Step 2: Run it** → FAIL
- [x] **Step 3: Implement.**
- [x] **Step 4: Screen.** Choose the piece, then two cards side by side: "Keep the equipment" and "Keep the essence", each naming what is lost and the price. The final button repeats the loss: "Destroy {item}" / "Destruir {item}".
- [x] **Step 5: Look.** An old woman with headscarf, long skirt and a sprig of herbs, from existing CC0 pieces. Greeting: "Come closer, child. What got stuck in there, I can pull out. But something always stays with me." / "Chega mais perto, meu filho. O que grudou aí eu tiro. Mas alguma coisa sempre fica comigo."
- [x] **Step 6:** Sync, BUILD; run it, `npc-framework.test.js`, `town-scenes-catalog.test.js`, `validate-town-scenes.js`, the NPC spec → PASS
- [x] **Step 7: Commit** `feat(town): Dona Zefa separates essences`

### Task 6: Using an essence, tooltips and Market

**Files:**
- Modify: the inventory in `components.ts` (double click and action menu), a new `essence-dialog.component.ts` in `features/play/`, the item tooltip and `craft-item-tooltip.ts`, Market rows, `locale.service.ts`
- Test: create `essence-dialog.component.spec.ts`

- [x] **Step 1: Write the failing spec:** double click and "Use essence" / "Usar essência" open the same dialog; it lists only bag pieces of the right slot; T1 and full ones are greyed with the reason; confirming shows the final warning; one click sends one request; with no piece it says "No piece in your bag can take this essence. T1 gear can't, and worn gear has to come off first." / "Nenhuma peça na mochila aceita esta essência. Equipamento T1 não aceita, e o que você está vestindo precisa ser tirado antes."
- [x] **Step 2: Run it** → FAIL
- [x] **Step 3: Implement.** Final warning: "The essence will be bound to this piece. Later, you can only separate them by losing one of the two." / "A essência vai ficar presa neste equipamento. Depois, só dá para separar os dois perdendo um deles."
- [x] **Step 4: Tooltip.** The piece lists its sockets, "Essence: Slime" or "Empty socket" / "Encaixe vazio", with the effect; T1 says nothing. Same in Market offers, mail and storage. The essence's tooltip names its slot and "T2 or higher" / "T2 ou superior".
- [x] **Step 5:** Run the spec and `refinement-tooltip.spec.ts` → PASS; look at 360 px and desktop
- [x] **Step 6: Commit** `feat(inventory): use an essence on a piece`

### Task 7: The glow

**Files:**
- Modify: `town-scene.types.ts` (next to `VisibleRefinement`), `gear-merge.ts`, `character-rig.ts`, `party-arena.ts:25`, `town-roster.service.ts:164`, tournament views, `character-portrait.ts`, inventory icon CSS
- Test: create `apps/api/test/essence-glow-projection.test.js`, `gear-aura.spec.ts`

**Interfaces:**
- Produces: `VisibleEssence = Partial<Record<VisibleEquipmentSlot, 2 | 3 | 4 | 5>>` (the tier, only when socketed). Colours `#5fc46b`, `#6ea9ff`, `#b978ff`, `#e0ad45`, the same as the item names.

- [x] **Step 1: Write the failing tests:** the projection reaches portrait, town, arena and tournament, carries only the tier and never the essence id; a piece without essence adds no mesh; a gold-refined T3 with essence has the gold glint material **and** a blue aura; the aura follows the skeleton.
- [x] **Step 2: Run them** → FAIL
- [x] **Step 3: Implement.** A second shell of the same piece, pushed out along its normals, drawn from behind, additive and fading at the edge, pulsing on the page's shared clock. One material per colour. **Animated icon:** wherever a socketed piece shows its icon (bag, worn slots, Market, mail, storage, tooltip), it gets a pulsing outline and small sparkles crossing it in the tier colour. One shared component and one shared sprite, animated with `transform` and `opacity` only; it stands still under `prefers-reduced-motion`. A bag with 50 animated icons must not drop a frame on a mid-range phone.
- [x] **Step 4: Look and measure.** +0, silver and gold, with and without essence, T2 to T4, light and dark regions, at arena distance. A town with 40 fully socketed players loses at most 10% of its frame rate; otherwise the aura is drawn only for the nearest 15.
- [x] **Step 5: Commit** `feat(character): essence aura`

### Task 8: Measure, document, look

- [x] **Step 1: Full sets** at 45 in Kwaiouá 7, against the same character without essences: Dagger, Bow, Greatsword and Sword between +15% and +30% XP/h; Rod up to +45%. Above that, lower Opening Spear's Bleed first, then its 3×, and tell the user. → Opening Spear reduced to its Bleeds: +14, +35, +23, +22%; Rod +74% kept by the user (2026-12-24).
- [x] **Step 2: Staff** with Unicorn + Flaming Pound and Slime or Ranger: report the real number. Below +5%, bring the user options; do not invent an effect. → Measured: +2%, kept by the user.
- [x] **Step 3: Passages.** With the best T2 set at level 18, Kwaiouá 0 and 2 still kill the classes the monsters plan says they kill at 17, or cost at least 20% more potions than Wastelands 0. → Measured: Dagger, Bow and Rod stay open at 18, as they were without essences.
- [x] **Step 4: Tournament.** Mirror duels at 45, set against no set: the set wins less than 80%. → 82 to 98%: essences count in the tournament, the user's decision.
- [x] **Step 5: Run every test and validator named here again**, plus the frontend production build. No new failure against the setup list.
- [x] **Step 6: Play it** with `pnpm dev:local`: use an essence, wear the piece, see it in Others, use a granted skill in a Gambit, refine it, sell it, visit Dona Zefa for both choices.
- [x] **Step 7: Docs.** `STATUS.md`, `SPEC.md` (essences, Dona Zefa, Others), `ARCHITECTURE.md` (essence loadout in the snapshot, aura), `ENGINEERING_NOTES.md` (`instanceData.essences` must survive every item move).
- [x] **Step 8: Commit** `docs: essences`
