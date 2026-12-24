// Direct-execution Node test: `node apps/api/test/essence-socket.test.js` (after building shared and api).
// Putting an essence into a piece: what fits where, what is refused, that it is spent once, and that it stays with the piece
// through refinement, equip, storage, mail and the Market. The database is in memory (transactions, row lock on the
// Character, copies on read); the same rules on a real PostgreSQL are in essence-socket.integration.test.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');
const root = path.resolve(__dirname, '../../..');
const { essenceIds, essenceCapacity, essenceSocketError } = require(path.join(root, 'packages/shared/dist'));
const api = (file) => require(path.join(root, 'apps/api/dist/apps/api/src', file));
const { EquipmentService } = api('modules/equipment/equipment.service');
const { InventoryService } = api('modules/inventory/inventory.service');
const { MailService } = api('modules/mail/mail.service');
const { MarketService } = api('modules/market/market.service');
const { PartyActionInterceptor } = api('modules/party/party-action.interceptor');
const { SharedBattleService } = api('modules/party/shared-battle.service');
const { publicCombatAction } = api('modules/party/combat-action-view');
const { lastValueFrom, of } = require(require.resolve('rxjs', { paths: [require.resolve('@nestjs/common')] }));

const catalogue = JSON.parse(fs.readFileSync(path.join(root, 'items.json'), 'utf8'));
const allItems = Object.values(catalogue).filter(Array.isArray).flat();
const byId = Object.fromEntries(allItems.map((item) => [item.id, item]));
const equipment = allItems.filter((item) => item.type === 'equipment');
const BEE = 'essence_mutantbee', WOLF = 'essence_direwolf', SLIME = 'essence_slime', CRAB = 'essence_saltfangcrab', WISP = 'essence_arcanewisp';
const tests = [];
const test = (title, fn) => tests.push([title, fn]);

// --- In-memory database ---------------------------------------------------------------------------------------------
const copy = (value) => (value === undefined ? undefined : structuredClone(value));
const matchesValue = (actual, wanted) => {
  if (wanted?.constructor?.name !== 'FindOperator') return actual === wanted;
  if (wanted.type === 'in') return wanted.value.includes(actual);
  if (wanted.type === 'not') return !matchesValue(actual, wanted.child ?? wanted.value);
  if (wanted.type === 'lessThan') return actual < wanted.value;
  throw new Error(`unsupported operator ${wanted.type}`);
};
const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => matchesValue(row[key], value));

function database(town = false) {
  const tables = { InventoryItem: [], EquippedItem: [], Character: [], BattleQueueEntry: [], MarketOrder: [], MarketDeal: [], MailMessage: [] };
  const intents = [], sharedBattles = new Set(), tx = new AsyncLocalStorage();
  const heroes = ['c1', 'c2'];
  for (const id of heroes) tables.Character.push({ id, name: `Hero ${id}`, level: 45, str: 99, gold: 1_000_000, stateVersion: 1, pendingEquipmentChanges: null,
    travelIntent: null, pendingMapTransition: null, currentMapId: town ? 'map_smith' : 'map_field', status: town ? 'town' : 'grinding' });
  const locks = new Map();
  const lockCharacter = async (id) => {
    const held = tx.getStore();
    assert(held, 'a row lock needs a transaction');
    if (held.locks.has(id)) return;
    while (locks.has(id)) await locks.get(id).promise;
    let release; const promise = new Promise((resolve) => { release = resolve; });
    locks.set(id, { promise, release }); held.locks.add(id);
  };
  const repo = (name) => {
    const rows = tables[name];
    const undo = () => { const held = tx.getStore(); if (held && !held.before[name]) held.before[name] = copy(rows); };
    const self = {
      create: (row) => ({ ...row }),
      find: async ({ where = {}, order, take } = {}) => {
        await null;
        let found = rows.filter((row) => (Array.isArray(where) ? where.some((one) => matches(row, one)) : matches(row, where)));
        for (const key of Object.keys(order ?? {})) found = [...found].sort((a, b) => (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0));
        return copy(take ? found.slice(0, take) : found);
      },
      findOne: async (options) => {
        if (name === 'Character' && options.lock) await lockCharacter(options.where.id);
        return (await self.find({ ...options, take: 1 }))[0] ?? null;
      },
      findOneBy: (where) => self.findOne({ where }),
      findBy: (where) => self.find({ where }),
      count: async (options) => (await self.find(options)).length,
      save: async (row) => {
        await null; undo();
        row.id ??= randomUUID();
        const index = rows.findIndex((old) => old.id === row.id);
        if (name === 'Character') row.stateVersion = Number(rows[index].stateVersion) + 1;
        if (index < 0) rows.push(copy(row)); else rows[index] = { ...rows[index], ...copy(row) };
        return row;
      },
      remove: async (row) => self.delete(row.id),
      delete: async (id) => { await null; undo(); const index = rows.findIndex((row) => row.id === (id?.id ?? id)); if (index >= 0) rows.splice(index, 1); },
      manager: null,
    };
    return self;
  };
  const query = async (sql, params = []) => {
    if (sql.includes('inventory_extra_slots')) return [{ inventory_extra_slots: 0, warehouse_extra_slots: 0, gambit_extra_pages: 0 }];
    if (sql.includes('INSERT INTO character_action_intents')) {
      const [id, characterId, clientRequestId, sequence, kind, payload] = params;
      intents.push({ id, characterId, clientRequestId, sequence, kind, payload: JSON.parse(payload), status: 'pending' }); return [];
    }
    if (sql.includes('UPDATE character_action_intents')) {
      const intent = intents.find((row) => row.id === params[0]);
      Object.assign(intent, { status: sql.includes("'applied'") ? 'applied' : 'failed', result: JSON.parse(params[1]) }); return [];
    }
    if (sql.includes('count(*)') && sql.includes('character_action_intents')) return [{ n: intents.filter((row) => row.characterId === params[0] && row.status === 'pending').length }];
    if (sql.includes('max(sequence)')) return [{ n: intents.length + 1 }];
    if (sql.includes('"clientRequestId"=$2')) return intents.filter((row) => row.characterId === params[0] && row.clientRequestId === params[1]);
    if (sql.includes("status='applied'") && sql.includes('ANY(')) return copy(intents.filter((row) => params[0].includes(row.id) && row.status === 'applied'));
    if (sql.includes('FROM character_action_intents')) return copy(intents.filter((row) => row.characterId === params[0] && row.status === 'pending' && (!sql.includes('kind IN') || sql.includes(`'${row.kind}'`))));
    if (sql.includes('active_battle_participants')) return sharedBattles.has(params[0]) ? [{ ok: 1 }] : [];
    if (/SAVEPOINT|party_outbox|UPDATE characters/.test(sql)) return [];
    throw new Error(`unexpected query: ${sql}`);
  };
  const repos = Object.fromEntries(Object.keys(tables).map((name) => [name, repo(name)]));
  const manager = {
    query,
    getRepository: (entity) => repos[entity.name] ?? assert.fail(`no table ${entity.name}`),
    transaction: async (work) => {
      if (tx.getStore()) return work(manager);
      const held = { locks: new Set(), before: {} };
      return tx.run(held, async () => {
        try { return await work(manager); }
        catch (error) { for (const [name, rows] of Object.entries(held.before)) tables[name].splice(0, Infinity, ...rows); throw error; }
        finally { for (const id of held.locks) { const lock = locks.get(id); locks.delete(id); lock.release(); } }
      });
    },
  };
  for (const one of Object.values(repos)) one.manager = manager;
  return { tables, intents, sharedBattles, manager, repos };
}

