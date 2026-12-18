// Direct-execution Node test: `node apps/api/test/town-fauna-brains.test.js`
// (after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`).
// Town fauna (S11): the pure chicken and dog brains, no I/O.
const assert = require('node:assert/strict');
const { TownNav, Mulberry32, faunaPoseAt } = require('../../../packages/shared/dist');
const { chickenBrain, CHICKEN_PEN_MS, CHICKEN_FLY_SPEED } = require('../dist/apps/api/src/modules/town-fauna/brains/chicken.brain');
const { dogBrain } = require('../dist/apps/api/src/modules/town-fauna/brains/dog.brain');
const { initialFaunaState } = require('../dist/apps/api/src/modules/town-fauna/brains/brain.types');

function makeDef(obstacles = []) {
  return {
    mapId: 'map_fix', size: { w: 40, h: 40 },
    ground: { base: '#555555', accent: '#444444', pattern: 'stone' },
    lighting: { preset: 'day', ambient: '#ffffff', ambientIntensity: 0.5, sun: null, points: [], spot: null },
    fog: { color: '#000000', near: 20, far: 60 },
    obstacles, npcSpots: {}, pointsOfInterest: [], spawn: { x: 30, z: 30 },
  };
}
const chicken = { id: 'chk', species: 'chicken', home: { x: 20, z: 20, radius: 4 }, pen: { x: -4, z: 20 } };
const dog = { id: 'dog', species: 'dog', home: { x: 20, z: 20, radius: 5 }, follows: { itemId: 'mat_meat' } };

