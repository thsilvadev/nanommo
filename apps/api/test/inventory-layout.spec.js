const assert = require('node:assert/strict');
const { InventoryService } = require('../dist/apps/api/src/modules/inventory/inventory.service.js');
const { InventoryItem } = require('../dist/apps/api/src/database/entities/inventory-item.entity.js');
const { Character } = require('../dist/apps/api/src/database/entities/character.entity.js');
const items = require('../../../items.json');

const bread = items.consumables.find((item) => item.id === 'food_bread');
const ore = items.materials.find((item) => item.id === 'mat_bronze_ingot');
const definitions = Object.values(items).filter(Array.isArray).flat();

function harness(initialRows, inventoryExtra = 0) {
  const character = {
    id: 'layout-character',
    stateVersion: 7,
    lastSeenAt: new Date('2026-10-13T12:00:00.000Z'),
  };
  const rows = initialRows.map((row) => ({
    characterId: character.id,
    location: 'inventory',
    quantity: 1,
    ...row,
  }));

  const inventoryRepo = {
    find: async ({ where = {}, order } = {}) => {
      const result = rows.filter((row) => Object.entries(where).every(([key, value]) => row[key] === value));
      if (order?.slotIndex === 'ASC') result.sort((a, b) => a.slotIndex - b.slotIndex);
      return result;
    },
    save: async (value) => value,
    remove: async (row) => rows.splice(rows.indexOf(row), 1),
  };
  const characterRepo = {
    findOne: async () => character,
    save: async (value) => {
      value.stateVersion += 1;
      return value;
    },
  };
  inventoryRepo.manager = {
    transaction: async (work) => work({
      query: async () => [{inventory_extra_slots: inventoryExtra, warehouse_extra_slots: 0, gambit_extra_pages: 0}],
      getRepository: (entity) => {
        if (entity === InventoryItem) return inventoryRepo;
        if (entity === Character) return characterRepo;
        throw new Error('Unexpected repository');
      },
    }),
  };

  const service = new InventoryService(inventoryRepo, characterRepo, {
    getItemById: (id) => definitions.find(item => item.id === id),
    getNpcVendor: () => require('../../../npc_vendor.json'),
    getNpcCatalog: () => require('../../../npc_catalog.json'),
    getCookingRecipes: () => require('../../../cooking_recipes.json'),
    getBlacksmithRecipes: () => require('../../../blacksmith_recipes.json'),
  });
  return { service, rows, character };
}