function game({ town = false } = {}) {
  const db = database(town), rebuilt = [];
  const data = {
    getItemById: (id) => byId[id] ?? null, getItems: () => catalogue,
    getMapById: (id) => (id === 'map_smith' ? { id, type: 'town', npcIds: ['whitesmith_spitz'] } : { id, type: 'grind' }),
  };
  // Not a lock on purpose: two calls run side by side here, so only the rows' own locks keep them apart.
  const battle = { runFutureCombatMutation: async (id, work) => { const result = await work(); rebuilt.push(id); return result; }, withCharacterQueueLock: (_id, work) => work() };
  const inventory = new InventoryService(db.repos.InventoryItem, db.repos.Character, data);
  const gear = new EquipmentService(db.repos.EquippedItem, db.repos.Character, {}, db.repos.InventoryItem, db.repos.BattleQueueEntry, data, battle);
  const gateway = { publishMailNewItem: async () => {}, publishItemsObtained: async () => {} };
  const mail = new MailService(data, db.manager, battle, gateway);
  const market = new MarketService(db.repos.MarketOrder, db.repos.MarketDeal, db.repos.InventoryItem, db.repos.Character, data, battle, mail, db.manager,
    { publish: async () => {} }, gateway, { announceMarketListing: async () => {} }, { refresh: async () => {} });
  const shared = Object.create(SharedBattleService.prototype);
  Object.assign(shared, { data, inventory, logger: { warn: () => {} } });
  let slotIndex = 0;
  const give = (itemId, extra = {}) => {
    assert(byId[itemId], itemId);
    const row = { id: randomUUID(), characterId: 'c1', location: 'inventory', slotIndex: slotIndex++, itemId, quantity: 1, instanceData: null, ...extra };
    db.tables.InventoryItem.push(row); return row.id;
  };
  const row = (id) => db.tables.InventoryItem.find((one) => one.id === id);
  const hero = (id = 'c1') => db.tables.Character.find((one) => one.id === id);
  /** The request of a browser that sees the bag as it is now, or as `then` says. */
  const request = (essence, piece, then = {}) => ({ essenceInventoryItemId: essence, equipmentInventoryItemId: piece, essenceItemId: row(essence)?.itemId,
    equipmentItemId: row(piece)?.itemId, equipmentInstanceData: copy(row(piece)?.instanceData), ...then });
  const socket = (essence, piece, then) => gear.socketEssence('c1', request(essence, piece, then));
  return { ...db, data, battle, inventory, gear, mail, market, shared, rebuilt, give, row, hero, request, socket };
}
/** The call is refused with this code and status, and nothing in the bag, the character or the queue moved. */
async function refused(g, call, status, code) {
  const before = copy([g.tables, g.intents]), rebuilds = g.rebuilt.length;
  await assert.rejects(call, (error) => {
    assert.equal(error.getStatus?.(), status, error.stack);
    if (code) assert.equal(error.getResponse().code, code);
    return true;
  });
  assert.deepEqual([g.tables, g.intents], before, `${code} changed something`);
  assert.equal(g.rebuilt.length, rebuilds, `${code} rebuilt the queue`);
}
const rolls = { rolledStat: 'atk', rolledStatValue: 15, refinementLevel: 7, refinementAttempts: 9, refinementBaseRolledStatValue: 10 };

