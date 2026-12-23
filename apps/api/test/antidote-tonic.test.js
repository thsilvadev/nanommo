// Direct-execution Node test: `node apps/api/test/antidote-tonic.test.js` (after building shared and api).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { BattleEngine, simulateBattleV2, simulateBattleV2Solo, consumableCooldownKey, persistStatusEffectsAtCheckpoint, statusEffectsForBattle } = require(path.join(root, 'packages/shared/dist/battle-engine'));
const { InventoryService } = require('../dist/apps/api/src/modules/inventory/inventory.service');
const { Character } = require('../dist/apps/api/src/database/entities/character.entity');

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const itemDefinitions = Object.fromEntries(Object.values(read('items.json')).flat().filter((row) => row && row.id).map((row) => [row.id, row]));
const monsterSkillDefs = Object.fromEntries(read('skill_trees.json').monsterSkills.map((skill) => [skill.id, skill]));
const statusEffectDefs = Object.fromEntries(read('status_effects.json').statusEffects.map((status) => [status.id, status]));
const scorpion = read('monsters.json').monsters.find((monster) => monster.id === 'mon_sandscorpion');
const antidote = itemDefinitions.antidote;

// Catalogues and cooldown category.
assert.equal(consumableCooldownKey(antidote, 'antidote'), 'item:tonic');
for (const id of ['elixir_greater', 'pot_hp_small', 'pot_sp_large']) assert.equal(consumableCooldownKey(itemDefinitions[id], id), 'item:potion', id);
assert.equal(consumableCooldownKey({ type: 'consumable', effect: { type: 'cure_status' } }, 'x'), 'item:potion', 'without a category the effect type still decides');
assert.equal(antidote.alchemyCategory, 'tonics');
assert.equal(read('alchemy_recipes.json').recipes.find((row) => row.id === 'antidote').category, 'tonics');
assert.equal(antidote.cooldownInSeconds, 10);
assert.equal(antidote.sellPriceToVendor, 50);
assert.deepEqual(antidote.effect, { type: 'cure_status', status: 'poison', grantStatus: 'antidote_ward', durationSeconds: 180 });
const ward = statusEffectDefs.antidote_ward;
assert.deepEqual([ward.stackable, ward.reapplication, ward.statusDurationTicks, ward.polarity, ward.blocksStatuses], [false, 'refresh', 360, 'buff', ['poison']]);
const vendors = [read('npc_vendor.json'), ...read('npc_catalog.json').npcs.map((npc) => npc.vendor).filter(Boolean)];
const prices = vendors.flatMap((vendor) => vendor.sellStock ?? []).filter((stock) => stock.itemId === 'antidote').map((stock) => stock.price);
assert.deepEqual(prices, [60, 60]);

// Every status a tonic grants can be asked about in a Gambit.
const statusConditions = read('gambit_catalog.json').conditions.filter((row) => /_(has|missing)_status$/.test(row.id));
assert.equal(statusConditions.length, 6);
const granted = Object.values(itemDefinitions).filter((item) => item.alchemyCategory === 'tonics').map((item) => item.effect.grantStatus ?? item.effect.status);
assert.ok(granted.includes('antidote_ward'));
for (const condition of statusConditions) {
  const values = condition.params.find((param) => param.name === 'status').values;
  for (const status of granted) assert.ok(values.includes(status), `${condition.id} offers ${status}`);
}

// A shared timer is as long as its longest item, whatever the order of the items.
const { combatCooldownDurations } = require(path.join(root, 'packages/shared/dist/battle-engine'));
const short = { ...antidote, id: 'short', cooldownInSeconds: 10 };
const long = { ...antidote, id: 'long', cooldownInSeconds: 30 };
for (const items of [{ short, long }, { long, short }]) assert.equal(combatCooldownDurations({}, items)['item:tonic'], 60, Object.keys(items).join(','));

// The NPC pays 20g per Antidote, and a crafted batch of 10 resells for less than the Venom Sac it used.
const { catalogNpcPayment, instanceNpcPayment, craftOriginFor } = require(path.join(root, 'packages/shared/dist'));
const data = { getItemById: (id) => itemDefinitions[id], getNpcVendor: () => read('npc_vendor.json'), getNpcCatalog: () => read('npc_catalog.json'), getAlchemyRecipes: () => read('alchemy_recipes.json') };
assert.equal(catalogNpcPayment(data, 'antidote'), 20);
const antidoteRecipe = data.getAlchemyRecipes().recipes.find((row) => row.id === 'antidote');
const crafted = craftOriginFor(data, antidoteRecipe, antidoteRecipe.ingredients.map((req, slotIndex) => ({ ...req, slotIndex })));
const batchPayment = antidoteRecipe.outputQuantity * instanceNpcPayment(data, 'antidote', crafted);
assert.ok(batchPayment > 0 && batchPayment < catalogNpcPayment(data, 'part_venomviper_common'), `10 crafted antidotes pay ${batchPayment}`);

