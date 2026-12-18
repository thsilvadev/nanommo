// Direct-execution Node test: `node apps/api/test/town-fauna-scenario.test.js`
// (after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`).
// Town fauna (S11) end to end on the real catalogue: the real service, roster poses and brains,
// with a fake Redis/DB and a simulated clock, ticking every 500 ms like production.
// Sierra: walking at the chicken pushes it away; a click does nothing; the 10th push in 30 s sends it into the coop; 2 min later it comes out.
// Outpost: the meat holder is followed; meat gone → no follow; holder offline → no follow.
// S12 — Caelum: the milk carrier is sometimes followed, then ignored a while. Kwaiouá: the macaw pair flies
// tree to tree. Aramaia: the monkey climbs columns; a click from one player makes it flee and climb, published
// once for everyone (two API instances).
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
  let milkHolder = null;
  const dataSource = { query: async (_sql, [item, ids]) => {
    const h = item === 'mat_milk' ? milkHolder : meatHolder;
    return h && ids.includes(h) ? [{ characterId: h }] : [];
  } };
  const characters = {};
  Object.assign(roster, { characterRepo: { findOne: async ({ where }) => characters[where.id] ?? null } });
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

  // p1 walks right up to it: the next leg is a run, ending farther from p1 (it is pushed away).
  let hereLeg = pecking[pecking.length - 1];
  let at = poseNow(hereLeg);
  await standAt('map_town', 'p1', at.x + 1.5, at.z);
  await tick('map_town');
  const pushed = legsOf('map_town', 'sierra_chicken').at(-1);
  assert.equal(pushed.gait, 'run', 'walk at the chicken: it runs');
  assert.ok(dist(pushed.to, { x: at.x + 1.5, z: at.z }) > dist(pushed.from, { x: at.x + 1.5, z: at.z }));
  assert.ok(nav.lineClear(pushed.from.x, pushed.from.z, pushed.to.x, pushed.to.z), 'the run never crosses a wall');
  // Let the push window (30 s) pass, with p1 far away, before the next pushes.
  await standAt('map_town', 'p1', sierra.spawn.x, sierra.spawn.z);
  const calm = clock.t + 31_000;
  while (clock.t < calm) await tick('map_town');

  // A click on the chicken does nothing (it only reacts to players walking up to it).
  characters.p1 = { id: 'p1', name: 'p1', currentMapId: 'map_town', travelIntent: null, pendingMapTransition: null };
  {
    const n = legsOf('map_town', 'sierra_chicken').length;
    assert.equal(await other.click('p1', 'sierra_chicken'), false, 'a click on the chicken is refused');
    await tick('map_town');
    assert.ok(legsOf('map_town', 'sierra_chicken').slice(n).every(l => l.gait !== 'run'), 'no dodge on a click');
  }

  // p1 walks up to it every 3 s: a push each time, and the 10th within 30 s sends it flying, unhurried, into the coop.
  const gaits = [];
  let penned = null;
  for (let i = 0; i < 10 && !penned; i++) {
    at = poseNow(legsOf('map_town', 'sierra_chicken').at(-1));
    const n = legsOf('map_town', 'sierra_chicken').length;
    await standAt('map_town', 'p1', at.x + 1.5, at.z);
    await tick('map_town');
    const leg = legsOf('map_town', 'sierra_chicken').at(-1);
    assert.equal(legsOf('map_town', 'sierra_chicken').length, n + 1, `push ${i + 1}: one new leg`);
    gaits.push(leg.gait);
    if (leg.gait === 'fly') penned = leg;
    else assert.ok(nav.lineClear(leg.from.x, leg.from.z, leg.to.x, leg.to.z), 'a push never crosses a wall');
    // Step back out of reach while it runs, so the next approach is a new push.
    await standAt('map_town', 'p1', sierra.spawn.x, sierra.spawn.z);
    while (clock.t < leg.startAt + 3000) await tick('map_town');
  }
  // Pushes from earlier still inside the 30 s window count too: the coop comes at the 10th action at the latest.
  assert.equal(gaits.at(-1), 'fly', 'then the coop');
  assert.ok(gaits.slice(0, -1).every(g => g === 'run') && gaits.length >= 8, `pushes, then the coop (${gaits})`);
  assert.deepEqual({ x: penned.to.x, z: penned.to.z }, hen.pen, 'into the coop');
  assert.equal(penned.sound?.kind, 'squawk');
  assert.ok(penned.endAt - penned.startAt >= 4000, `an unhurried flight (${penned.endAt - penned.startAt} ms)`);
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

  // ---- S12: Caelum's cat ----------------------------------------------------
  const caelum = scenes.map_emperial_capital_caelum;
  const cat = caelum.fauna.find(a => a.id === 'caelum_cat');
  assert.equal(cat.follows.itemId, 'mat_milk');
  await redis.sadd('players:online', 'm1');
  await standAt('map_emperial_capital_caelum', 'm1', cat.home.x + 3, cat.home.z);
  milkHolder = 'm1';
  for (let i = 0; i < 2 * 60 * 15; i++) await tick('map_emperial_capital_caelum');
  const catLegs = legsOf('map_emperial_capital_caelum', 'caelum_cat');
  const follows = catLegs.filter(l => l.followId === 'm1');
  assert.ok(follows.length > 0, 'the milk carrier is followed at some point');
  assert.ok(catLegs.some((l, i) => i > catLegs.indexOf(follows[0]) && !l.followId), 'and later ignored');
  const caelumNav = new TownNav(caelum);
  for (const l of catLegs) assert.ok(caelumNav.lineClear(l.from.x, l.from.z, l.to.x, l.to.z), 'the cat never crosses a wall');
  await redis.srem('players:online', 'm1');

  // ---- S12: Kwaiouá's macaws ------------------------------------------------
  const taba = scenes.map_kwaioua_taba;
  const macaws = taba.fauna.find(a => a.id === 'taba_macaws');
  assert.equal(macaws.pair, true);
  assert.equal(macaws.perches.length, 6, 'one perch per documented tree');
  await redis.sadd('players:online', 'k1');
  await standAt('map_kwaioua_taba', 'k1', taba.spawn.x, taba.spawn.z);
  for (let i = 0; i < 2 * 60 * 5; i++) await tick('map_kwaioua_taba');
  const birdLegs = legsOf('map_kwaioua_taba', 'taba_macaws');
  assert.ok(birdLegs.filter(l => l.gait === 'fly').length >= 3, 'the pair flies between the trees');
  for (const l of birdLegs.filter(l => l.gait === 'idle')) {
    assert.ok(macaws.perches.some(p => p.x === l.to.x && p.z === l.to.z && p.y === l.to.y), 'perched on a crown');
  }
  await redis.srem('players:online', 'k1');

  // ---- S12: Aramaia's monkey ------------------------------------------------
  const aramaia = scenes.map_aramaia_city;
  const monkey = aramaia.fauna.find(a => a.id === 'aramaia_monkey');
  assert.ok(monkey.perches.length >= 3);
  for (const id of ['a1', 'a2']) {
    characters[id] = { id, name: id, currentMapId: 'map_aramaia_city', travelIntent: null, pendingMapTransition: null };
    await redis.sadd('players:online', id);
  }
  await standAt('map_aramaia_city', 'a1', aramaia.spawn.x, aramaia.spawn.z);
  await standAt('map_aramaia_city', 'a2', aramaia.spawn.x + 1, aramaia.spawn.z);
  // Roam until it is on the ground and not mid-climb, then a1 clicks it (on the instance that does NOT own the town).
  let clicked = false;
  for (let i = 0; i < 2 * 60 * 10 && !clicked; i++) {
    await tick('map_aramaia_city');
    const last = legsOf('map_aramaia_city', 'aramaia_monkey').at(-1);
    if (!last || last.gait === 'climb' || last.gait === 'hidden' || (poseNow(last).y ?? 0) > 0.01) continue;
    const owner = redis.strings.get('town:fauna:lock:map_aramaia_city');
    const notOwner = owner === svc.owner ? other : svc;
    clicked = await notOwner.click('a1', 'aramaia_monkey');
  }
  assert.ok(clicked, 'a click on the monkey on the ground is accepted');
  const monkeyBefore = legsOf('map_aramaia_city', 'aramaia_monkey').length;
  await tick('map_aramaia_city');
  const fleeLeg = legsOf('map_aramaia_city', 'aramaia_monkey')[monkeyBefore];
  assert.equal(fleeLeg.gait, 'run', 'it flees');
  assert.equal(fleeLeg.sound.kind, 'monkey_scream', 'screaming');
  assert.equal(legsOf('map_aramaia_city', 'aramaia_monkey').length, monkeyBefore + 1, 'one leg for everyone (published once)');
  let climbed = null;
  for (let i = 0; i < 2 * 30 && !climbed; i++) {
    await tick('map_aramaia_city');
    climbed = legsOf('map_aramaia_city', 'aramaia_monkey').slice(monkeyBefore).find(l => l.gait === 'climb' && l.to.y > 0);
  }
  assert.ok(climbed, 'and climbs a column');
  assert.ok(monkey.perches.some(p => Math.hypot(p.x - climbed.to.x, p.z - climbed.to.z) < 1.5 && p.y === climbed.to.y), 'to its top');
  // Up there, clicks are ignored by the monkey (the server may accept the click, but nothing changes).
  const upCount = legsOf('map_aramaia_city', 'aramaia_monkey').length;
  clock.t += 2500;
  await svc.click('a2', 'aramaia_monkey');
  await tick('map_aramaia_city');
  assert.ok(legsOf('map_aramaia_city', 'aramaia_monkey').slice(upCount).every(l => l.sound?.kind !== 'monkey_scream'), 'no flee from up the column');

  console.log('town-fauna-scenario: OK');
})().catch(err => { console.error(err); process.exit(1); });
