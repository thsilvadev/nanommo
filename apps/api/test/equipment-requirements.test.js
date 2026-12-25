// Gear levels and STR for heavy gear: catalogue, the shared rule, the three server checks and the Oracle respec.
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const shared = require('@nanommo/shared');
const { unmetEquipmentRequirement } = shared;
const { EquipmentService } = require('../dist/apps/api/src/modules/equipment/equipment.service.js');
const { TournamentService } = require('../dist/apps/api/src/modules/tournament/tournament.service.js');
const { TownService } = require('../dist/apps/api/src/modules/town/town.service.js');
const { InventoryService } = require('../dist/apps/api/src/modules/inventory/inventory.service.js');
const { CharacterService } = require('../dist/apps/api/src/modules/character/character.service.js');
const { recipeVersion } = require('../dist/apps/api/src/modules/town/recipe-version.js');
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service.js');

const root = path.resolve(__dirname, '../../..');
const catalogue = JSON.parse(fs.readFileSync(path.join(root, 'items.json'), 'utf8'));
const equipment = catalogue.equipment;
const byId = new Map(Object.values(catalogue).flat().map(item => [item.id, item]));
const data = { getItemById: id => byId.get(id) ?? null, getItems: () => catalogue, getMapById: () => ({ id: 'map_town', type: 'town', npcIds: ['oracle'] }) };

function catalogueRules() {
  const levels = { 1: 1, 2: 18, 3: 35, 4: 50 };
  const heavy = { equip_body_phys: [9, 30, 60, 90], equip_shield: [9, 30, 60, 90], equip_head_phys: [7, 14, 26, 38], equip_cape_phys: [7, 14, 26, 38] };
  for (const item of equipment) {
    assert.equal(item.levelReq, levels[item.tier], item.id + ' levelReq');
    const row = heavy[item.id.replace(/_t\d$/, '')];
    assert.equal(item.strReq, row ? row[item.tier - 1] : undefined, item.id + ' strReq');
  }
  assert.equal(equipment.filter(item => item.strReq).length, 16);
  // The row under the description shows the requirement; a number written into the text goes stale.
  const texts = item => [item.description, item.descriptionPt, ...Object.values(item.locales ?? {}).map(locale => locale.description)].filter(Boolean);
  for (const item of equipment) for (const text of texts(item)) assert.doesNotMatch(text, /(level|nível)\s*\d/i, item.id);
}

function helper() {
  const item = { levelReq: 18, strReq: 30 };
  assert.equal(unmetEquipmentRequirement(item, { level: 17, str: 5 }), 'level');
  assert.equal(unmetEquipmentRequirement(item, { level: 18, str: 29 }), 'str');
  assert.equal(unmetEquipmentRequirement(item, { level: 18, str: 30 }), null);
  assert.equal(unmetEquipmentRequirement({}, { level: 1, str: 5 }), null);
}

const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => row[key] === value);
let seq = 0;
function repo(rows, prefix) {
  return {
    findOne: async ({ where }) => rows.find(r => matches(r, where)) ?? null,
    findOneBy: async where => rows.find(r => matches(r, where)) ?? null,
    find: async ({ where } = {}) => rows.filter(r => matches(r, where)).sort((a, b) => a.slotIndex - b.slotIndex),
    findBy: async where => rows.filter(r => [where].flat().some(w => matches(r, w))),
    count: async ({ where } = {}) => rows.filter(r => matches(r, where)).length,
    save: async row => { const i = rows.findIndex(x => x.id === row.id); if (i >= 0) rows[i] = row; else rows.push(row); return row; },
    create: row => ({ id: `${prefix}-${seq++}`, ...row }),
    delete: async id => { const i = rows.findIndex(x => x.id === id); if (i >= 0) rows.splice(i, 1); },
  };
}

