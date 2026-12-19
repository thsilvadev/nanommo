// Discarding a stack while in a party waits for the battle boundary like equip/use/split do (spinner on the
// item), instead of failing with "Items are reserved during a shared battle" while the party fights non-stop.
// Solo discards stay immediate. Run after `pnpm --filter @nanommo/api build`.
const assert = require('node:assert/strict');
const { PartyActionInterceptor } = require('../dist/apps/api/src/modules/party/party-action.interceptor');
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service');
const { publicCombatAction } = require('../dist/apps/api/src/modules/party/combat-action-view');
const { InventoryService } = require('../dist/apps/api/src/modules/inventory/inventory.service');
const { lastValueFrom, of } = require(require.resolve('rxjs', { paths: [require.resolve('@nestjs/common')] }));

(async () => {
  // 1. Party member: the HTTP discard becomes a queued action. Solo: untouched.
  let sent = null; let member = { partyId: 'p' };
  const party = { member: async () => member, enqueue: async (...args) => { sent = args; return { actions: [{ id: 'a', clientRequestId: 'req', status: 'pending' }] }; } };
  const interceptor = new PartyActionInterceptor(party, { getCharacterByUserId: async () => ({ id: 'char' }), getCharacterDtoById: async () => ({ id: 'char', stateVersion: 3 }) },
    { getInventory: async () => [] }, { getEquipment: async () => [] });
  const req = { user: { userId: 'u' }, params: {}, headers: {}, body: { itemId: 'row', clientRequestId: 'req' } };
  const ctx = { getType: () => 'http', switchToHttp: () => ({ getRequest: () => req }), getClass: () => ({ name: 'InventoryController' }), getHandler: () => ({ name: 'discardStack' }) };
  const queued = await lastValueFrom(interceptor.intercept(ctx, { handle() { throw Error('party discard must be queued'); } }));
  assert.deepEqual(sent, ['char', 'req', 'discard_stack', { inventoryItemId: 'row' }]);
  assert.equal(queued.intent.status, 'pending');
  member = null; sent = null;
  const solo = await lastValueFrom(interceptor.intercept(ctx, { handle: () => of({ solo: true }) }));
  assert.deepEqual(solo, { solo: true }); assert.equal(sent, null, 'solo discard is not queued');

  // 2. The queue accepts it (validated up front) and applies it with the boundary transaction.
  const calls = [];
  const shared = Object.create(SharedBattleService.prototype);
  shared.inventory = {
    validateQueuedDiscard: async (id, row) => { calls.push(['validate', id, row]); return { inventoryItemId: row, itemId: 'potion' }; },
    discardStack: async (id, row, manager) => { calls.push(['discard', id, row, !!manager]); },
  };
  const inserted = [];
  const manager = { query: async (sql, params) => { if (sql.includes('INSERT INTO character_action_intents')) inserted.push(params); if (sql.includes('count(*)')) return [{ n: 0 }]; if (sql.includes('max(sequence)')) return [{ n: 1 }]; return []; },
    getRepository: () => ({ findOneBy: async () => ({ id: 'char' }) }) };
  await shared.enqueue({ manager, now: Date.now() }, 'char', 'req', 'discard_stack', { inventoryItemId: 'row' });
  assert.deepEqual(calls[0], ['validate', 'char', 'row']);
  assert.equal(inserted[0][4], 'discard_stack'); assert.deepEqual(JSON.parse(inserted[0][5]), { inventoryItemId: 'row', itemId: 'potion' });
  await shared.apply({ manager, now: Date.now() }, { characterId: 'char', kind: 'discard_stack', payload: { inventoryItemId: 'row', itemId: 'potion' } });
  assert.deepEqual(calls[1], ['discard', 'char', 'row', true]);

  // 3. The client finds the slot to spin on.
  assert.deepEqual(publicCombatAction({ id: 'a', kind: 'discard_stack', status: 'pending', payload: { inventoryItemId: 'row', itemId: 'potion' } }).target, { itemId: 'potion', inventoryItemId: 'row' });

  // 4. Up-front validation: own stack, not quest-only.
  const inv = Object.create(InventoryService.prototype);
  inv.dataService = { getItemById: (id) => ({ questOnly: id === 'quest_key' }) };
  const rows = [{ id: 'row', characterId: 'char', itemId: 'potion', location: 'inventory' }, { id: 'key', characterId: 'char', itemId: 'quest_key', location: 'inventory' }];
  const m2 = { getRepository: () => ({ findOne: async ({ where }) => rows.find((r) => r.id === where.id && r.characterId === where.characterId && r.location === where.location) ?? null }) };
  assert.deepEqual(await inv.validateQueuedDiscard('char', 'row', m2), { inventoryItemId: 'row', itemId: 'potion' });
  await assert.rejects(inv.validateQueuedDiscard('other', 'row', m2), /not found/);
  await assert.rejects(inv.validateQueuedDiscard('char', 'key', m2), /Quest-only/);
  console.log('party-queued-discard: party discards wait for the battle boundary, solo stays immediate');
})().catch((e) => { console.error(e); process.exitCode = 1; });
