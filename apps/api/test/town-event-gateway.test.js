const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '../../..');
const { createFakeRedis } = require('./helpers/fake-redis');
const { TownNav } = require('../../../packages/shared/dist');
const { TownRosterService } = require('../dist/apps/api/src/modules/presence/town-roster.service');
const { NanommoGateway } = require('../dist/apps/api/src/modules/gateway/nanommo.gateway');

const gatewaySrc = fs.readFileSync(path.join(root, 'apps/api/src/modules/gateway/nanommo.gateway.ts'), 'utf8');
for (const event of ['town:event:vases', 'town:event:vaseBroken', 'town:event:ended']) assert.ok(gatewaySrc.includes(`'${event}'`), `whitelist ${event}`);
assert.match(gatewaySrc, /@SubscribeMessage\('town:hitVase'\)/);
assert.match(fs.readFileSync(path.join(root, 'apps/api/src/modules/gateway/gateway.module.ts'), 'utf8'), /TownEventModule/);

const def = require(path.join(root, 'town_scenes.json')).towns.find((t) => t.mapId === 'map_town');
const nav = new TownNav(def);
const reach = nav.reachableFrom(def.spawn.x, def.spawn.z);
const free = (x, z) => reach.has(Math.floor(z) * nav.w + Math.floor(x));
// A vase spot with a free straight run 4 units to its west.
let vase = null;
for (let z = 2.5; z < def.size.h && !vase; z += 1) for (let x = 6.5; x < def.size.w && !vase; x += 1) {
  if ([0, 0.6, 1, 2, 3, 4].every((d) => free(x - d, z))) vase = { x, z };
}
assert.ok(vase, 'found a free run in map_town');

function roster(at) {
  const redis = createFakeRedis();
  const svc = Object.create(TownRosterService.prototype);
  Object.assign(svc, { redis, navs: new Map(), lastMoveAt: new Map(), dataService: { getTownScene: (id) => (id === 'map_town' ? def : null) },
    characterRepo: { findOne: async () => ({ id: 'c1', name: 'Hero', level: 1, currentMapId: 'map_town', travelIntent: null, pendingMapTransition: null, lastSeenAt: new Date() }) } });
  svc.rowOf = async (c) => ({ id: c.id, name: c.name, level: 1, appearance: null, lastSeenAt: new Date() });
  svc.publish = async () => undefined;
  // Character standing still at `at` (an arrived click-to-move, long ago).
  redis.hashes.set('town:state:map_town', new Map([['c1', JSON.stringify({ seed: 1, sleeping: null, wakeFrom: null, move: { fromX: at[0], fromZ: at[1], toX: at[0], toZ: at[1], at: Date.now() - 1000, lookAt: null } })]]));
  return { svc, redis };
}
const stored = (redis) => JSON.parse(redis.hashes.get('town:state:map_town').get('c1'));

