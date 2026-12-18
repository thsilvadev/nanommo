// Direct-execution Node test: `node apps/api/test/town-fauna-brains.test.js`
// (after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`).
// Town fauna (S11): the pure chicken and dog brains, no I/O.
const assert = require('node:assert/strict');
const { TownNav, Mulberry32, faunaPoseAt } = require('../../../packages/shared/dist');
const { chickenBrain, CHICKEN_PEN_MS, CHICKEN_FLY_SPEED } = require('../dist/apps/api/src/modules/town-fauna/brains/chicken.brain');
const { dogBrain } = require('../dist/apps/api/src/modules/town-fauna/brains/dog.brain');
const { initialFaunaState } = require('../dist/apps/api/src/modules/town-fauna/brains/brain.types');
const { catBrain } = require('../dist/apps/api/src/modules/town-fauna/brains/cat.brain');
const { macawBrain, MACAW_OUTSKIRTS_M } = require('../dist/apps/api/src/modules/town-fauna/brains/macaw.brain');
const { monkeyBrain, MONKEY_UNICYCLE_SPEED, MONKEY_FLEE_COOLDOWN_MS } = require('../dist/apps/api/src/modules/town-fauna/brains/monkey.brain');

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

// --- S12: cat ----------------------------------------------------------------
const cat = { id: 'cat', species: 'cat', home: { x: 20, z: 20, radius: 8 }, follows: { itemId: 'mat_milk' } };
{
  // Nobody carries milk: it wanders around home and never follows anyone.
  const p = { id: 'p1', x: 24, z: 20 };
  const { legs } = run(catBrain, open, openNav, cat, initialFaunaState(), T0, 600_000, () => [p], () => null);
  assert.ok(legs.length >= 20, `the cat wanders (${legs.length} legs)`);
  assert.ok(legs.every(l => !l.followId), 'no follow without a holder');
  const sounds = legs.filter(l => l.sound).map(l => l.sound.at);
  assert.ok(sounds.length > 0 && legs.filter(l => l.sound).every(l => l.sound.kind === 'meow'), 'it meows');
  for (let i = 1; i < sounds.length; i++) assert.ok(sounds[i] - sounds[i - 1] >= 20_000, 'meows at least 20 s apart');
}
{
  // The holder stands still near home: the cat sometimes follows them, then goes aloof for 60-180 s.
  const p = { id: 'milk', x: 24, z: 22 };
  const { legs } = run(catBrain, open, openNav, cat, initialFaunaState(), T0, 30 * 60_000, () => [p], () => 'milk');
  const firstFollow = legs.findIndex(l => l.followId === 'milk');
  assert.ok(firstFollow >= 0, 'the cat follows the milk holder at some point');
  const drop = legs.findIndex((l, i) => i > firstFollow && !l.followId);
  assert.ok(drop > firstFollow, 'and later stops');
  const followMs = legs[drop].startAt - legs[firstFollow].startAt;
  assert.ok(followMs >= 29_000 && followMs <= 92_000, `follow lasted ${followMs} ms (30-90 s)`);
  const back = legs.findIndex((l, i) => i > drop && l.followId === 'milk');
  if (back > 0) assert.ok(legs[back].startAt - legs[drop].startAt >= 60_000, 'aloof for at least 60 s before following again');
  const followLegs = legs.filter(l => l.followId);
  assert.ok(followLegs.every(l => dist(l.to, p) <= 2.5 || openNav.lineClear(l.from.x, l.from.z, l.to.x, l.to.z)), 'follow legs head to the holder');
}
{
  // Following, the holder drops the milk (holder becomes null): the follow ends on the next decision.
  const p = { id: 'milk', x: 26, z: 20 };
  let state = initialFaunaState();
  let t = T0;
  for (; t < T0 + 30 * 60_000 && !(state.leg && state.leg.followId); t += 500) state = catBrain(state, ctxOf(open, openNav, cat, state, t, [p], 'milk'));
  assert.ok(state.leg.followId === 'milk', 'got the cat following');
  const next = catBrain(state, ctxOf(open, openNav, cat, state, t, [p], null));
  assert.notEqual(next.leg, state.leg, 'a new leg right away');
  assert.equal(next.leg.followId, null, 'that drops the follow');
}
{
  const a = run(catBrain, open, openNav, cat, initialFaunaState(), T0, 300_000, () => [{ id: 'm', x: 22, z: 22 }], () => 'm').legs;
  const b = run(catBrain, open, openNav, cat, initialFaunaState(), T0, 300_000, () => [{ id: 'm', x: 22, z: 22 }], () => 'm').legs;
  assert.deepEqual(a, b, 'the cat is deterministic');
}

