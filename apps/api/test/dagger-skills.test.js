// Direct-execution Node test: `node apps/api/test/dagger-skills.test.js` (after building shared and api).
// The other Dagger skills: Blinkstrike's numbers, Deadly Poison, Venom Blade, Steal, Throatchaser, Sand in the Eyes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const { simulateBattleV2, simulateBattleV2Solo, BattleEngine, resolveRankScaledSkill, buildStealTable, stolenDrops } = shared;
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service');
const { InventoryService } = require('../dist/apps/api/src/modules/inventory/inventory.service');

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const trees = read('skill_trees.json');
const catalog = read('items.json');
const itemDefinitions = Object.fromEntries(Object.values(catalog).filter(Array.isArray).flat().map((item) => [item.id, item]));
const statuses = Object.fromEntries(read('status_effects.json').statusEffects.map((status) => [status.id, status]));
const catalogSkills = Object.fromEntries(trees.monsterSkills.map((skill) => [skill.id, skill]));
const monsters = read('monsters.json').monsters;
const dagger = Object.fromEntries(trees.trees.dagger.map((skill) => [skill.id, skill]));

// ---- fixtures ---------------------------------------------------------------------
const ranked = (id, rank = 1) => ({ ...resolveRankScaledSkill(dagger[id], rank), masteryRank: rank });
const own = (...skills) => { const map = Object.fromEntries(skills.map((s) => [s.id, s])); return { skills: map, skillDefs: map }; };
const stats = (o = {}) => ({
  hp: 100000, maxHp: 100000, sp: 1000, maxSp: 1000, atk: 20, matk: 20, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 800, statusEffects: [], passiveSkills: [], skills: {}, skillDefs: {},
  masteryEquipment: [{ slot: 'mainHand', category: 'dagger', twoHanded: false }], equippedWeaponTypes: ['dagger'], ...o,
});
const page = (...lines) => ({ lines: lines.map(([condition, action], i) => ({ id: `l${i}`, priority: i + 1, conditions: [typeof condition === 'string' ? { id: condition } : condition], action })) });
const use = (skillId) => ({ id: 'use_skill', params: { skillId } });
const throwAt = (itemId) => ({ id: 'use_item', params: { itemId, target: 'foe' } });
const ATTACK = { id: 'attack' };
const foeAlive = { id: 'foe_hp', params: { comparator: 'gt', unit: 'value', value: 0 } };
const hero = (o = {}, gambits = page(['always', ATTACK]), inventory = {}, id = 'c', row = 5) => ({ id, kind: 'character', team: 'a', position: { row, column: 4 }, snapshot: stats(o), gambits, inventory });
const monster = (o = {}, gambits = [], id = 'm', row = 5, extra = {}) => ({ id, definitionId: 'mon_slime', kind: 'monster', team: 'b', position: { row, column: 5 }, gambits, inventory: {}, attackIntervalTicks: 2, snapshot: stats(o), ...extra });
const monsterAttack = [{ condition: { type: 'always' }, action: { type: 'attack' } }];
const input = (actors, { seed = 's', maxTicks = 40, statusDefs = statuses, items = itemDefinitions, extraSkills = {} } = {}) => ({
  version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1,
  seed, tickDurationMs: 500, maxTicks, definitions: { items, skills: { ...catalogSkills, ...extraSkills }, statuses: statusDefs }, actors,
});
const fight = (actors, options) => simulateBattleV2(input(actors, options));
const of = (result, action, actorId = null) => result.events.filter((e) => e.action === action && (!actorId || e.actorId === actorId));
const uses = (result, skillId) => of(result, 'use_skill').filter((e) => e.payload.skillId === skillId);
const applied = (result, statusId, on = null) => of(result, 'status_apply').filter((e) => e.payload.statusId === statusId && (!on || e.targetIds[0] === on));
const ticksOf = (result, statusId, on) => of(result, 'status_tick').filter((e) => e.payload.statusId === statusId && e.targetIds[0] === on);
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---- catalogue --------------------------------------------------------------------
test('Blinkstrike: cooldown 60/50/40/30/20 ticks, SP 10/20/30/40/50', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((r) => [ranked('blinkstrike', r).cooldownTicks, ranked('blinkstrike', r).spCost]), [[60, 10], [50, 20], [40, 30], [30, 40], [20, 50]]);
});

