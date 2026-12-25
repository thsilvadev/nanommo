// Direct-execution Node test: `node apps/api/test/unfinished-battle-privacy.test.js` (after building shared and api).
// What a fight that is not over will pay (and the seed it is drawn from) never leaves the server. A finished one keeps it all.
const assert = require('node:assert/strict');
const { mock } = require('node:test');
const { start } = require('./future-combat-same-draw.test.js');
const { BattleService } = require('../dist/apps/api/src/modules/battle/battle.service');
const { BattleController } = require('../dist/apps/api/src/modules/battle/battle.controller');
const { GatewayService } = require('../dist/apps/api/src/modules/gateway/gateway.service');
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service');

const LOOT = 'secret_loot', SPENT = 'secret_spent', BAG = 'secret_bag', XP = 987654321, GOLD = 876543219;
const HIDDEN_KEYS = ['drops', 'xpGain', 'goldGain', 'itemsConsumed', 'startingSnapshot', 'seedUsed', 'seed', 'inventory'];
const keysOf = (value) => (value && typeof value === 'object' ? Object.entries(value).flatMap(([key, child]) => [...(Array.isArray(value) ? [] : [key]), ...keysOf(child)]) : []);
const wire = (value) => JSON.parse(JSON.stringify(value));

/** Marks every stored row, so that a reward is recognised wherever it shows up. */
function plant(rows) {
  for (const row of rows) {
    Object.assign(row, { drops: [{ itemId: LOOT, quantity: 1 }], xpGain: XP, goldGain: GOLD, itemsConsumed: [{ itemId: SPENT, quantity: 1 }] });
    row.startingSnapshot.inventory = { [BAG]: 3 };
    row.log.header.v2Input.actors[0].inventory = { [BAG]: 3 };
  }
}
function assertPrivate(entries, rows, exit) {
  assert(entries.length >= 3, `${exit}: rows to look at`);
  const keys = new Set(keysOf(entries)), text = JSON.stringify(entries);
  assert.deepEqual(HIDDEN_KEYS.filter((key) => keys.has(key)), [], `${exit}: hidden fields`);
  for (const secret of [LOOT, SPENT, BAG, XP, GOLD, ...rows.map((row) => row.seedUsed)]) assert(!text.includes(String(secret)), `${exit}: ${secret}`);
}
/** What the queue, the arena, the timers and the sounds read from a row. */
function assertPlayable(entries, rows, exit) {
  for (const entry of entries) {
    const row = wire(rows.find((candidate) => candidate.id === entry.id));
    for (const key of ['id', 'characterId', 'sequenceIndex', 'tickDurationMs', 'mapId', 'monsterId', 'startAt', 'endAt', 'outcome', 'hpAfter', 'spAfter', 'resolved']) assert.deepEqual(entry[key], row[key], `${exit}: ${key}`);
    // Nothing but the named fields goes out: a new one stays private until it is added here and in queue-entry-privacy.ts.
    const only = (sent, whole, fields, where) => {
      assert.deepEqual(Object.keys(sent).filter((key) => !fields.includes(key)), [], `${exit}: ${where} has a field nobody listed`);
      for (const key of fields) assert.deepEqual(sent[key], whole[key], `${exit}: ${where}.${key}`);
    };
    const { header: { v2Input: { actors, ...input }, ...header }, ...log } = entry.log, stored = row.log.header;
    only(log, row.log, ['events', 'v2Events', 'outcome', 'durationTicks', 'searchStartAt'], 'log');
    only(header, stored, ['characterSnapshot', 'monsterSnapshot', 'raidMonsterId', 'raidSnapshot', 'tickDurationMs'], 'header');
    only(input, stored.v2Input, ['definitions', 'tickDurationMs'], 'v2Input');
    assert.equal(actors.length, stored.v2Input.actors.length);
    actors.forEach((actor, index) => only(actor, stored.v2Input.actors[index], ['id', 'name', 'kind', 'team', 'position', 'snapshot', 'definitionId', 'principalActorId', 'encounterRole'], 'actor'));
  }
}

