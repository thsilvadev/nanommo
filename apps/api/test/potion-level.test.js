// Potions have a level: small 1, medium 13, large 30. Battles never see a locked potion, so it is neither drunk nor
// settled; manual use is refused; the tournament ignores the level.
// Run: pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node apps/api/test/potion-level.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const shared = require('@nanommo/shared');
const { BattleService } = require('../dist/apps/api/src/modules/battle/battle.service');
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service');
const { InventoryService } = require('../dist/apps/api/src/modules/inventory/inventory.service');
const { courtesyInventory, tournamentActor } = require('../dist/apps/api/src/modules/tournament/tournament-loadout');
const { InventoryItem, GambitPage, MapKillCounter, EquippedItem, Character } = require('../dist/apps/api/src/database/entities');

const root = path.resolve(__dirname, '../../..');
const catalogue = JSON.parse(fs.readFileSync(path.join(root, 'items.json'), 'utf8'));
const byId = new Map(Object.values(catalogue).flat().map(item => [item.id, item]));
const bag = { pot_hp_medium: 5, pot_hp_small: 5 };

const drink = itemId => ({ conditions: [{ id: 'self_hp', params: { comparator: 'lt', unit: 'percent', value: 50 } }], action: { id: 'use_item', params: { itemId } } });
const gambit = () => ({ lines: [{ priority: 1, ...drink('pot_hp_medium') }, { priority: 2, ...drink('pot_hp_small') }, { priority: 3, conditions: [{ id: 'always' }], action: { id: 'attack' } }] });
const monster = { id: 'mon_slime', name: 'Slime', level: 1, hp: 10, atk: 1, matk: 0, def: 0, mdefPercent: 0, accuracy: 0, evasion: 0, critChance: 0, atkSpeedTicks: 99, moveSpd: 0, isAggressive: false, xpReward: 1, drops: [], gambit: [], damageTakenMultiplier: { melee: 1, ranged: 1, magic: 1 }, weight: 100 };
const food = { itemId: 'food_bread', hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, expiresAt: new Date(Date.now() + 3600000).toISOString() };
const snapshotFor = level => ({ level, hp: 100, sp: 100, maxHp: 1000, maxSp: 100, atk: 1000, matk: 0, def: 0, mdefPercent: 0, accuracy: 1000, evasion: 0, critChance: 0, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, agi: 5, dex: 5, luk: 5, attackSpeed: 100, castTimeReduction: 0, equippedWeaponTypes: [], skills: {}, skillDefs: {}, statusEffects: [], basicAttackRange: 0, basicAttackDamageType: 'melee', combatStyle: 'melee', moveSpeedBase: 50, foodBuffs: [{ ...food, remainingTicks: 7200 }], foodBuffTicksRemaining: 7200 });
const data = {
  getItems: () => catalogue, getItemById: id => byId.get(id) ?? null, getMapById: id => ({ id, type: 'grind', monsters: [] }),
  getMonstersInMap: () => [monster], getMonsterById: () => monster, getMonsterSkills: () => [], getStatusEffects: () => [],
  getGlobalItemDrops: () => ({ drops: [] }), getWeaponBaseAttackTicks: () => 6, getXpToNextLevel: () => 1000,
};

function catalogueLevels() {
  for (const resource of ['hp', 'sp']) {
    for (const [size, level] of [['small', 1], ['medium', 13], ['large', 30]]) assert.equal(byId.get(`pot_${resource}_${size}`).levelReq, level);
  }
}

function filter() {
  const items = Object.fromEntries(byId);
  const whole = { pot_hp_small: 2, pot_hp_medium: 3, pot_sp_large: 1, equip_body_phys_t2: 1 };
  // Gear has its own rule (checked when equipping): only drinks are hidden from a battle.
  assert.deepEqual(shared.usableInventory(whole, items, 12), { pot_hp_small: 2, equip_body_phys_t2: 1 });
  assert.deepEqual(shared.usableInventory(whole, items, 30), whole);
  assert.equal(Object.keys(whole).length, 4, 'the bag map is not changed');
}

