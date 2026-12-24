// Decided by the user on 2026-12-24: souls live only with the Rod in hand. Taking it off, or changing it for
// another weapon, loses them by every road: out of battle, staged during one, two hands, and a party's queue.
const assert = require('node:assert/strict');
const { EquipmentService } = require('../dist/apps/api/src/modules/equipment/equipment.service.js');
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service.js');

const weapon = (id, weaponType, o = {}) => ({ id, type: 'equipment', slot: 'mainHand', weaponType, ...o });
const ITEMS = [weapon('rod_a', 'rod', { twoHanded: false, allowedOffHandTypes: ['rune'] }), weapon('rod_b', 'rod', { twoHanded: false, allowedOffHandTypes: ['rune'] }), weapon('staff', 'staff', { twoHanded: true }), weapon('rune', 'rune', { slot: 'offHand' }), { id: 'hat', type: 'equipment', slot: 'head' }];
const clone = (value) => JSON.parse(JSON.stringify(value));
const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => row[key] === value);
const soul = (monsterId) => ({ type: 'necromastering', monsterId, matkBonus: 5, mdefPercentBonus: 5 });
const LUGGAGE = [soul('mon_a'), soul('mon_b'), { type: 'servant', monsterId: 'mon_c', hp: 9 }, { type: 'madness' }];

function world({ worn = { mainHand: 'rod_a' }, bag = [], pending = null } = {}) {
  let seq = 0;
  const db = {
    character: { id: 'c1', name: 'Hero', level: 45, str: 99, status: 'town', pendingEquipmentChanges: pending, statusEffects: clone(LUGGAGE) },
    equipped: Object.entries(worn).map(([slot, itemId]) => ({ id: `eq-${slot}`, characterId: 'c1', slot, itemId, instanceData: null })),
    inventory: bag.map((itemId, slotIndex) => ({ id: `bag-${itemId}`, characterId: 'c1', location: 'inventory', slotIndex, quantity: 1, itemId, instanceData: null })),
  };
  const rows = (list) => {
    const repo = {
      findOne: async ({ where }) => clone(list.find((r) => matches(r, where)) ?? null), findOneBy: async (where) => repo.findOne({ where }),
      find: async ({ where } = {}) => clone(list.filter((r) => matches(r, where))), findBy: async (where) => repo.find({ where }), count: async ({ where } = {}) => list.filter((r) => matches(r, where)).length,
      save: async (row) => { const i = list.findIndex((x) => x.id === row.id); if (i >= 0) list[i] = clone(row); else list.push(clone(row)); return row; },
      create: (row) => ({ ...row, id: `new-${seq++}` }),
      delete: async (id) => { const i = list.findIndex((x) => x.id === (id?.id ?? id)); if (i >= 0) list.splice(i, 1); },
    };
    return repo;
  };
  const repos = { EquippedItem: rows(db.equipped), InventoryItem: rows(db.inventory), Character: { findOne: async () => clone(db.character), save: async (row) => { db.character = clone(row); return row; } } };
  repos.Character.findOneBy = repos.Character.findOne;
  const manager = { query: async () => [{ inventory_extra_slots: 0, warehouse_extra_slots: 0, gambit_extra_pages: 0 }], getRepository: (entity) => repos[entity.name] };
  repos.InventoryItem.manager = manager;
  const data = { getItemById: (id) => ITEMS.find((x) => x.id === id) ?? null };
  const service = new EquipmentService(repos.EquippedItem, repos.Character, {}, repos.InventoryItem, { findOne: async () => null }, data, { runFutureCombatMutation: async (_id, mutate) => mutate() });
  return { db, repos, manager, data, service, held: () => db.character.statusEffects.map((s) => s.monsterId ?? s.type) };
}
const ALL = ['mon_a', 'mon_b', 'mon_c', 'madness'], REST = ['mon_c', 'madness'];

(async () => {
  let w = world();
  await w.service.unequipItem('c1', 'mainHand');
  assert.deepEqual(w.held(), REST, 'Rod taken off: only the souls go');

  w = world({ bag: ['staff'] });
  await w.service.equipItem('c1', 'mainHand', 'staff');
  assert.deepEqual(w.held(), REST, 'changed for a Staff');

  w = world({ worn: { mainHand: 'rod_a', offHand: 'rune' }, bag: ['rod_b', 'hat'] });
  await w.service.equipItem('c1', 'mainHand', 'rod_b');
  await w.service.equipItem('c1', 'head', 'hat');
  await w.service.unequipItem('c1', 'offHand');
  assert.deepEqual(w.held(), ALL, 'another Rod, a hat or the Rune change nothing');

  // Staged during a fight: applied when it ends, on the Character the caller saves.
  for (const [pending, bag, expected] of [[{ mainHand: null }, [], REST], [{ mainHand: { itemId: 'staff', instanceData: null, inventoryItemId: 'bag-staff' } }, ['staff'], REST], [{ mainHand: { itemId: 'rod_b', instanceData: null, inventoryItemId: 'bag-rod_b' } }, ['rod_b'], ALL]]) {
    w = world({ pending, bag });
    const owner = await w.repos.Character.findOne();
    await w.service.applyPendingEquipmentChanges('c1', w.manager, owner);
    await w.repos.Character.save(owner);
    assert.deepEqual(w.held(), expected, JSON.stringify(pending));
  }

  // A party applies what was asked during its fight after the fight is settled.
  for (const [intent, bag, expected] of [[{ kind: 'unequip', payload: { slot: 'mainHand' } }, [], REST], [{ kind: 'equip', payload: { slot: 'mainHand', itemId: 'staff' } }, ['staff'], REST], [{ kind: 'equip', payload: { slot: 'mainHand', itemId: 'rod_b' } }, ['rod_b'], ALL]]) {
    w = world({ bag });
    const party = Object.assign(Object.create(SharedBattleService.prototype), { data: w.data, inventory: { addItem: async () => {} } });
    const c = await w.repos.Character.findOne();
    await party.apply({ manager: w.manager, characters: [c], now: 1e6 }, { ...intent, characterId: 'c1' });
    assert.deepEqual(w.held(), expected, `party: ${JSON.stringify(intent)}`);
  }

  const { necromastery } = Object.fromEntries(require('../../../skill_trees.json').trees.rod.map((s) => [s.id, s]));
  assert.match(necromastery.description, /take off (your|the) Rod/); assert.match(necromastery.descriptionPt, /tirar a Varinha/);
  console.log('souls-need-rod: ok');
})().catch((error) => { console.error(error); process.exit(1); });
