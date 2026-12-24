// Direct-execution Node test: `node apps/api/test/dona-zefa.test.js` (after building shared and api).
// Dona Zefa takes essences out of a piece: the player keeps either the piece or the essences and pays by the piece's tier.
// The database is in memory (transactions with rollback, row lock on the Character, copies on read).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');
const root = path.resolve(__dirname, '../../..');
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const api = (file) => require(path.join(root, 'apps/api/dist/apps/api/src', file));
const { ValidationPipe } = require('@nestjs/common');
const { TownService } = api('modules/town/town.service');
const { InventoryService } = api('modules/inventory/inventory.service');
const { EssenceSplitDto } = api('modules/town/dto/essence-split.dto');

const catalogue = read('items.json'), npcs = read('npc_catalog.json'), maps = read('maps.json').maps;
const byId = Object.fromEntries(Object.values(catalogue).filter(Array.isArray).flat().map((item) => [item.id, item]));
const alchemy = read('alchemy_recipes.json');
const TABA = 'map_kwaioua_taba', BEE = 'essence_mutantbee', WOLF = 'essence_direwolf', SLIME = 'essence_slime';
const rolls = { rolledStat: 'atk', rolledStatValue: 15, refinementLevel: 7, refinementAttempts: 9, refinementBaseRolledStatValue: 10, craftedByProfession: 'blacksmith' };
const tests = [];
const test = (name, run) => tests.push([name, run]);
const copy = (value) => structuredClone(value);

function game() {
  const tables = { Character: [], InventoryItem: [] }, intents = [], rebuilt = [], locks = new Map(), tx = new AsyncLocalStorage();
  tables.Character.push({ id: 'c1', userId: 'u1', gold: 500_000, status: 'town', currentMapId: TABA, travelIntent: null, pendingMapTransition: null, pendingEquipmentChanges: null });
  const lock = async (id) => {
    const held = tx.getStore();
    assert(held, 'a row lock needs a transaction');
    if (held.locks.has(id)) return;
    while (locks.has(id)) await locks.get(id).promise;
    let release; const promise = new Promise((resolve) => { release = resolve; });
    locks.set(id, { promise, release }); held.locks.add(id);
  };
  const repo = (name) => {
    const rows = tables[name];
    const touch = () => { const held = tx.getStore(); if (held && !held.before[name]) held.before[name] = copy(rows); };
    const self = {
      create: (row) => ({ ...row }),
      find: async ({ where = {}, order } = {}) => {
        await null;
        const found = rows.filter((row) => Object.entries(where).every(([key, value]) => row[key] === value));
        if (order?.slotIndex) found.sort((a, b) => a.slotIndex - b.slotIndex);
        return copy(found);
      },
      findOne: async (options) => {
        if (name === 'Character' && options.lock) await lock(options.where.id);
        return (await self.find(options))[0] ?? null;
      },
      count: async (options) => (await self.find(options)).length,
      save: async (row) => {
        await null; touch(); row.id ??= randomUUID();
        const index = rows.findIndex((old) => old.id === row.id);
        if (index < 0) rows.push(copy(row)); else rows[index] = { ...rows[index], ...copy(row) };
        return row;
      },
      remove: async (row) => { await null; touch(); const index = rows.findIndex((old) => old.id === row.id); if (index >= 0) rows.splice(index, 1); return row; },
    };
    return self;
  };
  const repos = Object.fromEntries(Object.keys(tables).map((name) => [name, repo(name)]));
  const manager = {
    getRepository: (entity) => repos[entity.name] ?? assert.fail(`no table ${entity.name}`),
    query: async (sql, params) => {
      if (sql.includes('inventory_extra_slots')) return [{ inventory_extra_slots: 0, warehouse_extra_slots: 0, gambit_extra_pages: 0 }];
      if (sql.includes('FROM character_action_intents')) return copy(intents.filter((row) => row.characterId === params[0]));
      if (sql.includes('UPDATE characters')) return [];
      throw new Error(`unexpected query: ${sql}`);
    },
    transaction: async (work) => {
      const held = { locks: new Set(), before: {} };
      return tx.run(held, async () => {
        try { return await work(manager); }
        catch (error) { for (const [name, rows] of Object.entries(held.before)) tables[name].splice(0, Infinity, ...rows); throw error; }
        finally { for (const id of held.locks) { const one = locks.get(id); locks.delete(id); one.release(); } }
      });
    },
  };
  for (const one of Object.values(repos)) one.manager = manager;
  const data = {
    getItemById: (id) => byId[id] ?? null, getNpcCatalog: () => npcs, getNpcVendor: () => null, getMapById: (id) => maps.find((map) => map.id === id) ?? null,
    getAlchemyRecipes: () => alchemy, getCookingRecipes: () => null, getBlacksmithRecipes: () => null,
  };
  // Not a lock on purpose: two calls run side by side, so only the rows' own locks keep them apart.
  const battle = { runFutureCombatMutation: async (id, work) => { const result = await work(); rebuilt.push(id); return result; } };
  const inventory = new InventoryService(repos.InventoryItem, repos.Character, data);
  const town = new TownService(repos.Character, repos.InventoryItem, data, inventory, {}, battle, {});
  const give = (itemId, extra = {}) => {
    assert(byId[itemId], itemId);
    const used = new Set(tables.InventoryItem.map((row) => row.slotIndex));
    const row = { id: randomUUID(), characterId: 'c1', location: 'inventory', slotIndex: Array.from({ length: 200 }, (_, i) => i).find((i) => !used.has(i)), itemId, quantity: 1, instanceData: null, ...extra };
    tables.InventoryItem.push(row); return row.id;
  };
  const row = (id) => tables.InventoryItem.find((one) => one.id === id);
  const bag = (itemId) => tables.InventoryItem.filter((one) => one.itemId === itemId && one.characterId === 'c1').reduce((sum, one) => sum + one.quantity, 0);
  /** Leaves `free` empty slots in the bag of 50. */
  const fill = (free) => { while (tables.InventoryItem.filter((one) => one.characterId === 'c1' && one.location === 'inventory').length < 50 - free) give('equip_sword_t1'); };
  /** The request of a browser that sees the bag as it is now, or as `then` says. */
  const seen = (id, then = {}) => ({ inventoryItemId: id, itemId: row(id)?.itemId, instanceData: copy(row(id)?.instanceData), ...then });
  const split = (id, then) => town.splitEssence('c1', seen(id, then));
  return { tables, repos, intents, rebuilt, town, give, row, bag, fill, seen, split, hero: tables.Character[0], heroNow: () => tables.Character[0] };
}
/** The call is refused, and nothing in the bag, the gold or the queue moved. */
async function refused(g, call, status, code) {
  const before = copy(g.tables), rebuilds = g.rebuilt.length;
  await assert.rejects(call, (error) => {
    assert.equal(error.getStatus?.(), status, error.stack);
    if (code) assert.equal(error.getResponse().code, code);
    return true;
  });
  assert.deepEqual(g.tables, before, `${code ?? status} changed something`);
  assert.equal(g.rebuilt.length, rebuilds);
}