test('Deadly Poison: recipe, shared super tonic cooldown, resale under its ingredients, offered to the Gambit and announced', () => {
  const item = itemDefinitions.deadly_poison;
  assert.equal(item.alchemyCategory, 'super_tonics');
  assert.equal(shared.consumableCooldownKey(item, item.id), 'item:super_tonic');
  const legal = (cooldowns) => shared.GambitEvaluator.isActionLegal({ id: 'use_item', params: { itemId: item.id } }, { hp: 1, maxHp: 1, sp: 0, cooldowns }, { [item.id]: 1 }, itemDefinitions);
  assert.deepEqual([legal({}), legal({ 'item:tonic': 5 }), legal({ 'item:super_tonic': 5 })], [true, true, false], 'it waits for the super tonics only');
  const recipe = read('alchemy_recipes.json').recipes.find((r) => r.id === 'deadly_poison');
  assert.equal(recipe.xpReward, 90);
  assert.deepEqual([recipe.category, recipe.requiredLevel, recipe.outputItemId, recipe.outputQuantity ?? 1, recipe.ingredients], ['super_tonics', 7, 'deadly_poison', 1, [{ itemId: 'mat_herbs', quantity: 4 }, { itemId: 'part_venomviper_common', quantity: 2 }]]);
  const data = { getItemById: (id) => itemDefinitions[id], getNpcVendor: () => read('npc_vendor.json'), getNpcCatalog: () => read('npc_catalog.json'), getAlchemyRecipes: () => read('alchemy_recipes.json') };
  const origin = shared.craftOriginFor(data, recipe, recipe.ingredients.map((r, slotIndex) => ({ ...r, slotIndex })));
  const ingredients = recipe.ingredients.reduce((n, r) => n + r.quantity * shared.catalogNpcPayment(data, r.itemId), 0);
  for (const metadata of [origin, null]) assert.ok(10 * shared.instanceNpcPayment(data, item.id, metadata) < ingredients, 'ten of them resell for less than what they are made of');
  assert.ok(read('craft_announcements.json').enabledItemIds.includes('deadly_poison'));
  for (const folder of ['svg', 'svg-noframe']) assert.ok(fs.existsSync(path.join(root, `apps/frontend/assets/ui/items/${folder}/consumables/deadly_poison.svg`)));
  for (const locale of ['en-US', 'pt-BR']) assert.ok(item.locales[locale].name && item.locales[locale].description);
});

test('Venom Blade and Blind: named, described, drawn and offered to Gambit conditions', () => {
  const conditions = read('gambit_catalog.json').conditions.filter((row) => /_(has|missing)_status$/.test(row.id));
  assert.equal(conditions.length, 6);
  for (const id of ['venom_blade', 'blind']) {
    assert.ok(statuses[id].description && statuses[id].locales['pt-BR'].description, id);
    assert.ok(fs.existsSync(path.join(root, `apps/frontend/assets/ui/status/${id}.svg`)), `${id} icon`);
    for (const condition of conditions) assert.ok(condition.params.find((p) => p.name === 'status').values.includes(id), `${condition.id} ${id}`);
  }
  assert.equal(statuses.blind.accuracyBonus, -40);
});

// ---- Deadly Poison ----------------------------------------------------------------
test('thrown at a foe: 10 every 10 ticks for 60 ticks, on the super tonic timer', () => {
  const result = fight([hero({}, page([foeAlive, throwAt('deadly_poison')]), { deadly_poison: 2 }), monster()], { maxTicks: 121 });
  const [thrown, ...more] = of(result, 'use_item');
  assert.deepEqual(more.map((e) => e.tick - thrown.tick), [120], 'one per 60 seconds');
  assert.deepEqual(thrown.payload.cooldown, { key: 'item:super_tonic', durationTicks: 120 });
  assert.deepEqual(ticksOf(result, 'poison', 'm').map((e) => [e.tick - thrown.tick, e.payload.damage]), [10, 20, 30, 40, 50, 60].map((t) => [t, 10]));
});

