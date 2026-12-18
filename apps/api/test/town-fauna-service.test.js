// Direct-execution Node test: `node apps/api/test/town-fauna-service.test.js`
// (after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`).
// Town fauna (S11): the server loop — Redis lock per town, state, publishing, holder cache.
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.join(__dirname, '../../..');
const { createFakeRedis } = require('./helpers/fake-redis');
const { TownRosterService } = require('../dist/apps/api/src/modules/presence/town-roster.service');
const { TownFaunaService, FAUNA_LOCK_PX } = require('../dist/apps/api/src/modules/town-fauna/town-fauna.service');
const { FaunaHolders, topHolderSql, FAUNA_HOLDER_TTL_MS } = require('../dist/apps/api/src/modules/town-fauna/fauna-holders');

const towns = require(path.join(root, 'town_scenes.json')).towns;
const clone = v => JSON.parse(JSON.stringify(v));
const sierra = clone(towns.find(t => t.mapId === 'map_town'));
const garden = sierra.pointsOfInterest.find(p => p.id === 'garden');
const HOME = { x: garden.x, z: garden.z };
sierra.fauna = [{ id: 'sierra_chicken', species: 'chicken', home: { ...HOME, radius: 6 }, pen: { x: 33.88, z: -8.55 } }];
const outpost = clone(towns.find(t => t.mapId === 'map_outpost'));
outpost.fauna = [{ id: 'outpost_dog', species: 'dog', home: { x: 44, z: 44, radius: 6 }, follows: { itemId: 'mat_meat' } }];
const scenes = { map_town: sierra, map_outpost: outpost };

const clock = { t: 1_800_000_000_000 };
const realNow = Date.now;
Date.now = () => clock.t;

const dataService = { getTownScene: id => scenes[id] ?? null, getTownSceneMapIds: () => Object.keys(scenes) };
function makeRoster(redis) {
  const svc = Object.create(TownRosterService.prototype);
  Object.assign(svc, { redis, navs: new Map(), lastMoveAt: new Map(), dataService });
  return svc;
}
/** Stores a town state that stands the character at (x, z) since a second ago. */
async function standAt(redis, mapId, id, x, z, extra = {}) {
  await redis.hset(`town:state:${mapId}`, id, JSON.stringify({ seed: 1, sleeping: null, wakeFrom: null, move: { fromX: x, fromZ: z, toX: x, toZ: z, at: clock.t - 1000, lookAt: null }, ...extra }));
}
const faunaEvents = redis => redis.published.filter(p => p.payload?.event === 'town:fauna');