async function equipChecksBaseStr() {
  // 29 base STR plus gear STR is still 29.
  const character = { id: 'c1', level: 40, str: 29, status: 'town' };
  const worn = [{ id: 'eq-ring', characterId: 'c1', slot: 'accessoryLeft', itemId: 'equip_accessory_sor_t1', instanceData: { rolledAttribute: 'STR', rolledValue: 50 } }];
  const bag = [{ id: 'inv-armor', characterId: 'c1', location: 'inventory', slotIndex: 0, itemId: 'equip_body_phys_t2', quantity: 1 }];
  const service = new EquipmentService(repo(worn, 'eq'), { findOne: async () => character, save: async row => row }, {}, repo(bag, 'inv'),
    { findOne: async () => null }, data, { runFutureCombatMutation: async (_id, mutate) => mutate() });
  await assert.rejects(service.equipItem('c1', 'body', 'equip_body_phys_t2', 'inv-armor'), { message: 'You need 30 STR to wear this.' });
  character.level = 17;
  await assert.rejects(service.equipItem('c1', 'body', 'equip_body_phys_t2', 'inv-armor'), /below requirement 18/);
  character.level = 18; character.str = 30;
  await service.equipItem('c1', 'body', 'equip_body_phys_t2', 'inv-armor');
  assert.equal(worn.find(r => r.slot === 'body').itemId, 'equip_body_phys_t2');
}

async function partyEquipChecks() {
  const character = { id: 'c1', level: 18, str: 29 };
  const bag = [{ id: 'inv-armor', characterId: 'c1', location: 'inventory', slotIndex: 0, itemId: 'equip_body_phys_t2', quantity: 1 }];
  const worn = [];
  const repos = { Character: { ...repo([character], 'c'), save: async row => row }, EquippedItem: repo(worn, 'eq'), InventoryItem: repo(bag, 'inv') };
  const service = Object.create(SharedBattleService.prototype);
  service.data = data; service.inventory = {};
  const ctx = { now: Date.now(), manager: { getRepository: entity => repos[entity.name] } };
  const intent = { characterId: 'c1', kind: 'equip', payload: { slot: 'body', itemId: 'equip_body_phys_t2' } };
  await assert.rejects(service.apply(ctx, intent), { name: 'BadRequestException', message: 'You need 30 STR to wear this.' });
  character.level = 17;
  await assert.rejects(service.apply(ctx, intent), { name: 'BadRequestException', message: 'Character level 17 is below requirement 18' });
  character.level = 18; character.str = 30;
  await service.apply(ctx, intent);
  assert.equal(worn[0].itemId, 'equip_body_phys_t2');
}

function tournamentChecks() {
  const service = new TournamentService({}, {}, data, {}, {});
  const options = [{ id: 'armor', slot: 'body', itemId: 'equip_body_phys_t2', location: 'inventory' }];
  const pick = [{ id: 'armor', slot: 'body' }];
  assert.throws(() => service.validateGear(options, pick, { level: 17, str: 30 }), /Invalid equipment selection/);
  assert.throws(() => service.validateGear(options, pick, { level: 18, str: 29 }), /Invalid equipment selection/);
  assert.equal(service.validateGear(options, pick, { level: 18, str: 30 }).length, 1);
  // Already saved, or worn: the rule applied when it was chosen.
  assert.equal(service.validateGear(options, pick, { level: 1, str: 5 }, new Set(['armor'])).length, 1);
  assert.equal(service.validateGear([{ ...options[0], location: 'equipped' }], pick, { level: 1, str: 5 }).length, 1);
}

async function tournamentSaveKeepsSavedChoice() {
  const rows = [{ id: 'armor', characterId: 'hero', location: 'inventory', itemId: 'equip_body_phys_t2', quantity: 1 }];
  let written;
  const manager = {
    getRepository: entity => entity.name === 'InventoryItem' ? repo(rows, 'inv') : repo([], 'eq'),
    query: async (sql, params) => {
      if (/FROM characters/.test(sql)) return [{ level: 10, str: 5 }];
      if (/SELECT gear, courtesy, diet/.test(sql)) return [{ gear: [{ id: 'armor', slot: 'body', itemId: 'equip_body_phys_t2' }], courtesy: [], diet: [] }];
      if (/INSERT INTO tournament_setups/.test(sql)) { written = JSON.parse(params[1]); return []; }
      if (/clock_timestamp/.test(sql)) return [{ now: new Date() }];
      return [];
    },
  };
  const service = new TournamentService({ transaction: async run => run(manager) }, {}, data, {}, {});
  await service.saveSetup('hero', { gear: [{ id: 'armor', slot: 'body' }], diet: [] });
  assert.equal(written[0].id, 'armor');
}

