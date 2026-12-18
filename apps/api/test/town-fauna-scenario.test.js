// Direct-execution Node test: `node apps/api/test/town-fauna-scenario.test.js`
// (after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`).
// Town fauna (S11) end to end on the real catalogue: the real service, roster poses and brains,
// with a fake Redis/DB and a simulated clock, ticking every 500 ms like production.
// Sierra: walk at the chicken → it runs; keep cornering it → it flies into the coop; 2 min later it comes out.
// Outpost: the meat holder is followed; meat gone → no follow; holder offline → no follow.
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.join(__dirname, '../../..');
const { createFakeRedis } = require('./helpers/fake-redis');
const { TownNav, faunaPoseAt } = require('../../../packages/shared/dist');
const { TownRosterService } = require('../dist/apps/api/src/modules/presence/town-roster.service');
const { TownFaunaService, FAUNA_TICK_MS } = require('../dist/apps/api/src/modules/town-fauna/town-fauna.service');
const { CHICKEN_PEN_MS } = require('../dist/apps/api/src/modules/town-fauna/brains/chicken.brain');

const towns = require(path.join(root, 'town_scenes.json')).towns;
const scenes = Object.fromEntries(towns.map(t => [t.mapId, t]));
const sierra = scenes.map_town;
const outpost = scenes.map_outpost;
assert.ok(sierra.fauna?.some(a => a.id === 'sierra_chicken'), 'Sierra has its chicken');
assert.ok(outpost.fauna?.some(a => a.id === 'outpost_dog' && a.follows?.itemId === 'mat_meat'), 'the Outpost has its dog');

const clock = { t: 1_800_000_000_000 };
Date.now = () => clock.t;
const dataService = { getTownScene: id => scenes[id] ?? null, getTownSceneMapIds: () => Object.keys(scenes) };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