test('only a foe can be its target: not oneself, not an old line without a target, not from the bag', async () => {
  assert.ok(shared.itemTargetError('self', { id: 'always' }, itemDefinitions.deadly_poison));
  assert.ok(shared.itemTargetError('ally', { id: 'ally_hp' }, itemDefinitions.deadly_poison));
  assert.equal(shared.itemTargetError('foe', { id: 'foe_hp' }, itemDefinitions.deadly_poison), null);
  const old = fight([hero({}, page(['always', { id: 'use_item', params: { itemId: 'deadly_poison' } }]), { deadly_poison: 1 }), monster()]);
  assert.equal(of(old, 'use_item').length, 0);
  const state = { id: 'c', statusEffects: [], consumableCooldowns: {} };
  const manager = { getRepository: () => ({ findOne: async () => state, save: async (v) => v, createQueryBuilder: () => { const q = { where: () => q, andWhere: () => q, getOne: async () => null }; return q; } }) };
  const service = Object.create(InventoryService.prototype);
  Object.assign(service, { dataService: { getItemById: (id) => itemDefinitions[id] }, getItemCount: async () => 1, removeItem: async () => { throw new Error('nothing may be spent'); } });
  await assert.rejects(() => service.validateQueuedConsumable('c', 'deadly_poison', manager, 0), /foe/);
  await assert.rejects(() => service.useConsumable('c', 'deadly_poison', manager, 0), /foe/);
  assert.deepEqual(state.statusEffects, []);
});

// ---- a stronger poison ------------------------------------------------------------
const poisonOf = (dpt, o = {}) => ({ type: 'poison', appliedAtTick: 0, expiresAtTick: 15, nextDamageAtTick: 10, damageIntervalTicks: 10, damagePerTick: dpt, damageType: 'magic', hitsOnExpiry: true, ...o });
test('a stronger poison replaces a weaker one with its own full time, never the reverse, both ways', () => {
  const carried = (dpt) => fight([hero({}, page([foeAlive, throwAt('deadly_poison')]), { deadly_poison: 1 }), monster({ statusEffects: [poisonOf(dpt)] })], { maxTicks: 75 });
  const stronger = carried(5);
  assert.equal(applied(stronger, 'poison', 'm').length, 1);
  assert.deepEqual(ticksOf(stronger, 'poison', 'm').map((e) => e.payload.damage), [10, 10, 10, 10, 10, 10]);
  for (const dpt of [10, 55]) {
    const kept = carried(dpt);
    assert.equal(applied(kept, 'poison', 'm').length, 0, `${dpt} stays`);
    assert.deepEqual(ticksOf(kept, 'poison', 'm').map((e) => e.payload.damage), [dpt]);
  }
  // A monster's poison on the player: Greater Poison (95) takes over a Scorpion's (55), and not the other way.
  const sting = (damagePerTick) => ({ sting: { id: 'sting', target: 'foe', spCost: 0, cooldownTicks: 1000, baseCastTicks: 0, damageType: 'magical', effect: { type: 'apply_status', status: 'x', applyStatus: 'poison', statusDurationTicks: 60, damagePerTick } } });
  const stung = (mine, theirs) => { const skill = { sting: { ...sting(theirs).sting, effect: { applyStatus: 'poison', statusDurationTicks: 60, damagePerTick: theirs, dmgMult: 0 } } }; return fight([hero({ statusEffects: [poisonOf(mine, { expiresAtTick: 30 })] }, page()), monster(own(skill.sting), [{ condition: { type: 'always' }, action: { type: 'use_skill', skillId: 'sting' } }])], { extraSkills: skill }); };
  assert.equal(applied(stung(55, 95), 'poison', 'c').length, 1);
  assert.equal(applied(stung(95, 55), 'poison', 'c').length, 0);
});

test('battles frozen before this keep the first poison', () => {
  const old = { ...statuses, poison: { ...statuses.poison } }; delete old.poison.replacedByStronger;
  const result = fight([hero({}, page([foeAlive, throwAt('deadly_poison')]), { deadly_poison: 1 }), monster({ statusEffects: [poisonOf(5)] })], { statusDefs: old });
  assert.equal(applied(result, 'poison', 'm').length, 0);
});

