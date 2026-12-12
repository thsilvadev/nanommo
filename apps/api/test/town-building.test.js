// Direct-execution Node test: `node apps/api/test/town-building.test.js`
// (after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`).
const assert = require('node:assert/strict');
const { TownNav, validateTownScenes, buildingContains, buildingDoorCenter, buildingDoorFacesCamera, buildingOf } = require('../../../packages/shared/dist');
const { placeVases } = require('../dist/apps/api/src/modules/town-event/smashing-spree.logic');

const CFG = { vasesPerTown: 40, minVaseSpacing: 2 };
const questGiverIds = new Set(['cecilia', 'paje_piata']);

function makeDef({ door = { angleDeg: 45, width: 2.4 }, spots = {}, extra = [] } = {}) {
  const pois = [];
  for (let i = 0; i < 16; i++) pois.push({ id: `p${i}`, x: 6 + (i % 4) * 4, z: 6 + Math.floor(i / 4) * 4, radius: 1.5, weight: 1 });
  return {
    mapId: 'map_fix',
    size: { w: 60, h: 60 },
    ground: { base: '#555555', accent: '#444444', pattern: 'stone' },
    lighting: { preset: 'day', ambient: '#ffffff', ambientIntensity: 0.5, sun: null, points: [], spot: null },
    fog: { color: '#000000', near: 20, far: 60 },
    obstacles: [
      { kind: 'building', id: 'tower', shape: 'round', x: 36, z: 36, r: 6.5, wallHeight: 80, wallThickness: 0.5, door, style: 'tower' },
      ...extra,
    ],
    npcSpots: spots,
    pointsOfInterest: pois,
    spawn: { x: 10, z: 30 },
  };
}
const maps = npcIds => ({ maps: [{ id: 'map_fix', type: 'town', npcIds }] });
const spotInside = { x: 36, z: 36, facing: 0, interior: 'tower' };
const poiNear = def => { def.pointsOfInterest[0] = { id: 'p0', x: 36, z: 37, radius: 1, weight: 1 }; return def; };

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('interior is reachable through the door', () => {
  const def = makeDef();
  const nav = new TownNav(def);
  assert.equal(nav.blocked(36, 36), false, 'interior centre is free');
  assert.ok(nav.reachableFrom(def.spawn.x, def.spawn.z).has(36 * nav.w + 36), 'centre reachable from spawn');
  const door = buildingDoorCenter(def.obstacles[0]);
  const path = nav.path(def.spawn.x, def.spawn.z, 36.5, 36.5);
  let min = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, az] = path[i]; const [bx, bz] = path[i + 1];
    for (let t = 0; t <= 1; t += 0.02) min = Math.min(min, Math.hypot(ax + (bx - ax) * t - door.x, az + (bz - az) * t - door.z));
  }
  assert.ok(min <= 1.5, `path passes ${min.toFixed(2)} from the door`);
});

test('wall band away from the door is blocked', () => {
  const nav = new TownNav(makeDef());
  assert.equal(nav.blocked(Math.floor(36 - 6.2), 36), true, 'west wall');
  assert.equal(nav.blocked(36, Math.floor(36 - 6.2)), true, 'north wall');
  assert.equal(nav.blocked(41, 33), true);
});

test('click inside snaps inside, not outside', () => {
  const def = makeDef();
  const nav = new TownNav(def);
  const [x, z] = nav.nearestReachable(36, 36, def.spawn.x, def.spawn.z);
  assert.ok(buildingContains(def.obstacles[0], x, z), `(${x},${z}) is inside`);
  // A click on the wall also lands next to it, never far away.
  const w = nav.nearestReachable(36 - 6.2, 36, def.spawn.x, def.spawn.z);
  assert.ok(Math.hypot(w[0] - 29.8, w[1] - 36) < 2.5);
});

