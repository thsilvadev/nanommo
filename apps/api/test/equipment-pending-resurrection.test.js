// Regression (prod 2026-12-09, item dupe): resolveBattle() and FLEE load the Character, call
// applyPendingEquipmentChanges() and then save that same Character. The apply used to load its
// own copy, clear pendingEquipmentChanges on it and save; the caller's later save of its stale
// copy wrote the staged change back (TypeORM save() diffs against the database row, not against
// what the caller loaded). The staged change was then re-applied at the end of every battle.
// A legacy staged swap (item held only in the record) created that item again each time.
//
// Unlike equipment-pending-full-inventory.test.js, every read here returns a fresh copy and every
// save writes the whole entity, as TypeORM does, so a stale caller copy is observable.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EquipmentService } = require('../dist/apps/api/src/modules/equipment/equipment.service.js');

const gilded = { id: 'equip_dagger_gilded', type: 'equipment', slot: 'mainHand', weaponType: 'dagger', secondaryHand: true };
const bronze = { id: 'equip_dagger_bronze', type: 'equipment', slot: 'mainHand', weaponType: 'dagger', secondaryHand: true };
const clone = value => JSON.parse(JSON.stringify(value));
const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => row[key] === value);

function world({ equipped, inventory, pending }) {
  const db = {
    character: { id: 'c1', name: 'Hero', level: 45, status: 'grinding', pendingEquipmentChanges: pending },
    equipped: equipped.map(row => ({ characterId: 'c1', instanceData: null, ...row })),
    inventory: inventory.map(row => ({ characterId: 'c1', location: 'inventory', quantity: 1, instanceData: null, ...row })),
  };
  let seq = 0;
  const rows = (list) => ({
    findOne: async ({ where }) => clone(list().find(r => matches(r, where)) ?? null),
    find: async ({ where } = {}) => clone(list().filter(r => matches(r, where)).sort((a, b) => (a.slotIndex ?? 0) - (b.slotIndex ?? 0))),
    count: async ({ where } = {}) => list().filter(r => matches(r, where)).length,
    save: async row => { const all = list(); const i = all.findIndex(x => x.id === row.id); if (i >= 0) all[i] = clone(row); else all.push(clone(row)); return row; },
    create: row => ({ ...row, id: `new-${seq++}` }),
    delete: async id => { const all = list(); const i = all.findIndex(x => x.id === (id?.id ?? id)); if (i >= 0) all.splice(i, 1); },
  });
  const repos = {
    EquippedItem: rows(() => db.equipped),
    InventoryItem: rows(() => db.inventory),
    Character: {
      findOne: async () => clone(db.character),
      // Whole-entity write: what TypeORM does for any column that differs from the database row.
      save: async row => { db.character = clone(row); return row; },
    },
  };
  const manager = { query:async()=>[{inventory_extra_slots:0,warehouse_extra_slots:0,gambit_extra_pages:0}], getRepository: entity => repos[entity.name] };
  const data = { getItemById: id => [gilded, bronze].find(x => x.id === id) ?? null };
  const service = new EquipmentService(repos.EquippedItem, repos.Character, {}, repos.InventoryItem, { findOne: async () => null }, data,
    { runFutureCombatMutation: async (_id, mutate) => mutate() });
  // Same order as BattleService.resolveBattle / FLEE: load, apply, save the loaded Character.
  const resolveBattle = async () => {
    const character = await repos.Character.findOne({ where: { id: 'c1' } });
    await service.applyPendingEquipmentChanges(character.id, manager, character);
    await repos.Character.save(character);
  };
  const count = itemId => db.equipped.filter(r => r.itemId === itemId).length + db.inventory.filter(r => r.itemId === itemId).length;
  return { db, service, resolveBattle, count };
}

(async () => {
  {
    // Legacy staged swap (bronze held only in the record), as in the reported video.
    const w = world({
      equipped: [{ id: 'eq-main', slot: 'mainHand', itemId: gilded.id }],
      inventory: [],
      pending: { mainHand: { itemId: bronze.id, instanceData: null } },
    });
    await w.resolveBattle();
    assert.equal(w.db.character.pendingEquipmentChanges, null, 'applied change is not written back by the caller');
    assert.equal(w.db.equipped.find(r => r.slot === 'mainHand').itemId, bronze.id);
    assert.equal(w.count(bronze.id), 1); assert.equal(w.count(gilded.id), 1);

    // Out of battle the player puts the Gilded Dagger back; the next battle ends.
    await w.service.equipItem('c1', 'mainHand', gilded.id);
    await w.resolveBattle();
    assert.equal(w.db.equipped.find(r => r.slot === 'mainHand').itemId, gilded.id, 'no stale swap re-applied');
    assert.equal(w.count(bronze.id), 1, 'bronze dagger not duplicated');
    assert.equal(w.count(gilded.id), 1);
  }
  {
    // Current staged swap (reserved inventory row): applied once, then gone.
    const w = world({
      equipped: [{ id: 'eq-main', slot: 'mainHand', itemId: gilded.id }],
      inventory: [{ id: 'inv-b', slotIndex: 3, itemId: bronze.id }],
      pending: { mainHand: { itemId: bronze.id, instanceData: null, inventoryItemId: 'inv-b' } },
    });
    await w.resolveBattle();
    assert.equal(w.db.character.pendingEquipmentChanges, null);
    assert.equal(w.db.equipped.find(r => r.slot === 'mainHand').itemId, bronze.id);
    assert.equal(w.db.inventory.find(r => r.id === 'inv-b').itemId, gilded.id);
  }
  {
    // Staged unequip: applied once; re-equipping afterwards sticks.
    const w = world({
      equipped: [{ id: 'eq-main', slot: 'mainHand', itemId: gilded.id }],
      inventory: [],
      pending: { mainHand: null },
    });
    await w.resolveBattle();
    assert.equal(w.db.character.pendingEquipmentChanges, null);
    await w.service.equipItem('c1', 'mainHand', gilded.id);
    await w.resolveBattle();
    assert.equal(w.db.equipped.find(r => r.slot === 'mainHand')?.itemId, gilded.id, 'not unequipped again');
  }
  {
    // Both BattleService call sites hand over the Character they save afterwards.
    const source = fs.readFileSync(path.join(__dirname, '../src/modules/battle/battle.service.ts'), 'utf8');
    const calls = source.match(/applyPendingEquipmentChanges\([^)]*\)/g) ?? [];
    assert.equal(calls.length, 2);
    for (const call of calls) assert.match(call, /applyPendingEquipmentChanges\(character\.id, manager, character\)/);
  }
  console.log('equipment-pending-resurrection: ok');
})().catch(error => { console.error(error); process.exit(1); });
