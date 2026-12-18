// Direct-execution Node test: `node apps/api/test/gateway-map-room.test.js`
// (after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`).
// A map transition (gateway:map:transition) moves EVERY socket of the character into the new
// map room and tells them its population. The old handler looked the socket up through
// `this.server.sockets.sockets`, which is undefined on a namespaced gateway: the TypeError was
// swallowed and no Town arrival ever joined its room (no map:presence, no town:fauna/join deltas).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { NanommoGateway } = require('../dist/apps/api/src/modules/gateway/nanommo.gateway');

function socket(id, rooms) {
  return { id, rooms: new Set([id, ...rooms]), join(r) { this.rooms.add(r); }, leave(r) { this.rooms.delete(r); } };
}

(async () => {
  const tabA = socket('a', ['char:c1', 'map:map_outpost']);
  const tabB = socket('b', ['char:c1', 'map:map_outpost', 'map:stale']);
  const other = socket('x', ['char:c2', 'map:map_outpost']);
  const all = [tabA, tabB, other];
  const emitted = [];
  const gw = Object.create(NanommoGateway.prototype);
  Object.assign(gw, {
    // A Namespace: `in(room).fetchSockets()` and `to(room).emit()`; it has NO `.sockets.sockets`.
    server: {
      sockets: new Map(all.map(s => [s.id, s])),
      in: room => ({ fetchSockets: async () => all.filter(s => s.rooms.has(room)) }),
      to: room => ({ emit: (event, body) => emitted.push({ room, event, body }) }),
    },
    mapPresenceService: { getPlayersOnMap: async mapId => (mapId === 'map_town' ? 5 : 0) },
    logger: { warn: () => {}, log: () => {}, error: () => {} },
  });

  await gw.moveToMapRoom('c1', 'map_town');
  for (const tab of [tabA, tabB]) {
    assert.deepEqual([...tab.rooms].filter(r => r.startsWith('map:')), ['map:map_town'], `${tab.id}: in the new map room only`);
  }
  assert.deepEqual([...other.rooms].filter(r => r.startsWith('map:')), ['map:map_outpost'], 'another character is untouched');
  assert.deepEqual(emitted, [{ room: 'char:c1', event: 'map:presence', body: { mapId: 'map_town', playersOnMap: 5 } }]);

  // Leaving for a trip (nextMapId null): out of every map room, nothing to announce.
  emitted.length = 0;
  await gw.moveToMapRoom('c1', null);
  assert.equal([...tabA.rooms].some(r => r.startsWith('map:')), false);
  assert.deepEqual(emitted, []);

  // Source contract: the transition goes through moveToMapRoom, and pub/sub failures are logged, not swallowed.
  const src = fs.readFileSync(path.join(__dirname, '../src/modules/gateway/nanommo.gateway.ts'), 'utf8');
  assert.doesNotMatch(src, /server\.sockets\.sockets/, 'never look sockets up through server.sockets.sockets (undefined on a namespace)');
  assert.match(src, /gateway:map:transition'[\s\S]{0,80}moveToMapRoom\(payload\.characterId/);
  assert.doesNotMatch(src, /\} catch \{\s*\/\/ Ignore malformed internal presence payloads/);

  console.log('gateway-map-room: OK');
})().catch(err => { console.error(err); process.exit(1); });