async function solo() {
  const service = Object.create(BattleService.prototype);
  const queue = [];
  const character = { id: 'actor-1', currentMapId: 'map-test', status: 'grinding', hpCurrent: 100, spCurrent: 100, level: 12, str: 5, agi: 5, dex: 5, vit: 5, int: 5, luk: 5, statusEffects: [], activeFoodBuff: food, diet: [], dietLevels: {}, activeGambitPageId: 'page-1', lastGrindStance: 'hunting', encounterCycle: {}, gatheringCycle: {} };
  Object.assign(service, {
    characterRepo: { findOne: async () => character, save: async value => value },
    battleQueueRepo: { create: value => value, save: async value => { const saved = { id: `battle-${queue.length + 1}`, ...value }; queue.push(saved); return saved; }, findOne: async () => null },
    gambitPageRepo: { findOne: async () => gambit() },
    getBattleQueue: async () => [...queue],
    mapPresenceService: { countActiveGrinders: async () => 1 },
    equipmentService: { getEquipment: async () => [] },
    loadCombatantLoadout: async () => ({ weaponTypes: [], equipmentStats: { statBonus: {} }, skillDefs: {}, skills: {} }),
    buildCharacterSnapshot: async () => snapshotFor(character.level),
    buildInventoryMap: async () => ({ ...bag }),
    getOrCreateKillCounter: async () => ({ epoch: 0, mapKillCount: 0, perMonsterKillCount: {} }),
    getActiveDietFoodBuffs: () => [food],
    dataService: data, bullQueue: { add: async () => {} }, safePublishQueueUpdated: async () => {},
    logger: { log() {}, warn() {}, debug() {} },
  });
  await service.queueBattlesLocked(character.id, 1, false);
  const drunkIn = battle => battle.itemsConsumed.map(entry => entry.itemId);
  assert.deepEqual(drunkIn(queue[0]), ['pot_hp_small'], 'the medium line is skipped and the next one runs');
  // Flee settles "what the frozen inventory had minus what the replay left": a locked potion must be in neither.
  assert.deepEqual(queue[0].startingSnapshot.inventory, { pot_hp_small: 5 });

  const frozen = structuredClone(queue[0]);
  character.level = 13;
  await service.queueBattlesLocked(character.id, 2, false);
  assert.deepEqual(queue[0], frozen, 'the queued battle keeps what it was generated with');
  // What is left of the small ones after the queued drinks, and every medium one.
  assert.deepEqual(queue[1].startingSnapshot.inventory, { pot_hp_medium: 5, pot_hp_small: 5 - frozen.itemsConsumed[0].quantity });
  assert.equal(drunkIn(queue[1])[0], 'pot_hp_medium');
  const replay = shared.simulateBattleV2Solo(frozen.startingSnapshot.snapshot, monster, gambit(), frozen.seedUsed, { inventory: { ...frozen.startingSnapshot.inventory }, itemDefinitions: Object.fromEntries(byId) });
  assert.deepEqual(replay.itemsConsumed, frozen.itemsConsumed);
}

async function party() {
  const members = [{ id: 'low', level: 12 }, { id: 'high', level: 13 }];
  const characters = members.map(m => ({ ...m, name: m.id, hpCurrent: 100, spCurrent: 100, xp: 0, dietLevels: {}, diet: [], knownItemIds: [], lastGrindStance: 'hunting', activeGambitPageId: 'page-' + m.id }));
  let row;
  const repos = new Map([
    [InventoryItem, { findBy: async () => Object.entries(bag).map(([itemId, quantity]) => ({ itemId, quantity })) }],
    [GambitPage, { findOneBy: async () => gambit() }],
    [MapKillCounter, { findOneBy: async () => ({ epoch: 0, mapKillCount: 0 }), save: async v => v }],
    [EquippedItem, { findBy: async () => [] }],
    [Character, { save: async v => v, findOneByOrFail: async ({ id }) => characters.find(c => c.id === id) }],
  ]);
  const manager = {
    getRepository: entity => repos.get(entity) ?? { findOneBy: async () => null, create: v => v, save: async v => v },
    query: async (sql, args) => {
      if (sql.startsWith('INSERT INTO shared_battles')) row = { id: args[0], state: 'started', mapId: 'map-test', seed: args[3], revision: 1, startAt: new Date(args[4]), endAt: new Date(args[5]), snapshot: JSON.parse(args[6]), log: JSON.parse(args[7]), result: JSON.parse(args[8]) };
      return sql.startsWith('SELECT * FROM shared_battles') ? [row] : [];
    },
  };
  const removed = [];
  const service = Object.create(SharedBattleService.prototype);
  Object.assign(service, {
    battle: { buildCharacterSnapshot: async c => snapshotFor(c.level) }, data,
    inventory: { getItemCount: async (_id, itemId) => bag[itemId], removeItem: async (id, itemId, quantity) => removed.push([id, itemId, quantity]), canFitInventoryDrop: async () => false },
    quests: { recordBattleVictory: async () => {} },
  });
  const ctx = { party: { id: 'party', mapId: 'map-test', leaderCharacterId: 'low' }, characters, members: members.map((m, orderIndex) => ({ characterId: m.id, orderIndex })), manager, now: Date.now() };
  await service.start(ctx, { dueAt: new Date(), seed: 'potion-level' });
  const inventoryOf = id => row.snapshot.actors.find(a => a.id === id).inventory;
  assert.deepEqual(inventoryOf('low'), { pot_hp_small: 5 });
  assert.deepEqual(inventoryOf('high'), bag, 'each member is filtered by their own level');
  await service.resolve(ctx, row, async () => {});
  const drunk = id => removed.filter(entry => entry[0] === id).map(entry => entry[1]);
  assert.deepEqual(drunk('low'), ['pot_hp_small']);
  assert.deepEqual(drunk('high'), ['pot_hp_medium']);
}