// A target that never attacks.
function hero(overrides = {}) {
  const derived = BattleEngine.calculateDerivedStats(10, { str: 1, agi: 1, dex: 1, vit: 1, int: 1, luk: 0 }, {});
  return {
    elementalRulesVersion: 1, ...derived, hp: 100000, maxHp: 100000, sp: 0, maxSp: 0, mdefPercent: 0, luk: 0, characterId: 'c', characterName: 'c',
    moveSpeed: 0, moveSpeedBase: 0, canMove: false, basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee',
    statusEffects: [], skills: {}, skillDefs: {}, masteryEquipment: [], equippedWeaponTypes: [], ...overrides,
  };
}
const drink = { lines: [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'use_item', params: { itemId: 'antidote' } } }] };
const options = (extra = {}) => ({ monsterSkillDefs, statusEffectDefs, itemDefinitions, stopAfterTick: 400, ...extra });
const poisoned = (events, actorId = 'c') => events.some((e) => e.action === 'status_apply' && e.payload.statusId === 'poison' && e.targetIds[0] === actorId);
const has = (statuses, id) => statuses.some((status) => status.type === id);

// In battle: one drink cures, wards, and uses the tonic timer only.
const poison = { type: 'poison', appliedAtTick: 0, expiresAtTick: 60, nextDamageAtTick: 10, damageIntervalTicks: 10, damagePerTick: 13, damageType: 'magic', hitsOnExpiry: true };
const onPoison = { lines: [{ priority: 1, conditions: [{ id: 'self_has_status', params: { status: 'poison' } }], action: { id: 'use_item', params: { itemId: 'antidote' } } }] };
const dummy = { id: 'dummy', name: 'dummy', level: 1, hp: 1000, atk: 1, def: 0, moveSpd: 0, moveSpeedBase: 0, atkSpeedTicks: 10, gambit: [] };
const first = simulateBattleV2Solo(hero({ statusEffects: [poison] }), dummy, onPoison, 'drink', options({ inventory: { antidote: 2 }, stopAfterTick: 8 }));
const use = first.v2Result.events.find((e) => e.action === 'use_item');
assert.ok(use, 'the Gambit drinks the Antidote');
assert.deepEqual(use.payload.cooldown, { key: 'item:tonic', durationTicks: 20 });
assert.equal(first.cooldownsAfter['item:potion'] ?? 0, 0);
assert.equal(has(first.statusEffectsAfter, 'poison'), false);
assert.equal(first.statusEffectsAfter.find((s) => s.type === 'antidote_ward').expiresAtTick, use.tick + 360);
assert.deepEqual(first.itemsConsumed, [{ itemId: 'antidote', quantity: 1 }]);

// With the ward no scorpion poisons; the same seeds without it do.
const wardInBattle = { type: 'antidote_ward', appliedAtTick: 0, expiresAtTick: 1000 };
let without = 0;
for (let seed = 0; seed < 30; seed++) {
  const run = (statusEffects) => simulateBattleV2Solo(hero({ statusEffects }), scorpion, { lines: [] }, `ward:${seed}`, options());
  if (poisoned(run([]).v2Result.events)) without++;
  const warded = run([{ ...wardInBattle }]);
  assert.equal(poisoned(warded.v2Result.events), false, `seed ${seed}`);
  assert.equal(has(warded.statusEffectsAfter, 'poison'), false, `seed ${seed}`);
}
assert.ok(without > 0, 'the same scorpion seeds poison without the ward');

// Party: the ward protects only who drank it.
let allyPoisoned = 0;
for (let seed = 0; seed < 60; seed++) {
  const solo = simulateBattleV2Solo(hero({ statusEffects: [{ ...wardInBattle }] }), scorpion, { lines: [] }, `party:${seed}`, options()).v2Input;
  const [warded, foe] = [solo.actors.find((a) => a.id === 'c'), solo.actors.find((a) => a.kind === 'monster')];
  const ally = { ...warded, id: 'ally', name: 'ally', position: { row: 6, column: 0 }, snapshot: { ...warded.snapshot, statusEffects: [] } };
  const events = simulateBattleV2({ ...solo, maxTicks: 400, actors: [warded, ally, foe] }).events;
  assert.equal(poisoned(events, 'c'), false, `party seed ${seed}`);
  if (poisoned(events, 'ally')) allyPoisoned++;
}
assert.ok(allyPoisoned > 0, 'the ally without the ward can be poisoned');