test('she is in Kwaiouá Taba only, and her prices are in the catalogue', async () => {
  const zefa = npcs.npcs.find((npc) => npc.id === 'dona_zefa');
  assert.deepEqual(zefa.types, ['essence_split']);
  assert.deepEqual(zefa.essenceSplit.priceByTier, { 2: 40_000, 3: 100_000, 4: 200_000 });
  assert.deepEqual(maps.filter((map) => map.npcIds?.includes('dona_zefa')).map((map) => map.id), [TABA]);
  const shown = (await game().town.getTownNPCs('c1')).find((npc) => npc.id === 'dona_zefa');
  assert.deepEqual(shown.essenceSplit, zefa.essenceSplit, 'the screen needs the prices');
  assert.equal(shown.greetingLocales['pt-BR'], 'Chega mais perto, meu filho. O que grudou aí eu tiro. Mas alguma coisa sempre fica comigo.');
});

test('keep the equipment: only the essence is lost, by tier', async () => {
  for (const [tier, price] of [[2, 40_000], [3, 100_000], [4, 200_000]]) {
    const g = game(), sword = g.give(`equip_sword_t${tier}`, { instanceData: { ...rolls, essences: [BEE] } });
    const result = await g.split(sword, { keep: 'equipment' });
    assert.deepEqual(g.row(sword).instanceData, rolls, 'refinement and rolls stay, the socket is free');
    assert.equal(g.bag(BEE), 0);
    assert.equal(g.heroNow().gold, 500_000 - price);
    assert.deepEqual(g.rebuilt, ['c1']);
    assert.deepEqual(result, { keep: 'equipment', goldSpent: price, essences: [BEE] });
  }
});

