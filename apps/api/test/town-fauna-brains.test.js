// Direct-execution Node test: `node apps/api/test/town-fauna-brains.test.js`
// (after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`).
// Town fauna (S11): the pure chicken and dog brains, no I/O.
const assert = require('node:assert/strict');
const { TownNav, Mulberry32, faunaPoseAt, TOWN_FAUNA_SCALE } = require('../../../packages/shared/dist');
const { chickenBrain, CHICKEN_PEN_MS, CHICKEN_FLY_SPEED, CHICKEN_FLY_MIN_MS, CHICKEN_DODGE_MIN_M, CHICKEN_DODGE_MAX_M, CHICKEN_DODGES_TO_PEN, CHICKEN_DODGE_WINDOW_MS } = require('../dist/apps/api/src/modules/town-fauna/brains/chicken.brain');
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
// Chicken click helpers: a click from `p` lands on the next decision (as the service hands it over).
const clickCtx = (def, nav, animal, state, now, p) => ({ ...ctxOf(def, nav, animal, state, now, [p]), clickedBy: p.id });
{
  // A player 2 m away (no click): the next leg is a run that ends farther from the player (it is pushed away).
  const state = initialFaunaState();
  const player = { id: 'p1', x: 22, z: 20 };
  const next = chickenBrain(state, ctxOf(open, openNav, chicken, state, T0, [player]));
  assert.notEqual(next, state);
  assert.equal(next.leg.gait, 'run');
  assert.equal(next.mode, 'flee');
  assert.ok(dist(next.leg.to, player) > dist(chicken.home, player) + 3, `flees: ${dist(next.leg.to, player)}`);
  assert.ok(openNav.lineClear(next.leg.from.x, next.leg.from.z, next.leg.to.x, next.leg.to.z), 'runs a clear line');
  const away = (next.leg.to.x - next.leg.from.x) * (player.x - next.leg.from.x) + (next.leg.to.z - next.leg.from.z) * (player.z - next.leg.from.z);
  assert.ok(away < 0, 'never passes closer to the player');
  assert.equal(next.leg.followId ?? null, null);
  // A flee runs to its end: the player still close mid-run changes nothing.
  const mid = chickenBrain(next, ctxOf(open, openNav, chicken, next, T0 + 500, [{ id: 'p1', x: posOf(next, chicken, T0 + 500).x + 1, z: posOf(next, chicken, T0 + 500).z }]));
  assert.equal(mid, next);
}
{
  // Chasing it: every push counts toward the 10 within 30 s, like a click; then the coop.
  let state = initialFaunaState();
  let t = T0;
  const gaits = [];
  for (let i = 0; i < 10 && t - T0 < 30_000; i++) {
    const pos = posOf(state, chicken, t);
    state = chickenBrain(state, ctxOf(open, openNav, chicken, state, t, [{ id: 'p1', x: pos.x + 1.5, z: pos.z }]));
    gaits.push(state.leg.gait);
    t = state.leg.endAt + 100;
  }
  assert.ok(t - T0 < 30_000, `ten pushes fit in 30 s (${t - T0} ms)`);
  assert.deepEqual(gaits, [...Array(9).fill('run'), 'fly']);
  assert.equal(state.mode, 'penned');
}
{
  // Pushes and clicks share the count: 5 pushes then 5 clicks within 30 s → the coop.
  let state = initialFaunaState();
  let t = T0;
  for (let i = 0; i < 10; i++) {
    const pos = posOf(state, chicken, t);
    const p = { id: 'p1', x: pos.x + 1.5, z: pos.z };
    state = chickenBrain(state, i < 5 ? ctxOf(open, openNav, chicken, state, t, [p]) : clickCtx(open, openNav, chicken, state, t, p));
    t = Math.max(state.leg.endAt + 100, t + 2500);
  }
  assert.equal(state.mode, 'penned');
}
{
  // A click from a player 1.5 m away: a short dodge run away from them, with a squawk.
  const state = initialFaunaState();
  const p = { id: 'p1', x: 21.5, z: 20 };
  const next = chickenBrain(state, clickCtx(open, openNav, chicken, state, T0, p));
  assert.equal(next.leg.gait, 'run');
  assert.equal(next.mode, 'dodge');
  const step = dist(next.leg.from, next.leg.to);
  assert.ok(step >= CHICKEN_DODGE_MIN_M - 1e-9 && step <= CHICKEN_DODGE_MAX_M + 1e-9, `dodges ${step} m`);
  assert.ok(dist(next.leg.to, p) > dist(next.leg.from, p), 'away from the clicker');
  assert.ok(openNav.lineClear(next.leg.from.x, next.leg.from.z, next.leg.to.x, next.leg.to.z));
  assert.equal(next.leg.sound?.kind, 'squawk');
  // A second click right after (inside the sound gap): it dodges again, and squawks again.
  const t2 = T0 + 1000;
  const pos = posOf(next, chicken, t2);
  const again = chickenBrain(next, clickCtx(open, openNav, chicken, next, t2, { id: 'p1', x: pos.x + 1.5, z: pos.z }));
  assert.equal(again.leg.gait, 'run', 'a click mid-dodge dodges again');
  assert.equal(again.leg.sound?.kind, 'squawk', 'every dodge squawks');
  assert.ok(again.leg.rev > next.leg.rev);
}
/** Clicks every `gapMs` from a player 1.5 m east; returns the gaits and the final state. */
function dodgeRun(animal, count, gapMs) {
  let state = initialFaunaState();
  const gaits = [];
  for (let i = 0; i < count; i++) {
    const t = T0 + i * gapMs;
    const pos = posOf(state, animal, t);
    state = chickenBrain(state, clickCtx(open, openNav, animal, state, t, { id: 'p1', x: pos.x + 1.5, z: pos.z }));
    gaits.push(state.leg.gait);
  }
  return { state, gaits };
}
{
  // 10 dodges within 30 s (one every 3 s): the 10th sends it flying into the coop.
  const { state, gaits } = dodgeRun(chicken, 10, 3000);
  assert.deepEqual(gaits, [...Array(9).fill('run'), 'fly']);
  assert.equal(CHICKEN_DODGES_TO_PEN, 10);
  assert.equal(CHICKEN_DODGE_WINDOW_MS, 30_000);
  assert.equal(state.mode, 'penned');
  assert.deepEqual({ x: state.leg.to.x, z: state.leg.to.z }, chicken.pen);
  assert.equal(state.until, state.leg.endAt + CHICKEN_PEN_MS, 'pen time is counted from landing in the coop');
  assert.equal(CHICKEN_PEN_MS, 120_000);
  // Penned: clicks and players are ignored.
  const inPen = chickenBrain(state, clickCtx(open, openNav, chicken, state, state.until - 1, { id: 'p1', x: 0.5, z: 20 }));
  assert.equal(inPen, state, 'nothing changes while penned');
  // At `until`: a (slow) flight back to a reachable cell near the square edge closest to the pen.
  const out = chickenBrain(state, ctxOf(open, openNav, chicken, state, state.until, []));
  assert.equal(out.leg.gait, 'fly');
  assert.notEqual(out.mode, 'penned');
  assert.ok(out.leg.to.x <= 3 + 1e-9, `lands within 3 m of the west edge, got x=${out.leg.to.x}`);
  assert.ok(out.leg.endAt - out.leg.startAt >= CHICKEN_FLY_MIN_MS, 'the flight out is unhurried too');
}
{
  // One click every 3.5 s never gets 10 within 30 s: it keeps dodging, never penned.
  const { state, gaits } = dodgeRun(chicken, 20, 3500);
  assert.ok(gaits.every(g => g === 'run'), `only dodges (${gaits})`);
  assert.notEqual(state.mode, 'penned');
}
{
  // The flight into the coop is unhurried: distance / CHICKEN_FLY_SPEED (≤ 3 m/s), between 4 and 10 s.
  assert.ok(CHICKEN_FLY_SPEED <= 3, `fly speed ${CHICKEN_FLY_SPEED}`);
  assert.equal(CHICKEN_FLY_MIN_MS, 4000);
  for (const pen of [{ x: -4, z: 20 }, { x: -30, z: 20 }]) {
    const hen = { ...chicken, pen };
    const { state } = dodgeRun(hen, 10, 3000);
    assert.equal(state.mode, 'penned');
    const ms = state.leg.endAt - state.leg.startAt;
    const d = dist(state.leg.from, state.leg.to);
    assert.equal(ms, Math.round(Math.min(10_000, Math.max(4000, (d / CHICKEN_FLY_SPEED) * 1000))), `flight of ${d} m`);
  }
}
{
  // Cornered in a pocket (walls on three sides, the clicker in the opening): it still dodges, in place.
  const pocket = makeDef([
    { kind: 'house', x: 20, z: 15.5, w: 8, d: 1 },
    { kind: 'house', x: 16.5, z: 19.5, w: 1, d: 7 },
    { kind: 'house', x: 23.5, z: 19.5, w: 1, d: 7 },
  ]);
  const nav = new TownNav(pocket);
  const hen = { ...chicken, home: { x: 20, z: 17, radius: 0.5 } };
  const state = initialFaunaState();
  const next = chickenBrain(state, clickCtx(pocket, nav, hen, state, T0, { id: 'p1', x: 20, z: 17.4 }));
  assert.notEqual(next, state, 'the click is never lost');
  assert.equal(next.mode, 'dodge');
  assert.equal(next.leg.sound?.kind, 'squawk');
  assert.ok(nav.lineClear(next.leg.from.x, next.leg.from.z, next.leg.to.x, next.leg.to.z));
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
  // The holder stands still near home: the cat follows them most of the time; after a 30-90 s follow
  // it goes aloof only briefly (15-30 s) before it can follow again.
  const p = { id: 'milk', x: 24, z: 22 };
  const { legs } = run(catBrain, open, openNav, cat, initialFaunaState(), T0, 30 * 60_000, () => [p], () => 'milk');
  const firstFollow = legs.findIndex(l => l.followId === 'milk');
  assert.ok(firstFollow >= 0, 'the cat follows the milk holder at some point');
  assert.ok(legs[firstFollow].startAt - T0 <= 30_000, `it starts following soon (${legs[firstFollow].startAt - T0} ms)`);
  const drop = legs.findIndex((l, i) => i > firstFollow && !l.followId);
  assert.ok(drop > firstFollow, 'and later stops');
  const followMs = legs[drop].startAt - legs[firstFollow].startAt;
  assert.ok(followMs >= 29_000 && followMs <= 92_000, `follow lasted ${followMs} ms (30-90 s)`);
  // Every stretch without following, between two follows: at least the aloof 15 s, at most ~1 min.
  const end = T0 + 30 * 60_000;
  let gaps = 0;
  let followingMs = 0;
  for (let i = 0; i < legs.length; i++) {
    const next = legs[i + 1]?.startAt ?? end;
    if (legs[i].followId) { followingMs += next - legs[i].startAt; continue; }
    if (i === 0 || !legs[i - 1].followId) continue;
    const back = legs.findIndex((l, j) => j > i && l.followId === 'milk');
    if (back < 0) continue;
    const gap = legs[back].startAt - legs[i].startAt;
    gaps++;
    assert.ok(gap >= 15_000, `aloof at least 15 s (got ${gap})`);
    assert.ok(gap <= 70_000, `uninterested for at most ~1 min (got ${gap})`);
  }
  assert.ok(gaps >= 5, `it comes back to the holder again and again (${gaps})`);
  assert.ok(followingMs / (end - T0) >= 0.6, `follows ${Math.round((followingMs / (end - T0)) * 100)}% of the time`);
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
  // The pair never goes away: over six hours, every leg is a perch or a flight between perches.
  const { legs } = run(macawBrain, open, openNav, macaws, initialFaunaState(), T0, 6 * 3600_000);
  assert.ok(legs.every(l => l.gait === 'idle' || l.gait === 'fly'), `gaits ${[...new Set(legs.map(l => l.gait))]}`);
  assert.ok(legs.every(l => onPerch(l.to)), 'always back on a perch');
  // A pair stored hidden (an older server) comes back on the next decision, flying in from the outskirts.
  const hidden = { leg: { animalId: 'arara', species: 'macaw', rev: T0, from: { x: -20, z: 10, y: 13 }, to: { x: -20, z: 10, y: 13 }, startAt: T0, endAt: T0 + 3600_000, gait: 'hidden' }, decision: 5, mode: 'hidden', until: T0 + 3600_000, data: { perch: 0 } };
  const back = macawBrain(hidden, ctxOf(open, openNav, macaws, hidden, T0 + 1000));
  assert.equal(back.leg.gait, 'fly');
  assert.ok(onPerch(back.leg.to), 'lands on a perch');
  const f = back.leg.from;
  const outside = Math.max(-f.x, -f.z, f.x - open.size.w, f.z - open.size.h);
  assert.ok(Math.abs(outside - MACAW_OUTSKIRTS_M) < 1e-6, `comes from ${MACAW_OUTSKIRTS_M} m beyond the edge (got ${outside})`);
  // One stored mid-departure ('leaving') turns back to a perch at the end of that flight instead of hiding.
  const leaving = { ...hidden, leg: { ...hidden.leg, gait: 'fly', from: perches[0], endAt: T0 + 4000 }, mode: 'leaving', until: T0 + 4000 };
  const turned = macawBrain(leaving, ctxOf(open, openNav, macaws, leaving, T0 + 4000));
  assert.equal(turned.leg.gait, 'fly');
  assert.ok(onPerch(turned.leg.to), 'flies back to a perch');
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
    // The animals are drawn at TOWN_FAUNA_SCALE: the bigger body keeps a scaled gap off the column.
    assert.ok(d >= 0.8 + 0.15 * TOWN_FAUNA_SCALE - 1e-9 && d < 0.8 + 0.2 * TOWN_FAUNA_SCALE, `climbs outside the column and its cap (${d.toFixed(2)} m from the axis)`);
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