(async () => {
  const redis = createFakeRedis(() => clock.t);
  const roster = makeRoster(redis);
  const queries = [];
  const dataSource = { query: async (sql, params) => { queries.push({ sql, params }); return [{ characterId: 'p1' }]; } };
  const a = new TownFaunaService(redis, dataService, roster, dataSource);
  const b = new TownFaunaService(redis, dataService, roster, dataSource);

  // onlinePoses: online characters only, awake, on the ground.
  await standAt(redis, 'map_town', 'p1', HOME.x + 2, HOME.z);
  await standAt(redis, 'map_town', 'off', HOME.x + 1, HOME.z);
  await standAt(redis, 'map_town', 'zzz', HOME.x - 1, HOME.z, { sleeping: { at: clock.t - 500 }, sleptByCommand: true });
  await redis.sadd('players:online', 'zzz');
  assert.deepEqual((await roster.onlinePoses('map_town', clock.t)).players, [], 'a sleeping character is not a player the animals react to');
  assert.equal((await roster.onlinePoses('map_town', clock.t)).anyOnline, true, 'but it is online in the town');

  // Only a sleeping character online: the town still ticks (its player watches the animals), nobody is fled from.
  await a.tickTown('map_town', clock.t);
  assert.equal(redis.strings.get('town:fauna:lock:map_town'), a.owner, 'a sleeper online keeps the loop running');
  assert.ok(faunaEvents(redis).every(e => e.payload.leg.gait !== 'run'), 'the chicken does not flee a sleeper');
  // Nobody online in Sierra: nothing published, the lock is not taken.
  await redis.srem('players:online', 'zzz');
  redis.strings.delete('town:fauna:lock:map_town');
  redis.hashes.delete('town:fauna:map_town');
  redis.published.length = 0;
  await a.tickTown('map_town', clock.t);
  assert.equal(faunaEvents(redis).length, 0);
  assert.equal(redis.strings.has('town:fauna:lock:map_town'), false, 'no lock without online characters');

  // One online player 2 m from the chicken: a `town:fauna` run leg.
  await redis.sadd('players:online', 'p1');
  const poses = (await roster.onlinePoses('map_town', clock.t)).players;
  assert.deepEqual(poses.map(p => p.id), ['p1']);
  assert.ok(Math.abs(poses[0].x - (HOME.x + 2)) < 1e-6);
  await a.tickTown('map_town', clock.t);
  let events = faunaEvents(redis);
  assert.equal(events.length, 1);
  assert.equal(events[0].channel, 'gateway:map:presence');
  assert.equal(events[0].payload.kind, 'town');
  assert.equal(events[0].payload.mapId, 'map_town');
  assert.equal(events[0].payload.leg.animalId, 'sierra_chicken');
  assert.equal(events[0].payload.leg.gait, 'run');
  assert.equal(redis.strings.get('town:fauna:lock:map_town'), a.owner);
  // The state is stored and the snapshot gives the current leg.
  const snap = await b.snapshot('map_town');
  assert.equal(snap.mapId, 'map_town');
  assert.equal(snap.serverNow, clock.t);
  assert.deepEqual(snap.legs, [events[0].payload.leg]);
  assert.deepEqual((await b.snapshot('map_outpost')).legs, []);
  // Nothing changes while the flee runs: no new publish on the next tick.
  clock.t += 500;
  await a.tickTown('map_town', clock.t);
  assert.equal(faunaEvents(redis).length, 1);

  // Two instances on one Redis: only the lock owner decides and publishes.
  redis.hashes.delete('town:fauna:map_town');
  clock.t += 500;
  await Promise.all([a.tickTown('map_town', clock.t), b.tickTown('map_town', clock.t)]);
  assert.equal(faunaEvents(redis).length, 2, 'one publish per tick, not two');
  // The stored state was wiped (Redis flush / old snapshot): the new leg still has a HIGHER rev,
  // or every connected client would drop it as older and freeze the animal.
  {
    const ev = faunaEvents(redis);
    assert.ok(ev[1].payload.leg.rev > ev[0].payload.leg.rev, `rev after a reset (${ev[1].payload.leg.rev}) beats the old one (${ev[0].payload.leg.rev})`);
  }
  // The lock expires after PX (a stops ticking) and b takes over; a then stays out.
  clock.t += FAUNA_LOCK_PX + 1;
  redis.hashes.delete('town:fauna:map_town');
  await b.tickTown('map_town', clock.t);
  assert.equal(faunaEvents(redis).length, 3);
  assert.equal(redis.strings.get('town:fauna:lock:map_town'), b.owner);
  redis.hashes.delete('town:fauna:map_town');
  await a.tickTown('map_town', clock.t);
  assert.equal(faunaEvents(redis).length, 3, 'a no longer owns the town');

  // The dog follows the top holder; the payload names the character and never a quantity.
  await standAt(redis, 'map_outpost', 'p1', 50, 44);
  await b.tickTown('map_outpost', clock.t);
  events = faunaEvents(redis);
  const dogLeg = events[events.length - 1].payload.leg;
  assert.equal(dogLeg.animalId, 'outpost_dog');
  assert.equal(dogLeg.followId, 'p1');
  for (const e of events) assert.doesNotMatch(JSON.stringify(e.payload), /quantit|"q"|"sum"/i, 'no quantities published');
  assert.equal(queries.length, 1);
  assert.deepEqual(queries[0].params, ['mat_meat', ['p1']]);

  // Holder cache: two lookups within 10 s run one query; after the TTL a second one.
  const calls = [];
  const holders = new FaunaHolders(async (sql, params) => { calls.push(params); return calls.length === 1 ? [{ characterId: 'x' }] : []; });
  assert.equal(await holders.top('map_outpost', 'mat_meat', ['x', 'y'], 1000), 'x');
  assert.equal(await holders.top('map_outpost', 'mat_meat', ['x', 'y'], 1000 + FAUNA_HOLDER_TTL_MS - 1), 'x');
  assert.equal(calls.length, 1);
  assert.equal(await holders.top('map_outpost', 'mat_meat', ['x', 'y'], 1000 + FAUNA_HOLDER_TTL_MS), null);
  assert.equal(calls.length, 2);
  assert.equal(await holders.top('map_town', 'mat_meat', [], 1000), null, 'nobody online: no query');
  assert.equal(calls.length, 2);
  assert.equal(FAUNA_HOLDER_TTL_MS, 10_000);

  // The SQL counts the carried inventory only.
  const sql = topHolderSql().replace(/\s+/g, ' ');
  assert.match(sql, /location\s*=\s*'inventory'/);
  assert.doesNotMatch(sql, /warehouse/);
  assert.match(sql, /ORDER BY q DESC, "characterId" ASC LIMIT 1/);

  // onModuleInit / onModuleDestroy start and clear the timer.
  const c = new TownFaunaService(redis, dataService, roster, dataSource);
  c.onModuleInit();
  assert.ok(c.timer);
  c.onModuleDestroy();
  assert.equal(c.timer, null);

  Date.now = realNow;
  console.log('town-fauna-service: OK');
})().catch(err => { console.error(err); process.exit(1); });