(async () => {
  {
    const { svc, redis } = roster([vase.x - 4, vase.z]);
    await svc.move('c1', { approach: { x: vase.x, z: vase.z, distance: 0.6 } });
    const move = stored(redis).move;
    assert.ok(Math.abs(move.toX - (vase.x - 0.6)) < 0.01, `toX ${move.toX}`); assert.ok(Math.abs(move.toZ - vase.z) < 0.01);
    assert.deepEqual(move.lookAt, [vase.x, vase.z]);
  }
  {
    const { svc, redis } = roster([vase.x - 0.3, vase.z]);
    await svc.move('c1', { approach: { x: vase.x, z: vase.z, distance: 0.6 } });
    const move = stored(redis).move;
    assert.ok(Math.abs(move.toX - (vase.x - 0.3)) < 0.01, 'already close: stays'); assert.deepEqual(move.lookAt, [vase.x, vase.z]);
  }
  await assert.rejects(() => roster([vase.x - 4, vase.z]).svc.move('c1', { approach: { x: NaN, z: 1, distance: 0.6 } }), /INVALID_TARGET/);

  // Gateway: roster snapshots carry the live event; hit and vase move delegate.
  const gw = Object.create(NanommoGateway.prototype);
  const calls = [];
  Object.assign(gw, {
    townRoster: { snapshot: async (mapId) => ({ mapId, serverNow: 1, entries: [] }), poseOf: async () => ({ mapId: 'map_town', x: 1, z: 1, name: 'Hero' }),
      isTownPresent: () => 'map_town', move: async (id, target) => { calls.push(['move', id, target]); return { characterId: id }; } },
    townEvents: { activeEvent: async () => ({ eventKey: 'ss-1', mapId: 'map_town', endsAt: 9, vases: [{ id: 'v1' }, { id: 'v2' }, { id: 'v3' }] }),
      hitVase: async (id, vaseId) => { calls.push(['hit', id, vaseId]); return { success: true, vaseId, prize: null }; },
      vasePosition: async (mapId, vaseId) => (vaseId === 'v1' ? { x: 5, z: 6 } : null) },
    dataService: { getSmashingSpreeConfig: () => ({ approachDistance: 0.6 }) },
    characterRepo: { findOne: async () => ({ id: 'c1', currentMapId: 'map_town' }) },
    townFauna: { snapshot: async (mapId) => { if (mapId === 'boom') throw new Error('redis down'); return { mapId, serverNow: 1, legs: [] }; },
      click: async (id, animalId) => { calls.push(['faunaClick', id, animalId]); if (animalId === 'boom') throw new Error('redis down'); return animalId === 'mico'; } },
    mapPresenceService: { getActiveMapId: c => c.currentMapId, getPlayersOnMap: async () => 4 },
    logger: { warn: () => {}, error: () => {}, log: () => {} },
  });
  // town:syncRoster puts the socket in its map room (out of a stale one) BEFORE reading the snapshot,
  // and tells it the map's population (the "Players in map" counter).
  const order = [];
  const client = {
    characterId: 'c1', rooms: new Set(['c1-socket', 'char:c1', 'map:map_outpost']),
    join(room) { order.push(['join', room]); this.rooms.add(room); },
    leave(room) { order.push(['leave', room]); this.rooms.delete(room); },
    emit(event, body) { order.push(['emit', event, body]); },
  };
  const realSnapshot = gw.townRoster.snapshot;
  gw.townRoster.snapshot = async (...args) => { order.push(['snapshot']); return realSnapshot(...args); };
  const snap = await gw.handleTownSyncRoster(client);
  gw.townRoster.snapshot = realSnapshot;
  assert.equal(snap.townEvent.vases.length, 3);
  assert.deepEqual([...client.rooms].sort(), ['c1-socket', 'char:c1', 'map:map_town']);
  assert.deepEqual(order, [['leave', 'map:map_outpost'], ['join', 'map:map_town'], ['emit', 'map:presence', { mapId: 'map_town', playersOnMap: 4 }], ['snapshot']]);
  // Exercise Nest's real response routing and Socket.IO's wire decoder, not just the handler.
  const { EventEmitter } = require('node:events');
  const { IoAdapter } = require('../node_modules/@nestjs/platform-socket.io');
  const rx = require(require.resolve('rxjs', { paths: [require.resolve('../node_modules/@nestjs/common')] }));
  const parser = require(require.resolve('socket.io-parser', { paths: [require.resolve('../node_modules/socket.io')] }));
  const incoming = new EventEmitter();
  const wireErrors = [], acks = [];
  const socket = {
    on: incoming.on.bind(incoming), addListener: incoming.addListener.bind(incoming), removeListener: incoming.removeListener.bind(incoming),
    emit: (event, data) => {
      try {
        const decoder = new parser.Decoder();
        for (const packet of new parser.Encoder().encode({ type: 2, nsp: '/game', data: [event, data] })) decoder.add(packet);
      } catch (error) { wireErrors.push(error.message); }
    },
  };
  new IoAdapter().bindMessageHandlers(socket, [{ message: 'town:syncRoster', callback: () => gw.handleTownSyncRoster(client) }], result => rx.from(Promise.resolve(result)));
  incoming.emit('town:syncRoster', response => acks.push(response));
  await new Promise(resolve => setImmediate(resolve));
  incoming.emit('disconnect');
  assert.deepEqual(wireErrors, [], 'a live town event must not become an invalid Socket.IO event name');
  assert.equal(acks.length, 1, 'roster sync must acknowledge the request');
  assert.equal(acks[0].townEvent.vases.length, 3);
  assert.deepEqual(await gw.handleTownHitVase(client, { vaseId: 'v1' }), { success: true, vaseId: 'v1', prize: null });
  assert.deepEqual(await gw.handleTownHitVase(client, { vaseId: 42 }), { success: false, error: 'UNKNOWN_VASE' });
  // town:faunaClick delegates to the fauna service; bad bodies and failures answer { accepted: false }, never throw.
  assert.deepEqual(await gw.handleTownFaunaClick(client, { animalId: 'mico' }), { accepted: true });
  assert.deepEqual(calls[calls.length - 1], ['faunaClick', 'c1', 'mico']);
  assert.deepEqual(await gw.handleTownFaunaClick(client, { animalId: 'rex' }), { accepted: false });
  assert.deepEqual(await gw.handleTownFaunaClick(client, { animalId: 7 }), { accepted: false });
  assert.deepEqual(await gw.handleTownFaunaClick(client, { animalId: 'boom' }), { accepted: false });
  assert.deepEqual(await gw.handleTownFaunaClick({}, { animalId: 'mico' }), { accepted: false });
  // town:faunaSync answers a town's animal snapshot (public, cosmetic); bad bodies and failures answer no legs.
  assert.deepEqual(await gw.handleTownFaunaSync(client, { mapId: 'map_town' }), { mapId: 'map_town', serverNow: 1, legs: [] });
  assert.deepEqual((await gw.handleTownFaunaSync(client, { mapId: 7 })).legs, []);
  assert.equal((await gw.handleTownFaunaSync(client, { mapId: 7 })).mapId, null);
  assert.deepEqual((await gw.handleTownFaunaSync({}, { mapId: 'map_town' })).legs, []);
  assert.deepEqual((await gw.handleTownFaunaSync(client, { mapId: 'boom' })).legs, [], 'a failing snapshot answers no legs');
  const moved = await gw.handleTownMove(client, { vaseId: 'v1' });
  assert.equal(moved.success, true);
  assert.deepEqual(calls.find((c) => c[0] === 'move'), ['move', 'c1', { approach: { x: 5, z: 6, distance: 0.6 } }]);
  assert.deepEqual(await gw.handleTownMove(client, { vaseId: 'gone' }), { success: false, error: 'UNKNOWN_VASE' });
  console.log('town-event-gateway passed');
})().catch((e) => { console.error(e); process.exitCode = 1; });
