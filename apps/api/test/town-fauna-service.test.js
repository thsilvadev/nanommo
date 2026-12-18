// Direct-execution Node test: `node apps/api/test/town-fauna-service.test.js`
// (after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`).
// Town fauna (S11): the server loop — Redis lock per town, state, publishing, holder cache.
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.join(__dirname, '../../..');
const { createFakeRedis } = require('./helpers/fake-redis');
const { TownRosterService } = require('../dist/apps/api/src/modules/presence/town-roster.service');
const { TownFaunaService, FAUNA_LOCK_PX, FAUNA_CLICK_GAP_MS, FAUNA_HEARTBEAT_MS } = require('../dist/apps/api/src/modules/town-fauna/town-fauna.service');
const { FaunaHolders, topHolderSql, FAUNA_HOLDER_TTL_MS } = require('../dist/apps/api/src/modules/town-fauna/fauna-holders');

const towns = require(path.join(root, 'town_scenes.json')).towns;
const clone = v => JSON.parse(JSON.stringify(v));
const sierra = clone(towns.find(t => t.mapId === 'map_town'));
const garden = sierra.pointsOfInterest.find(p => p.id === 'garden');
const HOME = { x: garden.x, z: garden.z };
sierra.fauna = [{ id: 'sierra_chicken', species: 'chicken', home: { ...HOME, radius: 6 }, pen: { x: 33.88, z: -8.55 } }];
const outpost = clone(towns.find(t => t.mapId === 'map_outpost'));
outpost.fauna = [{ id: 'outpost_dog', species: 'dog', home: { x: 44, z: 44, radius: 6 }, follows: { itemId: 'mat_meat' } }];
const aramaia = clone(towns.find(t => t.mapId === 'map_aramaia_city'));
const columns = aramaia.obstacles.filter(o => o.kind === 'pillar');
aramaia.fauna = [{ id: 'aramaia_monkey', species: 'monkey', home: { x: 36, z: 36, radius: 16 }, perches: columns.map(o => ({ x: o.x, z: o.z, y: o.height })) }];
const scenes = { map_town: sierra, map_outpost: outpost, map_aramaia_city: aramaia };
/** Character rows the roster resolves a clicker's town from. */
const characters = {};

const clock = { t: 1_800_000_000_000 };
const realNow = Date.now;
Date.now = () => clock.t;