test('a piece that was plain before the essence is plain again', async () => {
  const g = game(), sword = g.give('equip_sword_t2', { instanceData: { essences: [BEE] } });
  await g.split(sword, { keep: 'equipment', essenceId: BEE });
  assert.equal(g.row(sword).instanceData, null);
});

test('keep the equipment with two essences: the chosen one goes, the other stays', async () => {
  for (const [lost, left] of [[BEE, WOLF], [WOLF, BEE]]) {
    const g = game(), sword = g.give('equip_greatsword_t2', { instanceData: { ...rolls, essences: [BEE, WOLF] } });
    await refused(g, () => g.split(sword, { keep: 'equipment' }), 400, 'ESSENCE_SPLIT_CHOICE');
    await refused(g, () => g.split(sword, { keep: 'equipment', essenceId: SLIME }), 400, 'ESSENCE_SPLIT_CHOICE');
    await g.split(sword, { keep: 'equipment', essenceId: lost });
    assert.deepEqual(g.row(sword).instanceData, { ...rolls, essences: [left] });
    assert.equal(g.bag(BEE) + g.bag(WOLF), 0);
    assert.equal(g.heroNow().gold, 460_000);
  }
});

test('keep the essence: the piece is destroyed and every essence comes back', async () => {
  const g = game(), sword = g.give('equip_greatsword_t3', { instanceData: { ...rolls, essences: [BEE, WOLF] } }), twin = g.give('equip_greatsword_t3', { instanceData: { ...rolls, essences: [BEE, WOLF] } });
  const result = await g.split(sword, { keep: 'essence' });
  assert.equal(g.row(sword), undefined);
  assert(g.row(twin), 'the identical piece is untouched');
  assert.equal(g.bag(BEE), 1); assert.equal(g.bag(WOLF), 1);
  assert(g.tables.InventoryItem.filter((row) => row.itemId === BEE || row.itemId === WOLF).every((row) => row.instanceData == null));
  assert.equal(g.heroNow().gold, 400_000);
  assert.deepEqual(result, { keep: 'essence', goldSpent: 100_000, essences: [BEE, WOLF] });
});

test('room: the slot of the piece counts, and so does a stack with space', async () => {
  const one = game(), sword = one.give('equip_sword_t2', { instanceData: { essences: [BEE] } }); one.fill(0);
  await one.split(sword, { keep: 'essence' });
  assert.equal(one.bag(BEE), 1);

  const piece = { instanceData: { essences: [BEE, WOLF] } };
  const full = game(), big = full.give('equip_greatsword_t2', piece); full.fill(0);
  await refused(full, () => full.split(big, { keep: 'essence' }), 400, 'ESSENCE_SPLIT_ROOM');

  const free = game(), second = free.give('equip_greatsword_t2', piece); free.fill(1);
  await free.split(second, { keep: 'essence' });
  assert.deepEqual([free.bag(BEE), free.bag(WOLF)], [1, 1]);

  const stacked = game(), third = stacked.give('equip_greatsword_t2', piece); stacked.give(WOLF, { quantity: 3 }); stacked.fill(0);
  await stacked.split(third, { keep: 'essence' });
  assert.deepEqual([stacked.bag(BEE), stacked.bag(WOLF)], [1, 4]);

  const brim = game(), fourth = brim.give('equip_greatsword_t2', piece); brim.give(WOLF, { quantity: byId[WOLF].maxStack }); brim.fill(0);
  await refused(brim, () => brim.split(fourth, { keep: 'essence' }), 400, 'ESSENCE_SPLIT_ROOM');
});

test('a running craft keeps the slot its output needs', async () => {
  const { sessionIngredients, recipe, session } = craft();
  const g = game(), sword = g.give('equip_greatsword_t2', { instanceData: { essences: [BEE, WOLF] } });
  for (const need of sessionIngredients) g.give(need.itemId, { quantity: need.quantity + 1 });
  g.hero.craftingSession = session;
  g.fill(1);
  assert(!g.tables.InventoryItem.some((row) => row.itemId === recipe.outputItemId));
  await refused(g, () => g.split(sword, { keep: 'essence' }), 400);
  await g.split(sword, { keep: 'equipment', essenceId: BEE });
});
function craft() {
  const { recipeVersion } = api('modules/town/recipe-version');
  const recipe = alchemy.recipes[0];
  const session = { id: 's', profession: 'alchemy', recipeId: recipe.id, quantity: 1, completedQuantity: 0, ingredients: recipe.ingredients, outputItemId: recipe.outputItemId, recipeVersion: recipeVersion(recipe, 'alchemy') };
  return { recipe, session, sessionIngredients: recipe.ingredients };
}

