// Direct-execution Node test: `node apps/api/test/town-decks.test.js`
// (after `pnpm --filter @nanommo/shared build`).
// Navigation levels (decks): raised walkable strips joined to the ground by a stair door.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { TownNav, validateTownScenes } = require('../../../packages/shared/dist');

const root = path.join(__dirname, '../../..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

const DECK = {
  id: 'wall',
  y: 14,
  rects: [{ x: 0.8, z: 0.8, w: 4.4, d: 58.4 }],
  stair: { door: { x: 6.8, z: 40 }, landing: { x: 3, z: 40 }, ms: 4000 },
};
const base = {
  mapId: 'map_fixture',
  size: { w: 40, h: 60 },
  ground: { base: '#555555', accent: '#444444', pattern: 'stone' },
  lighting: { preset: 'day', ambient: '#ffffff', ambientIntensity: 0.5, sun: null, points: [], spot: null },
  fog: { color: '#000000', near: 20, far: 60 },
  // The wall blocks x in [0, 6] (plus clearance): ground cells 0..5.
  obstacles: [{ kind: 'city_wall', x: 3, z: 30, w: 6, d: 60, height: 14 }, { kind: 'fountain', x: 25, z: 20, r: 3 }],
  npcSpots: {},
  pointsOfInterest: [],
  spawn: { x: 30, z: 40 },
};
const withDeck = { ...base, decks: [DECK] };

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log(`ok - ${name}`); } catch (e) { failures.push(name); console.error(`FAIL - ${name}\n  ${e.stack}`); }
}

test('ground → deck: walk to the door, 4 s of stairs, walk from the landing', () => {
  const nav = new TownNav(withDeck);
  const steps = nav.route({ x: 30, z: 40 }, { x: 3, z: 10, level: 'wall' });
  assert.deepStrictEqual(steps.map((s) => s.kind), ['walk', 'stairs', 'walk']);
  const [a, b, c] = steps;
  assert.equal(a.level, null);
  assert.equal(a.y, 0);
  assert.deepStrictEqual(a.path[0], [30, 40]);
  assert.deepStrictEqual(a.path.at(-1), [6.8, 40]);
  assert.deepStrictEqual(a.path, nav.path(30, 40, 6.8, 40));
  assert.deepStrictEqual(b, { kind: 'stairs', from: null, to: 'wall', ms: 4000, door: { x: 6.8, z: 40 }, landing: { x: 3, z: 40 }, y0: 0, y1: 14 });
  assert.equal(c.level, 'wall');
  assert.equal(c.y, 14);
  assert.deepStrictEqual(c.path[0], [3, 40]);
  assert.deepStrictEqual(c.path.at(-1), [3, 10]);
});

test('deck → ground mirrors it', () => {
  const nav = new TownNav(withDeck);
  const steps = nav.route({ x: 3, z: 10, level: 'wall' }, { x: 30, z: 40 });
  assert.deepStrictEqual(steps.map((s) => s.kind), ['walk', 'stairs', 'walk']);
  const [a, b, c] = steps;
  assert.equal(a.level, 'wall');
  assert.deepStrictEqual(a.path[0], [3, 10]);
  assert.deepStrictEqual(a.path.at(-1), [3, 40]);
  assert.deepStrictEqual(b, { kind: 'stairs', from: 'wall', to: null, ms: 4000, door: { x: 6.8, z: 40 }, landing: { x: 3, z: 40 }, y0: 14, y1: 0 });
  assert.equal(c.level, null);
  assert.deepStrictEqual(c.path[0], [6.8, 40]);
  assert.deepStrictEqual(c.path.at(-1), [30, 40]);
});

test('same level: one walk step whose path is path()', () => {
  const nav = new TownNav(withDeck);
  const ground = nav.route({ x: 30, z: 40 }, { x: 30, z: 10, level: null });
  assert.deepStrictEqual(ground, [{ kind: 'walk', level: null, y: 0, path: nav.path(30, 40, 30, 10) }]);
  const deck = nav.route({ x: 3, z: 50, level: 'wall' }, { x: 3, z: 5, level: 'wall' });
  assert.equal(deck.length, 1);
  assert.equal(deck[0].level, 'wall');
  assert.equal(deck[0].y, 14);
  assert.deepStrictEqual(deck[0].path[0], [3, 50]);
  assert.deepStrictEqual(deck[0].path.at(-1), [3, 5]);
  // Without decks, a route is the plain path too.
  const plain = new TownNav(base);
  assert.deepStrictEqual(plain.route({ x: 30, z: 40 }, { x: 10, z: 10 }), [{ kind: 'walk', level: null, y: 0, path: plain.path(30, 40, 10, 10) }]);
  // An unknown level is the ground (old data, never a crash).
  assert.deepStrictEqual(plain.route({ x: 30, z: 40 }, { x: 10, z: 10, level: 'nope' }), plain.route({ x: 30, z: 40 }, { x: 10, z: 10 }));
});