// ---- Venom Blade ------------------------------------------------------------------
const bladeThenHit = page(['always', use('venom_blade')], ['always', ATTACK]);
test('Venom Blade spends one Deadly Poison for 600 ticks (5 minutes) and is skipped while the blade is still poisoned', () => {
  const result = fight([hero(own(ranked('venom_blade')), bladeThenHit, { deadly_poison: 5 }), monster()], { maxTicks: 599 });
  assert.equal(uses(result, 'venom_blade').length, 1);
  assert.equal(result.actorsAfter.c.inventory.deadly_poison, 4);
  assert.deepEqual(result.actorsAfter.c.itemsConsumed, [{ itemId: 'deadly_poison', quantity: 1 }]);
  assert.equal(result.actorsAfter.c.statusEffects.find((s) => s.type === 'venom_blade').expiresAtTick, uses(result, 'venom_blade')[0].tick + 600);
  assert.equal(uses(fight([hero(own(ranked('venom_blade')), bladeThenHit, { deadly_poison: 5 }), monster()], { maxTicks: 1260 }), 'venom_blade').length, 3);
});

test('without the item the line is skipped and the next one acts', () => {
  const result = fight([hero(own(ranked('venom_blade')), bladeThenHit), monster()]);
  assert.equal(uses(result, 'venom_blade').length, 0);
  assert.ok(of(result, 'attack', 'c').length > 0);
});

test('each landed blow has a 30% chance of 10/18/26/34/42 every 10 ticks for 60', () => {
  [10, 18, 26, 34, 42].forEach((damage, i) => {
    let blows = 0, procs = 0;
    for (let seed = 0; seed < 60; seed++) {
      const result = fight([hero(own(ranked('venom_blade', i + 1)), bladeThenHit, { deadly_poison: 1 }), monster()], { seed: `v${seed}`, maxTicks: 12 });
      const first = of(result, 'attack', 'c')[0];
      blows++; if (applied(result, 'poison', 'm').some((e) => e.tick === first.tick)) procs++;
    }
    assert.ok(procs / blows > 0.15 && procs / blows < 0.47, `${procs}/${blows}`);
    const long = fight([hero(own(ranked('venom_blade', i + 1)), bladeThenHit, { deadly_poison: 1 }), monster()], { maxTicks: 119 });
    const start = applied(long, 'poison', 'm')[0];
    const hits = ticksOf(long, 'poison', 'm').filter((e) => e.tick <= start.tick + 60);
    assert.deepEqual(hits.map((e) => [e.tick - start.tick, e.payload.damage]), [10, 20, 30, 40, 50, 60].map((t) => [t, damage]));
  });
});

test('a stronger poison already there is not weakened by the blade', () => {
  const result = fight([hero(own(ranked('venom_blade')), bladeThenHit, { deadly_poison: 1 }), monster({ statusEffects: [poisonOf(55, { expiresAtTick: 1000 })] })], { maxTicks: 100 });
  assert.equal(applied(result, 'poison', 'm').length, 0);
});

// ---- Steal ------------------------------------------------------------------------
const loot = [{ itemId: 'part_slime_common', weight: 0.05 }, { itemId: 'mat_herbs', weight: 0.01 }];
const stealing = page(['always', use('steal')], ['always', ATTACK]);
const thief = (rank = 1, o = {}, gambits = stealing, id = 'c', row = 5) => hero({ ...own(ranked('steal', rank)), ...o }, gambits, {}, id, row);
const victim = (o = {}, extra = {}) => monster(o, [], 'm', 5, { stealTable: loot, ...extra });
const rate = (rank, speed, foeSpeed, n = 3000) => {
  let ok = 0;
  for (let seed = 0; seed < n; seed++) ok += of(fight([thief(rank, { moveSpeed: speed, moveSpeedBase: speed }), victim({ moveSpeed: foeSpeed, moveSpeedBase: foeSpeed })], { seed: `r${seed}`, maxTicks: 1 }), 'steal').length;
  return ok / n;
};
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.012, `${actual} vs ${expected}`);
test('chance 2/3/4/5% plus 1% per 20 Move Speed over the target, never above 10%; cooldown 180/160/140/120', () => {
  near(rate(1, 50, 50), 0.02); near(rate(4, 50, 50), 0.05); near(rate(2, 90, 50), 0.05); near(rate(2, 69, 50), 0.03);
  near(rate(4, 400, 50), 0.10); near(rate(1, 10, 200), 0.02);
  assert.deepEqual([1, 2, 3, 4].map((r) => ranked('steal', r).cooldownTicks), [180, 160, 140, 120]);
});