test('helpers', () => {
  const def = makeDef();
  const b = def.obstacles[0];
  assert.equal(buildingOf(def, 'tower'), b);
  assert.equal(buildingOf(def, 'nope'), undefined);
  assert.equal(buildingContains(b, 36, 36), true);
  assert.equal(buildingContains(b, 36 + 6.2, 36), false, 'wall band is not interior');
  const c = buildingDoorCenter(b);
  assert.ok(Math.abs(c.x - (36 + 6.5 * Math.SQRT1_2)) < 1e-9 && Math.abs(c.z - (36 + 6.5 * Math.SQRT1_2)) < 1e-9);
  assert.equal(buildingDoorFacesCamera(b), true);
  assert.equal(buildingDoorFacesCamera({ ...b, door: { angleDeg: 225, width: 2.4 } }), false);
  // Rect building: door on the +z wall.
  const rect = { kind: 'building', id: 'r', shape: 'rect', x: 20, z: 20, w: 10, d: 6, rot: 0, wallHeight: 4, door: { angleDeg: 0, width: 2 } };
  assert.deepEqual(buildingDoorCenter(rect), { x: 20, z: 23 });
  const nav = new TownNav({ ...makeDef(), obstacles: [rect] });
  assert.equal(nav.blocked(20, 20), false);
  assert.equal(nav.blocked(20, 22), false, 'door gap is open');
  assert.equal(nav.blocked(16, 22), true, 'wall beside the door');
});

test('validator: baseline passes', () => {
  assert.deepEqual(validateTownScenes({ towns: [makeDef()] }, maps([]), { questGiverIds }), []);
});

test('validator: door facing away', () => {
  const errs = validateTownScenes({ towns: [makeDef({ door: { angleDeg: 225, width: 2.4 } })] }, maps([]), { questGiverIds });
  assert.ok(errs.some(e => /door/.test(e)), errs.join('|'));
});

test('validator: interior NPC rules', () => {
  const run = (npc, opts) => validateTownScenes({ towns: [poiNear(makeDef({ spots: { [npc]: spotInside } }))] }, maps([npc]), opts);
  assert.ok(run('storage', { questGiverIds }).some(e => /storage/.test(e)));
  assert.ok(run('father_marcelus', { questGiverIds }).some(e => /quest/.test(e)));
  assert.deepEqual(run('cecilia', { questGiverIds }), []);
  assert.deepEqual(run('father_marcelus', undefined), [], 'no questGiverIds: quest rule skipped');
  const bad = poiNear(makeDef({ spots: { cecilia: { x: 10, z: 10, facing: 0, interior: 'tower' } } }));
  assert.ok(validateTownScenes({ towns: [bad] }, maps(['cecilia']), { questGiverIds }).some(e => /not inside/.test(e)));
  const ghost = poiNear(makeDef({ spots: { cecilia: { ...spotInside, interior: 'ghost' } } }));
  assert.ok(validateTownScenes({ towns: [ghost] }, maps(['cecilia']), { questGiverIds }).some(e => /not a building/.test(e)));
});

test('validator: NPC inside a building needs the interior tag', () => {
  const { interior, ...untagged } = spotInside;
  for (const npc of ['storage', 'cecilia']) {
    const def = poiNear(makeDef({ spots: { [npc]: untagged } }));
    assert.ok(validateTownScenes({ towns: [def] }, maps([npc]), { questGiverIds }).some(e => /no interior tag/.test(e)), npc);
  }
});

test('validator: missing fields and walled-in interior', () => {
  const d = makeDef();
  delete d.obstacles[0].wallHeight;
  assert.ok(validateTownScenes({ towns: [d] }, maps([])).some(e => /wallHeight/.test(e)));
  const dup = makeDef({ extra: [{ ...makeDef().obstacles[0], x: 15, z: 50 }] });
  assert.ok(validateTownScenes({ towns: [dup] }, maps([])).some(e => /duplicate id/.test(e)));
  const closed = makeDef({ door: { angleDeg: 45, width: 0.1 } });
  assert.ok(validateTownScenes({ towns: [closed] }, maps([])).some(e => /reachable/.test(e)));
});

test('smashing spree vases never land inside a building', () => {
  const def = makeDef();
  const nav = new TownNav(def);
  const b = def.obstacles[0];
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    for (const v of placeVases(def, nav, seed, CFG)) assert.equal(buildingContains(b, v.x, v.z), false, `seed ${seed} vase ${v.id}`);
  }
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log(`ok - ${name}`); } catch (e) { failed++; console.error(`FAIL - ${name}\n${e.stack}`); }
}
if (failed) process.exit(1);
console.log(`${tests.length} tests passed`);
