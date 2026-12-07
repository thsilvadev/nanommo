// Regression (prod 2026-12-04): an unequip staged during a battle was applied inside
// resolveBattle(); with a full inventory addEquipmentToInventory threw "Inventory is full",
// rolling back the whole resolution on every retry. The battle row stayed unresolved forever
// and travel waited on it indefinitely.
//
// Rules now:
// - staging an unequip mid-battle needs a free slot (rejected otherwise, as outside battle);
// - staging a swap keeps the incoming item in its inventory row and swaps in place on resolution;
// - applying staged changes never throws: what cannot be applied is cancelled and stays put.
const assert = require('node:assert/strict');
const { EquipmentService } = require('../dist/apps/api/src/modules/equipment/equipment.service.js');

const sword = { id: 'equip_sword_t1', type: 'equipment', slot: 'mainHand', weaponType: 'sword', allowedOffHandTypes: ['shield'] };
const shield = { id: 'equip_shield_t1', type: 'equipment', slot: 'offHand', weaponType: 'shield' };
const shield2 = { id: 'equip_shield_t2', type: 'equipment', slot: 'offHand', weaponType: 'shield' };
const hat = { id: 'equip_hat_t1', type: 'equipment', slot: 'head' };

const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => row[key] === value);

function harness({ equipped = [], inventory = [], fill = 0, pending = null }) {
  const character = { id: 'c1', name: 'Hero', level: 1, status: 'grinding', pendingEquipmentChanges: pending };
  const equipmentRows = equipped.map(row => ({ characterId: 'c1', instanceData: null, ...row }));
  const inventoryRows = inventory.map(row => ({ characterId: 'c1', location: 'inventory', quantity: 1, instanceData: null, ...row }));
  for (let n = 0; inventoryRows.length < fill; n += 1) {
    let slotIndex = 0; while (inventoryRows.some(r => r.slotIndex === slotIndex)) slotIndex += 1;
    inventoryRows.push({ id: `junk-${n}`, characterId: 'c1', location: 'inventory', slotIndex, itemId: 'junk', quantity: 1 });
  }
  let seq = 0;
  const repos = {
    EquippedItem: {
      findOne: async ({ where }) => equipmentRows.find(r => matches(r, where)) ?? null,
      find: async ({ where } = {}) => equipmentRows.filter(r => matches(r, where)),
      save: async row => { const i = equipmentRows.findIndex(x => x.id === row.id); if (i >= 0) equipmentRows[i] = row; else equipmentRows.push(row); return row; },
      create: row => ({ ...row, id: `eq-new-${seq++}` }),
      delete: async id => { const i = equipmentRows.findIndex(x => x.id === (id?.id ?? id)); if (i >= 0) equipmentRows.splice(i, 1); },
    },
    InventoryItem: {
      findOne: async ({ where }) => inventoryRows.find(r => matches(r, where)) ?? null,
      find: async ({ where } = {}) => inventoryRows.filter(r => matches(r, where)).sort((a, b) => a.slotIndex - b.slotIndex),
      count: async ({ where } = {}) => inventoryRows.filter(r => matches(r, where)).length,
      save: async row => { const i = inventoryRows.findIndex(x => x.id === row.id); if (i >= 0) inventoryRows[i] = row; else inventoryRows.push(row); return row; },
      create: row => ({ ...row, id: `inv-new-${seq++}` }),
      delete: async id => { const i = inventoryRows.findIndex(x => x.id === (id?.id ?? id)); if (i >= 0) inventoryRows.splice(i, 1); },
    },
    Character: { findOne: async () => character, save: async row => row },
  };
  const activeBattle = { resolved: false, sequenceIndex: 0, startAt: new Date(Date.now() - 1000), endAt: new Date(Date.now() + 60000) };
  const queueRepo = { findOne: async () => activeBattle };
  const manager = { getRepository: entity => repos[entity.name] };
  const data = { getItemById: id => [sword, shield, shield2, hat].find(x => x.id === id) ?? null };
  const service = new EquipmentService(repos.EquippedItem, repos.Character, {}, repos.InventoryItem, queueRepo, data,
    { runFutureCombatMutation: async (_id, mutate) => mutate() });
  return { service, manager, character, equipmentRows, inventoryRows };
}