// --- S12: macaws ---------------------------------------------------------------
const perches = [{ x: -3, z: 10, y: 9 }, { x: 43, z: 12, y: 8 }, { x: 20, z: 44, y: 10 }, { x: 10, z: -4, y: 9 }];
const macaws = { id: 'arara', species: 'macaw', pair: true, home: { x: 20, z: 20, radius: 15 }, perches };
const onPerch = (pt) => perches.some(p => Math.abs(p.x - pt.x) < 1e-9 && Math.abs(p.z - pt.z) < 1e-9 && Math.abs(p.y - (pt.y ?? 0)) < 1e-9);
{
  const { legs } = run(macawBrain, open, openNav, macaws, initialFaunaState(), T0, 10 * 60_000);
  const flights = legs.filter(l => l.gait === 'fly');
  assert.ok(flights.length >= 5, `the pair flies between perches (${flights.length} flights)`);
  for (const l of legs.filter(l => l.gait !== 'hidden')) {
    assert.ok(onPerch(l.to) || l.gait === 'fly', `legs end on a perch (${JSON.stringify(l.to)})`);
  }
  for (const l of flights.filter(l => onPerch(l.from))) assert.ok(!(l.from.x === l.to.x && l.from.z === l.to.z), 'a flight goes to a different perch');
  for (const l of legs.filter(l => l.gait === 'idle')) {
    const ms = l.endAt - l.startAt;
    assert.ok(ms >= 8000 && ms <= 25_000, `perched for ${ms} ms (8-25 s)`);
  }
  assert.ok(flights.some(l => l.sound && l.sound.kind === 'macaw_scream'), 'they scream on take-off');
  assert.ok(legs.filter(l => l.sound).every(l => l.gait === 'fly'), 'screams only on take-off');
}
{
  // Over a few hours the 2% hide happens: a hidden leg 1-4 h long, kept until `until`, then a flight in from the outskirts.
  let state = initialFaunaState();
  let t = T0;
  for (; t < T0 + 6 * 3600_000 && !(state.leg && state.leg.gait === 'hidden'); t += 500) state = macawBrain(state, ctxOf(open, openNav, macaws, state, t));
  assert.equal(state.leg.gait, 'hidden', 'the pair hides at some point');
  const hideMs = state.until - t;
  assert.ok(hideMs >= 3600_000 && hideMs <= 4 * 3600_000, `hidden for ${hideMs} ms (1-4 h)`);
  assert.ok(state.leg.endAt >= state.until, 'the hidden leg covers the whole time');
  // The loop paused (nobody online) and comes back before `until`: still hidden, nothing changes.
  const mid = macawBrain(state, ctxOf(open, openNav, macaws, state, state.until - 1000));
  assert.equal(mid, state, 'still hidden before until');
  // ...and long after: they fly in from 20 m beyond the square to a perch.
  const late = state.until + 5 * 3600_000;
  const back = macawBrain(state, ctxOf(open, openNav, macaws, state, late));
  assert.equal(back.leg.gait, 'fly');
  assert.equal(back.leg.startAt, late);
  assert.ok(onPerch(back.leg.to), 'lands on a perch');
  const f = back.leg.from;
  const outside = Math.max(-f.x, -f.z, f.x - open.size.w, f.z - open.size.h);
  assert.ok(Math.abs(outside - MACAW_OUTSKIRTS_M) < 1e-6, `comes from ${MACAW_OUTSKIRTS_M} m beyond the edge (got ${outside})`);
}
{
  const a = run(macawBrain, open, openNav, macaws, initialFaunaState(), T0, 300_000).legs;
  const b = run(macawBrain, open, openNav, macaws, initialFaunaState(), T0, 300_000).legs;
  assert.deepEqual(a, b, 'the macaws are deterministic');
}

