// Party events used to arrive as bare {refresh:true}; every client then re-read GET /characters,
// /inventory and /battles/queue over HTTP on each one, feeding the per-route throttler. The outbox
// relay now attaches the recipient's authoritative Character/Inventory to events that can change
// them. Regeneration notices (reason 'resources') stay light: the regenerated character already
// receives its own snapshot through battle:queueUpdated, and teammates only need GET /party.
// Run after `pnpm --filter @nanommo/api build`.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PartyWorkerService } = require('../dist/apps/api/src/modules/party/party-worker.service');

const outbox = [
  { id: 'e1', characterId: 'c1', event: 'party:actionUpdated', payload: { refresh: true, id: 'intent-1' } },
  { id: 'e2', characterId: 'c1', event: 'battle:sharedUpdated', payload: { refresh: true, battleId: 'b1', revision: 2, raids: [{ monsterId: 'mon_bandit', raidMonsterId: 'mon_direwolf' }, { monsterId: 'mon_bandit', raidMonsterId: 'mon_direwolf' }] } },
  { id: 'e3', characterId: 'c1', event: 'party:updated', payload: { refresh: true, revision: 4 } },
  { id: 'e4', characterId: 'c1', event: 'party:updated', payload: { refresh: true, reason: 'resources' } },
  { id: 'e5', characterId: 'c1', event: 'party:invite', payload: { refresh: true } },
  { id: 'e6', characterId: 'c1', event: 'battle:resolved', payload: { hydrate: true, entryId: 'b1' } },
];
let served = false;
const db = { query: async (sql) => {
  if (sql.includes('FROM party_outbox')) { if (served) return []; served = true; return outbox; }
  return [];
} };
const published = [];
const redis = { publish: async (channel, body) => { published.push([channel, JSON.parse(body)]); } };
const hydrations = [];
const announced = [];
const characters = { getCharacterDtoById: async (id) => { hydrations.push(id); return { id, stateVersion: 42 }; } };
const inventory = { getInventory: async () => [{ id: 'row-1' }] };
const worker = new PartyWorkerService(db, { tryAccepted: async () => {}, matchmake: async () => {} },
  { isLocallyReady: () => true, assertReadyForProcessing: async () => {} }, redis, characters, inventory,
  { queueBattles: async () => [], announceRaid: async (...args) => { announced.push(args); if (announced.length === 1) throw new Error('redis down'); } }, { syncCharacter: async () => {} });

(async () => {
  await worker.pulse();
  const byEvent = Object.fromEntries(published.map(([channel, body]) => [channel + '#' + (body.reason ?? body.entryId ?? body.battleId ?? body.id ?? body.revision ?? ''), body]));
  const hydrated = (body) => body.stateRevision === 42 && body.characterAfter?.id === 'c1' && Array.isArray(body.inventoryAfter) && body.hydrate === undefined;

  assert.ok(hydrated(byEvent['gateway:party:actionUpdated:c1#intent-1']), 'applied/failed intents carry the recipient snapshot');
  assert.ok(hydrated(byEvent['gateway:battle:sharedUpdated:c1#b1']), 'shared battle start/resolve carries the recipient snapshot');
  assert.deepEqual(announced, [['c1', 'mon_bandit', 'mon_direwolf', 'raid:b1:0'], ['c1', 'mon_bandit', 'mon_direwolf', 'raid:b1:1']], 'each raid of a shared battle is announced; a failed line does not stop the rest');
  assert.equal(byEvent['gateway:battle:sharedUpdated:c1#b1'].raids, undefined, 'the announcement stays out of the client payload');
  assert.ok(hydrated(byEvent['gateway:party:updated:c1#4']), 'membership/party changes carry the recipient snapshot');
  assert.ok(hydrated(byEvent['gateway:battle:resolved:c1#b1']), 'explicit hydrate still works');
  const regen = byEvent['gateway:party:updated:c1#resources'];
  assert.ok(regen && regen.characterAfter === undefined, 'regeneration notices are not hydrated (sent every 10 s to every member)');
  assert.equal(byEvent['gateway:party:invite:c1#']?.characterAfter, undefined, 'invites do not change the recipient state');
  assert.equal(hydrations.length, 4);

  const partyService = fs.readFileSync(path.join(__dirname, '../src/modules/party/party.service.ts'), 'utf8');
  const notify = partyService.slice(partyService.indexOf('async notifyResourcesChanged'), partyService.indexOf('async get(characterId'));
  assert.match(notify, /'party:updated',\s*\{\s*refresh:\s*true,\s*reason:\s*'resources'\s*\}/, 'regeneration notices are tagged so clients skip the state read');
  console.log('party-outbox-hydrates-state: ok');
})().catch((error) => { console.error(error); process.exitCode = 1; });