async function manual() {
  const character = { id: 'c1', level: 12, hpCurrent: 10, spCurrent: 10, consumableCooldowns: {}, statusEffects: [], dietLevels: {} };
  const consumed = [];
  const manager = { getRepository: entity => entity === Character ? { findOne: async () => character, save: async v => v } : { createQueryBuilder: () => { const q = { where: () => q, andWhere: () => q, getOne: async () => null }; return q; } } };
  const service = Object.create(InventoryService.prototype);
  Object.assign(service, { dataService: data, getItemCount: async () => 1, getDerivedStatsForCharacter: async () => ({ maxHp: 1000, maxSp: 1000 }), removeItem: async (_id, itemId) => consumed.push(itemId) });
  const refused = { name: 'BadRequestException', message: 'You can drink this from level 13.' };
  await assert.rejects(service.useConsumable('c1', 'pot_hp_medium', manager), refused);
  await assert.rejects(service.validateQueuedConsumable('c1', 'pot_hp_medium', manager, Date.now()), refused);
  assert.deepEqual(consumed, []);
  character.level = 13;
  await service.useConsumable('c1', 'pot_hp_medium', manager);
  assert.deepEqual(consumed, ['pot_hp_medium']);
}

// A real tournament fight: a level 1 character's fighter drinks a large potion (level 30 outside the tournament).
function tournament() {
  assert.deepEqual(courtesyInventory(data, ['pot_hp_large', 'pot_sp_large']), { pot_hp_large: 4, pot_sp_large: 4 });
  const statuses = JSON.parse(fs.readFileSync(path.join(root, 'status_effects.json'), 'utf8')).statusEffects;
  const arena = { ...data, getSkillsForWeapon: () => [], getStatusEffects: () => statuses };
  const clone = (id, gambits, courtesy) => tournamentActor(arena, { id, name: id, kind: 'player', team: 'x', level: 1, locked: true, gear: [], mastery: [], gambits, courtesy, diet: [] }, 'seed:' + id);
  const hurt = [{ priority: 1, conditions: [{ id: 'self_hp', params: { comparator: 'lt', unit: 'percent', value: 99 } }], action: { id: 'use_item', params: { itemId: 'pot_hp_large' } }, enabled: true }];
  const attack = [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'attack' }, enabled: true }];
  const drinker = clone('low', hurt, ['pot_hp_large']), foe = clone('foe', attack, []);
  const result = shared.simulateBattleV2({
    version: 2, tournamentRulesVersion: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1,
    seed: 'cup:1', tickDurationMs: 500, maxTicks: 120,
    actors: [{ ...drinker, team: 'a', position: { row: 5, column: 4 }, snapshot: { ...drinker.snapshot, hp: 10 } },
      { ...foe, team: 'b', position: { row: 5, column: 5 } }],
    definitions: { items: Object.fromEntries(Object.keys(drinker.inventory).map(id => [id, data.getItemById(id)])), statuses: Object.fromEntries(statuses.map(s => [s.id, s])) },
  });
  assert.ok(result.events.some(e => e.action === 'use_item' && e.actorId === 'low' && e.payload.itemId === 'pot_hp_large'), 'the large potion is drunk');
}

(async () => {
  catalogueLevels(); filter(); await solo(); await party(); await manual(); tournament();
  console.log('potion-level: levels 1/13/30, solo and party skip locked potions, manual use refused, tournament free');
})().catch(error => { console.error(error); process.exitCode = 1; });
