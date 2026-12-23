const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {professionThreshold, craftOriginFor}=require('../../../packages/shared/dist');
const { pendingCraftsFit } = require('../dist/apps/api/src/modules/inventory/crafting-reservation');
const { recipeVersion, recipeOutputQuantity } = require('../dist/apps/api/src/modules/town/recipe-version');
const { DataService } = require('../dist/apps/api/src/modules/data/data.service');
const { TownService } = require('../dist/apps/api/src/modules/town/town.service');
const { Character } = require('../dist/apps/api/src/database/entities/character.entity');
const read = name => JSON.parse(fs.readFileSync(`${name}.json`, 'utf8'));
const items = Object.values(read('items')).flatMap(rows => Array.isArray(rows) ? rows : []);
const recipes = read('alchemy_recipes').recipes;
const item = id => items.find(row => row.id === id);
function fixture(level = 7) {
  const character = { id: 'alchemist', status: 'town', currentMapId: 'map_kwaioua_taba', pendingMapTransition: null, alchemyLevel: level, alchemyXp: professionThreshold(level), craftingSession: null, cookingSession: null };
  const state = { character, inventory: [{ itemId: 'mat_herbs', quantity: 8 }, { itemId: 'mat_sapupema_leaf', quantity: 3 }, {itemId:'part_unicorn_common',quantity:1}], scheduled: [] };
  const characterRepo = { findOne: async () => character, save: async row => row };
  const inventoryRepo = { find: async () => state.inventory };
  const manager = { query: async () => [{inventory_extra_slots:0,warehouse_extra_slots:0,gambit_extra_pages:0}], getRepository: entity => entity === Character ? characterRepo : inventoryRepo };
  characterRepo.manager = { transaction: async callback => callback(manager) };
  const svc = Object.create(TownService.prototype);
  svc.characterRepo = characterRepo;
  svc.inventoryRepo = inventoryRepo;
  svc.dataService = { getNpcVendor:()=>read('npc_vendor'), getAlchemyRecipes: () => ({ recipes }), getItemById: item, getMapById: id => read('maps').maps.find(row => row.id === id), getNpcCatalog: () => read('npc_catalog') };
  svc.battleService = { withCharacterQueueLock: async (_id, fn) => fn(), runFutureCombatMutation: async (_id, fn) => fn(), publishItemsObtained: async () => undefined };
  svc.bullQueue = { getJob: async () => null, add: async (...args) => state.scheduled.push(args) };
  svc.inventoryService = {
    removeItem: async (_id, itemId, quantity, tx) => {
      assert.equal(tx, manager);
      for (const row of state.inventory.filter(row => row.itemId === itemId)) { const amount = Math.min(quantity, row.quantity); row.quantity -= amount; quantity -= amount; }
      assert.equal(quantity, 0);
      state.inventory = state.inventory.filter(row => row.quantity > 0);
    },
    addItem: async (_id, itemId, quantity, _location, _instance, tx) => { assert.equal(tx, manager); state.inventory.push({ itemId, quantity }); },
  };
  return { svc, state, manager };
}
(async () => {
  const locked = fixture(6);
  await assert.rejects(() => locked.svc.startProfessionCrafting('alchemist', 'paje_piata', 'alchemy', 'sapupema_tea'), /level too low/);
  assert.equal(locked.state.character.craftingSession, null);
  const missing = fixture(); missing.state.inventory.find(row => row.itemId === 'mat_sapupema_leaf').quantity = 2;
  await assert.rejects(() => missing.svc.startProfessionCrafting('alchemist', 'paje_piata', 'alchemy', 'sapupema_tea'), /ingredients or inventory capacity/);
  const full = fixture(); full.state.inventory.forEach(row=>row.quantity=20);
  while (full.state.inventory.length < 50) full.state.inventory.push({ itemId: 'equip_sword_t1', quantity: 1 });
  full.state.inventory.forEach((row, slotIndex) => row.slotIndex = slotIndex);
  await assert.rejects(() => full.svc.startProfessionCrafting('alchemist', 'paje_piata', 'alchemy', 'sapupema_tea'), /ingredients or inventory capacity/);
  const active = fixture();
  const before = structuredClone(active.state.inventory);
  const result = await active.svc.startProfessionCrafting('alchemist', 'paje_piata', 'alchemy', 'sapupema_tea');
  assert.equal(result.session.outputItemId, 'super_tonic_sapupema_tea');
  assert.deepEqual(result.session.ingredients, [{ itemId: 'mat_herbs', quantity: 8 }, { itemId: 'mat_sapupema_leaf', quantity: 3 },{itemId:'part_unicorn_common',quantity:1}]);
  assert.deepEqual(active.state.inventory, before, 'starting reserves ingredients until completion');
  assert.equal(result.recipes.find(row => row.id === 'sapupema_tea').available, false);
  active.state.character.craftingSession.completesAt = new Date(0).toISOString();
  const sessionId = active.state.character.craftingSession.id;
  await active.svc.completeCrafting('alchemist', sessionId);
  assert.deepEqual(active.state.inventory, [{ itemId: 'super_tonic_sapupema_tea', quantity: 1 }]);
  assert.equal(active.state.character.alchemyXp, professionThreshold(7)+90);
  assert.ok(active.state.character.knownItemIds.includes('super_tonic_sapupema_tea'));
  assert.equal(await active.svc.completeCrafting('alchemist', sessionId), null, 'retry does not craft or award XP again');
  const antidote = fixture(1); antidote.state.inventory=[{itemId:'mat_herbs',quantity:2},{itemId:'part_venomviper_common',quantity:1}];
  await antidote.svc.startProfessionCrafting('alchemist', 'paje_piata', 'alchemy', 'antidote');
  assert.deepEqual(antidote.state.character.craftingSession.ingredients, [{ itemId: 'mat_herbs', quantity: 2 },{itemId:'part_venomviper_common',quantity:1}]);
  // One Antidote craft yields 10; XP and completedQuantity still count crafts.
  const total = state => state.inventory.filter(row => row.itemId === 'antidote').reduce((sum, row) => sum + row.quantity, 0);
  const obtained = [];
  antidote.svc.battleService.publishItemsObtained = async (_id, rows) => obtained.push(...rows);
  antidote.state.character.craftingSession.completesAt = new Date(0).toISOString();
  await antidote.svc.completeCrafting('alchemist', antidote.state.character.craftingSession.id);
  assert.equal(total(antidote.state), 10);
  assert.equal(antidote.state.inventory.length, 1, 'ingredients are consumed');
  assert.equal(antidote.state.character.alchemyXp, professionThreshold(1) + 8);
  assert.deepEqual(obtained, [{ itemId: 'antidote', quantity: 10 }]);

  const batch = fixture(1); batch.state.inventory=[{itemId:'mat_herbs',quantity:6},{itemId:'part_venomviper_common',quantity:3}];
  await batch.svc.startProfessionCrafting('alchemist', 'paje_piata', 'alchemy', 'antidote', 3);
  for (let craft = 1; craft <= 3; craft++) {
    batch.state.character.craftingSession.completesAt = new Date(0).toISOString();
    const done = await batch.svc.completeCrafting('alchemist', batch.state.character.craftingSession.id);
    assert.equal(done.nextSession?.completedQuantity, craft < 3 ? craft : undefined);
  }
  assert.equal(total(batch.state), 30);
  assert.equal(batch.state.character.alchemyXp, professionThreshold(1) + 24);

  // A full bag needs room for all 10, not for 1.
  const recipe = recipes.find(row => row.id === 'antidote');
  const fullBag = stack => {
    const f = fixture(1);
    const rows = [{ itemId: 'mat_herbs', quantity: 20 }, { itemId: 'part_venomviper_common', quantity: 5 }];
    const origin = craftOriginFor(f.svc.dataService, recipe, rows.map((row, slotIndex) => ({ ...row, slotIndex })));
    rows.push({ itemId: 'antidote', quantity: stack, instanceData: origin });
    while (rows.length < 50) rows.push({ itemId: 'equip_sword_t1', quantity: 1 });
    f.state.inventory = rows.map((row, slotIndex) => ({ ...row, slotIndex }));
    return f;
  };
  const session = { profession: 'alchemy', recipeId: 'antidote', recipeVersion: recipeVersion(recipe), quantity: 1 };
  const noRoom = fullBag(15);
  const noRoomState = await noRoom.svc.professionState(noRoom.manager, noRoom.state.character, 'paje_piata', 'alchemy');
  assert.equal(noRoomState.recipes.find(row => row.id === 'antidote').maxCraftQuantity, 0);
  const untouched = structuredClone(noRoom.state.inventory);
  await assert.rejects(() => noRoom.svc.startProfessionCrafting('alchemist', 'paje_piata', 'alchemy', 'antidote'), /ingredients or inventory capacity/);
  assert.equal(noRoom.state.character.craftingSession, null);
  assert.deepEqual(noRoom.state.inventory, untouched);
  assert.equal(pendingCraftsFit(noRoom.svc.dataService, noRoom.state.inventory, { craftingSession: session }), false);
  const room = fullBag(10);
  const roomState = await room.svc.professionState(room.manager, room.state.character, 'paje_piata', 'alchemy');
  assert.equal(roomState.recipes.find(row => row.id === 'antidote').maxCraftQuantity, 1);
  assert.equal(pendingCraftsFit(room.svc.dataService, room.state.inventory, { craftingSession: session }), true);

  // Recipes without outputQuantity keep their hash, so their running crafts survive the update.
  assert.equal(recipeVersion(recipes.find(row => row.id === 'haste_shot')), '74488b7357c48b6c44d9d5afa3f82c3fe73aa77ff442928d969c55c4f4f801dc');
  assert.notEqual(recipeVersion(recipe), recipeVersion({ ...recipe, outputQuantity: undefined }));
  assert.equal(recipeOutputQuantity({}), 1);
  assert.equal(recipeOutputQuantity(recipe), 10);

  // The resale cap of one craft is shared by the units it yields.
  const prices = { a: 1000, out: 100000 };
  const data = { getItemById: id => ({ id, type: 'material', sellPriceToVendor: prices[id] }), getNpcVendor: () => null };
  const priced = outputQuantity => craftOriginFor(data, { id: 'r', outputItemId: 'out', outputQuantity, ingredients: [{ itemId: 'a', quantity: 1 }] }, [{ itemId: 'a', quantity: 1, slotIndex: 0 }]).npcSellValueAtCraft;
  assert.equal(priced(undefined), 420);
  assert.equal(priced(10), 42);

  // An Antidote craft started before the update is released: nothing was consumed yet, so nothing is lost.
  const stale = fixture(1); stale.state.inventory=[{itemId:'mat_herbs',quantity:2},{itemId:'part_venomviper_common',quantity:1}];
  stale.state.character.craftingSession = { ...session, id: 'old', recipeVersion: recipeVersion({ ...recipe, outputQuantity: undefined }), completesAt: new Date(0).toISOString(), outputItemId: 'antidote' };
  const kept = structuredClone(stale.state.inventory);
  assert.equal(await stale.svc.completeCrafting('alchemist', 'old'), null);
  assert.equal(stale.state.character.craftingSession, null);
  assert.deepEqual(stale.state.inventory, kept);

  // Catalogue boot check.
  const root = process.cwd();
  process.chdir(path.join(root, 'apps/api'));
  const boot = new DataService();
  boot.onModuleInit();
  process.chdir(root);
  const rejects = (list, id, value) => {
    const row = boot[list].recipes.find(entry => entry.id === id);
    const previous = row.outputQuantity;
    row.outputQuantity = value;
    assert.throws(() => boot.validateCatalogues(), /outputQuantity/, `${id}: ${value}`);
    row.outputQuantity = previous;
  };
  for (const value of [0, 1.5, '10', 21]) rejects('alchemyRecipes', 'antidote', value);
  const equipment = boot.blacksmithRecipes.recipes.find(row => boot.getItemById(row.outputItemId).type === 'equipment');
  rejects('blacksmithRecipes', equipment.id, 2);
  boot.validateCatalogues();
  console.log('party-alchemy-crafting: passed Tea/Antidote levels, costs, capacity, reservation, completion XP, retry safety and multi-unit output');
})().catch(error => { console.error(error); process.exitCode = 1; });