test('ground APIs ignore decks: blocked, reachableFrom and freeCellCount are unchanged', () => {
  const a = new TownNav(base);
  const b = new TownNav(withDeck);
  assert.equal(b.freeCellCount(), a.freeCellCount());
  for (let cz = -1; cz <= base.size.h; cz++) for (let cx = -1; cx <= base.size.w; cx++) assert.equal(b.blocked(cx, cz), a.blocked(cx, cz), `cell ${cx},${cz}`);
  assert.deepStrictEqual([...b.reachableFrom(30, 40)].sort((x, y) => x - y), [...a.reachableFrom(30, 40)].sort((x, y) => x - y));
  assert.equal(b.blocked(3, 10), true, 'the wall is blocked on the ground even under the deck');
  assert.deepStrictEqual(b.nearestReachable(3, 10, 30, 40), a.nearestReachable(3, 10, 30, 40));
});

test('deckAt, levelY and nearestReachableOn', () => {
  const nav = new TownNav(withDeck);
  assert.equal(nav.deckAt(3, 10)?.id, 'wall');
  assert.equal(nav.deckAt(0.5, 10), null, 'outside the inset rect');
  assert.equal(nav.deckAt(20, 10), null);
  assert.equal(nav.levelY(null), 0);
  assert.equal(nav.levelY('wall'), 14);
  assert.equal(nav.levelY('nope'), 0);
  assert.deepStrictEqual(nav.nearestReachableOn('wall', 3.2, 12.7, 30, 40), [3.2, 12.7]);
  const snapped = nav.nearestReachableOn('wall', 9, 12.2, 30, 40);
  assert.deepStrictEqual(snapped, [4.5, 12.5], 'off the deck: the closest deck cell');
  assert.deepStrictEqual(nav.nearestReachableOn(null, 3, 10, 30, 40), nav.nearestReachable(3, 10, 30, 40));
  assert.equal(nav.nearestReachableOn('nope', 3, 10, 30, 40), null, 'unknown level');
});

// ---- validator ----------------------------------------------------------------

const scenes = read('town_scenes.json');
const maps = read('maps.json');
const quests = read('quests.json');
const questGiverIds = new Set(quests.quests.map((q) => q.giverNpcId).filter(Boolean));
const caelum = scenes.towns.find((t) => t.mapId === 'map_emperial_capital_caelum');
const REAL_DECK = {
  id: 'caelum_wall',
  y: 14,
  rects: [{ x: 0.8, z: 0.8, w: 4.4, d: 70.2 }, { x: 0.8, z: 0.8, w: 70.2, d: 4.4 }],
  stair: { door: { x: 6.8, z: 40 }, landing: { x: 3, z: 40 }, ms: 4000 },
};
const validate = (def) => validateTownScenes({ towns: [def] }, maps, { questGiverIds });
const caelumWith = (decks, extra = {}) => ({ ...caelum, decks: decks.map((d) => ({ ...d, rects: d.rects.map((r) => ({ ...r })) })), ...extra });

test('validator: accepts the real Caelum shape', () => {
  assert.deepStrictEqual(validate(caelumWith([REAL_DECK])), []);
});

test('validator: rejects a landing outside the deck', () => {
  const errors = validate(caelumWith([{ ...REAL_DECK, stair: { ...REAL_DECK.stair, landing: { x: 10, z: 40 } } }]));
  assert.ok(errors.some((e) => /landing/.test(e)), errors.join('\n'));
});

test('validator: rejects duplicate ids, y <= 0, rects outside the town, a blocked door', () => {
  assert.ok(validate(caelumWith([REAL_DECK, REAL_DECK])).some((e) => /duplicate/i.test(e)));
  assert.ok(validate(caelumWith([{ ...REAL_DECK, y: 0 }])).some((e) => /y > 0/.test(e)));
  assert.ok(validate(caelumWith([{ ...REAL_DECK, rects: [{ x: -1, z: 0.8, w: 4, d: 10 }] }])).some((e) => /inside the town/.test(e)));
  assert.ok(validate(caelumWith([{ ...REAL_DECK, stair: { ...REAL_DECK.stair, door: { x: 3, z: 40 } } }])).some((e) => /door/.test(e)));
});

test('validator: deck POIs name an existing deck and lie on it', () => {
  const poi = { id: 'archer_test', x: 3, z: 20, radius: 1, weight: 1, level: 'caelum_wall', lookAt: [-10, 20] };
  assert.deepStrictEqual(validate(caelumWith([REAL_DECK], { pointsOfInterest: [...caelum.pointsOfInterest, poi] })), []);
  assert.ok(validate(caelumWith([REAL_DECK], { pointsOfInterest: [...caelum.pointsOfInterest, { ...poi, level: 'nope' }] })).some((e) => /archer_test/.test(e)));
  assert.ok(validate(caelumWith([REAL_DECK], { pointsOfInterest: [...caelum.pointsOfInterest, { ...poi, x: 20 }] })).some((e) => /archer_test/.test(e)));
});

if (failures.length) { console.error(`${failures.length} failed: ${failures.join(', ')}`); process.exit(1); }
console.log(`${passed} passed`);
