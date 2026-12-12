// Direct-execution Node test: `node apps/api/test/town-decor-validate.test.js`
// (after `pnpm --filter @nanommo/shared build`).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repo = path.join(__dirname, '../../..');
const {
  TownNav, validateTownScenes, townScreenToWorld, townWorldToScreen,
  TOWN_SCREEN_ALIGNED_ROT, TOWN_WANDERER_NPC_IDS, TOWN_DECOR_KINDS, obstacleRadius,
} = require(path.join(repo, 'packages/shared/dist'));

const read = rel => JSON.parse(fs.readFileSync(path.join(repo, rel), 'utf8'));
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const maps = read('maps.json');
const root = read('town_scenes.json');
const def = { size: { w: 72, h: 72 } };
const clone = () => JSON.parse(JSON.stringify(root));
const decorOf = (extra = {}) => ({
  skirt: { extent: 64, ground: { base: '#334433', accent: '#223322', pattern: 'grass' }, fadeTo: '#112211' },
  ...extra,
});
const withDecor = decor => {
  const copy = clone();
  copy.towns.find(t => t.mapId === 'map_town').decor = decor;
  return validateTownScenes(copy, maps);
};

test('wanderer ids and decor kinds are exported', () => {
  assert.deepStrictEqual([...TOWN_WANDERER_NPC_IDS], ['william']);
  assert.ok(TOWN_DECOR_KINDS.includes('trunk') && TOWN_DECOR_KINDS.includes('arch'));
  assert.equal(TOWN_SCREEN_ALIGNED_ROT, 45);
});

test('screen <-> world round-trips', () => {
  for (const [sx, sy] of [[0, 0], [10, -4], [-7.5, 22], [30, 30]]) {
    const w = townScreenToWorld(def, sx, sy);
    const s = townWorldToScreen(def, w.x, w.z);
    assert.ok(Math.abs(s.sx - sx) < 1e-9 && Math.abs(s.sy - sy) < 1e-9, `${sx},${sy}`);
  }
  const c = townScreenToWorld(def, 0, 0);
  assert.deepStrictEqual(c, { x: 36, z: 36 });
});

test('screen top goes toward world (0,0), right toward (72,0)', () => {
  const top = townScreenToWorld(def, 0, -20);
  assert.ok(top.x < 36 && top.z < 36);
  const right = townScreenToWorld(def, 20, 0);
  assert.ok(right.x > 36 && right.z < 36);
  const south = townScreenToWorld(def, 0, 20);
  assert.ok(south.x > 36 && south.z > 36);
  const west = townScreenToWorld(def, -20, 0);
  assert.ok(west.x < 36 && west.z > 36);
});

test('a rect with TOWN_SCREEN_ALIGNED_ROT blocks along the screen horizontal', () => {
  const nav = new TownNav({
    size: { w: 72, h: 72 },
    obstacles: [{ kind: 'fence', x: 36, z: 36, w: 10, d: 2, rot: TOWN_SCREEN_ALIGNED_ROT }],
  });
  const blockedAt = (sx, sy) => {
    const p = townScreenToWorld(def, sx, sy);
    return nav.blocked(Math.floor(p.x), Math.floor(p.z));
  };
  for (const sx of [-4, -2, 0, 2, 4]) assert.equal(blockedAt(sx, 0), true, `sx=${sx} blocked`);
  for (const sy of [-3, 3]) assert.equal(blockedAt(0, sy), false, `sy=${sy} free`);
  assert.equal(blockedAt(7, 0), false);
});

test('validator accepts a wanderer in npcIds with no spot', () => {
  const copy = clone();
  const town = copy.towns.find(t => (maps.maps.find(m => m.id === t.mapId).npcIds || []).includes('william'));
  assert.ok(town, 'some town has william');
  delete town.npcSpots.william;
  assert.deepStrictEqual(validateTownScenes(copy, maps), []);
});

test('validator rejects a wanderer with an npcSpot (he walks; a spot would be a second William)', () => {
  const copy = clone();
  const town = copy.towns.find(t => t.mapId === 'map_town');
  town.npcSpots.william = { x: 36, z: 40, facing: 0 };
  const errors = validateTownScenes(copy, maps);
  assert.ok(errors.some(e => e.includes('william') && e.includes('wander')), errors.join('\n'));
});