function ctxOf(def, nav, animal, state, now, players = [], holderId = null) {
  return { now, def, nav, animal, players, holderId, rng: new Mulberry32(`${animal.id}:${state.decision}`) };
}
const posOf = (state, animal, now) => (state.leg ? faunaPoseAt(state.leg, now) : { ...animal.home, y: 0 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Runs a brain every 500 ms from `t0` for `ms`; `playersAt(t, pos)` gives the online players. */
function run(brain, def, nav, animal, state, t0, ms, playersAt = () => [], holderAt = () => null) {
  const legs = [];
  for (let t = t0; t <= t0 + ms; t += 500) {
    const pos = posOf(state, animal, t);
    const next = brain(state, ctxOf(def, nav, animal, state, t, playersAt(t, pos), holderAt(t)));
    if (next.leg && next.leg !== state.leg) legs.push(next.leg);
    state = next;
  }
  return { state, legs };
}

const open = makeDef();
const openNav = new TownNav(open);
const T0 = 1_000_000;

// --- chicken ---------------------------------------------------------------
{
  // No players: it pecks around home, never leaving its radius, with legs every few seconds.
  const { legs } = run(chickenBrain, open, openNav, chicken, initialFaunaState(), T0, 120_000);
  assert.ok(legs.length >= 10, `expected regular pecking legs, got ${legs.length}`);
  for (const l of legs) {
    assert.ok(dist(l.to, chicken.home) <= chicken.home.radius + 1e-9, `leg ends ${dist(l.to, chicken.home)} m from home`);
    assert.ok(l.gait === 'walk' || l.gait === 'idle', `idle gait ${l.gait}`);
    assert.ok(openNav.lineClear(l.from.x, l.from.z, l.to.x, l.to.z));
  }
  const revs = legs.map(l => l.rev);
  assert.deepEqual(revs, [...revs].sort((a, b) => a - b), 'rev grows');
  assert.equal(new Set(revs).size, revs.length);
  // At most one sound every ~20 s.
  const sounds = legs.filter(l => l.sound).map(l => l.sound.at);
  for (let i = 1; i < sounds.length; i++) assert.ok(sounds[i] - sounds[i - 1] >= 20_000, 'sounds at least 20 s apart');
}
{
  // A player 2 m away: the next leg is a run that ends farther from the player.
  const state = initialFaunaState();
  const player = { id: 'p1', x: 22, z: 20 };
  const next = chickenBrain(state, ctxOf(open, openNav, chicken, state, T0, [player]));
  assert.notEqual(next, state);
  assert.equal(next.leg.gait, 'run');
  assert.equal(next.mode, 'flee');
  assert.ok(dist(next.leg.to, player) > dist(chicken.home, player) + 3, `flees: ${dist(next.leg.to, player)}`);
  assert.ok(openNav.lineClear(next.leg.from.x, next.leg.from.z, next.leg.to.x, next.leg.to.z), 'runs a clear line');
  // The run never passes closer to the player than where it started.
  const away = (next.leg.to.x - next.leg.from.x) * (player.x - next.leg.from.x) + (next.leg.to.z - next.leg.from.z) * (player.z - next.leg.from.z);
  assert.ok(away < 0);
  assert.equal(next.leg.followId ?? null, null);
}
{
  // Cornered in a pocket (walls behind and on both sides, the player in the opening): it flies to the pen.
  const pocket = makeDef([
    { kind: 'house', x: 20, z: 15.5, w: 8, d: 1 },
    { kind: 'house', x: 16.5, z: 19.5, w: 1, d: 7 },
    { kind: 'house', x: 23.5, z: 19.5, w: 1, d: 7 },
  ]);
  const nav = new TownNav(pocket);
  const hen = { ...chicken, home: { x: 20, z: 18, radius: 1 } };
  assert.ok(!nav.blocked(20, 18), 'pocket is free inside');
  const state = initialFaunaState();
  const now = T0;
  const next = chickenBrain(state, ctxOf(pocket, nav, hen, state, now, [{ id: 'p1', x: 20, z: 20.5 }]));
  assert.equal(next.leg.gait, 'fly');
  assert.deepEqual({ x: next.leg.to.x, z: next.leg.to.z }, hen.pen);
  assert.equal(next.mode, 'penned');
  assert.equal(next.until, next.leg.endAt + CHICKEN_PEN_MS, 'pen time is counted from landing in the coop');
  assert.equal(CHICKEN_PEN_MS, 120_000);
  assert.ok(next.leg.endAt - next.leg.startAt >= 2000 && next.leg.endAt - next.leg.startAt <= 4000, 'the flight takes ~3 s');

  // Penned: players right next to the coop are ignored.
  const inPen = chickenBrain(next, ctxOf(pocket, nav, hen, next, next.until - 1, [{ id: 'p1', x: 0.5, z: 20 }]));
  assert.equal(inPen, next, 'nothing changes while penned');
  // At `until`: a flight back to a reachable cell near the square edge closest to the pen.
  const out = chickenBrain(next, ctxOf(pocket, nav, hen, next, next.until, []));
  assert.equal(out.leg.gait, 'fly');
  assert.notEqual(out.mode, 'penned');
  const reach = nav.reachableFrom(pocket.spawn.x, pocket.spawn.z);
  assert.ok(reach.has(Math.floor(out.leg.to.z) * 40 + Math.floor(out.leg.to.x)), 'lands on a reachable cell');
  assert.ok(out.leg.to.x <= 3 + 1e-9, `lands within 3 m of the west edge, got x=${out.leg.to.x}`);
  assert.ok(out.leg.rev > next.leg.rev, 'rev grows');
}
{
  // Three flees within 20 s also send it to the pen, even in the open.
  let state = initialFaunaState();
  let t = T0;
  const gaits = [];
  for (let i = 0; i < 3; i++) {
    const pos = posOf(state, chicken, t);
    state = chickenBrain(state, ctxOf(open, openNav, chicken, state, t, [{ id: 'p1', x: pos.x + 1.5, z: pos.z }]));
    gaits.push(state.leg.gait);
    t = state.leg.endAt + 100;
  }
  assert.ok(t - T0 < 20_000);
  assert.deepEqual(gaits, ['run', 'run', 'fly']);
  assert.equal(state.mode, 'penned');
}

{
  // A far coop (Sierra's is ~39 m from the garden): the flight lasts distance / CHICKEN_FLY_SPEED, between 2.5 and 6 s.
  const far = { ...chicken, pen: { x: -30, z: 20 } }; // 50 m away
  let state = initialFaunaState();
  for (let i = 0; i < 3; i++) {
    const pos = posOf(state, far, T0 + i * 4000);
    state = chickenBrain(state, ctxOf(open, openNav, far, state, T0 + i * 4000, [{ id: 'p1', x: pos.x + 1.5, z: pos.z }]));
  }
  assert.equal(state.mode, 'penned');
  const ms = state.leg.endAt - state.leg.startAt;
  const d = dist(state.leg.from, state.leg.to);
  assert.equal(ms, Math.round(Math.min(6000, Math.max(2500, (d / CHICKEN_FLY_SPEED) * 1000))));
  assert.ok(ms > 3000, `a long flight takes longer, got ${ms}`);
}

// --- dog -------------------------------------------------------------------
{
  // The holder `a` is online and present: the dog goes to within 2 m of them, following them.
  let state = initialFaunaState();
  const a = { id: 'a', x: 30, z: 26 };
  const { state: s, legs } = run(dogBrain, open, openNav, dog, state, T0, 20_000, () => [a, { id: 'b', x: 10, z: 10 }], () => 'a');
  state = s;
  assert.ok(legs.length > 0);
  assert.ok(legs.every(l => l.followId === 'a'), 'every follow leg names a');
  assert.ok(dist(state.leg.to, a) <= 2, `ends ${dist(state.leg.to, a)} m from a`);
  assert.equal(state.mode, 'follow');
  assert.ok(legs.some(l => l.gait === 'run'), 'runs when far away');
  // `a` leaves: on the next decision it drops the follow.
  const next = dogBrain(state, ctxOf(open, openNav, dog, state, T0 + 21_000, [{ id: 'b', x: 10, z: 10 }], 'a'));
  assert.notEqual(next, state);
  assert.equal(next.leg.followId ?? null, null);
  assert.notEqual(next.mode, 'follow');
}
{
  // No holder: no follow at all.
  const { legs } = run(dogBrain, open, openNav, dog, initialFaunaState(), T0, 90_000, () => [{ id: 'a', x: 22, z: 20 }], () => null);
  assert.ok(legs.length > 0);
  assert.ok(legs.every(l => (l.followId ?? null) === null));
  for (const l of legs) assert.ok(dist(l.to, dog.home) <= dog.home.radius + 1e-9);
  assert.ok(legs.every(l => ['walk', 'idle', 'lie'].includes(l.gait)));
  const sounds = legs.filter(l => l.sound).map(l => l.sound.at);
  for (let i = 1; i < sounds.length; i++) assert.ok(sounds[i] - sounds[i - 1] >= 20_000, 'barks at least 20 s apart');
  for (const l of legs) if (l.sound) assert.equal(l.sound.kind, 'bark');
}
{
  // Determinism: the same inputs and seed give the same output.
  const one = run(dogBrain, open, openNav, dog, initialFaunaState(), T0, 30_000, t => [{ id: 'a', x: 25 + (t % 7000) / 1000, z: 22 }], () => 'a');
  const two = run(dogBrain, open, openNav, dog, initialFaunaState(), T0, 30_000, t => [{ id: 'a', x: 25 + (t % 7000) / 1000, z: 22 }], () => 'a');
  assert.deepEqual(one, two);
  const c1 = run(chickenBrain, open, openNav, chicken, initialFaunaState(), T0, 60_000, (t, p) => (t % 10_000 < 500 ? [{ id: 'p', x: p.x + 2, z: p.z }] : []));
  const c2 = run(chickenBrain, open, openNav, chicken, initialFaunaState(), T0, 60_000, (t, p) => (t % 10_000 < 500 ? [{ id: 'p', x: p.x + 2, z: p.z }] : []));
  assert.deepEqual(c1, c2);
}

console.log('town-fauna-brains: OK');