describe('inventory layout persistence', () => {
  it('allows moving an item to a purchased inventory slot', async () => {
    const { service, character, rows } = harness([{ id: 'source', itemId: bread.id, slotIndex: 0 }], 5);
    await service.moveItemToSlot(character.id, 'source', 54);
    assert.equal(rows[0].slotIndex, 54);
    await assert.rejects(service.moveItemToSlot(character.id, 'source', 55));
  });

  it('sorts every item in an expanded inventory', async () => {
    const initial = Array.from({length:55}, (_,i) => ({id:`item-${i}`, itemId:bread.id, slotIndex:i}));
    const { service, character, rows } = harness(initial, 5);
    await service.sortInventory(character.id, initial.map(row => row.id).reverse());
    assert.equal(rows.find(row => row.id === 'item-54').slotIndex, 0);
    assert.equal(rows.find(row => row.id === 'item-0').slotIndex, 54);
  });

  it('merges matching crafted bread regardless of JSON key order', async () => {
    const { service, character } = harness([
      { id: 'source', itemId: bread.id, slotIndex: 7, quantity: 7, instanceData: { origin: 'crafted', craftedRecipeId: 'bread', npcSellValueAtCraft: 0 } },
      { id: 'target', itemId: bread.id, slotIndex: 16, quantity: 10, instanceData: { npcSellValueAtCraft: 0, craftedRecipeId: 'bread', origin: 'crafted' } },
    ]);

    const result = await service.moveItemToSlot(character.id, 'source', 16);

    assert.deepEqual(result.items.map((row) => [row.id, row.slotIndex, row.quantity]), [['target', 16, 17]]);
  });

  it('merges crafted and legacy bread up to 20 without changing the overflow row', async () => {
    const origin = { origin: 'crafted', craftedRecipeId: 'bread', npcSellValueAtCraft: 0 };
    const { service, character } = harness([
      { id: 'source', itemId: bread.id, slotIndex: 7, quantity: 7, instanceData: origin },
      { id: 'target', itemId: bread.id, slotIndex: 16, quantity: 16, instanceData: null },
    ]);

    const result = await service.moveItemToSlot(character.id, 'source', 16);
    assert.deepEqual(result.items.map(row => [row.id, row.slotIndex, row.quantity]), [['source', 7, 3], ['target', 16, 20]]);
    assert.deepEqual(result.items[0].instanceData, origin);
  });

  it('uses the smaller NPC price for a merged stack with different price history', async () => {
    const { service, character } = harness([
      { id: 'source', itemId: ore.id, slotIndex: 7, quantity: 7, instanceData: { origin: 'crafted', craftedRecipeId: 'bronze_ingot', npcSellValueAtCraft: 27 } },
      { id: 'target', itemId: ore.id, slotIndex: 16, quantity: 10, instanceData: null },
    ]);
    const { instanceNpcPayment } = require('../dist/apps/api/src/modules/town/npc-price-policy.js');
    const lowPrice = instanceNpcPayment(service.dataService, ore.id, { origin: 'crafted', craftedRecipeId: 'bronze_ingot', npcSellValueAtCraft: 27 });
    const highPrice = instanceNpcPayment(service.dataService, ore.id, null);
    assert.ok(highPrice > lowPrice);
    const result = await service.moveItemToSlot(character.id, 'source', 16);
    assert.equal(result.items[0].quantity, 17);
    assert.equal(result.items[0].instanceData.npcSellValueCap, lowPrice);
    assert.equal(instanceNpcPayment(service.dataService, ore.id, result.items[0].instanceData), lowPrice);
  });

  it('swaps inventory rows when the destination slot is occupied', async () => {
    const { service, rows, character } = harness([
      { id: 'item-a', itemId: 'food_bread', slotIndex: 2 },
      { id: 'item-b', itemId: 'pot_hp_small', slotIndex: 8 },
      { id: 'item-c', itemId: 'equip_sword_t1', slotIndex: 10 },
    ]);

    const result = await service.moveItemToSlot(character.id, 'item-a', 8);

    assert.equal(rows.find((row) => row.id === 'item-a').slotIndex, 8);
    assert.equal(rows.find((row) => row.id === 'item-b').slotIndex, 2);
    assert.equal(rows.find((row) => row.id === 'item-c').slotIndex, 10);
    assert.deepEqual(result.items.map((row) => [row.id, row.slotIndex]), [
      ['item-b', 2], ['item-a', 8], ['item-c', 10],
    ]);
    assert.equal(result.stateVersion, 8);
  });

  it('moves into an empty slot without compacting the source gap', async () => {
    const { service, rows, character } = harness([
      { id: 'item-a', itemId: 'food_bread', slotIndex: 0 },
      { id: 'item-b', itemId: 'pot_hp_small', slotIndex: 3 },
    ]);

    const result = await service.moveItemToSlot(character.id, 'item-a', 7);

    assert.equal(rows.find((row) => row.id === 'item-a').slotIndex, 7);
    assert.equal(rows.find((row) => row.id === 'item-b').slotIndex, 3);
    assert.equal(result.stateVersion, 8);
  });

  it('persists a complete order in compact slots without changing row identities', async () => {
    const { service, rows, character } = harness([
      { id: 'item-a', itemId: 'food_bread', slotIndex: 0 },
      { id: 'item-b', itemId: 'pot_hp_small', slotIndex: 12 },
      { id: 'item-c', itemId: 'equip_sword_t1', slotIndex: 49 },
    ]);

    const result = await service.sortInventory(character.id, ['item-c', 'item-a', 'item-b']);

    assert.deepEqual(result.items.map((row) => [row.id, row.slotIndex]), [
      ['item-c', 0], ['item-a', 1], ['item-b', 2],
    ]);
    assert.deepEqual(rows.map((row) => row.id).sort(), ['item-a', 'item-b', 'item-c']);
    assert.equal(result.stateVersion, 8);
  });

  it('rejects stale/incomplete sort requests and out-of-range target slots', async () => {
    const { service, character } = harness([
      { id: 'item-a', itemId: 'food_bread', slotIndex: 0 },
    ]);

    await assert.rejects(
      service.sortInventory(character.id, ['not-owned-item']),
      /Inventory changed; reload and retry/,
    );
    await assert.rejects(
      service.moveItemToSlot(character.id, 'item-a', 50),
      /Target slot must be between 0 and 49/,
    );
  });
});