test('without the gold nothing is destroyed or charged; the exact price is enough', async () => {
  const g = game(), sword = g.give('equip_sword_t2', { instanceData: { essences: [BEE] } });
  g.hero.gold = 39_999;
  await refused(g, () => g.split(sword, { keep: 'equipment' }), 400, 'ESSENCE_SPLIT_GOLD');
  await refused(g, () => g.split(sword, { keep: 'essence' }), 400, 'ESSENCE_SPLIT_GOLD');
  g.heroNow().gold = '40000'; // the driver answers a bigint as text
  await g.split(sword, { keep: 'essence' });
  assert.equal(g.heroNow().gold, 0);
});

test('another town, the wild and a trip on its way are refused', async () => {
  for (const change of [{ currentMapId: 'map_emperial_capital_caelum' }, { currentMapId: 'map_town' }, { currentMapId: 'map_ipora_beach_0', status: 'grinding' }, { status: 'grinding' }, { travelIntent: { a: 1 } }, { pendingMapTransition: { a: 1 } }]) {
    const g = game(), sword = g.give('equip_sword_t2', { instanceData: { essences: [BEE] } });
    Object.assign(g.hero, change);
    await refused(g, () => g.split(sword, { keep: 'equipment' }), 400);
  }
});

test('only an unequipped piece in the own bag, with an essence, can be split', async () => {
  const g = game(), held = { instanceData: { essences: [BEE] } };
  const stored = g.give('equip_sword_t2', { ...held, location: 'warehouse' }), theirs = g.give('equip_sword_t2', { ...held, characterId: 'c2' });
  for (const id of [stored, theirs, randomUUID()]) await refused(g, () => g.split(id, { keep: 'equipment' }), 404, 'ESSENCE_GEAR_NOT_FOUND');
  await refused(g, () => g.split(g.tables.InventoryItem.find((row) => row.itemId === 'equip_dagger_t2')?.id ?? 'x', { keep: 'essence' }), 404);
  const plain = g.give('equip_sword_t2', { instanceData: { ...rolls } }), bee = g.give(BEE);
  for (const id of [plain, bee]) await refused(g, () => g.split(id, { keep: 'essence' }), 400, 'ESSENCE_SPLIT_EMPTY');
});

test('a piece about to be equipped is refused', async () => {
  const g = game(), sword = g.give('equip_sword_t2', { instanceData: { essences: [BEE] } });
  g.hero.pendingEquipmentChanges = { mainHand: { itemId: 'equip_sword_t2', inventoryItemId: sword } };
  await refused(g, () => g.split(sword, { keep: 'essence' }), 400, 'ESSENCE_GEAR_RESERVED');
  g.heroNow().pendingEquipmentChanges = null;
  g.intents.push({ id: 'i', characterId: 'c1', kind: 'equip', status: 'pending', payload: { slot: 'mainHand', itemId: 'equip_sword_t2', inventoryItemId: sword } });
  await refused(g, () => g.split(sword, { keep: 'essence' }), 400, 'ESSENCE_GEAR_RESERVED');
});

test('a piece that cannot be traded can be split: it keeps its mark, and the essence never had one', async () => {
  const mark = { questReward: { questId: 'q', marketTradable: false } };
  const g = game(), kept = g.give('equip_sword_t2', { instanceData: { ...mark, essences: [BEE] } }), spent = g.give('equip_sword_t2', { instanceData: { ...mark, essences: [WOLF] } });
  await g.split(kept, { keep: 'equipment' });
  assert.deepEqual(g.row(kept).instanceData, mark);
  await g.split(spent, { keep: 'essence' });
  assert.equal(g.tables.InventoryItem.find((row) => row.itemId === WOLF).instanceData, null);
});