test('validator accepts a valid decor', () => {
  const errors = withDecor(decorOf({
    zones: [{ id: 'z', shape: { poly: [[-30, -30], [-10, -30], [-10, -10]] }, seed: 's', scatter: [{ kind: 'tree', density: 0.05, scale: [0.8, 1.2], minGap: 1 }] }],
    props: [{ kind: 'trunk', x: -5, z: -5 }, { kind: 'tuft', x: 36, z: 36 }],
  }));
  assert.deepStrictEqual(errors, []);
});

test('validator rejects skirt extent 40', () => {
  const errors = withDecor(decorOf({ skirt: { ...decorOf().skirt, extent: 40 } }));
  assert.ok(errors.some(e => e.includes('extent')), errors.join('\n'));
});

test('validator rejects an unknown decor kind', () => {
  const errors = withDecor(decorOf({ props: [{ kind: 'dragon', x: -5, z: -5 }] }));
  assert.ok(errors.some(e => e.includes('dragon')), errors.join('\n'));
});

test('validator rejects a trunk prop inside the square', () => {
  const errors = withDecor(decorOf({ props: [{ kind: 'trunk', x: 36, z: 36 }] }));
  assert.ok(errors.some(e => e.includes('trunk') && e.includes('inside')), errors.join('\n'));
});

test('validator rejects bad zones and bad ground', () => {
  const scatter = (o = {}) => ({ kind: 'tree', density: 0.05, scale: [1, 1], minGap: 1, ...o });
  const zone = (o = {}) => ({ id: 'z', shape: { poly: [[-30, -30], [-10, -30], [-10, -10]] }, seed: 's', scatter: [scatter()], ...o });
  const msg = (z, extra) => withDecor(decorOf({ zones: [z], ...extra })).join('\n');
  assert.match(msg(zone({ shape: { poly: [[-30, -30], [-10, -30]] } })), /3 points/);
  assert.match(msg(zone({ scatter: [scatter({ density: 0 })] })), /density/);
  assert.match(msg(zone({ scatter: [scatter({ density: 0.3 })] })), /density/);
  assert.match(msg(zone({ scatter: [scatter({ scale: [2, 1] })] })), /scale/);
  assert.match(msg(zone({ scatter: [scatter({ kind: 'dragon' })] })), /dragon/);
  assert.match(msg(zone({ shape: { poly: [[36, 36], [-10, -30], [-10, -10]] } })), /inside/);
  const badGround = withDecor(decorOf({ skirt: { ...decorOf().skirt, ground: { base: '#000', accent: '#000', pattern: 'lava' } } }));
  assert.ok(badGround.some(e => e.includes('ground')), badGround.join('\n'));
});

const withObstacles = (extra, patch) => {
  const copy = clone();
  const town = copy.towns.find(t => t.mapId === 'map_town');
  town.obstacles.push(...extra);
  if (patch) patch(town);
  return validateTownScenes(copy, maps);
};

test('Sierra obstacle kinds are accepted', () => {
  const errors = withObstacles([
    { kind: 'table_set', x: 3, z: 3, variant: 'tavern' },
    { kind: 'table_set', x: 6, z: 3, r: 1.5, variant: 'bistro' },
    { kind: 'bench', x: 9, z: 3, w: 2, d: 0.7 },
    { kind: 'garden_bed', x: 12, z: 3, w: 3, d: 1.5 },
    { kind: 'shed', x: 15, z: 3, w: 4, d: 3 },
    { kind: 'water', x: 18, z: 3, w: 3, d: 6 },
  ]);
  assert.deepStrictEqual(errors, []);
});

test('house accepts roofColor, front and flowerBoxes', () => {
  const errors = withObstacles([{ kind: 'house', x: 3, z: 3, w: 4, d: 4, roofColor: '#e8cf7a', front: 'n', flowerBoxes: true }]);
  assert.deepStrictEqual(errors, []);
});