(async () => {
  {
    // 4: staging an unequip mid-battle with a full inventory is refused up front.
    const h = harness({ equipped: [{ id: 'eq-hat', slot: 'head', itemId: hat.id }], fill: 50 });
    await assert.rejects(h.service.unequipItem('c1', 'head'), /Inventory is full/);
    assert.equal(h.character.pendingEquipmentChanges, null);
  }
  {
    // 4: two staged unequips need two free slots.
    const h = harness({ equipped: [{ id: 'eq-hat', slot: 'head', itemId: hat.id }, { id: 'eq-shield', slot: 'offHand', itemId: shield.id }], fill: 49 });
    await h.service.unequipItem('c1', 'head');
    await assert.rejects(h.service.unequipItem('c1', 'offHand'), /Inventory is full/);
    assert.deepEqual(h.character.pendingEquipmentChanges, { head: null });
  }
  {
    // 3: swap staged with a full inventory; the incoming item stays in its row and swaps in place.
    const h = harness({
      equipped: [{ id: 'eq-main', slot: 'mainHand', itemId: sword.id }, { id: 'eq-shield', slot: 'offHand', itemId: shield.id, instanceData: { refine: 1 } }],
      inventory: [{ id: 'inv-s2', slotIndex: 7, itemId: shield2.id, instanceData: { refine: 3 } }],
      fill: 50,
    });
    await h.service.equipItem('c1', 'offHand', shield2.id, 'inv-s2');
    assert.equal(h.character.pendingEquipmentChanges.offHand.inventoryItemId, 'inv-s2');
    assert.ok(h.inventoryRows.some(r => r.id === 'inv-s2' && r.itemId === shield2.id), 'reserved item stays in inventory');
    assert.equal(h.equipmentRows.find(r => r.slot === 'offHand').itemId, shield.id, 'nothing changes until resolution');

    const changed = await h.service.applyPendingEquipmentChanges('c1', h.manager);
    assert.equal(changed, true);
    assert.equal(h.character.pendingEquipmentChanges, null);
    const off = h.equipmentRows.find(r => r.slot === 'offHand');
    assert.equal(off.itemId, shield2.id); assert.deepEqual(off.instanceData, { refine: 3 });
    const row = h.inventoryRows.find(r => r.id === 'inv-s2');
    assert.equal(row.itemId, shield.id); assert.deepEqual(row.instanceData, { refine: 1 }); assert.equal(row.slotIndex, 7);
    assert.equal(h.inventoryRows.length, 50);
  }
  {
    // 1: inventory filled between staging and resolution; the unequip is cancelled, nothing throws.
    const h = harness({ equipped: [{ id: 'eq-hat', slot: 'head', itemId: hat.id }], fill: 50, pending: { head: null } });
    const changed = await h.service.applyPendingEquipmentChanges('c1', h.manager);
    assert.equal(changed, false);
    assert.equal(h.equipmentRows.find(r => r.slot === 'head').itemId, hat.id, 'stays equipped');
    assert.equal(h.character.pendingEquipmentChanges, null);
    assert.equal(h.inventoryRows.length, 50);
  }
  {
    // Unequips are applied before swaps (and before drops, which run after this call).
    const h = harness({
      equipped: [{ id: 'eq-hat', slot: 'head', itemId: hat.id }, { id: 'eq-shield', slot: 'offHand', itemId: shield.id }],
      inventory: [{ id: 'inv-s2', slotIndex: 0, itemId: shield2.id }],
      fill: 49,
      pending: { offHand: { itemId: shield2.id, instanceData: null, inventoryItemId: 'inv-s2' }, head: null },
    });
    await h.service.applyPendingEquipmentChanges('c1', h.manager);
    assert.equal(h.equipmentRows.some(r => r.slot === 'head'), false);
    assert.ok(h.inventoryRows.some(r => r.itemId === hat.id));
    assert.equal(h.equipmentRows.find(r => r.slot === 'offHand').itemId, shield2.id);
    assert.equal(h.inventoryRows.length, 50);
  }
  {
    // Reserved item discarded mid-battle: the swap is cancelled, nothing throws or duplicates.
    const h = harness({ equipped: [{ id: 'eq-shield', slot: 'offHand', itemId: shield.id }], pending: { offHand: { itemId: shield2.id, instanceData: null, inventoryItemId: 'gone' } } });
    await h.service.applyPendingEquipmentChanges('c1', h.manager);
    assert.equal(h.equipmentRows.find(r => r.slot === 'offHand').itemId, shield.id);
    assert.equal(h.inventoryRows.length, 0);
    assert.equal(h.character.pendingEquipmentChanges, null);
  }
  {
    // A row reserved for one slot cannot be staged again for another.
    const h = harness({ equipped: [{ id: 'eq-main', slot: 'mainHand', itemId: sword.id }], inventory: [{ id: 'inv-s2', slotIndex: 0, itemId: shield2.id }] });
    await h.service.equipItem('c1', 'offHand', shield2.id);
    h.character.pendingEquipmentChanges = { mainHand: { itemId: shield2.id, inventoryItemId: 'inv-s2' } };
    await assert.rejects(h.service.equipItem('c1', 'offHand', shield2.id), /must be in inventory/);
  }
  {
    // Legacy staged swap (item already out of the inventory) with no room: deferred, never lost or thrown.
    const h = harness({ equipped: [{ id: 'eq-shield', slot: 'offHand', itemId: shield.id }], fill: 50, pending: { offHand: { itemId: shield2.id, instanceData: null } } });
    await h.service.applyPendingEquipmentChanges('c1', h.manager);
    assert.equal(h.equipmentRows.find(r => r.slot === 'offHand').itemId, shield.id);
    assert.deepEqual(h.character.pendingEquipmentChanges, { offHand: { itemId: shield2.id, instanceData: null } });
  }
  console.log('equipment-pending-full-inventory: ok');
})().catch(error => { console.error(error); process.exit(1); });