function respecHarness({ freeSlots, pending = null, str = 60, data: catalogueData = data }) {
  const state = {
    character: { id: 'c1', userId: 'u1', level: 40, str, agi: 5, dex: 5, vit: 5, int: 5, luk: 5, unspentAttributePoints: 0, status: 'town', currentMapId: 'map_town', pendingMapTransition: null, travelIntent: null, pendingEquipmentChanges: pending, hpCurrent: 100000, spCurrent: 100000 },
    worn: [
      { id: 'eq-head', characterId: 'c1', slot: 'head', itemId: 'equip_head_phys_t2', instanceData: { refinementLevel: 3 } },
      { id: 'eq-body', characterId: 'c1', slot: 'body', itemId: 'equip_body_phys_t2', instanceData: { refinementLevel: 5 } },
      { id: 'eq-off', characterId: 'c1', slot: 'offHand', itemId: 'equip_shield_t2', instanceData: null },
      { id: 'eq-main', characterId: 'c1', slot: 'mainHand', itemId: 'equip_sword_t2', instanceData: null },
    ],
    bag: Array.from({ length: 50 - freeSlots }, (_, i) => ({ id: `junk-${i}`, characterId: 'c1', location: 'inventory', slotIndex: i, itemId: 'junk', quantity: 1 })),
    soulTokens: 1000,
  };
  // Outside `state`: a failed transaction restores it, which would hide that the debit ran.
  const calls = { soulTokens: 0 };
  const characters = { findOne: async () => state.character, save: async row => row };
  const manager = {
    getRepository: entity => entity.name === 'Character' ? characters : entity.name === 'EquippedItem' ? repo(state.worn, 'eq') : repo(state.bag, 'inv'),
    query: async (sql, params) => {
      if (/inventory_extra_slots/.test(sql)) return [{ inventory_extra_slots: 0, warehouse_extra_slots: 0, gambit_extra_pages: 0 }];
      if (/soul_tokens/.test(sql)) { calls.soulTokens++; if (state.soulTokens < params[1]) return []; state.soulTokens -= params[1]; return [{ soul_tokens: state.soulTokens }]; }
      return [];
    },
  };
  // A transaction that fails leaves no trace.
  characters.manager = {
    transaction: async run => {
      const before = structuredClone(state);
      try { return await run(manager); } catch (error) { Object.assign(state, before); throw error; }
    },
  };
  const inventory = new InventoryService({ ...repo(state.bag, 'inv'), manager }, characters, catalogueData);
  const characterService = {
    getDerivedStatsForCharacter: async () => ({ maxHp: 500, maxSp: 50 }),
    getCharacterDtoById: async () => ({ ...state.character }),
  };
  const town = new TownService(characters, {}, catalogueData, inventory, characterService, { runFutureCombatMutation: async (_id, mutate) => mutate() });
  return { town, state, calls };
}