test('validator rejects bad variant, roofColor and front', () => {
  assert.match(withObstacles([{ kind: 'table_set', x: 3, z: 3, variant: 'lava' }]).join('\n'), /invalid obstacle/);
  assert.match(withObstacles([{ kind: 'table_set', x: 3, z: 3, variant: 1 }]).join('\n'), /invalid obstacle/);
  assert.match(withObstacles([{ kind: 'giant_tree', x: 3, z: 3, variant: 'tavern' }]).join('\n'), /invalid obstacle/);
  assert.match(withObstacles([{ kind: 'house', x: 3, z: 3, w: 4, d: 4, roofColor: 'pink' }]).join('\n'), /invalid obstacle/);
  assert.match(withObstacles([{ kind: 'house', x: 3, z: 3, w: 4, d: 4, front: 'x' }]).join('\n'), /invalid obstacle/);
  assert.match(withObstacles([{ kind: 'house', x: 3, z: 3, w: 4, d: 4, flowerBoxes: 'yes' }]).join('\n'), /invalid obstacle/);
});

test('ground.square and ground.paths are validated; meadow pattern allowed', () => {
  const square = (o = {}) => ({ cx: 36, cz: 36, side: 26, rot: 45, pattern: 'herringbone', tones: ['#efe3c8', '#e6d6b4', '#d9c7a1'], ...o });
  const withGround = g => withObstacles([], town => { Object.assign(town.ground, g); });
  assert.deepStrictEqual(withGround({ square: square(), paths: [{ points: [[36, 36], [36, 0]], width: 2, color: '#a88' }] }), []);
  assert.deepStrictEqual(withGround({ pattern: 'meadow' }), []);
  assert.match(withGround({ square: square({ side: 0 }) }).join('\n'), /square/);
  assert.match(withGround({ square: square({ cx: 200 }) }).join('\n'), /square/);
  assert.match(withGround({ square: square({ pattern: 'checker' }) }).join('\n'), /square/);
  assert.match(withGround({ square: square({ tones: ['#fff'] }) }).join('\n'), /square/);
  assert.match(withGround({ paths: [{ points: [[1, 1]], width: 2, color: '#a88' }] }).join('\n'), /paths/);
  assert.match(withGround({ paths: [{ points: [[1, 1], [2, 2]], width: 0, color: '#a88' }] }).join('\n'), /paths/);
});

test('Sierra decor kinds exist and bunting/clothesline/bridge may sit inside the square', () => {
  for (const k of ['windmill', 'wheat', 'coop', 'bridge', 'bunting', 'clothesline']) assert.ok(TOWN_DECOR_KINDS.includes(k), k);
  const inside = withDecor(decorOf({ props: [{ kind: 'bunting', x: 36, z: 36 }, { kind: 'clothesline', x: 30, z: 30 }, { kind: 'bridge', x: 40, z: 40 }] }));
  assert.deepStrictEqual(inside, []);
  const wind = withDecor(decorOf({ props: [{ kind: 'windmill', x: 36, z: 36 }] }));
  assert.ok(wind.some(e => e.includes('windmill') && e.includes('inside')), wind.join('\n'));
});

test('table_set blocks its default circle and water blocks its rect in TownNav', () => {
  assert.equal(obstacleRadius({ kind: 'table_set', x: 10, z: 10 }), 1.3);
  const nav = new TownNav({
    size: { w: 72, h: 72 },
    obstacles: [{ kind: 'table_set', x: 10.5, z: 10.5 }, { kind: 'water', x: 40, z: 40, w: 6, d: 4 }],
  });
  assert.equal(nav.blocked(10, 10), true);
  assert.equal(nav.blocked(11, 10), true);
  assert.equal(nav.blocked(14, 10), false);
  assert.equal(nav.blocked(40, 40), true);
  assert.equal(nav.blocked(42, 41), true);
  assert.equal(nav.blocked(46, 40), false);
});