test('once per monster, for the whole party; the line is then skipped', () => {
  let seen = 0;
  for (let seed = 0; seed < 200 && seen < 3; seed++) {
    const result = fight([thief(4, { moveSpeed: 400, moveSpeedBase: 400 }), thief(4, { moveSpeed: 400, moveSpeedBase: 400 }, stealing, 'd', 4), victim()], { seed: `o${seed}`, maxTicks: 600 });
    if (!of(result, 'steal').length) continue;
    seen++;
    assert.equal(of(result, 'steal').length, 1);
    const at = of(result, 'steal')[0].tick;
    assert.equal(uses(result, 'steal').filter((e) => e.tick > at).length, 0);
    assert.ok(of(result, 'attack').some((e) => e.tick > at));
  }
  assert.equal(seen, 3);
  assert.equal(uses(fight([thief(), monster()]), 'steal').length, 0, 'nothing to take: the line is skipped');
});

test('saving the Gambit cannot re-roll a steal: attempt N on a target gives the same result and item whenever it is cast', () => {
  // The same fight, with the steal held back by a threshold until some blows have landed.
  const later = page([{ id: 'foe_hp', params: { comparator: 'lt', unit: 'value', value: 99950 } }, use('steal')], ['always', ATTACK]);
  const outcome = (seed, gambits) => {
    const result = fight([thief(4, { moveSpeed: 400, moveSpeedBase: 400 }, gambits), victim()], { seed, maxTicks: 3000 });
    const [stolen] = of(result, 'steal');
    assert.ok(stolen, `${seed}: nothing stolen`);
    return { attempt: uses(result, 'steal').filter((e) => e.tick <= stolen.tick).length, itemId: stolen.itemId, tick: stolen.tick };
  };
  let moved = 0;
  for (let i = 0; i < 20; i++) {
    const now = outcome(`n${i}`, stealing), delayed = outcome(`n${i}`, later);
    assert.deepEqual([delayed.attempt, delayed.itemId], [now.attempt, now.itemId], `n${i}`);
    if (now.tick !== delayed.tick) moved++;
  }
  assert.ok(moved > 0, 'the delay really moved the casts');
});

test('the table: drop chances as weights, no equipment, essence or quest item', () => {
  const items = { ...itemDefinitions, essence_slime: { id: 'essence_slime', type: 'essence' } };
  for (const definition of monsters) {
    const table = buildStealTable({ ...definition, drops: [...definition.drops, { itemId: 'essence_slime', chance: 1 }, { itemId: 'quest_spring_flask', chance: 1 }] }, items);
    for (const row of table) {
      assert.ok(['monster_part', 'material', 'consumable', 'food'].includes(items[row.itemId].type) && !items[row.itemId].questOnly, `${definition.id} ${row.itemId}`);
      assert.ok(row.weight > 0);
    }
    for (const drop of definition.drops) if (['monster_part', 'material'].includes(items[drop.itemId]?.type) && !items[drop.itemId].questOnly) assert.equal(table.find((r) => r.itemId === drop.itemId).weight, drop.chance);
    const pool = definition.drops.find((d) => d.itemId === 'item_consumable_random_map_tier');
    if (pool) near(table.filter((r) => ['consumable', 'food'].includes(items[r.itemId].type)).reduce((n, r) => n + r.weight, 0), pool.chance);
  }
  const counts = {};
  for (let seed = 0; seed < 8000; seed++) for (const e of of(fight([thief(4, { moveSpeed: 400, moveSpeedBase: 400 }), victim()], { seed: `w${seed}`, maxTicks: 1 }), 'steal')) counts[e.payload.itemId] = (counts[e.payload.itemId] ?? 0) + 1;
  assert.ok(Math.abs(counts.part_slime_common / counts.mat_herbs - 5) < 1.5, JSON.stringify(counts));
});

test('a new encounter freezes the table on the monster and keeps the stolen item aside', () => {
  const slime = monsters.find((m) => m.id === 'mon_slime');
  const options = { inventory: {}, itemDefinitions, monsterSkillDefs: catalogSkills, statusEffectDefs: statuses };
  const snapshot = { ...stats({ ...own(ranked('steal', 4)), moveSpeed: 400, moveSpeedBase: 400, canMove: true }), characterId: 'c', characterName: 'c' };
  for (let seed = 0; seed < 200; seed++) {
    const run = simulateBattleV2Solo(snapshot, slime, stealing, `solo${seed}`, options);
    assert.deepEqual(run.v2Input.actors[1].stealTable, buildStealTable(slime, itemDefinitions));
    const stolen = run.log.events.find((e) => e.action === 'steal');
    if (!stolen) continue;
    assert.deepEqual(run.stolenItems, [stolen.itemId]);
    assert.equal(run.inventoryAfter[stolen.itemId], undefined, 'not usable before the fight is settled');
    return;
  }
  assert.fail('no steal in 200 fights');
});