// --- Rules ----------------------------------------------------------------------------------------------------------
test('capacity: none on T1, capes and accessories, one on T2+ gear, two on a two-handed weapon', () => {
  const seen = new Set();
  for (const item of equipment) {
    const none = item.tier < 2 || ['cape', 'accessory'].includes(item.slot);
    assert.equal(essenceCapacity(item), none ? 0 : item.twoHanded ? 2 : 1, item.id);
    seen.add(`${item.tier}:${item.weaponType ?? item.slot}`);
  }
  for (const tier of [1, 2, 3, 4]) for (const kind of ['head', 'body', 'shoes', 'cape', 'accessory', 'sword', 'dagger', 'rod', 'shield', 'rune', 'greatsword', 'bow', 'staff']) {
    if (!(tier === 4 && kind === 'accessory')) assert(seen.has(`${tier}:${kind}`), `the catalogue has no T${tier} ${kind}`);
  }
  for (const kind of ['greatsword', 'bow', 'staff']) assert.equal(essenceCapacity(byId[`equip_${kind}_t2`]), 2);
  for (const other of [null, undefined, byId[BEE], byId.mat_bliss_stone]) assert.equal(essenceCapacity(other), 0);
});

test('an essence fits only its kind of gear', () => {
  const fits = (essence, item) => essenceSocketError(byId[essence], byId[item], null);
  for (const kind of ['sword', 'dagger', 'rod', 'greatsword', 'bow', 'staff']) assert.equal(fits(BEE, `equip_${kind}_t2`), null, kind);
  assert.equal(fits(BEE, 'equip_shield_t2'), 'slot');
  assert.equal(fits(BEE, 'equip_rune_t2'), 'slot');
  assert.equal(fits(CRAB, 'equip_shield_t2'), null);
  assert.equal(fits(CRAB, 'equip_rune_t2'), 'slot');
  assert.equal(fits(CRAB, 'equip_dagger_t2'), 'slot');
  assert.equal(fits(WISP, 'equip_rune_t3'), null);
  assert.equal(fits(SLIME, 'equip_head_magic_t2'), null);
  assert.equal(fits(SLIME, 'equip_body_magic_t2'), 'slot');
  assert.equal(fits(SLIME, 'equip_cape_magic_t2'), 'slot');
  assert.equal(fits(BEE, 'equip_sword_t1'), 'tier');
  assert.equal(fits('mat_bliss_stone', 'equip_sword_t2'), 'slot');
  assert.equal(fits(BEE, BEE), 'slot');
  // Every essence has gear to go into.
  for (const essence of catalogue.essences) assert(equipment.some((item) => !essenceSocketError(essence, item, null)), essence.id);
});

test('a full piece, or the same essence twice, is refused', () => {
  const at = (item, essences) => essenceSocketError(byId[BEE], byId[item], { refinementLevel: 3, essences });
  assert.equal(at('equip_sword_t2', [WOLF]), 'full');
  assert.equal(at('equip_greatsword_t2', [WOLF]), null);
  assert.equal(at('equip_greatsword_t2', [BEE]), 'duplicate');
  assert.equal(at('equip_greatsword_t2', [WOLF, 'essence_unicorn']), 'full');
  assert.deepEqual(essenceIds({ essences: [BEE, WOLF] }), [BEE, WOLF]);
  for (const none of [null, undefined, {}, { essences: 'x' }, { essences: null }]) assert.deepEqual(essenceIds(none), []);
});

// --- Socketing ------------------------------------------------------------------------------------------------------
test('it takes one from the stack, keeps refinement and rolls, and rebuilds the queue', async () => {
  const g = game(), essence = g.give(BEE, { quantity: 3 }), sword = g.give('equip_sword_t2', { instanceData: { ...rolls } }), twin = g.give('equip_sword_t2', { instanceData: { ...rolls } });
  const version = g.hero().stateVersion;
  const result = await g.socket(essence, sword);
  assert.equal(g.row(essence).quantity, 2);
  assert.deepEqual(g.row(sword).instanceData, { ...rolls, essences: [BEE] });
  assert.deepEqual(g.row(twin).instanceData, rolls, 'the other identical sword is untouched');
  assert.deepEqual(g.rebuilt, ['c1']);
  assert(g.hero().stateVersion > version, 'the browser drops an answer whose version did not rise');
  assert.deepEqual(result, { essenceId: BEE, itemId: 'equip_sword_t2', inventoryItemId: sword, essences: [BEE] });
});

test('the last one of a stack leaves the bag, and a plain piece works', async () => {
  const g = game(), essence = g.give(SLIME), helmet = g.give('equip_head_phys_t3');
  await g.socket(essence, helmet);
  assert.equal(g.row(essence), undefined);
  assert.deepEqual(g.row(helmet).instanceData, { essences: [SLIME] });
});

test('it needs no town, and the piece may be above the character', async () => {
  const g = game(); g.hero().level = 1;
  const essence = g.give(BEE), sword = g.give('equip_sword_t4');
  await g.socket(essence, sword);
  assert.deepEqual(essenceIds(g.row(sword).instanceData), [BEE]);
});