// --- S12: monkey ---------------------------------------------------------------
const pillars = [{ x: 10, z: 10 }, { x: 30, z: 10 }, { x: 10, z: 30 }].map(p => ({ kind: 'pillar', ...p, r: 0.8, height: 7 }));
const temple = makeDef(pillars);
const templeNav = new TownNav(temple);
const monkey = { id: 'mico', species: 'monkey', home: { x: 20, z: 20, radius: 12 }, perches: pillars.map(p => ({ x: p.x, z: p.z, y: p.height })) };
const mctx = (state, now, players = [], clickedBy = null) => ({ ...ctxOf(temple, templeNav, monkey, state, now, players), clickedBy });
const onGround = (state) => {
  const r = monkeyBrain(state, mctx(state, T0));
  return r;
};
void onGround;
/** Runs the monkey; stops early when `until(state, t)` is true. */
function runMonkey(state, t0, ms, playersAt = () => [], stop = () => false) {
  const legs = [];
  let t = t0;
  for (; t <= t0 + ms; t += 500) {
    const next = monkeyBrain(state, mctx(state, t, playersAt(t, posOf(state, monkey, t))));
    if (next.leg && next.leg !== state.leg) legs.push(next.leg);
    state = next;
    if (stop(state, t)) break;
  }
  return { state, legs, t };
}
{
  // On its own, in 20 minutes it climbs, hides on a column top, rides the unicycle and roams.
  const { legs } = runMonkey(initialFaunaState(), T0, 20 * 60_000);
  const gaits = new Set(legs.map(l => l.gait));
  for (const g of ['walk', 'climb', 'hidden', 'unicycle']) assert.ok(gaits.has(g), `the monkey ${g}s (${[...gaits]})`);
  // Columns taper from r and carry a wider cap (half-width 1.1·r): it climbs OUTSIDE both (r..r+0.2 from the axis),
  // then steps onto the cap (a walk at the perch height, within r of the axis), and back to the edge before climbing down.
  const axis = (l) => monkey.perches.find(p => Math.hypot(p.x - l.to.x, p.z - l.to.z) < 1.2);
  const ups = legs.filter(l => l.gait === 'climb' && (l.to.y ?? 0) > 0);
  assert.ok(ups.length > 0);
  for (const l of ups) {
    const p = axis(l);
    const d = Math.hypot(p.x - l.to.x, p.z - l.to.z);
    assert.ok(d > 0.8 * 1.1 && d < 0.8 + 0.2, `climbs outside the column and its cap (${d.toFixed(2)} m from the axis)`);
    assert.equal(l.to.y, p.y, 'up to the perch height');
    const df = Math.hypot(p.x - l.from.x, p.z - l.from.z);
    assert.ok(df > 0.8, `starts outside the column base (${df.toFixed(2)} m)`);
  }
  const onCap = legs.filter(l => l.gait === 'walk' && (l.to.y ?? 0) > 0 && (l.from.y ?? 0) > 0);
  assert.ok(onCap.some(l => Math.hypot(axis(l).x - l.to.x, axis(l).z - l.to.z) < 0.8), 'steps onto the cap');
  for (const l of legs.filter(l => l.gait === 'climb' && (l.to.y ?? 0) === 0)) {
    const p = monkey.perches.find(q => Math.hypot(q.x - l.from.x, q.z - l.from.z) < 1.2);
    assert.ok(Math.hypot(p.x - l.from.x, p.z - l.from.z) > 0.88, 'climbs down from the edge, outside the cap');
  }
  for (const l of legs.filter(l => l.gait === 'unicycle')) {
    const ms = l.endAt - l.startAt;
    if (ms <= 300) continue;
    const v = dist(l.from, l.to) / (ms / 1000);
    assert.ok(Math.abs(v - MONKEY_UNICYCLE_SPEED) < 0.05, `unicycle at ${v} m/s`);
  }
  assert.equal(MONKEY_UNICYCLE_SPEED, 4);
  const hidden = legs.filter(l => l.gait === 'hidden');
  for (const l of hidden) {
    const ms = l.endAt - l.startAt;
    assert.ok(ms >= 3000 && ms <= 8000, `hidden ${ms} ms (3-8 s)`);
    assert.ok((l.to.y ?? 0) > 0, 'hides up on a column');
  }
  for (const l of legs.filter(l => l.sound)) assert.ok(['monkey_chatter', 'monkey_hoot'].includes(l.sound.kind), `idle sound ${l.sound.kind}`);
}
{
  // A click on the ground: it screams and runs to a column, then climbs it.
  let state = initialFaunaState();
  state = monkeyBrain(state, mctx(state, T0));
  const t = T0 + 500;
  const fled = monkeyBrain(state, mctx(state, t, [{ id: 'p1', x: 21, z: 21 }], 'p1'));
  assert.equal(fled.leg.gait, 'run', 'flees running');
  assert.equal(fled.leg.sound && fled.leg.sound.kind, 'monkey_scream', 'always screams');
  assert.equal(fled.mode, 'flee');
  // A second click within 5 s changes nothing.
  const quiet = monkeyBrain(fled, mctx(fled, t + 1000, [], null));
  const again = monkeyBrain(fled, mctx(fled, t + 1000, [], 'p2'));
  assert.deepEqual(again, quiet, 'a click within 5 s of a flee is ignored');
  assert.equal(MONKEY_FLEE_COOLDOWN_MS, 5000);
  // It keeps going and climbs.
  const rest = runMonkey(fled, t + 500, 60_000, () => [], (s) => s.leg && s.leg.gait === 'climb');
  assert.equal(rest.state.leg.gait, 'climb', 'then climbs');
  assert.ok(rest.state.leg.to.y > 0);
  // A click while climbing (or up on the column) changes nothing at all.
  const clicked = monkeyBrain(rest.state, mctx(rest.state, rest.t + 500, [], 'p1'));
  const plain = monkeyBrain(rest.state, mctx(rest.state, rest.t + 500, [], null));
  assert.deepEqual(clicked, plain, 'a click on a climbing monkey is ignored');
  const top = runMonkey(rest.state, rest.t + 500, 30_000, () => [], (s, tt) => s.leg && s.leg.gait === 'climb' && tt >= s.leg.endAt).state;
  void top;
}
{
  // Follow: it chases one online player (chosen by the rng), re-aiming at their CURRENT pose, and pokes them.
  // The player is mid click-to-move: walking east at 1.2 m/s from (12, 20).
  const walker = (t) => ({ id: 'w', x: Math.min(32, 12 + 1.2 * ((t - T0) / 1000) % 20), z: 20 });
  // (A follow may start right beside the player and poke at once: run until a poke ends a real chase.)
  let chased = false;
  const { legs } = runMonkey(initialFaunaState(), T0, 60 * 60_000, (t) => [walker(t)], (s) => {
    if (s.leg && s.leg.followId === 'w' && s.leg.gait !== 'poke') chased = true;
    return chased && s.leg && s.leg.gait === 'poke';
  });
  const follows = legs.filter(l => l.followId === 'w' && l.gait !== 'poke');
  assert.ok(follows.length > 0, 'the monkey follows the player');
  for (const l of follows) {
    const p = walker(l.startAt);
    assert.ok(dist(l.to, p) <= 1.6 || !templeNav.lineClear(l.from.x, l.from.z, p.x, p.z), `follow leg aims at the current pose (${dist(l.to, p).toFixed(2)} m off)`);
  }
  const poke = legs[legs.length - 1];
  assert.equal(poke.gait, 'poke', 'and pokes them');
  assert.equal(poke.endAt - poke.startAt, 1200);
  assert.ok(dist(poke.from, walker(poke.startAt)) <= 1.2 + 1e-9, 'within 1.2 m');
}
{
  const ps = (t) => [{ id: 'a', x: 15, z: 18 }, { id: 'b', x: 25, z: 25 }];
  const a = runMonkey(initialFaunaState(), T0, 300_000, ps).legs;
  const b = runMonkey(initialFaunaState(), T0, 300_000, ps).legs;
  assert.deepEqual(a, b, 'the monkey is deterministic');
}

console.log('town-fauna-brains: OK');