async function main() {
  mock.timers.enable({ apis: ['Date'] });
  const w = await start(), sent = [];
  const redis = { publish: async (channel, payload) => { sent.push({ channel, payload: JSON.parse(payload) }); } };
  const bag = { getItemCount: async () => 5, removeItem: async () => {}, addItem: async () => {} };
  Object.assign(w.service, { inventoryService: bag, gatewayService: new GatewayService(redis), buildAuthoritativeBattleSnapshot: async () => ({ stateRevision: 1, characterAfter: { id: 'c' }, inventoryAfter: [] }) });
  for (const name of ['safePublishQueueUpdated', 'safePublishBattleResolved', 'publishQueueUpdated']) w.service[name] = BattleService.prototype[name];
  w.service.dataService.getMapById = ((get) => (id) => ({ name: id, ...get(id) }))(w.service.dataService.getMapById);
  w.queueRepo.manager.query = async () => []; // no party battles in the history
  const controller = new BattleController(w.service, { getCharacterByUserId: async () => w.character });
  const req = { user: { userId: 'u' } };
  const running = await w.during(); // one fight running, the others to come
  plant(w.rows);
  const stored = structuredClone(w.rows);
  assert(w.rows.some((row) => row.log.header.raidMonsterId), 'a raid is in the queue');

  const exits = {
    'GET /battles/queue': async () => controller.getQueue(req),
    'POST /battles/queue': async () => controller.queueBattles(req),
    'battle:queueUpdated': async () => { sent.length = 0; await w.service.publishQueueUpdated('c'); assert.equal(sent[0].channel, 'gateway:battle:queueUpdated:c'); assert.equal(sent[0].payload.stateRevision, 1); return sent[0].payload.entries; },
  };
  for (const [exit, call] of Object.entries(exits)) {
    const entries = wire(await call());
    assert.equal(entries[0].id, running.id, `${exit}: the running fight comes first`);
    assertPrivate(entries, w.rows, exit); assertPlayable(entries, w.rows, exit);
  }
  assert.deepEqual(w.rows, stored, 'the stored rows are untouched');

  { // The top-up and the rebuild after a combat change publish newly simulated rows.
    sent.length = 0; await w.save(15); await w.finish();
    const updates = sent.filter((message) => message.channel.startsWith('gateway:battle:queueUpdated'));
    assert(updates.length >= 2);
    for (const { payload } of updates) assert.deepEqual(HIDDEN_KEYS.filter((key) => keysOf(payload.entries).includes(key)), []);
  }
  { // The fight that ended: its notice and its log tell everything.
    const notice = sent.find((message) => message.channel === 'gateway:battle:resolved:c').payload;
    assert.equal(notice.entryId, running.id); assert.equal(notice.xpGain, XP); assert.equal(notice.goldGain, GOLD); assert.deepEqual(notice.drops, [{ itemId: LOOT, quantity: 1 }]);
    const detail = await controller.getHistoryDetail(req, running.id);
    assert.deepEqual([detail.drops, detail.itemsConsumed, detail.xpGain, detail.seedUsed], [[{ itemId: LOOT, quantity: 1 }], [{ itemId: SPENT, quantity: 1 }], XP, running.seedUsed]);
    assert.deepEqual(detail.log, running.log);
    const next = (await w.queue())[0];
    await assert.rejects(controller.getHistoryDetail(req, next.id), /not found/i, 'a fight to come has no log to open');
  }
  { // The party's battle is stored with the same input: the view of it is a list of allowed fields.
    const { v2Input } = running.log.header;
    const row = { id: 'b', revision: 1, partyId: 'p', mapId: 'map_field', startAt: running.startAt, endAt: running.endAt, state: 'running', seed: running.seedUsed, snapshot: structuredClone(v2Input),
      log: { version: 2, outcome: 'win', events: running.log.v2Events, durationTicks: running.log.durationTicks, actorsAfter: { c: { hp: 5, sp: 0, position: {}, statusEffects: [], inventory: { [BAG]: 1 }, stolenItems: [LOOT] } } },
      result: { awards: [{ characterId: 'c', xp: XP, drops: [{ itemId: LOOT, quantity: 1 }] }] } };
    const db = { query: async (sql) => (sql.includes('FROM shared_battles') ? [row] : []) };
    const view = wire(await Object.assign(Object.create(SharedBattleService.prototype), { db }).publicBattle('c'));
    assert.equal(view.log.events.length, running.log.v2Events.length);
    assertPrivate([view, view, view], [running], 'party battle');
  }
  console.log('unfinished-battle-privacy passed');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