// A battle queued before this change keeps the frozen old definition: potion timer, no ward.
const oldAntidote = { ...antidote, alchemyCategory: 'potions', effect: { type: 'cure_status', status: 'poison' } };
const old = simulateBattleV2Solo(hero({ statusEffects: [poison] }), dummy, onPoison, 'old', options({ inventory: { antidote: 1 }, itemDefinitions: { antidote: oldAntidote }, stopAfterTick: 8 }));
assert.deepEqual(old.v2Result.events.find((e) => e.action === 'use_item').payload.cooldown, { key: 'item:potion', durationTicks: 20 });
assert.equal(has(old.statusEffectsAfter, 'antidote_ward'), false);

// Drunk outside battle.
(async () => {
  const now = Date.parse('2026-12-23T12:00:00.000Z');
  const potionLock = new Date(now + 60_000).toISOString();
  const state = { character: { id: 'c', statusEffects: [{ type: 'poison' }], consumableCooldowns: { 'item:potion': potionLock } } };
  const manager = { getRepository: (entity) => entity === Character ? { findOne: async () => state.character, save: async (value) => value } : { createQueryBuilder: () => { const query = { where: () => query, andWhere: () => query, getOne: async () => null }; return query; } } };
  const svc = Object.create(InventoryService.prototype);
  svc.dataService = { getItemById: (id) => itemDefinitions[id] };
  svc.getItemCount = async () => 1;
  svc.removeItem = async () => {};
  await svc.validateQueuedConsumable('c', 'antidote', manager, now);
  await svc.useConsumable('c', 'antidote', manager, now);
  const expiresAt = new Date(now + 180_000).toISOString();
  assert.deepEqual(state.character.statusEffects, [{ type: 'antidote_ward', sourceSkillId: 'antidote', sourceActor: 'character', expiresAt }]);
  assert.equal(state.character.consumableCooldowns['item:tonic'], new Date(now + 10_000).toISOString());
  assert.equal(state.character.consumableCooldowns['item:potion'], potionLock);
  await assert.rejects(() => svc.validateQueuedConsumable('c', 'antidote', manager, now), /cooldown/);

  // Outside battle the category comes from the same rule the battle uses.
  const itemsForRule = {
    purge: { id: 'purge', type: 'consumable', effect: { type: 'cure_status', status: 'poison' } },
    trinket: { id: 'trinket', type: 'consumable', effect: { type: 'nothing' } },
  };
  state.character = { id: 'c', statusEffects: [], consumableCooldowns: { 'item:potion': potionLock } };
  svc.dataService = { getItemById: (id) => itemsForRule[id] };
  await assert.rejects(() => svc.validateQueuedConsumable('c', 'purge', manager, now), /cooldown/);
  await assert.rejects(() => svc.useConsumable('c', 'purge', manager, now), /cooldown/);
  state.character = { id: 'c', statusEffects: [], consumableCooldowns: {} };
  await svc.useConsumable('c', 'trinket', manager, now);
  assert.deepEqual(state.character.consumableCooldowns, {}, 'no cooldown configured, no key');
  await svc.useConsumable('c', 'purge', manager, now);
  assert.deepEqual(state.character.consumableCooldowns, { 'item:potion': new Date(now + 10_000).toISOString() });
  state.character = { id: 'c', statusEffects: [{ type: 'antidote_ward', sourceSkillId: 'antidote', sourceActor: 'character', expiresAt }], consumableCooldowns: {} };
  svc.dataService = { getItemById: (id) => itemDefinitions[id] };

  // Carried into a poisonous fight, and on to the next one.
  const fightAt = (startsAt, statuses, seed, ticks) => simulateBattleV2Solo(hero({ statusEffects: statusEffectsForBattle(statuses, startsAt) }), scorpion, { lines: [] }, seed, options({ stopAfterTick: ticks }));
  const start = now + 60_000;
  const fight = fightAt(start, state.character.statusEffects, 'carried', 100);
  assert.equal(poisoned(fight.v2Result.events), false);
  const end = start + 101 * 500;
  const saved = persistStatusEffectsAtCheckpoint(fight.statusEffectsAfter, 100, end);
  assert.equal(saved.find((s) => s.type === 'antidote_ward').expiresAt, expiresAt);
  assert.equal(statusEffectsForBattle(saved, end)[0].expiresAtTick, (180_000 - (end - now)) / 500);
  assert.equal(has(statusEffectsForBattle(saved, now + 181_000), 'antidote_ward'), false);

  // A fight that outlasts the ward: protected until the 3 minutes end, unprotected right after.
  const lateStart = now + 170_000; // 20 ticks of ward left
  let after = 0;
  for (let seed = 0; seed < 30; seed++) {
    const events = fightAt(lateStart, saved, `late:${seed}`, 400).v2Result.events;
    const applied = events.find((e) => e.action === 'status_apply' && e.payload.statusId === 'poison');
    if (applied) { assert.ok(applied.tick >= 20, `seed ${seed}: poisoned at tick ${applied.tick} under the ward`); after++; }
  }
  assert.ok(after > 0, 'poison lands once the ward is over');
  console.log('antidote-tonic: passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