const dataService = { getTownScene: id => scenes[id] ?? null, getTownSceneMapIds: () => Object.keys(scenes) };
function makeRoster(redis) {
  const svc = Object.create(TownRosterService.prototype);
  Object.assign(svc, { redis, navs: new Map(), lastMoveAt: new Map(), dataService, characterRepo: { findOne: async ({ where }) => characters[where.id] ?? null } });
  return svc;
}
/** Stores a town state that stands the character at (x, z) since a second ago. */
async function standAt(redis, mapId, id, x, z, extra = {}) {
  await redis.hset(`town:state:${mapId}`, id, JSON.stringify({ seed: 1, sleeping: null, wakeFrom: null, move: { fromX: x, fromZ: z, toX: x, toZ: z, at: clock.t - 1000, lookAt: null }, ...extra }));
}
const faunaEvents = redis => redis.published.filter(p => p.payload?.event === 'town:fauna');
const heartbeats = redis => redis.published.filter(p => p.payload?.event === 'town:fauna:snapshot');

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

  // One online player 2 m from the chicken: a `town:fauna` run leg (it is pushed away).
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
  // A town that never ticked still has its animals: an idle leg at home with rev 0 (any real leg wins).
  {
    const [idle] = (await b.snapshot('map_outpost')).legs;
    assert.equal(idle.animalId, 'outpost_dog');
    assert.equal(idle.gait, 'idle');
    assert.equal(idle.rev, 0);
    assert.deepEqual([idle.from.x, idle.from.z, idle.to.x, idle.to.z], [44, 44, 44, 44]);
  }
  // Heartbeat: the owner re-sends every animal's current leg at least once a second (a lost
  // `town:fauna` heals within a second). The first tick sent one, the next within 1 s does not.
  // (The sleeper tick above, at this same instant, already sent one: the next waits FAUNA_HEARTBEAT_MS.)
  assert.equal(heartbeats(redis).length, 0, 'at most one heartbeat per FAUNA_HEARTBEAT_MS');
  // Nothing changes while the flee runs: no new publish on the next tick.
  clock.t += 500;
  await a.tickTown('map_town', clock.t);
  assert.equal(faunaEvents(redis).length, 1);
  assert.equal(heartbeats(redis).length, 0, 'no heartbeat 500 ms after the last one');
  clock.t += FAUNA_HEARTBEAT_MS - 500;
  await a.tickTown('map_town', clock.t);
  assert.equal(faunaEvents(redis).length, 1);
  {
    const beats = heartbeats(redis);
    assert.equal(beats.length, 1, 'a heartbeat once FAUNA_HEARTBEAT_MS passed, even with no new leg');
    assert.equal(beats[0].channel, 'gateway:map:presence');
    assert.equal(beats[0].payload.kind, 'town');
    assert.equal(beats[0].payload.mapId, 'map_town');
    assert.equal(beats[0].payload.serverNow, clock.t);
    assert.deepEqual(beats[0].payload.legs, [events[0].payload.leg], 'every animal of the town, at its current leg');
  }
  assert.equal(FAUNA_HEARTBEAT_MS, 1000);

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

  // S12: `town:faunaClick` — the monkey and the chicken, only from their town, one accepted click per character per 1 s,
  // and two clicks before a tick make ONE flee (applied by the lock owner on its next tick).
  {
    const at = (id, mapId) => { characters[id] = { id, name: id, currentMapId: mapId, travelIntent: null, pendingMapTransition: null }; };
    at('k1', 'map_aramaia_city'); at('k2', 'map_aramaia_city'); at('k3', 'map_aramaia_city'); at('far', 'map_outpost');
    await standAt(redis, 'map_aramaia_city', 'k1', 36, 40);
    await standAt(redis, 'map_aramaia_city', 'k2', 37, 40);
    await standAt(redis, 'map_aramaia_city', 'k3', 35, 41);
    await standAt(redis, 'map_outpost', 'far', 40, 40);
    for (const id of ['k1', 'k2', 'far']) await redis.sadd('players:online', id);
    // Let the monkey take its first (roaming) decision on the ground.
    await b.tickTown('map_aramaia_city', clock.t);
    assert.equal(await b.click('far', 'outpost_dog'), false, 'clicking the dog does nothing');
    assert.equal(await b.click('far', 'aramaia_monkey'), false, 'the monkey cannot be clicked from another town');
    assert.equal(await b.click('k3', 'aramaia_monkey'), false, 'an offline character cannot click');
    assert.equal(await b.click('k1', 'nope'), false, 'unknown animal');
    const before = faunaEvents(redis).length;
    assert.equal(await a.click('k1', 'aramaia_monkey'), true, 'a click on the monkey (on any instance) is accepted');
    assert.equal(await b.click('k2', 'aramaia_monkey'), true, 'a second character in the same tick too');
    assert.equal(await a.click('k1', 'aramaia_monkey'), false, 'the same character again within 1 s: ignored');
    clock.t += 500;
    await b.tickTown('map_aramaia_city', clock.t);
    const after = faunaEvents(redis).slice(before);
    assert.equal(after.length, 1, 'one leg for two clicks');
    assert.equal(after[0].payload.leg.gait, 'run', 'the monkey flees');
    assert.equal(after[0].payload.leg.sound.kind, 'monkey_scream');
    clock.t += 500;
    await b.tickTown('map_aramaia_city', clock.t);
    assert.ok(faunaEvents(redis).slice(before + 1).every(e => e.payload.leg.sound?.kind !== 'monkey_scream'), 'the clicks were used up: no second flee');
    assert.equal(FAUNA_CLICK_GAP_MS, 1000);
    clock.t += 1000;
    assert.equal(await a.click('k1', 'aramaia_monkey'), true, 'after 1 s the character may click again');
    // The chicken is not clickable (it only reacts to players walking up to it).
    at('s1', 'map_town');
    await standAt(redis, 'map_town', 's1', HOME.x + 1, HOME.z);
    await redis.sadd('players:online', 's1');
    assert.equal(await a.click('s1', 'sierra_chicken'), false, 'a click on the chicken is ignored');
    await redis.srem('players:online', 's1');
    for (const id of ['k1', 'k2', 'far']) await redis.srem('players:online', id);
  }

  // onModuleInit / onModuleDestroy start and clear the timer.
  const c = new TownFaunaService(redis, dataService, roster, dataSource);
  c.onModuleInit();
  assert.ok(c.timer);
  c.onModuleDestroy();
  assert.equal(c.timer, null);

  Date.now = realNow;
  console.log('town-fauna-service: OK');
})().catch(err => { console.error(err); process.exit(1); });