test('a two-handed weapon takes two different essences, never two equal', async () => {
  const g = game(), bees = g.give(BEE, { quantity: 5 }), wolf = g.give(WOLF, { quantity: 5 }), sword = g.give('equip_greatsword_t3');
  await g.socket(bees, sword);
  await refused(g, () => g.socket(bees, sword), 400, 'ESSENCE_DUPLICATE');
  await g.socket(wolf, sword);
  assert.deepEqual(g.row(sword).instanceData.essences, [BEE, WOLF]);
  await refused(g, () => g.socket(g.give('essence_unicorn'), sword).finally(() => g.tables.InventoryItem.pop()), 400, 'ESSENCE_FULL');
  assert.equal(g.row(bees).quantity, 4); assert.equal(g.row(wolf).quantity, 4);
});

test('refusals: T1, wrong kind, full, not an essence, not gear', async () => {
  const g = game(), bee = g.give(BEE, { quantity: 9 }), stone = g.give('mat_bliss_stone');
  const t1 = g.give('equip_sword_t1'), shield = g.give('equip_shield_t2'), full = g.give('equip_dagger_t2', { instanceData: { essences: [WOLF] } });
  await refused(g, () => g.socket(bee, t1), 400, 'ESSENCE_TIER');
  await refused(g, () => g.socket(bee, shield), 400, 'ESSENCE_SLOT');
  await refused(g, () => g.socket(bee, full), 400, 'ESSENCE_FULL');
  await refused(g, () => g.socket(stone, g.give('equip_sword_t2')).finally(() => g.tables.InventoryItem.pop()), 400, 'ESSENCE_SLOT');
  await refused(g, () => g.socket(bee, stone), 400, 'ESSENCE_SLOT');
  await refused(g, () => g.socket(bee, bee), 400, 'ESSENCE_SLOT');
});

test('only the own bag counts: equipped, stored, somebody else’s and unknown rows are not found', async () => {
  const g = game(), bee = g.give(BEE), sword = g.give('equip_sword_t2');
  const stored = g.give('equip_sword_t2', { location: 'warehouse' }), storedBee = g.give(BEE, { location: 'warehouse' });
  const theirs = g.give('equip_sword_t2', { characterId: 'c2' }), theirBee = g.give(BEE, { characterId: 'c2' });
  const worn = randomUUID();
  g.tables.EquippedItem.push({ id: worn, characterId: 'c1', slot: 'mainHand', itemId: 'equip_sword_t2', instanceData: null });
  for (const piece of [stored, theirs, worn, randomUUID()]) await refused(g, () => g.socket(bee, piece), 404, 'ESSENCE_GEAR_NOT_FOUND');
  for (const essence of [storedBee, theirBee, randomUUID()]) await refused(g, () => g.socket(essence, sword), 404, 'ESSENCE_NOT_FOUND');
  // PostgreSQL would answer an id that is not a uuid with an internal error.
  for (const bad of ['x', '', undefined, null, { id: bee }]) { await refused(g, () => g.socket(bad, sword), 404); await refused(g, () => g.socket(bee, bad), 404); }
});

test('a piece waiting to be equipped after the battle is refused', async () => {
  const g = game(), bee = g.give(BEE), sword = g.give('equip_sword_t2');
  g.hero().pendingEquipmentChanges = { mainHand: { itemId: 'equip_sword_t2', instanceData: null, inventoryItemId: sword } };
  await refused(g, () => g.socket(bee, sword), 400, 'ESSENCE_GEAR_RESERVED');
  g.hero().pendingEquipmentChanges = null;
  // The same choice as the game stores it today: an equip command on hold until the battle ends.
  const hold = (payload) => { g.intents.splice(0, 1, { id: 'i', characterId: 'c1', clientRequestId: 'r', sequence: 1, kind: 'equip', payload, status: 'pending' }); };
  hold({ slot: 'mainHand', itemId: 'equip_sword_t2', inventoryItemId: sword });
  await refused(g, () => g.socket(bee, sword), 400, 'ESSENCE_GEAR_RESERVED');
  hold({ slot: 'mainHand', itemId: 'equip_sword_t2' });
  await refused(g, () => g.socket(bee, sword), 400, 'ESSENCE_GEAR_RESERVED');
  hold({ slot: 'head', itemId: 'equip_head_phys_t2', inventoryItemId: randomUUID() });
  await g.socket(bee, sword);
  assert.deepEqual(essenceIds(g.row(sword).instanceData), [BEE]);
});

test('a second dagger in either hand takes its own essence', async () => {
  const g = game(), bee = g.give(BEE, { quantity: 2 }), one = g.give('equip_dagger_t2'), two = g.give('equip_dagger_t2');
  await g.socket(bee, one); await g.socket(bee, two);
  g.repos.BattleQueueEntry.findOne = async () => null;
  await g.gear.equipItem('c1', 'mainHand', 'equip_dagger_t2', one);
  await g.gear.equipItem('c1', 'offHand', 'equip_dagger_t2', two);
  assert.deepEqual(g.tables.EquippedItem.map((row) => [row.slot, row.instanceData]), [['mainHand', { essences: [BEE] }], ['offHand', { essences: [BEE] }]]);
});