async function respec() {
  {
    const h = respecHarness({ freeSlots: 3 });
    const result = await h.town.respecAtOracle('c1');
    assert.equal(result.soulTokens, 400);
    assert.equal(result.refundedAttributePoints, 55);
    assert.equal(h.state.character.str, 5);
    assert.deepEqual(h.state.worn.map(r => r.slot), ['mainHand']);
    const moved = h.state.bag.filter(r => r.itemId !== 'junk');
    assert.deepEqual(moved.map(r => [r.itemId, r.instanceData]).sort(), [
      ['equip_body_phys_t2', { refinementLevel: 5 }], ['equip_head_phys_t2', { refinementLevel: 3 }], ['equip_shield_t2', null],
    ]);
    // A second click has nothing to reset: no charge.
    await assert.rejects(h.town.respecAtOracle('c1'), { message: 'Your attributes are already at 5.' });
    assert.equal(h.state.soulTokens, 400);
  }
  {
    const h = respecHarness({ freeSlots: 2 });
    const before = structuredClone(h.state);
    await assert.rejects(h.town.respecAtOracle('c1'), { name: 'BadRequestException', message: 'Free 1 more bag slot first. Heavy gear goes to your bag when attributes reset.' });
    assert.deepEqual(h.state, before);
    assert.equal(h.calls.soulTokens, 0, 'the bag is checked before the Soul Tokens are touched');
  }
  {
    // Three free slots hold the three pieces, but a running craft needs one of them for its output.
    const recipe = require(path.join(root, 'cooking_recipes.json')).recipes.find(r => r.id === 'bread');
    const h = respecHarness({ freeSlots: 3, data: { ...data, getCookingRecipes: () => ({ recipes: [recipe] }), getNpcCatalog: () => ({ npcs: [] }), getNpcVendor: () => [], getAlchemyRecipes: () => ({ recipes: [] }), getBlacksmithRecipes: () => ({ recipes: [] }) } });
    h.state.bag[0] = { ...h.state.bag[0], itemId: 'mat_wheat', quantity: 2 };
    h.state.character.cookingSession = { recipeId: 'bread', recipeVersion: recipeVersion(recipe), quantity: 1, completedQuantity: 0 };
    await assert.rejects(h.town.respecAtOracle('c1'), { name: 'BadRequestException', message: 'Free 1 more bag slot first. Heavy gear goes to your bag when attributes reset.' });
    assert.equal(h.calls.soulTokens, 0);
  }
  {
    const h = respecHarness({ freeSlots: 0 });
    await assert.rejects(h.town.respecAtOracle('c1'), { message: 'Free 3 more bag slots first. Heavy gear goes to your bag when attributes reset.' });
    assert.equal(h.state.soulTokens, 1000);
  }
  {
    // Staged changes that bring a heavy piece are dropped. A legacy one holds the item itself, so it goes to the bag.
    const h = respecHarness({ freeSlots: 4, pending: {
      body: { itemId: 'equip_body_phys_t1', instanceData: { refinementLevel: 1 } },
      head: { itemId: 'equip_head_phys_t1', instanceData: null, inventoryItemId: 'junk-0' },
      accessoryLeft: null,
    } });
    await h.town.respecAtOracle('c1');
    assert.deepEqual(h.state.character.pendingEquipmentChanges, { accessoryLeft: null });
    assert.equal(h.state.bag.filter(r => r.itemId === 'equip_body_phys_t1').length, 1);
    assert.equal(h.state.bag.filter(r => r.itemId === 'equip_head_phys_t1').length, 0);
  }
}

async function derivedStatsReadTheTransaction() {
  // The HP and SP clamp of a respec must not see the gear that transaction just took off.
  const service = Object.create(CharacterService.prototype);
  service.equippedItemRepository = { find: async () => { throw new Error('read outside the transaction'); } };
  service.buildEquipmentStats = equipped => { assert.equal(equipped.length, 0); return { statBonus: {} }; };
  service.buildTotalAttributeBonuses = async () => ({});
  const manager = { getRepository: () => ({ find: async () => [] }) };
  await service.getDerivedStatsForCharacter({ id: 'c1', level: 1, str: 5, agi: 5, dex: 5, vit: 5, int: 5, luk: 5 }, manager);
}

(async () => {
  catalogueRules();
  helper();
  await equipChecksBaseStr();
  await partyEquipChecks();
  tournamentChecks();
  await tournamentSaveKeepsSavedChoice();
  await respec();
  await derivedStatsReadTheTransaction();
  console.log('equipment requirements: OK');
})().catch(error => { console.error(error); process.exit(1); });
