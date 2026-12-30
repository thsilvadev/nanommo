// Direct-execution Node test, run from the repo root:
//   pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build
//   node apps/api/test/town-roster.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repo = path.join(__dirname, '../../..');
const { TownRosterService } = require('../dist/apps/api/src/modules/presence/town-roster.service');
const { NanommoGateway } = require('../dist/apps/api/src/modules/gateway/nanommo.gateway');
const { TownNav, positionAt, mulberry32Seed, townMoveArrival } = require(path.join(repo, 'packages/shared/dist'));

const TOWN = 'map_town';
const towns = JSON.parse(fs.readFileSync(path.join(repo, 'town_scenes.json'), 'utf8')).towns;
const sierra = towns.find(t => t.mapId === TOWN);
const dataService = { getTownScene: id => towns.find(t => t.mapId === id) ?? null, getItemById: () => null };

function world(data = dataService) {
  const hashes = new Map();
  const sets = new Map();
  const published = [];
  const characters = new Map();
  const partyOf = new Map(); // characterId -> partyId
  const redis = {
    hget: async (k, f) => hashes.get(k)?.get(f) ?? null,
    hset: async (k, f, v) => { if (!hashes.has(k)) hashes.set(k, new Map()); hashes.get(k).set(f, String(v)); },
    hdel: async (k, f) => { hashes.get(k)?.delete(f); },
    hgetall: async k => Object.fromEntries(hashes.get(k) ?? []),
    smembers: async k => [...(sets.get(k) ?? [])],
    sismember: async (k, m) => (sets.get(k)?.has(m) ? 1 : 0),
    publish: async (channel, message) => { published.push({ channel, payload: JSON.parse(message) }); },
  };
  const characterRepo = {
    findOne: async ({ where: { id } }) => characters.get(id) ?? null,
    // The SQL does the heavy filtering/limit; the service must not rely on its order.
    query: async (sql, [mapId, viewerId]) => {
      // rowOf(): one character's equipped rows
      if (/^\s*SELECT slot, "itemId"[^\n]* FROM equipped_items/.test(sql)) {
        const slots = (sql.match(/slot IN \(([^)]*)\)/)?.[1] ?? '').split(',').map(s => s.trim().replace(/'/g, ''));
        return (characters.get(mapId)?.equipped ?? []).filter(e => slots.includes(e.slot))
          .map(e => ({ slot: e.slot, itemId: e.itemId, refinementLevel: e.instanceData?.refinementLevel ?? null }));
      }
      // rowOf(): the shop sub-select (latest active sell listing expiry)
      if (/^\s*SELECT \(SELECT max\(o\."expiresAt"\) FROM market_orders o/.test(sql)) {
        assertShopFilter(sql);
        return [{ shopUntil: characters.get(mapId)?.shopUntil ?? null }];
      }
      // snapshot(): the roster rows, `equipment` as json_object_agg would build it (null when nothing is equipped)
      const visible = (sql.match(/e\.slot IN \(([^)]*)\)\) AS "equipment"/)?.[1] ?? '').split(',').map(s => s.trim().replace(/'/g, ''));
      assert.match(sql, /json_object_agg\(e\.slot, e\."instanceData"->'refinementLevel'\)[\s\S]*?AS "refinement"/);
      assert.match(sql, /c\."shopTitle"/);
      assertShopFilter(sql);
      return [...characters.values()]
        .filter(c => c.currentMapId === mapId && !c.travelIntent && !c.pendingMapTransition)
        .reverse()
        .map(c => {
          const eq = (c.equipped ?? []).filter(e => visible.includes(e.slot));
          return {
            id: c.id, name: c.name, level: c.level, appearance: c.appearance, sex: c.sex, heightCm: c.heightCm, lastSeenAt: c.lastSeenAt,
            selectedEmblem: c.selectedEmblem ?? null, shopTitle: c.shopTitle ?? null, shopUntil: c.shopUntil ?? null,
            inViewerParty: !!partyOf.get(c.id) && partyOf.get(c.id) === partyOf.get(viewerId),
            equipment: eq.length ? Object.fromEntries(eq.map(e => [e.slot, e.itemId])) : null,
            refinement: eq.some(e => e.instanceData?.refinementLevel != null) ? Object.fromEntries(eq.filter(e => e.instanceData?.refinementLevel != null).map(e => [e.slot, e.instanceData.refinementLevel])) : null,
          };
        });
    },
  };
  const add = (id, extra = {}) => characters.set(id, {
    id, name: `Char ${id}`, level: 10, appearance: null, sex: 'female', heightCm: 170, currentMapId: TOWN, travelIntent: null,
    pendingMapTransition: null, lastSeenAt: new Date(Date.UTC(2026, 10, 1)), ...extra,
  });
  const online = id => { if (!sets.has('players:online')) sets.set('players:online', new Set()); sets.get('players:online').add(id); };
  const service = new TownRosterService(characterRepo, redis, data);
  const townEvents = () => published.filter(p => p.channel === 'gateway:map:presence' && p.payload.kind === 'town');
  return { service, add, online, characters, partyOf, hashes, townEvents };
}

function assertShopFilter(sql) {
  assert.match(sql, /SELECT max\(o\."expiresAt"\)[\s\S]*?FROM market_orders o WHERE o\."characterId" = [^\s]+ AND o\.type = 'sell' AND o\.status = 'active' AND o\."expiresAt" > now\(\) AND o\."escrowedItemQuantity" > 0\) AS "shopUntil"/);
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('snapshot and refresh carry the selected account emblem', async () => {
  const w = world(); w.add('a', { selectedEmblem: 'pre_alpha' }); w.online('a');
  assert.equal((await w.service.snapshot(TOWN, 'a')).entries[0].selectedEmblem, 'pre_alpha');
  await w.service.refresh('a');
  const first = w.townEvents().at(-1).payload.entry;
  assert.equal(first.selectedEmblem, 'pre_alpha');
  w.characters.get('a').selectedEmblem = null;
  await w.service.refresh('a');
  const second = w.townEvents().at(-1).payload.entry;
  assert.equal(second.selectedEmblem, null);
});

test('presence criterion', async () => {
  const { service } = world();
  assert.equal(service.isTownPresent({ currentMapId: TOWN, travelIntent: null, pendingMapTransition: null }), TOWN);
  assert.equal(service.isTownPresent({ currentMapId: TOWN, travelIntent: { kind: 'route' }, pendingMapTransition: null }), null);
  assert.equal(service.isTownPresent({ currentMapId: TOWN, travelIntent: null, pendingMapTransition: { destinationMapId: 'x' } }), null);
  assert.equal(service.isTownPresent({ currentMapId: 'map_green_grounds_0', travelIntent: null, pendingMapTransition: null }), null);
  assert.equal(service.isTownPresent({ currentMapId: 'map_outpost', travelIntent: null, pendingMapTransition: null }), 'map_outpost', 'Outpost has a scene');
});

test('snapshot includes offline awake (only /sleep sleeps)', async () => {
  const w = world();
  for (const id of ['a', 'b', 'c']) w.add(id);
  w.online('a');
  const snap = await w.service.snapshot(TOWN, 'a');
  assert.equal(snap.mapId, TOWN);
  assert.ok(Math.abs(snap.serverNow - Date.now()) < 1000);
  const by = Object.fromEntries(snap.entries.map(e => [e.characterId, e]));
  assert.equal(by.a.online, true);
  assert.equal(by.a.sleeping, null);
  for (const id of ['b', 'c']) {
    assert.equal(by[id].online, false);
    assert.equal(by[id].sleeping, null, `${id} should keep wandering`);
  }
});

test('snapshot cap and order', async () => {
  const w = world();
  for (let i = 0; i < 250; i++) {
    w.add(`p${i}`, { lastSeenAt: new Date(Date.UTC(2026, 10, 1) + i * 60_000) });
  }
  const viewer = 'p7';
  for (const id of ['p3', 'p200']) w.partyOf.set(id, 'party-1');
  w.partyOf.set(viewer, 'party-1');
  for (const id of ['p1', 'p2', 'p100']) w.online(id);
  w.online(viewer);
  const { entries } = await w.service.snapshot(TOWN, viewer);
  assert.equal(entries.length, 200);
  assert.equal(entries[0].characterId, viewer);
  assert.deepStrictEqual(entries.slice(1, 3).map(e => e.characterId).sort(), ['p200', 'p3']);
  assert.deepStrictEqual(entries.slice(3, 6).map(e => e.characterId).sort(), ['p1', 'p100', 'p2']);
  const rest = entries.slice(6);
  assert.ok(rest.every(e => !e.online));
  for (let i = 1; i < rest.length; i++) assert.ok(rest[i - 1].lastSeenAt >= rest[i].lastSeenAt, 'offline by lastSeenAt desc');
  assert.equal(rest[0].characterId, 'p249');
});

test('disconnect keeps wandering', async () => {
  const w = world();
  w.add('a');
  w.online('a');
  await w.service.setOnline('a', true);
  const awake = JSON.parse(w.hashes.get(`town:state:${TOWN}`).get('a'));
  await w.service.setOnline('a', false);
  const state = JSON.parse(w.hashes.get(`town:state:${TOWN}`).get('a'));
  assert.equal(state.sleeping, null);
  assert.equal(state.seed, awake.seed, 'same walk, no teleport');
  const update = w.townEvents().at(-1);
  assert.equal(update.payload.event, 'town:update');
  assert.equal(update.payload.entry.online, false);
  assert.equal(update.payload.entry.sleeping, null);
});

test('/sleep survives disconnect and reconnect', async () => {
  const w = world();
  w.add('a');
  w.online('a');
  await w.service.sleep('a');
  await w.service.setOnline('a', false);
  await w.service.setOnline('a', true);
  const state = JSON.parse(w.hashes.get(`town:state:${TOWN}`).get('a'));
  assert.notEqual(state.sleeping, null);
  const [entry] = (await w.service.snapshot(TOWN, 'a')).entries;
  assert.notEqual(entry.sleeping, null);
});

test('legacy offline sleep in Redis is read as awake where it lay', async () => {
  const w = world();
  w.add('a');
  const legacy = { seed: 1234, sleeping: { at: Date.now() - 60_000 }, wakeFrom: null };
  w.hashes.set(`town:state:${TOWN}`, new Map([['a', JSON.stringify(legacy)]]));
  const pose = positionAt(sierra, new TownNav(sierra), legacy, legacy.sleeping.at);
  const [entry] = (await w.service.snapshot(TOWN, 'x')).entries;
  assert.equal(entry.sleeping, null);
  assert.ok(Math.abs(entry.wakeFrom.x - pose.x) < 1e-9 && Math.abs(entry.wakeFrom.z - pose.z) < 1e-9);
});

test('travel start -> leave', async () => {
  const w = world();
  w.add('a');
  w.online('a');
  await w.service.setOnline('a', true);
  w.characters.get('a').travelIntent = { kind: 'route', destinationMapId: 'map_green_grounds_0' };
  await w.service.syncCharacter('a');
  const leave = w.townEvents().at(-1);
  assert.equal(leave.payload.event, 'town:leave');
  assert.equal(leave.payload.mapId, TOWN);
  assert.equal(leave.payload.characterId, 'a');
  assert.equal(w.hashes.get(`town:state:${TOWN}`).has('a'), false);
});

test('travel start -> leave, even without stored town state', async () => {
  const w = world();
  w.add('lazy', { travelIntent: { kind: 'route' } });
  await w.service.syncCharacter('lazy');
  const leave = w.townEvents().at(-1);
  assert.equal(leave?.payload.event, 'town:leave');
  assert.equal(leave.payload.characterId, 'lazy');
});

test('arrival -> join from spawn with a new seed', async () => {
  const w = world();
  w.add('a', { currentMapId: 'map_green_grounds_0' });
  w.online('a');
  await w.service.syncCharacter('a', null);
  assert.equal(w.townEvents().length, 0, 'no town event for a grind map');
  w.characters.get('a').currentMapId = TOWN;
  await w.service.syncCharacter('a', 'map_green_grounds_0');
  const join = w.townEvents().at(-1);
  assert.equal(join.payload.event, 'town:join');
  assert.equal(join.payload.entry.characterId, 'a');
  assert.equal(join.payload.entry.sleeping, null);
  assert.deepStrictEqual({ x: join.payload.entry.wakeFrom.x, z: join.payload.entry.wakeFrom.z }, sierra.spawn);
  await w.service.syncCharacter('a');
  assert.equal(w.townEvents().length, 1, 'idempotent: no second join');
});

test('unknown previous map does not re-join a lazy entry already in town', async () => {
  const w = world();
  w.add('lazy');
  await w.service.syncCharacter('lazy');
  assert.equal(w.townEvents().length, 0);
  await w.service.syncCharacter('lazy', null);
  assert.equal(w.townEvents().at(-1).payload.event, 'town:join', 'known non-town origin does join');
});

test('sleep outside town', async () => {
  const w = world();
  w.add('a', { currentMapId: 'map_green_grounds_0' });
  await assert.rejects(() => w.service.sleep('a'), err => err.constructor.name === 'BadRequestException');
});

test('sleep then wake in town', async () => {
  const w = world();
  w.add('a');
  w.online('a');
  const slept = await w.service.sleep('a');
  assert.notEqual(slept.sleeping, null);
  assert.equal(w.townEvents().at(-1).payload.event, 'town:update');
  const woke = await w.service.wake('a');
  assert.equal(woke.sleeping, null);
  assert.notEqual(woke.wakeFrom, null);
});

test('snapshot SQL types every parameter once (Postgres rejects $2 deduced as both uuid and text)', () => {
  const src = fs.readFileSync(path.join(repo, 'apps/api/src/modules/presence/town-roster.service.ts'), 'utf8');
  const sql = src.slice(src.indexOf('SELECT c.id'), src.indexOf('LIMIT $4') + 'LIMIT $4'.length);
  const uses = sql.match(/\$2(::\w+)?/g) ?? [];
  assert.ok(uses.length >= 2, 'viewer id is used in the join and the ordering');
  assert.deepStrictEqual([...new Set(uses)], ['$2::uuid'], `every $2 must be cast to uuid, got ${uses.join(', ')}`);
  assert.doesNotMatch(sql, /c\.id::text = \$2/);
});

test('lazy offline entry', async () => {
  const w = world();
  const lastSeenAt = new Date(Date.UTC(2026, 9, 3, 4, 5, 6));
  w.add('ghost', { lastSeenAt });
  const [entry] = (await w.service.snapshot(TOWN, 'someone-else')).entries;
  assert.equal(entry.seed, mulberry32Seed('ghost'));
  assert.equal(entry.sleeping, null);
  assert.equal(entry.lastSeenAt, lastSeenAt.toISOString());
});

test('entries carry sex and height so clients can pick the body', async () => {
  const w = world();
  w.add('a', { sex: 'male', heightCm: 190 });
  w.online('a');
  const [snapEntry] = (await w.service.snapshot(TOWN, 'a')).entries;
  assert.equal(snapEntry.sex, 'male');
  assert.equal(snapEntry.heightCm, 190);
  const slept = await w.service.sleep('a');
  assert.equal(slept.sex, 'male');
  assert.equal(slept.heightCm, 190);
  const service = fs.readFileSync(path.join(repo, 'apps/api/src/modules/presence/town-roster.service.ts'), 'utf8');
  assert.match(service, /c\.sex, c\."heightCm"/);
});

test('entries carry dominant hand and hand gear for the selected-player card', async () => {
  const w = world();
  w.add('a', { dominantHand: 'left' });
  w.online('a');
  const slept = await w.service.sleep('a');
  assert.equal(slept.dominantHand, 'left');
  assert.equal(slept.mainHandItemId, null);
  const service = fs.readFileSync(path.join(repo, 'apps/api/src/modules/presence/town-roster.service.ts'), 'utf8');
  assert.match(service, /json_object_agg\(e\.slot, e\."itemId"\)[\s\S]*?AS "equipment"/);
  const controller = fs.readFileSync(path.join(repo, 'apps/api/src/modules/equipment/equipment.controller.ts'), 'utf8');
  assert.equal((controller.match(/this\.refreshTown\(characterId\)/g) ?? []).length, 2, 'equip and unequip refresh the town entry');
});

test('entries carry the six visible equipment slots (not accessories), in snapshots and single-entry updates', async () => {
  const equipped = [
    { slot: 'head', itemId: 'equip_head_phys_t1' }, { slot: 'body', itemId: 'equip_body_phys_t3' },
    { slot: 'cape', itemId: 'equip_cape_magic_t2' }, { slot: 'shoes', itemId: 'equip_shoes_fire_t3' },
    { slot: 'mainHand', itemId: 'equip_sword_t2' }, { slot: 'offHand', itemId: 'equip_shield_t1' },
    { slot: 'accessoryLeft', itemId: 'equip_ring_t1' },
  ];
  const expected = { head: 'equip_head_phys_t1', body: 'equip_body_phys_t3', cape: 'equip_cape_magic_t2', shoes: 'equip_shoes_fire_t3', mainHand: 'equip_sword_t2', offHand: 'equip_shield_t1' };
  const w = world();
  w.add('a', { equipped });
  w.add('b');
  w.online('a');
  const entries = (await w.service.snapshot(TOWN, 'a')).entries;
  const a = entries.find(e => e.characterId === 'a');
  assert.deepEqual(a.equipment, expected);
  assert.equal(a.mainHandItemId, 'equip_sword_t2');
  assert.equal(a.offHandItemId, 'equip_shield_t1');
  assert.deepEqual(entries.find(e => e.characterId === 'b').equipment, {});
  const slept = await w.service.sleep('a');
  assert.deepEqual(slept.equipment, expected);
  assert.equal(slept.offHandItemId, 'equip_shield_t1');
});

test('entries carry the refinement of visible slots (drives the 3D gear shimmer), clamped and only when refined', async () => {
  const equipped = [
    { slot: 'body', itemId: 'equip_body_phys_t3', instanceData: { refinementLevel: 12 } },
    { slot: 'head', itemId: 'equip_head_phys_t1', instanceData: { refinementLevel: 10 } },
    { slot: 'mainHand', itemId: 'equip_sword_t2', instanceData: { refinementLevel: 0 } },
    { slot: 'shoes', itemId: 'equip_shoes_fire_t3' },
    { slot: 'accessoryLeft', itemId: 'equip_ring_t1', instanceData: { refinementLevel: 12 } },
  ];
  const w = world();
  w.add('a', { equipped });
  w.online('a');
  const a = (await w.service.snapshot(TOWN, 'a')).entries.find(e => e.characterId === 'a');
  assert.deepEqual(a.refinement, { body: 12, head: 10 });
  assert.deepEqual((await w.service.sleep('a')).refinement, { body: 12, head: 10 });
});

test('gateway: stale socket disconnect does not put the character to sleep', async () => {
  const calls = [];
  const gw = Object.create(NanommoGateway.prototype);
  gw.connectedSockets = new Map([['c', 'socket-new']]);
  gw.cleanupRedisSubscribers = () => calls.push('cleanup');
  gw.onlinePresenceService = { setOffline: async () => calls.push('offline'), getOnlineCount: async () => 1 };
  gw.townRoster = { setOnline: async (id, on) => calls.push(`town:${id}:${on}`) };
  gw.server = { to: () => ({ emit: () => {} }), in: () => ({ fetchSockets: async () => [] }) };
  gw.logger = { log: () => {}, error: e => { throw e; } };
  await gw.handleDisconnect({ id: 'socket-old', characterId: 'c' });
  assert.deepStrictEqual(calls, [], 'an old socket closing after a reconnect touches nothing');
  await gw.handleDisconnect({ id: 'socket-new', characterId: 'c' });
  assert.ok(calls.includes('town:c:false'));
});

test('gateway: with two tabs each event arrives once in both, and closing one keeps the character online', async () => {
  const { EventEmitter } = require('node:events');
  const calls = [], live = new Set();
  const gw = Object.create(NanommoGateway.prototype);
  gw.connectedSockets = new Map(); gw.redisSubscribers = new Map();
  gw.redis = { duplicate: () => { const s = new EventEmitter(); s.subscribe = channel => { s.channel = channel; live.add(s); }; s.unsubscribe = () => {}; s.quit = () => live.delete(s); return s; } };
  gw.onlinePresenceService = { setOffline: async () => calls.push('offline'), getOnlineCount: async () => 1 };
  gw.townRoster = { setOnline: async () => calls.push('sleep') };
  let open = ['tab-1', 'tab-2'];
  gw.server = { to: room => ({ emit: event => { if (room === 'char:c') calls.push(event); } }), in: () => ({ fetchSockets: async () => open.map(id => ({ id })) }) };
  gw.logger = { log: () => {}, debug: () => {}, error: e => { throw e; } };
  const say = () => { for (const s of [...live]) if (s.channel === 'gateway:party:updated:c') s.emit('message', s.channel, '{}'); };
  gw.setupRedisSubscribers('c', { id: 'tab-1', emit: () => {} });
  gw.setupRedisSubscribers('c', { id: 'tab-2', emit: () => {} });
  gw.connectedSockets.set('c', 'tab-2');
  say();
  assert.deepStrictEqual(calls, ['party:updated'], 'once, to the room of both tabs');
  open = ['tab-1'];
  await gw.handleDisconnect({ id: 'tab-2', characterId: 'c' });
  say();
  assert.deepStrictEqual([calls, gw.connectedSockets.get('c')], [['party:updated', 'party:updated'], 'tab-1']);
  open = [];
  await gw.handleDisconnect({ id: 'tab-1', characterId: 'c' });
  assert.deepStrictEqual([live.size, calls.includes('offline')], [0, true], 'nothing left listening');
});

test('gateway: logs the transport reason directly when a socket is disconnected', async () => {
  const { EventEmitter } = require('node:events');
  const client = Object.assign(new EventEmitter(), {
    id: 'socket-rejected', characterId: 'c', conn: { transport: { name: 'websocket' } },
    disconnect() { this.emit('disconnect', 'server namespace disconnect'); },
  });
  const logs = [];
  const gw = Object.create(NanommoGateway.prototype);
  gw.characterRepo = { findOne: async () => null };
  gw.logger = { log: line => logs.push(line), warn: () => {}, error: error => { throw error; } };
  await gw.handleConnection(client);
  assert.ok(logs.some(line => line.includes('reason=server namespace disconnect') && line.includes('transport=websocket')),
    'Nest drops disconnect arguments: the reason must be captured from the socket itself');
});

test('gateway: time:sync acks the server clock', async () => {
  const gw = Object.create(NanommoGateway.prototype);
  const ack = await gw.handleTimeSync();
  assert.ok(Math.abs(ack.serverNow - Date.now()) < 1000);
});

test('gateway source: town events are re-emitted and query stays narrow', () => {
  const gateway = fs.readFileSync(path.join(repo, 'apps/api/src/modules/gateway/nanommo.gateway.ts'), 'utf8');
  for (const event of ["'town:syncRoster'", "'town:sleep'", "'town:wake'", "'time:sync'", "kind === 'town'"]) {
    assert.ok(gateway.includes(event), `gateway handles ${event}`);
  }
  const service = fs.readFileSync(path.join(repo, 'apps/api/src/modules/presence/town-roster.service.ts'), 'utf8');
  assert.match(service, /"currentMapId" = \$1 AND c\."travelIntent" IS NULL AND c\."pendingMapTransition" IS NULL/);
  assert.match(service, /LIMIT \$\d/);
  assert.doesNotMatch(service, /Math\.random/);
});

const settle = () => new Promise(r => setTimeout(r, 210)); // TOWN_MOVE_MIN_INTERVAL_MS

test('town:move walks from the current pose to the clicked point, one write and one broadcast', async () => {
  const w = world();
  w.add('a');
  w.online('a');
  const before = Date.now();
  const nav = new TownNav(sierra);
  const target = { x: sierra.spawn.x + 3, z: sierra.spawn.z };
  const entry = await w.service.move('a', target);
  assert.ok(entry.move);
  assert.ok(entry.move.at >= before);
  assert.equal(nav.blocked(Math.floor(entry.move.toX), Math.floor(entry.move.toZ)), false);
  const lazy = { seed: mulberry32Seed('a'), sleeping: null, wakeFrom: null };
  const from = positionAt(sierra, nav, lazy, entry.move.at);
  assert.ok(Math.hypot(entry.move.fromX - from.x, entry.move.fromZ - from.z) < 0.01, 'starts where it was');
  const events = w.townEvents();
  assert.equal(events.length, 1);
  assert.equal(events[0].payload.event, 'town:update');
  assert.ok(entry.rev >= 1);
  const arrive = townMoveArrival(nav, entry.move);
  const pose = positionAt(sierra, nav, entry, arrive + 500);
  assert.ok(Math.hypot(pose.x - entry.move.toX, pose.z - entry.move.toZ) < 1e-6);
});

test('town:move snaps an unreachable point and rejects garbage; NPC clicks face the NPC', async () => {
  const w = world();
  w.add('a');
  const blocked = sierra.obstacles.find(o => o.kind === 'fountain' || o.kind === 'house');
  const snapped = await w.service.move('a', { x: blocked.x, z: blocked.z });
  const nav = new TownNav(sierra);
  assert.equal(nav.blocked(Math.floor(snapped.move.toX), Math.floor(snapped.move.toZ)), false);
  await settle();
  await assert.rejects(() => w.service.move('a', { x: Number.NaN, z: 3 }), err => err.message === 'INVALID_TARGET');
  await assert.rejects(() => w.service.move('a', { npcId: 'nobody' }), err => err.message === 'UNKNOWN_NPC');
  // William walks (town-wander): he has no npcSpot, so the client must never send { npcId: 'william' }.
  await assert.rejects(() => w.service.move('a', { npcId: 'william' }), err => err.message === 'UNKNOWN_NPC');
  const [npcId, spot] = Object.entries(sierra.npcSpots)[0];
  const toNpc = await w.service.move('a', { npcId });
  assert.deepStrictEqual(toNpc.move.lookAt, [spot.x, spot.z]);
  assert.ok(Math.hypot(toNpc.move.toX - spot.x, toNpc.move.toZ - spot.z) < 4);
});

test('town:move spam within 200 ms is ignored (no extra write or broadcast)', async () => {
  const w = world();
  w.add('a');
  const first = await w.service.move('a', { x: sierra.spawn.x + 2, z: sierra.spawn.z });
  const second = await w.service.move('a', { x: sierra.spawn.x - 2, z: sierra.spawn.z });
  assert.deepStrictEqual(second.move, first.move);
  assert.equal(w.townEvents().length, 1);
});

test('town:move wakes a /sleep and ends an emote', async () => {
  const w = world();
  w.add('a');
  await w.service.sleep('a');
  const moved = await w.service.move('a', { x: sierra.spawn.x + 2, z: sierra.spawn.z });
  assert.equal(moved.sleeping, null);
  await settle();
  await w.service.emote('a', 'dance');
  await settle();
  const again = await w.service.move('a', { x: sierra.spawn.x, z: sierra.spawn.z + 2 });
  assert.equal(again.emote, null);
});

test('/dance and /sit hold where the character is; the same command stops; unknown emotes are refused', async () => {
  const w = world();
  w.add('a');
  const nav = new TownNav(sierra);
  const lazy = { seed: mulberry32Seed('a'), sleeping: null, wakeFrom: null };
  const dancing = await w.service.emote('a', 'dance');
  assert.equal(dancing.emote.kind, 'dance');
  const was = positionAt(sierra, nav, lazy, dancing.emote.at);
  const later = positionAt(sierra, nav, dancing, dancing.emote.at + 3_600_000);
  assert.equal(later.state, 'dance');
  assert.ok(Math.hypot(later.x - was.x, later.z - was.z) < 0.01, 'dances where it was, an hour later too');
  const sitting = await w.service.emote('a', 'sit');
  assert.equal(sitting.emote.kind, 'sit');
  assert.ok(Math.hypot(sitting.move.toX - was.x, sitting.move.toZ - was.z) < 0.01, 'switching emote does not move');
  const stopped = await w.service.emote('a', 'sit');
  assert.equal(stopped.emote, null);
  const standing = positionAt(sierra, nav, stopped, Date.now() + 100);
  assert.equal(standing.state, 'idle');
  assert.ok(Math.hypot(standing.x - was.x, standing.z - was.z) < 0.01, 'stands up on the spot');
  assert.ok(stopped.rev > sitting.rev && sitting.rev > dancing.rev, 'rev grows on every change');
  await assert.rejects(() => w.service.emote('a', 'backflip'), err => err.message === 'UNKNOWN_EMOTE');
});

test('/sleep during an emote lies down where the emote was', async () => {
  const w = world();
  w.add('a');
  const nav = new TownNav(sierra);
  const sat = await w.service.emote('a', 'sit');
  const held = positionAt(sierra, nav, sat, Date.now());
  const slept = await w.service.sleep('a');
  assert.equal(slept.emote, null);
  const lying = positionAt(sierra, nav, slept, Date.now() + 60_000);
  assert.equal(lying.state, 'sleep');
  assert.ok(Math.hypot(lying.x - held.x, lying.z - held.z) < 0.01);
});

test('arrival carries joinedAt (spawn aura on every client)', async () => {
  const w = world();
  w.add('a', { currentMapId: 'map_green_grounds_0' });
  await w.service.syncCharacter('a', null);
  w.characters.get('a').currentMapId = TOWN;
  const before = Date.now();
  await w.service.syncCharacter('a', 'map_green_grounds_0');
  const join = w.townEvents().find(e => e.payload.event === 'town:join');
  assert.ok(join.payload.entry.joinedAt >= before);
});

test('shop: title + active listing gives the bubble, otherwise null', async () => {
  const w = world();
  const until = new Date(Date.UTC(2026, 11, 18, 12));
  w.add('a', { shopTitle: 'Zé', shopUntil: until });
  w.add('b', { shopTitle: 'Zé', shopUntil: null });
  w.add('c', { shopTitle: null, shopUntil: until });
  w.add('d');
  const byId = Object.fromEntries((await w.service.snapshot(TOWN, 'a')).entries.map(e => [e.characterId, e]));
  assert.deepEqual(byId.a.shop, { title: 'Zé', until: until.getTime() });
  assert.equal(byId.b.shop, null, 'a title without an active listing shows nothing');
  assert.equal(byId.c.shop, null, 'listings without a title show nothing');
  assert.equal(byId.d.shop, null);
  // shopUntil from the driver may arrive as a string
  w.characters.get('a').shopUntil = until.toISOString();
  const again = (await w.service.snapshot(TOWN, 'b')).entries.find(e => e.characterId === 'a');
  assert.equal(again.shop.until, until.getTime());
});

test('shop: refresh republishes the entry, and shop: null after the last listing is gone', async () => {
  const w = world();
  const until = new Date(Date.UTC(2026, 11, 18, 12));
  w.add('a', { shopTitle: 'Poções do Zé', shopUntil: until });
  await w.service.refresh('a');
  assert.deepEqual(w.townEvents().at(-1).payload.entry.shop, { title: 'Poções do Zé', until: until.getTime() });
  w.characters.get('a').shopUntil = null; // the last listing sold out
  await w.service.refresh('a');
  const last = w.townEvents().at(-1).payload;
  assert.equal(last.event, 'town:update');
  assert.equal(last.entry.shop, null);
});

test('market source: every listing change republishes the seller town entry', () => {
  const svc = fs.readFileSync(path.join(repo, 'apps/api/src/modules/market/market.service.ts'), 'utf8');
  const body = name => svc.slice(svc.indexOf(`async ${name}(`), svc.indexOf('\n  async ', svc.indexOf(`async ${name}(`) + 10));
  assert.match(svc, /private async refreshTownEntry\([\s\S]*?this\.townRoster\.refresh\(characterId\)[\s\S]*?catch[\s\S]*?logger\.warn/);
  assert.match(body('placeSellOrder'), /refreshTownEntry\(characterId\)/);
  assert.match(body('purchaseOrder'), /refreshTownEntry\(delivery\.sellerId\)/);
  assert.match(body('cancelOrder'), /refreshTownEntry\(characterId\)/);
  assert.match(body('expireOrders'), /refreshTownEntry\(/);
});

test('gateway: town:move takes { x, z } from the client and has no client `approach` (a click on William walks to a point)', async () => {
  const calls = [];
  const gw = Object.create(NanommoGateway.prototype);
  gw.townRoster = { move: async (id, target) => { calls.push(target); if (!Number.isFinite(target.x)) throw new Error('INVALID_TARGET'); return { characterId: id }; } };
  assert.deepStrictEqual(await gw.handleTownMove({ characterId: 'c' }, { x: 38.4, z: 30 }), { success: true, entry: { characterId: 'c' } });
  const approach = await gw.handleTownMove({ characterId: 'c' }, { approach: { x: 40, z: 30, distance: 1.6 } });
  assert.equal(approach.success, false, 'an `approach` body from the client is not a move target');
  assert.deepStrictEqual(calls[0], { x: 38.4, z: 30 });
});

test('gateway source: town:move and town:emote are wired', () => {
  const gateway = fs.readFileSync(path.join(repo, 'apps/api/src/modules/gateway/nanommo.gateway.ts'), 'utf8');
  assert.match(gateway, /@SubscribeMessage\('town:move'\)[\s\S]*?townRoster\.move\(/);
  assert.match(gateway, /@SubscribeMessage\('town:emote'\)[\s\S]*?townRoster\.emote\(/);
});

// ---- levels (S10: Caelum's wall walk) -----------------------------------------

const DECK = {
  id: 'caelum_wall', y: 14,
  rects: [{ x: 0.8, z: 0.8, w: 4.4, d: 20 }],
  stair: { door: { x: sierra.spawn.x, z: sierra.spawn.z }, landing: { x: 3, z: 10 }, ms: 4000 },
};
const decked = { ...sierra, decks: [DECK] };
const deckedData = { getItemById: () => null, getTownScene: id => (id === TOWN ? decked : dataService.getTownScene(id)) };

test('town:move with a level stores toLevel and a deck-snapped destination', async () => {
  const w = world(deckedData);
  w.add('a');
  const entry = await w.service.move('a', { x: 3, z: 12, level: 'caelum_wall' });
  assert.equal(entry.move.toLevel, 'caelum_wall');
  assert.equal(entry.move.fromLevel, null);
  assert.deepStrictEqual([entry.move.toX, entry.move.toZ], [3, 12]);
  await settle();
  // Off the deck rect: snapped onto the closest deck cell, still on the deck.
  const snapped = await w.service.move('a', { x: 9, z: 15.2, level: 'caelum_wall' });
  assert.equal(snapped.move.toLevel, 'caelum_wall');
  assert.deepStrictEqual([snapped.move.toX, snapped.move.toZ], [4.5, 15.5]);
  const nav = new TownNav(decked);
  const pose = positionAt(decked, nav, snapped, townMoveArrival(nav, snapped.move) + 100);
  assert.deepStrictEqual([pose.y, pose.level], [14, 'caelum_wall']);
});

test('town:move with an unknown or malformed level is INVALID_TARGET', async () => {
  const w = world(deckedData);
  w.add('a');
  await assert.rejects(() => w.service.move('a', { x: 3, z: 12, level: 'nope' }), err => err.message === 'INVALID_TARGET');
  await assert.rejects(() => w.service.move('a', { x: 3, z: 12, level: 7 }), err => err.message === 'INVALID_TARGET');
  // A town without decks has no level at all.
  const plain = world();
  plain.add('b');
  await assert.rejects(() => plain.service.move('b', { x: 3, z: 12, level: 'caelum_wall' }), err => err.message === 'INVALID_TARGET');
});

test('town:move without a level behaves exactly as before (ground, no level fields)', async () => {
  const w = world(deckedData);
  w.add('a');
  const entry = await w.service.move('a', { x: sierra.spawn.x + 3, z: sierra.spawn.z });
  assert.equal(entry.move.toLevel, undefined);
  assert.equal(entry.move.fromLevel, undefined);
  const plain = world();
  plain.add('a');
  const before = await plain.service.move('a', { x: sierra.spawn.x + 3, z: sierra.spawn.z, level: null });
  assert.deepStrictEqual(Object.keys(before.move).sort(), ['at', 'fromX', 'fromZ', 'lookAt', 'toX', 'toZ']);
});

test('a character on the deck moving to the ground gets fromLevel; sleep, emote and wake keep the deck', async () => {
  const w = world(deckedData);
  w.add('a');
  const up = await w.service.move('a', { x: 3, z: 12, level: 'caelum_wall' });
  // Rewind the stored move so the character already stands on the deck.
  const key = `town:state:${TOWN}`;
  const state = JSON.parse(w.hashes.get(key).get('a'));
  const nav = new TownNav(decked);
  // Arrived 2 s ago (it stands TOWN_MOVE_RESUME_MS before wandering on).
  state.move.at = Date.now() - (townMoveArrival(nav, state.move) - state.move.at) - 2000;
  w.hashes.get(key).set('a', JSON.stringify(state));
  assert.equal(positionAt(decked, nav, state, Date.now()).level, 'caelum_wall');
  const sat = await w.service.emote('a', 'sit');
  assert.deepStrictEqual([sat.move.fromLevel, sat.move.toLevel], ['caelum_wall', 'caelum_wall']);
  const sitting = positionAt(decked, nav, sat, Date.now() + 60_000);
  assert.deepStrictEqual([sitting.y, sitting.level, sitting.state], [14, 'caelum_wall', 'sit']);
  const slept = await w.service.sleep('a');
  const lying = positionAt(decked, nav, slept, Date.now() + 60_000);
  assert.deepStrictEqual([lying.y, lying.level, lying.state], [14, 'caelum_wall', 'sleep']);
  const woke = await w.service.wake('a');
  assert.equal(woke.wakeFrom.level, 'caelum_wall');
  assert.equal(positionAt(decked, nav, woke, Date.now()).level, 'caelum_wall');
  await settle();
  const down = await w.service.move('a', { x: sierra.spawn.x + 3, z: sierra.spawn.z });
  assert.equal(down.move.fromLevel, 'caelum_wall');
  assert.equal(down.move.toLevel, null);
  assert.ok(up.rev < down.rev);
});

test('inside the stair: an emote holds at the nearer end; a click carries on or turns back without starting over', async () => {
  const nav = new TownNav(decked);
  const inStair = async (into) => {
    const w = world(deckedData);
    w.add('a');
    await w.service.move('a', { x: 3, z: 12, level: 'caelum_wall' });
    await settle();
    const key = `town:state:${TOWN}`;
    const state = JSON.parse(w.hashes.get(key).get('a'));
    Object.assign(state.move, { fromX: sierra.spawn.x, fromZ: sierra.spawn.z, at: Date.now() - into });
    w.hashes.get(key).set('a', JSON.stringify(state));
    assert.equal(positionAt(decked, nav, state, Date.now()).state, 'stairs');
    return { w, state };
  };
  for (const [into, end] of [[500, [sierra.spawn.x, sierra.spawn.z, undefined]], [3500, [3, 10, 'caelum_wall']]]) {
    const { w } = await inStair(into);
    const { move } = await w.service.emote('a', 'sit');
    assert.deepStrictEqual([move.fromX, move.fromZ, move.fromLevel], end, `emote ${into} ms in`);
  }
  for (const [target, remaining] of [[{ x: 3, z: 15, level: 'caelum_wall' }, 2500], [{ x: sierra.spawn.x + 3, z: sierra.spawn.z }, 1500]]) {
    const { w, state } = await inStair(1500);
    const entry = await w.service.move('a', target);
    const at = Date.now();
    const before = positionAt(decked, nav, state, at), after = positionAt(decked, nav, entry, at);
    assert.equal(after.state, 'stairs');
    assert.ok(Math.abs(before.y - after.y) < 0.2 && Math.abs(before.x - after.x) < 0.5, `no jump: ${before.y} -> ${after.y}`);
    assert.notEqual(positionAt(decked, nav, entry, at + remaining + 150).state, 'stairs', 'the transit did not start over');
  }
});

test('gateway: town:move passes a string level through and refuses a malformed one', async () => {
  const calls = [];
  const gw = Object.create(NanommoGateway.prototype);
  gw.townRoster = { move: async (id, target) => { calls.push(target); return { characterId: id }; } };
  assert.equal((await gw.handleTownMove({ characterId: 'c' }, { x: 3, z: 12, level: 'caelum_wall' })).success, true);
  assert.deepStrictEqual(calls[0], { x: 3, z: 12, level: 'caelum_wall' });
  assert.equal((await gw.handleTownMove({ characterId: 'c' }, { x: 3, z: 12, level: null })).success, true);
  assert.deepStrictEqual(calls[1], { x: 3, z: 12 });
  assert.deepStrictEqual(await gw.handleTownMove({ characterId: 'c' }, { x: 3, z: 12, level: 5 }), { success: false, error: 'INVALID_TARGET' });
  assert.equal(calls.length, 2);
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`ok - ${name}`); } catch (e) { failed++; console.error(`FAIL - ${name}\n  ${e.message}`); }
  }
  if (failed) { console.error(`${failed}/${tests.length} failed`); process.exit(1); }
  console.log(`${tests.length}/${tests.length} passed`);
})();