test('two calls at the same time: a single essence is spent once', async () => {
  const g = game(), bee = g.give(BEE), one = g.give('equip_sword_t2'), two = g.give('equip_dagger_t2');
  const results = await Promise.allSettled([g.socket(bee, one), g.socket(bee, two)]);
  assert.deepEqual(results.map((result) => result.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(results.find((result) => result.status === 'rejected').reason.getStatus(), 404);
  assert.equal([one, two].flatMap((id) => essenceIds(g.row(id).instanceData)).length, 1);
  assert.equal(g.row(bee), undefined);
});

test('double click on the same piece: one leaves the stack, the second answers with an error', async () => {
  for (const piece of ['equip_sword_t2', 'equip_greatsword_t2']) {
    const g = game(), bee = g.give(BEE, { quantity: 4 }), id = g.give(piece);
    const results = await Promise.allSettled([g.socket(bee, id), g.socket(bee, id)]);
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(results.find((result) => result.status === 'rejected').reason.getResponse().code, 'ESSENCE_GEAR_CHANGED');
    assert.equal(g.row(bee).quantity, 3); assert.deepEqual(essenceIds(g.row(id).instanceData), [BEE]);
    assert.equal(g.rebuilt.length, 1);
  }
});

// --- In a party -----------------------------------------------------------------------------------------------------
test('in a party it waits for the battle to end like a discard; alone it is immediate', async () => {
  let member = { partyId: 'p' }, sent = null;
  const seen = { essenceInventoryItemId: 'e', essenceItemId: BEE, equipmentInventoryItemId: 'g', equipmentItemId: 'equip_sword_t2', equipmentInstanceData: { essences: [] } };
  const party = { member: async () => member, enqueue: async (...args) => { sent = args; return { actions: [], intent: { id: 'i', status: 'pending' } }; } };
  const interceptor = new PartyActionInterceptor(party, { getCharacterByUserId: async () => ({ id: 'c1' }), getCharacterDtoById: async () => ({ id: 'c1', stateVersion: 4 }) },
    { getInventory: async () => [] }, { getEquipment: async () => [] });
  const req = { user: { userId: 'u' }, params: {}, headers: {}, body: { ...seen, clientRequestId: 'req' } };
  const context = { getType: () => 'http', switchToHttp: () => ({ getRequest: () => req }), getClass: () => ({ name: 'EquipmentController' }), getHandler: () => ({ name: 'socketEssence' }) };
  const answer = await lastValueFrom(interceptor.intercept(context, { handle: () => assert.fail('a party member must be queued') }));
  assert.deepEqual(sent, ['c1', 'req', 'essence_socket', seen]);
  assert.equal(answer.intent.status, 'pending');
  member = null; sent = null;
  assert.deepEqual(await lastValueFrom(interceptor.intercept(context, { handle: () => of('immediate') })), 'immediate');
  assert.equal(sent, null);
  const { EquipmentController } = api('modules/equipment/equipment.controller');
  assert.equal(typeof EquipmentController.prototype.socketEssence, 'function', 'the interceptor names a real handler');
  assert.equal(Reflect.getMetadata('path', EquipmentController.prototype.socketEssence), 'essence/socket');
});

const queue = (g, essenceInventoryItemId, equipmentInventoryItemId, request = randomUUID()) =>
  g.manager.transaction((manager) => g.shared.enqueue({ manager, now: Date.now() }, 'c1', request, 'essence_socket', g.request(essenceInventoryItemId, equipmentInventoryItemId)));
/** What the end of the battle does with the actions on hold. */
const battleEnds = async (g) => { for (const intent of g.intents.filter((row) => row.status === 'pending')) await g.manager.transaction((manager) => g.shared.executeIntent(manager, intent, () => g.shared.apply({ manager, now: Date.now() }, intent))); };

test('party: it is checked when asked, changes nothing during the battle and applies after it', async () => {
  const g = game(), bee = g.give(BEE, { quantity: 2 }), sword = g.give('equip_sword_t2', { instanceData: { ...rolls } });
  g.sharedBattles.add('c1');
  await refused(g, () => queue(g, bee, g.tables.EquippedItem[0]?.id ?? randomUUID()), 404, 'ESSENCE_GEAR_NOT_FOUND');
  await refused(g, () => queue(g, 'undefined', sword), 404, 'ESSENCE_NOT_FOUND');
  await queue(g, bee, sword, 'click');
  assert.equal(g.row(bee).quantity, 2); assert.deepEqual(g.row(sword).instanceData, rolls);
  assert.deepEqual(publicCombatAction(g.intents[0]).target, { itemId: BEE, inventoryItemId: bee, equipmentInventoryItemId: sword }, 'the bag knows both slots to spin on');
  // The same request again is the same action, a second click is refused at once.
  await queue(g, bee, sword, 'click'); assert.equal(g.intents.length, 1);
  await refused(g, () => queue(g, bee, sword), 400, 'ESSENCE_FULL');
  g.sharedBattles.clear();
  await battleEnds(g);
  assert.equal(g.intents[0].status, 'applied');
  assert.equal(g.row(bee).quantity, 1); assert.deepEqual(g.row(sword).instanceData, { ...rolls, essences: [BEE] });
});

test('party: what is on hold counts, for the piece and for the stack', async () => {
  const g = game(), bee = g.give(BEE), wolf = g.give(WOLF), great = g.give('equip_greatsword_t2'), dagger = g.give('equip_dagger_t2');
  await queue(g, bee, great);
  await refused(g, () => queue(g, bee, great), 404, 'ESSENCE_NOT_FOUND');
  await refused(g, () => queue(g, bee, dagger), 404, 'ESSENCE_NOT_FOUND');
  await queue(g, wolf, great);
  await battleEnds(g);
  assert.deepEqual(g.intents.map((intent) => intent.status), ['applied', 'applied']);
  assert.deepEqual(g.row(great).instanceData, { essences: [BEE, WOLF] });
});

test('party: the essence never lands in the piece that took the place of the chosen one', async () => {
  // Equipping swaps in place: the bag row keeps its id and now holds what came off.
  const g = game(), bee = g.give(BEE), sword = g.give('equip_sword_t2', { instanceData: { refinementLevel: 9 } });
  await queue(g, bee, sword);
  g.row(sword).instanceData = { refinementLevel: 1 };
  await battleEnds(g);
  assert.equal(g.intents[0].status, 'failed'); assert.equal(g.intents[0].result.code, 'ESSENCE_GEAR_CHANGED');
  assert.equal(g.row(bee).quantity, 1); assert.deepEqual(g.row(sword).instanceData, { refinementLevel: 1 });
  // Chosen first, equipped after: the essence goes in and leaves with the piece.
  const h = game(), wolf = h.give(WOLF), bow = h.give('equip_bow_t2');
  await queue(h, wolf, bow);
  await h.shared.enqueue({ manager: h.manager, now: Date.now() }, 'c1', 'eq', 'equip', { slot: 'mainHand', itemId: 'equip_bow_t2', inventoryItemId: bow });
  await battleEnds(h);
  assert.deepEqual(h.intents.map((intent) => intent.status), ['applied', 'applied'], JSON.stringify(h.intents));
  assert.deepEqual(h.tables.EquippedItem.map((row) => row.instanceData), [{ essences: [WOLF] }]);
  // Equipped first: refused, it will not be in the bag.
  const k = game(), other = k.give(WOLF), staff = k.give('equip_staff_t2');
  await k.shared.enqueue({ manager: k.manager, now: Date.now() }, 'c1', 'eq', 'equip', { slot: 'mainHand', itemId: 'equip_staff_t2', inventoryItemId: staff });
  await refused(k, () => queue(k, other, staff), 400, 'ESSENCE_GEAR_RESERVED');
});

test('a stale screen: the row now holds something else, so nothing is spent', async () => {
  const g = game(), bee = g.give(BEE), sword = g.give('equip_greatsword_t2', { instanceData: { ...rolls, essences: [WOLF] } });
  const stale = [
    { equipmentItemId: 'equip_greatsword_t3' },
    { equipmentInstanceData: { ...rolls } },                                                  // had no essence yet
    { equipmentInstanceData: { ...rolls, essences: ['essence_unicorn'] } },
    { equipmentInstanceData: { ...rolls, refinementLevel: 8, essences: [WOLF] } },            // a better copy of the same sword was here
    { equipmentInstanceData: undefined },
    { essenceItemId: WOLF }, { essenceItemId: undefined },
  ];
  for (const then of stale) {
    await refused(g, () => g.socket(bee, sword, then), 409, 'ESSENCE_GEAR_CHANGED');
    await refused(g, () => g.manager.transaction((manager) => g.shared.enqueue({ manager, now: Date.now() }, 'c1', randomUUID(), 'essence_socket', g.request(bee, sword, then))), 409, 'ESSENCE_GEAR_CHANGED');
  }
  // The real thing: a swap between two copies of the same sword leaves the old one in the chosen row.
  const h = game(), one = h.give(BEE), chosen = h.give('equip_greatsword_t2', { instanceData: { refinementLevel: 9 } });
  h.repos.BattleQueueEntry.findOne = async () => null;
  h.tables.EquippedItem.push({ id: 'worn', characterId: 'c1', slot: 'mainHand', itemId: 'equip_greatsword_t2', instanceData: { refinementLevel: 1 } });
  const screen = h.request(one, chosen);
  await h.gear.equipItem('c1', 'mainHand', 'equip_greatsword_t2', chosen);
  await refused(h, () => h.gear.socketEssence('c1', screen), 409, 'ESSENCE_GEAR_CHANGED');
});

test('the request over HTTP: the DTO keeps what the browser saw, and a plain piece may send null or nothing', async () => {
  const { ValidationPipe } = require('@nestjs/common');
  const { EssenceSocketDto } = api('modules/equipment/dto/essence-socket.dto');
  const pipe = new ValidationPipe({ whitelist: false, transform: true });
  const read = (body) => pipe.transform(JSON.parse(JSON.stringify(body)), { type: 'body', metatype: EssenceSocketDto });
  const g = game(), bee = g.give(BEE, { quantity: 3 }), sword = g.give('equip_greatsword_t2', { instanceData: { ...rolls, essences: [WOLF] } });
  await g.gear.socketEssence('c1', await read(g.request(bee, sword)));
  assert.deepEqual(g.row(sword).instanceData.essences, [WOLF, BEE]);
  for (const nothing of [null, undefined]) await g.gear.socketEssence('c1', await read(g.request(bee, g.give('equip_bow_t2'), { equipmentInstanceData: nothing })));
  for (const bad of [{ essenceInventoryItemId: 'x' }, { equipmentItemId: undefined }, { essenceItemId: 5 }, { equipmentInstanceData: 'x' }]) {
    await assert.rejects(read(g.request(bee, sword, bad)), (error) => error.getStatus() === 400);
  }
});

test('party: only the essences queued before it may have joined the piece', async () => {
  const swapped = async (now) => {
    const g = game(), bee = g.give(BEE), great = g.give('equip_greatsword_t2', { instanceData: { refinementLevel: 3 } });
    await queue(g, bee, great);
    g.row(great).instanceData = now;
    await battleEnds(g);
    assert.equal(g.intents[0].status, 'failed'); assert.equal(g.intents[0].result.code, 'ESSENCE_GEAR_CHANGED');
    assert.equal(g.row(bee).quantity, 1); assert.deepEqual(g.row(great).instanceData, now);
    return g;
  };
  await swapped({ refinementLevel: 3, essences: [WOLF] }); // an equal greatsword that already had one
  const refined = await swapped({ refinementLevel: 4 });
  assert.match(refined.intents[0].result.message, /gear changed/, 'refined in between: not "must be in your bag"');
  // Two on hold: the first is refused, so the second finds the piece as it was chosen and goes in.
  const g = game(), bee = g.give(BEE), wolf = g.give(WOLF), great = g.give('equip_greatsword_t2');
  await queue(g, bee, great); await queue(g, wolf, great);
  g.tables.InventoryItem.splice(g.tables.InventoryItem.findIndex((row) => row.id === bee), 1);
  await battleEnds(g);
  assert.deepEqual(g.intents.map((intent) => intent.status), ['failed', 'applied']);
  assert.deepEqual(g.row(great).instanceData, { essences: [WOLF] });
});

test('party: the essence or the piece is listed, mailed or stored while the action waits', async () => {
  const moves = {
    listed: (g, id) => g.market.placeSellOrder('c1', g.row(id).itemId, 1, 1000, undefined, id),
    mailed: (g, id) => g.mail.sendMail('c1', 'Hero c2', 'gift', 'x', undefined, g.row(id).itemId, 1, undefined, id),
    stored: (g, id) => g.inventory.transferInventoryRow('c1', id, 'inventory', 'warehouse'),
  };
  for (const [name, move] of Object.entries(moves)) for (const which of ['essence', 'piece']) {
    const g = game({ town: true }), bee = g.give(BEE), sword = g.give('equip_sword_t2', { instanceData: { ...rolls } });
    await queue(g, bee, sword);
    await move(g, which === 'essence' ? bee : sword);
    const before = copy(g.tables);
    await battleEnds(g);
    assert.equal(g.intents[0].status, 'failed', `${which} ${name}`);
    assert.equal(g.intents[0].result.code, which === 'essence' ? 'ESSENCE_NOT_FOUND' : 'ESSENCE_GEAR_NOT_FOUND', `${which} ${name}`);
    assert.deepEqual(g.tables, before, `${which} ${name}: nothing is spent`);
  }
});

// --- The essence stays with the piece -------------------------------------------------------------------------------
/** One refinement with this outcome: the roll comes from the row id, so look for an id that gives it. */
async function refine(level, wanted, useDivineShard = false) {
  for (let attempt = 0; attempt < 400; attempt++) {
    const g = game({ town: true });
    g.give('mat_bliss_stone', { quantity: 5 }); g.give('mat_divine_shard', { quantity: 5 });
    const id = g.give('equip_greatsword_t3', { instanceData: { ...rolls, refinementLevel: level, essences: [BEE, WOLF] } });
    const result = await g.gear.refineItem('c1', id, useDivineShard);
    if (result.outcome === wanted) return { g, row: g.row(id), result };
  }
  assert.fail(`no ${wanted} at +${level}`);
}
test('refinement up and down keeps the essences; the piece that breaks takes them with it', async () => {
  const up = await refine(4, 'success');
  assert.equal(up.row.instanceData.refinementLevel, 5); assert.deepEqual(up.row.instanceData.essences, [BEE, WOLF]);
  const down = await refine(7, 'failure');
  assert.equal(down.row.instanceData.refinementLevel, 6); assert.deepEqual(down.row.instanceData.essences, [BEE, WOLF]);
  const shard = await refine(10, 'failure', true);
  assert.equal(shard.row.instanceData.refinementLevel, 9); assert.deepEqual(shard.row.instanceData.essences, [BEE, WOLF]);
  const broken = await refine(9, 'destroyed');
  assert.equal(broken.row, undefined);
  assert(!broken.g.tables.InventoryItem.some((row) => byId[row.itemId].type === 'essence'), 'the essences do not come back');
});

const socketed = { ...rolls, essences: [BEE, WOLF] };
test('equip, swap and unequip keep the essences on their own piece', async () => {
  const g = game(); g.repos.BattleQueueEntry.findOne = async () => null;
  const one = g.give('equip_greatsword_t3', { instanceData: copy(socketed) }), two = g.give('equip_greatsword_t3', { instanceData: { ...rolls, essences: [WOLF] } });
  await g.gear.equipItem('c1', 'mainHand', 'equip_greatsword_t3', one);
  await g.gear.equipItem('c1', 'mainHand', 'equip_greatsword_t3', two); // the same sword but for its essences: a real swap
  assert.deepEqual(g.tables.EquippedItem[0].instanceData.essences, [WOLF]);
  assert.deepEqual(g.tables.InventoryItem.map((row) => row.instanceData.essences), [[BEE, WOLF]]);
  await g.gear.unequipItem('c1', 'mainHand');
  assert.deepEqual(g.tables.InventoryItem.map((row) => row.instanceData.essences), [[BEE, WOLF], [WOLF]]);
  // Staged during a battle and applied when it ends.
  const h = game(); h.repos.BattleQueueEntry.findOne = async () => ({ startAt: new Date(Date.now() - 1000), endAt: new Date(Date.now() + 60000) });
  h.tables.EquippedItem.push({ id: 'worn', characterId: 'c1', slot: 'mainHand', itemId: 'equip_greatsword_t3', instanceData: { essences: [WOLF] } });
  const staged = h.give('equip_greatsword_t3', { instanceData: copy(socketed) });
  await h.gear.equipItem('c1', 'mainHand', 'equip_greatsword_t3', staged);
  await h.gear.applyPendingEquipmentChanges('c1', h.manager);
  assert.deepEqual(h.tables.EquippedItem[0].instanceData, socketed);
  assert.deepEqual(h.row(staged).instanceData, { essences: [WOLF] });
});

test('storage and moving in the bag keep them, and two pieces that differ only in essences never merge', async () => {
  const g = game({ town: true }), one = g.give('equip_greatsword_t3', { instanceData: copy(socketed) }), two = g.give('equip_greatsword_t3', { instanceData: { ...rolls } });
  await g.inventory.transferInventoryRow('c1', one, 'inventory', 'warehouse');
  await g.inventory.transferInventoryRow('c1', two, 'inventory', 'warehouse');
  assert.deepEqual(g.tables.InventoryItem.map((row) => [row.location, row.quantity, row.instanceData]), [['warehouse', 1, socketed], ['warehouse', 1, rolls]]);
  await g.inventory.transferInventoryRow('c1', one, 'warehouse', 'inventory');
  await g.inventory.transferInventoryRow('c1', two, 'warehouse', 'inventory');
  const [a, b] = [g.row(one).slotIndex, g.row(two).slotIndex];
  await g.inventory.moveItemToSlot('c1', one, b);
  assert.deepEqual([g.row(one).slotIndex, g.row(two).slotIndex], [b, a], 'dropping one on the other trades places');
  assert.deepEqual([g.row(one).instanceData, g.row(two).instanceData], [socketed, rolls]);
  await g.manager.transaction((manager) => g.inventory.addItem('c1', 'equip_greatsword_t3', 1, 'inventory', copy(socketed), manager));
  assert.deepEqual(g.tables.InventoryItem.map((row) => row.quantity), [1, 1, 1]);
});

test('mail carries the essences', async () => {
  const g = game({ town: true }), sword = g.give('equip_greatsword_t3', { instanceData: copy(socketed) });
  const mail = await g.mail.sendMail('c1', 'Hero c2', 'gift', 'for you', undefined, 'equip_greatsword_t3', 1, undefined, sword);
  assert.equal(g.row(sword), undefined);
  await g.mail.collectAttachments('c2', mail.id);
  assert.deepEqual(g.tables.InventoryItem.map((row) => [row.characterId, row.instanceData]), [['c2', socketed]]);
});

test('the Market carries them: bought, cancelled and expired', async () => {
  for (const end of ['bought', 'cancelled', 'expired']) {
    const g = game({ town: true }), sword = g.give('equip_greatsword_t3', { instanceData: copy(socketed) });
    const { order } = await g.market.placeSellOrder('c1', 'equip_greatsword_t3', 1, 1000, undefined, sword);
    assert.deepEqual(g.tables.MarketOrder[0].itemInstanceData, socketed);
    if (end === 'bought') await g.market.purchaseOrder('c2', order.id, 1);
    if (end === 'cancelled') await g.market.cancelOrder(order.id, 'c1');
    if (end === 'expired') { g.tables.MarketOrder[0].expiresAt = new Date(0); await g.market.expireOrders(); }
    const owner = end === 'bought' ? 'c2' : 'c1';
    await g.mail.collectAttachments(owner, g.tables.MailMessage.find((row) => row.itemId).id);
    assert.deepEqual(g.tables.InventoryItem.map((row) => [row.characterId, row.instanceData]), [[owner, socketed]], end);
  }
});

test('a quest reward stays non-tradable with an essence in it', async () => {
  const g = game({ town: true }), mark = { questReward: { questId: 'forest_ancient_teardrop', marketTradable: false } };
  const boots = g.give('equip_shoes_fire_t3', { instanceData: { ...mark } });
  await g.socket(g.give('essence_fieldbat'), boots);
  assert.deepEqual(g.row(boots).instanceData, { ...mark, essences: ['essence_fieldbat'] });
  await assert.rejects(g.market.placeSellOrder('c1', 'equip_shoes_fire_t3', 1, 1000, undefined, boots), /Quest-reward/);
  await assert.rejects(g.mail.sendMail('c1', 'Hero c2', 'gift', 'x', undefined, 'equip_shoes_fire_t3', 1, undefined, boots), /Quest-reward/);
});

test('every refusal has its Portuguese text', () => {
  const { ESSENCE_REFUSALS } = api('modules/equipment/essence-socket');
  const locale = fs.readFileSync(path.join(root, 'apps/frontend/src/app/core/locale.service.ts'), 'utf8');
  for (const [code, message] of Object.entries(ESSENCE_REFUSALS)) assert(locale.includes(`'${message}': '`), `${code}: ${message}`);
});

(async () => {
  let failed = 0;
  for (const [title, fn] of tests) {
    try { await fn(); console.log(`ok - ${title}`); }
    catch (error) { failed++; console.error(`FAIL - ${title}\n${error.stack}`); }
  }
  console.log(`essence-socket: ${tests.length - failed}/${tests.length} passed`);
  process.exitCode = failed ? 1 : 0;
})();