test('Caelum kinds: city_wall blocks its rect, parapet <= 1.5 m, banner accepted', () => {
  assert.deepStrictEqual(withObstacles([
    { kind: 'banner', x: 3, z: 3, height: 5, variant: '#2a4a8a' },
    { kind: 'parapet', x: 6, z: 3, w: 4, d: 1, height: 1.2 },
  ]), []);
  assert.match(withObstacles([{ kind: 'parapet', x: 6, z: 3, w: 4, d: 1, height: 2 }]).join('\n'), /parapet/);
  assert.match(withObstacles([{ kind: 'parapet', x: 6, z: 3, r: 1, height: 1 }]).join('\n'), /parapet/);
  assert.match(withObstacles([{ kind: 'city_wall', x: 6, z: 3, r: 1, height: 14 }]).join('\n'), /city_wall/);
  assert.match(withObstacles([{ kind: 'banner', x: 3, z: 3, variant: 'blue' }]).join('\n'), /invalid obstacle/);
  assert.match(withObstacles([{ kind: 'banner', x: 3, z: 3, w: 2, d: 2 }]).join('\n'), /invalid obstacle/);
  assert.deepStrictEqual(withObstacles([{ kind: 'city_wall', x: 6, z: 3, w: 4, d: 1, height: 14, variant: 'gate', towers: 'end' }]), []);
  assert.match(withObstacles([{ kind: 'city_wall', x: 6, z: 3, w: 4, d: 1, height: 14, towers: 'middle' }]).join('\n'), /invalid obstacle/);
  assert.match(withObstacles([{ kind: 'city_wall', x: 6, z: 3, w: 4, d: 1, height: 14, variant: 'door' }]).join('\n'), /invalid obstacle/);
  const nav = new TownNav({ size: { w: 72, h: 72 }, obstacles: [{ kind: 'city_wall', x: 3, z: 36, w: 6, d: 72, height: 14, towers: true }, { kind: 'banner', x: 40.5, z: 40.5, height: 5 }] });
  for (let z = 0; z < 72; z += 7) for (const x of [0, 2, 5]) assert.equal(nav.blocked(x, z), true, `wall ${x},${z}`);
  assert.equal(nav.blocked(7, 36), false);
  assert.equal(obstacleRadius({ kind: 'banner', x: 0, z: 0 }), 0.3);
  assert.equal(nav.blocked(40, 40), true);
  assert.equal(nav.blocked(41, 41), false);
});

test('house accepts the stone variants only', () => {
  assert.deepStrictEqual(withObstacles([{ kind: 'house', x: 3, z: 3, w: 4, d: 4, variant: 'stone' }, { kind: 'house', x: 9, z: 3, w: 4, d: 4, variant: 'stone_turret' }]), []);
  assert.match(withObstacles([{ kind: 'house', x: 3, z: 3, w: 4, d: 4, variant: 'glass' }]).join('\n'), /invalid obstacle/);
});

test('ground.paved polygons are validated (>= 3 points inside the town, cobble or herringbone, 3 tones)', () => {
  const paved = (o = {}) => ({ poly: [[30, 30], [42, 30], [42, 42], [30, 42]], pattern: 'cobble', tones: ['#e9e1cf', '#ddd3bd', '#cfc4ab'], ...o });
  const withGround = g => withObstacles([], town => { Object.assign(town.ground, g); });
  assert.deepStrictEqual(withGround({ paved: [paved(), paved({ pattern: 'herringbone' })] }), []);
  assert.match(withGround({ paved: [paved({ poly: [[30, 30], [42, 30]] })] }).join('\n'), /paved/);
  assert.match(withGround({ paved: [paved({ poly: [[30, 30], [42, 30], [80, 40]] })] }).join('\n'), /paved/);
  assert.match(withGround({ paved: [paved({ pattern: 'checker' })] }).join('\n'), /paved/);
  assert.match(withGround({ paved: [paved({ tones: ['#fff'] })] }).join('\n'), /paved/);
});

test('Caelum decor kinds exist; skirt regions are validated', () => {
  for (const k of ['pine', 'shack', 'mudpond']) assert.ok(TOWN_DECOR_KINDS.includes(k), k);
  const region = (o = {}) => ({ poly: [[0, 72], [72, 72], [72, 140], [0, 140]], color: '#eef2f6', ...o });
  assert.deepStrictEqual(withDecor(decorOf({ skirt: { ...decorOf().skirt, regions: [region()] } })), []);
  assert.match(withDecor(decorOf({ skirt: { ...decorOf().skirt, regions: [region({ color: 'snow' })] } })).join('\n'), /regions/);
  assert.match(withDecor(decorOf({ skirt: { ...decorOf().skirt, regions: [region({ poly: [[0, 0], [1, 1]] })] } })).join('\n'), /regions/);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log(`ok - ${name}`); } catch (e) { failed++; console.error(`FAIL - ${name}\n${e.stack}`); }
}
if (failed) process.exit(1);
console.log(`${tests.length} tests passed`);