test('kept by a living thief, never by a dead one', () => {
  const pocket = { hp: 5, stolenItems: ['mat_herbs'] };
  assert.deepEqual(stolenDrops(pocket), [{ itemId: 'mat_herbs', quantity: 1, stolen: true }]);
  assert.deepEqual(stolenDrops({ ...pocket, hp: 0 }), []);
});

test('party: the thief gets it, the normal drop roll is the same, a full bag discards it, death loses it', async () => {
  const slime = monsters.find((m) => m.id === 'mon_slime');
  const settle = async ({ stolen = [], hp = 100, full = false, escaped = false }) => {
    const service = Object.create(SharedBattleService.prototype), grants = [];
    const players = ['a', 'b'].map((id) => ({ id, kind: 'character', team: 'a', inventory: {}, snapshot: { level: 1, maxHp: 100, maxSp: 50, masteryEquipment: [] } }));
    const row = { id: 'battle', state: 'started', mapId: 'map_green_grounds_0', seed: 's', revision: 1, startAt: new Date(0), endAt: new Date(1000),
      snapshot: { balanceRulesVersion: 1, rewardSnapshot: { monsters: { mon_slime: slime }, items: catalog, globalItemDrops: [] }, actors: [...players, { id: 'monster:a:0', kind: 'monster', team: 'b', definitionId: 'mon_slime' }] },
      log: { outcome: 'win', durationTicks: 2, events: [], escapedActorIds: escaped ? ['monster:a:0'] : [], actorsAfter: Object.fromEntries(players.map((a) => [a.id, { hp: a.id === 'b' ? hp : 100, sp: 50, inventory: {}, statusEffects: [], cooldowns: {}, foodBuffs: [], ...(a.id === 'b' ? { stolenItems: stolen } : {}) }])) },
      result: { roster: [{ characterId: 'a', killIndex: 3 }] } };
    const repo = { save: async (x) => x, findOneBy: async () => null };
    const manager = { getRepository: () => repo, query: async (sql, args) => { if (sql.startsWith('SELECT * FROM shared_battles')) return row.state === 'started' ? [row] : []; if (sql.startsWith('UPDATE shared_battles SET state=')) row.state = args[1]; return []; } };
    Object.assign(service, {
      data: { getMonsterById: () => slime, getItems: () => catalog, getGlobalItemDrops: () => ({ drops: [] }), getXpToNextLevel: () => 1000 },
      inventory: { canFitInventoryDrop: async (id) => !(full && id === 'b'), addItem: async (id, itemId) => grants.push({ id, itemId }) },
      quests: { recordBattleVictory: async () => {} }, battle: { announceEscape: async () => {} },
    });
    const ctx = { characters: players.map((a) => ({ id: a.id, level: 1, xp: 0, unspentAttributePoints: 0, dietLevels: {}, knownItemIds: [] })), manager, now: 1000 };
    await service.resolve(ctx, row, async () => {});
    assert.equal(await service.resolve(ctx, row, async () => {}), false, 'a redelivered job grants nothing');
    return { grants };
  };
  const stolen = ['mat_bronze_ingot'];
  const plain = await settle({});
  const robbed = await settle({ stolen });
  assert.deepEqual(robbed.grants.filter((g) => g.itemId !== stolen[0]), plain.grants);
  assert.deepEqual(robbed.grants.filter((g) => g.itemId === stolen[0]), [{ id: 'b', itemId: stolen[0] }]);
  assert.deepEqual((await settle({ stolen, escaped: true })).grants, [{ id: 'b', itemId: stolen[0] }]);
  assert.ok(!(await settle({ stolen, full: true })).grants.some((g) => g.itemId === stolen[0]));
  assert.ok(!(await settle({ stolen, hp: 0 })).grants.some((g) => g.itemId === stolen[0]));
});