test('a piece with an essence queued to go in waits for it', async () => {
  const g = game(), sword = g.give('equip_greatsword_t2', { instanceData: { essences: [BEE] } }), other = g.give('equip_greatsword_t2', { instanceData: { essences: [BEE] } });
  const wolf = g.give(WOLF);
  g.intents.push({ id: 'i', characterId: 'c1', kind: 'essence_socket', status: 'pending', payload: { itemId: WOLF, inventoryItemId: wolf, equipmentInventoryItemId: sword, equipmentItemId: 'equip_greatsword_t2', equipmentInstanceData: { essences: [BEE] }, earlier: [] } });
  for (const keep of ['equipment', 'essence']) await refused(g, () => g.split(sword, { keep }), 400, 'ESSENCE_GEAR_RESERVED');
  await g.split(other, { keep: 'equipment' });
  assert.equal(g.row(other).instanceData, null, 'only the piece named in the queue waits');
});

test('the gold cannot be written: the piece and the essences go back to how they were', async () => {
  for (const keep of ['equipment', 'essence']) {
    const g = game(), sword = g.give('equip_greatsword_t2', { instanceData: { ...rolls, essences: [BEE, WOLF] } }), before = copy(g.tables);
    const save = g.repos.Character.save;
    let bagAtFailure;
    g.repos.Character.save = async () => { bagAtFailure = copy(g.tables.InventoryItem); g.repos.Character.save = save; throw new Error('connection lost'); };
    await assert.rejects(g.split(sword, { keep, essenceId: BEE }), /connection lost/);
    assert.notDeepEqual(bagAtFailure, before.InventoryItem, 'the bag had been changed by then');
    assert.deepEqual(g.tables, before);
    assert.equal(g.rebuilt.length, 0);
    await g.split(sword, { keep, essenceId: BEE });
    assert.equal(g.heroNow().gold, 460_000, 'the next try works and charges once');
  }
});

test('a stale screen: the row holds something else by now', async () => {
  const g = game(), sword = g.give('equip_sword_t2', { instanceData: { ...rolls, essences: [BEE] } });
  for (const old of [{ itemId: 'equip_sword_t3' }, { instanceData: { ...rolls, refinementLevel: 1, essences: [BEE] } }, { instanceData: { ...rolls, essences: [WOLF] } }, { instanceData: { ...rolls } }, { instanceData: null }]) {
    for (const keep of ['equipment', 'essence']) await refused(g, () => g.split(sword, { ...old, keep }), 409, 'ESSENCE_GEAR_CHANGED');
  }
});

test('two calls at the same time charge once', async () => {
  for (const [first, second] of [['equipment', 'equipment'], ['essence', 'essence'], ['equipment', 'essence'], ['essence', 'equipment']]) {
    const g = game(), sword = g.give('equip_greatsword_t2', { instanceData: { ...rolls, essences: [BEE, WOLF] } });
    const results = await Promise.allSettled([g.split(sword, { keep: first, essenceId: BEE }), g.split(sword, { keep: second, essenceId: BEE })]);
    assert.deepEqual(results.map((result) => result.status).sort(), ['fulfilled', 'rejected'], `${first} + ${second}`);
    assert([404, 409].includes(results.find((result) => result.status === 'rejected').reason.getStatus()));
    assert.equal(g.heroNow().gold, 460_000);
    const survivors = g.row(sword) ? g.row(sword).instanceData.essences.length : g.bag(BEE) + g.bag(WOLF);
    assert.equal(survivors, g.row(sword) ? 1 : 2);
  }
});

test('the request is checked before it reaches her', async () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true }), check = (body) => pipe.transform(body, { type: 'body', metatype: EssenceSplitDto });
  const good = { inventoryItemId: randomUUID(), itemId: 'equip_sword_t2', instanceData: { ...rolls, essences: [BEE] }, keep: 'equipment', essenceId: BEE };
  assert.deepEqual({ ...(await check(good)) }, good);
  await check({ ...good, keep: 'essence', essenceId: undefined });
  for (const bad of [{ inventoryItemId: 'x' }, { keep: 'both' }, { keep: undefined }, { itemId: undefined }, { instanceData: 'x' }, { essenceId: 7 }]) await assert.rejects(check({ ...good, ...bad }), (error) => error.getStatus() === 400, JSON.stringify(bad));
});

(async () => {
  let failed = 0;
  for (const [name, run] of tests) {
    try { await run(); console.log(`ok - ${name}`); }
    catch (error) { failed++; console.error(`FAIL - ${name}\n${error.stack}`); }
  }
  console.log(`${tests.length - failed}/${tests.length} passed`);
  process.exit(failed ? 1 : 0);
})();