(async () => {
  const redis = createFakeRedis(() => clock.t);
  const roster = Object.create(TownRosterService.prototype);
  Object.assign(roster, { redis, navs: new Map(), lastMoveAt: new Map(), dataService });
  let meatHolder = null;
  const dataSource = { query: async (_sql, [, ids]) => (meatHolder && ids.includes(meatHolder) ? [{ characterId: meatHolder }] : []) };
  const svc = new TownFaunaService(redis, dataService, roster, dataSource);
  // A second instance, as a second API: it must never double the legs.
  const other = new TownFaunaService(redis, dataService, roster, dataSource);

  const standAt = (mapId, id, x, z) => redis.hset(`town:state:${mapId}`, id, JSON.stringify({ seed: 1, sleeping: null, wakeFrom: null, move: { fromX: x, fromZ: z, toX: x, toZ: z, at: clock.t - 1, lookAt: null } }));
  const legsOf = (mapId, animalId) => redis.published.filter(p => p.payload.event === 'town:fauna' && p.payload.mapId === mapId && p.payload.leg.animalId === animalId).map(p => p.payload.leg);
  const tick = async (mapId) => { await svc.tickTown(mapId, clock.t); await other.tickTown(mapId, clock.t); clock.t += FAUNA_TICK_MS; };
  const poseNow = (leg) => faunaPoseAt(leg, clock.t);

  // ---- Sierra ---------------------------------------------------------------
  const nav = new TownNav(sierra);
  const hen = sierra.fauna[0];
  await redis.sadd('players:online', 'p1', 'p2');
  await standAt('map_town', 'p1', sierra.spawn.x, sierra.spawn.z);
  await standAt('map_town', 'p2', sierra.spawn.x, sierra.spawn.z + 1);
  for (let i = 0; i < 20; i++) await tick('map_town');
  const pecking = legsOf('map_town', 'sierra_chicken');
  assert.ok(pecking.length >= 1, 'it pecks round the garden while players are far');
  assert.ok(pecking.every(l => dist(l.to, hen.home) <= hen.home.radius + 1e-9 && l.gait === 'walk'));

  // p1 walks right up to it: the next leg is a run, ending farther from p1.
  let hereLeg = pecking[pecking.length - 1];
  let at = poseNow(hereLeg);
  await standAt('map_town', 'p1', at.x + 1.5, at.z);
  await tick('map_town');
  const run = legsOf('map_town', 'sierra_chicken').at(-1);
  assert.equal(run.gait, 'run', 'walk at the chicken: it runs');
  assert.ok(dist(run.to, { x: at.x + 1.5, z: at.z }) > dist(run.from, { x: at.x + 1.5, z: at.z }));
  assert.ok(nav.lineClear(run.from.x, run.from.z, run.to.x, run.to.z), 'the run never crosses a wall');

  // Both keep cornering it: within 20 s it flies into the coop.
  let penned = null;
  for (let i = 0; i < 60 && !penned; i++) {
    const last = legsOf('map_town', 'sierra_chicken').at(-1);
    at = poseNow(last);
    await standAt('map_town', 'p1', at.x + 1.2, at.z + 0.4);
    await standAt('map_town', 'p2', at.x - 0.4, at.z + 1.2);
    await tick('map_town');
    const now = legsOf('map_town', 'sierra_chicken').at(-1);
    if (now.gait === 'fly') penned = now;
  }
  assert.ok(penned, 'cornered again and again, it flies off');
  assert.deepEqual({ x: penned.to.x, z: penned.to.z }, hen.pen, 'into the coop');
  assert.equal(penned.sound?.kind ?? 'squawk', 'squawk');
  const landed = penned.endAt;
  // Penned: nothing new for 2 minutes, even with both players standing at the coop side of the square.
  const before = legsOf('map_town', 'sierra_chicken').length;
  await standAt('map_town', 'p1', Math.min(sierra.size.w - 1, hen.pen.x), 1);
  while (clock.t < landed + CHICKEN_PEN_MS - FAUNA_TICK_MS) await tick('map_town');
  assert.equal(legsOf('map_town', 'sierra_chicken').length, before, 'it stays in the coop for the whole 2 minutes');
  while (legsOf('map_town', 'sierra_chicken').length === before) await tick('map_town');
  const out = legsOf('map_town', 'sierra_chicken').at(-1);
  assert.equal(out.gait, 'fly', 'then it flies back out');
  assert.ok(out.startAt >= landed + CHICKEN_PEN_MS && out.startAt - (landed + CHICKEN_PEN_MS) <= FAUNA_TICK_MS, 'after exactly 2 minutes (to the tick)');
  const reach = nav.reachableFrom(sierra.spawn.x, sierra.spawn.z);
  assert.ok(reach.has(Math.floor(out.to.z) * sierra.size.w + Math.floor(out.to.x)), 'onto a reachable cell');
  assert.ok(Math.min(out.to.x, out.to.z, sierra.size.w - out.to.x, sierra.size.h - out.to.z) <= 3.5, 'at the edge of the square nearest the coop');

  // Every client sees the same: the snapshot a late joiner gets is the last published leg.
  assert.deepEqual((await svc.snapshot('map_town')).legs, [out]);
  // One leg per decision even with two instances ticking.
  const revs = legsOf('map_town', 'sierra_chicken').map(l => l.rev);
  assert.ok(revs.every((r, i) => i === 0 || r > revs[i - 1]), 'revs strictly grow: no instance doubled a leg');

  // ---- Outpost --------------------------------------------------------------
  const dog = outpost.fauna[0];
  await standAt('map_outpost', 'p1', 30, 52);
  await standAt('map_outpost', 'p2', 50, 30);
  meatHolder = 'p1';
  for (let i = 0; i < 40; i++) await tick('map_outpost');
  let dogLeg = legsOf('map_outpost', 'outpost_dog').at(-1);
  assert.equal(dogLeg.followId, 'p1', 'the meat holder is followed');
  assert.ok(dist(poseNow(dogLeg), { x: 30, z: 52 }) <= 2.5, `the dog is at p1's heels (${dist(poseNow(dogLeg), { x: 30, z: 52 }).toFixed(2)} m)`);
  for (const p of redis.published) assert.doesNotMatch(JSON.stringify(p.payload), /quantit/i);

  // The meat goes into the warehouse: within the holder cache (10 s) the dog stops following.
  meatHolder = null;
  for (let i = 0; i < 24; i++) await tick('map_outpost');
  dogLeg = legsOf('map_outpost', 'outpost_dog').at(-1);
  assert.equal(dogLeg.followId ?? null, null, 'no meat carried: no follow');

  // Meat back, then p1 goes offline (p2 still online): the dog drops the follow at once.
  meatHolder = 'p1';
  for (let i = 0; i < 24; i++) await tick('map_outpost');
  assert.equal(legsOf('map_outpost', 'outpost_dog').at(-1).followId, 'p1');
  await redis.srem('players:online', 'p1');
  await tick('map_outpost');
  assert.equal(legsOf('map_outpost', 'outpost_dog').at(-1).followId ?? null, null, 'holder offline: no follow');

  // Nobody online: the loop stops for the town (no publish, no lock renewal).
  await redis.srem('players:online', 'p2');
  const count = redis.published.length;
  for (let i = 0; i < 10; i++) await tick('map_outpost');
  assert.equal(redis.published.length, count, 'nobody online: the animals wait');

  console.log('town-fauna-scenario: OK');
})().catch(err => { console.error(err); process.exit(1); });