// ---- Throatchaser and Sand in the Eyes --------------------------------------------
const chances = (skillId, statusId, ticks) => {
  [0.40, 0.55, 0.70].forEach((chance, i) => {
    let ok = 0; const n = 1500;
    for (let seed = 0; seed < n; seed++) {
      const result = fight([hero(own(ranked(skillId, i + 1)), page(['always', use(skillId)])), monster()], { seed: `c${seed}`, maxTicks: 1 });
      const [event] = uses(result, skillId);
      assert.equal(event.payload.spSpent, 40);
      assert.equal(event.payload.cooldown.durationTicks, 41);
      const hit = applied(result, statusId, 'm').length;
      if (hit) { ok++; assert.equal(result.actorsAfter.m.statusEffects.find((s) => s.type === statusId).expiresAtTick, ticks); }
    }
    assert.ok(Math.abs(ok / n - chance) < 0.04, `${skillId} rank ${i + 1}: ${ok / n}`);
  });
  assert.equal(ranked(skillId).cooldownTicks, 40);
};
test('Throatchaser: 40/55/70% Silence for 10 ticks', () => chances('throatchaser', 'silence', 10));
test('Sand in the Eyes: 40/55/70% Blind for 12 ticks', () => chances('sand_in_the_eyes', 'blind', 12));

const sure = (id) => ({ ...ranked(id), effect: { ...ranked(id).effect, statusChanceByRank: [1] } });
test('Blind takes 40 Accuracy through the normal formula', () => {
  let normal = 0, blind = 0, total = 0;
  const seeing = { accuracy: 100 };
  // Evasion high enough that the two rates are not both at the 95% ceiling, where Blind would change nothing.
  const [clear, dark] = [100, 60].map((accuracy) => BattleEngine.calculateHitChance(accuracy, 100) / 100);
  assert.ok(clear - dark > 0.1, `${clear} vs ${dark}`);
  for (let seed = 0; seed < 800; seed++) {
    for (const blinded of [false, true]) {
      const result = fight([hero({ ...own(sure('sand_in_the_eyes')), evasion: 100 }, blinded ? page(['always', use('sand_in_the_eyes')]) : page()), monster(seeing, monsterAttack)], { seed: `b${seed}`, maxTicks: 8 });
      for (const e of of(result, 'attack', 'm')) { if (blinded) { blind += e.payload.hit ? 1 : 0; } else { normal += e.payload.hit ? 1 : 0; total++; } }
    }
  }
  assert.ok(Math.abs(normal / total - clear) < 0.03, `${normal / total}`);
  assert.ok(Math.abs(blind / total - dark) < 0.03, `${blind / total}`);
});

test('Silence cancels a monster cast and an escape being prepared', () => {
  const bolt = { id: 'bolt', target: 'foe', spCost: 0, cooldownTicks: 0, baseCastTicks: 8, ranged: true, maxRange: 9, damageType: 'magical', effect: { type: 'magic_damage' } };
  const casting = fight([hero(own(sure('throatchaser')), page(['foe_casting', use('throatchaser')])), monster(own(bolt), [{ condition: { type: 'always' }, action: { type: 'use_skill', skillId: 'bolt' } }])], { extraSkills: { bolt }, maxTicks: 12 });
  assert.equal(of(casting, 'cast_interrupted', 'm')[0].payload.cause, 'silence');
  assert.equal(uses(casting, 'bolt').length, 0);
  // The throw takes two ticks here, so the monster has started to prepare when it lands.
  const slow = { ...sure('throatchaser'), baseCastTicks: 2 };
  const fleeing = fight([hero(own(slow), page(['always', use('throatchaser')])), monster({}, [{ condition: { type: 'always' }, action: { type: 'flee', prepareTicks: 6 } }])], { maxTicks: 10 });
  assert.equal(of(fleeing, 'flee_start', 'm').length, 1);
  assert.equal(of(fleeing, 'flee_cancel', 'm')[0].payload.cause, 'silence');
  assert.equal(of(fleeing, 'flee_success', 'm').length + of(fleeing, 'flee_fail', 'm').length, 0);
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); } catch (error) { failed++; console.error(`FAIL ${name}\n  ${String(error.message).split('\n').slice(0, 6).join('\n  ')}`); }
  }
  console.log(`dagger-skills: ${tests.length - failed}/${tests.length} passed`);
  if (failed) process.exitCode = 1;
})();
