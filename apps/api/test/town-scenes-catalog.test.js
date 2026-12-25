// Direct-execution Node test: `node apps/api/test/town-scenes-catalog.test.js`
// (after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repo = path.join(__dirname, '../../..');
const { TownNav, validateTownScenes, TOWN_WANDERER_NPC_IDS, balconyContains, balconyStairsFoot, obstacleRadius, buildingDoorCenter } = require(path.join(repo, 'packages/shared/dist'));

const read = rel => JSON.parse(fs.readFileSync(path.join(repo, rel), 'utf8'));
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const TOWNS = ['map_aramaia_city', 'map_emperial_capital_caelum', 'map_kwaioua_taba', 'map_outpost', 'map_town'];
const root = read('town_scenes.json');
const maps = read('maps.json');
const mapById = new Map(maps.maps.map(m => [m.id, m]));

test('mirror matches root', () => {
  assert.deepStrictEqual(read('apps/frontend/public/data/town_scenes.json'), root);
});

test('exactly the five towns', () => {
  assert.deepStrictEqual(root.towns.map(t => t.mapId).sort(), TOWNS);
});

for (const def of root.towns) {
  test(`${def.mapId}: size, free area and POI count`, () => {
    assert.deepStrictEqual(def.size, { w: 72, h: 72 });
    const nav = new TownNav(def);
    assert.ok(nav.freeCellCount() >= 2500, `free cells ${nav.freeCellCount()}`);
    assert.ok(def.pointsOfInterest.length >= 16, `POIs ${def.pointsOfInterest.length}`);
    assert.equal(new Set(def.pointsOfInterest.map(p => p.id)).size, def.pointsOfInterest.length, 'unique POI ids');
  });

  test(`${def.mapId}: every NPC has a free, reachable spot next to a POI`, () => {
    const nav = new TownNav(def);
    const reach = nav.reachableFrom(def.spawn.x, def.spawn.z);
    const cell = (x, z) => Math.floor(z) * def.size.w + Math.floor(x);
    for (const npcId of mapById.get(def.mapId).npcIds) {
      if (TOWN_WANDERER_NPC_IDS.includes(npcId)) continue; // wanderers walk; no spot required
      const spot = def.npcSpots[npcId];
      assert.ok(spot, `${npcId} has no npcSpot`);
      let ground = spot;
      if (spot.y > 0) {
        // Up on a balcony: players walk to the foot of its stairs.
        const balcony = def.obstacles.find(o => balconyContains(o, spot.x, spot.z));
        assert.ok(balcony, `${npcId} is elevated but not on a balcony`);
        ground = balconyStairsFoot(balcony);
      }
      assert.equal(nav.blocked(Math.floor(ground.x), Math.floor(ground.z)), false, `${npcId} spot blocked`);
      assert.ok(reach.has(cell(ground.x, ground.z)), `${npcId} spot unreachable`);
      assert.ok(def.pointsOfInterest.some(p => Math.hypot(p.x - ground.x, p.z - ground.z) <= 3), `${npcId} has no POI within 3u`);
    }
    for (const poi of def.pointsOfInterest) {
      if (poi.level) { // up on a deck (Caelum's wall top)
        assert.ok(nav.deck(poi.level) && nav.walkableOn(poi.level, poi.x, poi.z, def.spawn.x, def.spawn.z), `${poi.id} not on its deck`);
        continue;
      }
      assert.equal(nav.blocked(Math.floor(poi.x), Math.floor(poi.z)), false, `${poi.id} blocked`);
      assert.ok(reach.has(cell(poi.x, poi.z)), `${poi.id} unreachable from spawn`);
    }
  });
}

test('art direction per town', () => {
  const by = Object.fromEntries(root.towns.map(t => [t.mapId, t]));
  const caelum = by.map_emperial_capital_caelum;
  // S9: the noble fountain in the avenue/street crossing (scripts/town-layouts/caelum.mjs; town-caelum-layout.test.js).
  assert.ok(caelum.obstacles.some(o => o.kind === 'fountain' && o.r === 4.5), 'Caelum fountain r=4.5');
  assert.ok(caelum.obstacles.filter(o => o.kind === 'lamp').length >= 8, 'Caelum >= 8 lamps (unlit by day)');
  const sierra = by.map_town;
  assert.equal(sierra.lighting.preset, 'day');
  // S8: the Green Grounds meadow round a paved square (scripts/town-layouts/sierra.mjs; town-sierra-layout.test.js).
  assert.equal(sierra.ground.pattern, 'meadow');
  assert.equal(sierra.ground.square?.pattern, 'herringbone', 'Sierra: a paved herringbone square');
  assert.ok(sierra.lighting.sun, 'Sierra has a sun');
  const taba = by.map_kwaioua_taba;
  assert.equal(taba.lighting.preset, 'night', 'Taba under the moon');
  assert.ok(taba.lighting.points.some(p => p.x === 36 && p.z === 36 && p.range >= 36), 'Taba campfire light reaches most of the town');
  assert.equal(taba.ground.pattern, 'grass');
  assert.ok(taba.obstacles.filter(o => o.kind === 'hut').length >= 6, 'Taba hut ring');
  const oca = taba.obstacles.find(o => o.id === 'oca_paje');
  assert.ok(oca && oca.kind === 'building' && oca.style === 'oca' && oca.door.angleDeg === 45, 'the Pajé oca');
  assert.ok(taba.obstacles.filter(o => o.kind === 'hut').every(h => h.r < oca.r), 'the oca is the biggest');
  assert.equal(taba.npcSpots.paje_piata.interior, 'oca_paje', 'Pajé inside his oca');
  for (const npc of ['storage', 'mailbox', 'father_marcelus', 'oracle', 'dona_zefa']) assert.equal(taba.npcSpots[npc].interior, undefined, `${npc} outside`);
  assert.equal(taba.obstacles.find(o => o.kind === 'campfire').r, 4.8, 'bonfire 4x');
  const forest = new Set(taba.decor.zones.flatMap(z => z.scatter.map(s => s.kind)));
  assert.ok(forest.size >= 6, `>= 6 vegetation kinds round Taba (got ${forest.size})`);
  assert.equal(taba.obstacles.filter(o => o.kind === 'tall_tree').length, 0, 'low-poly tall trees retired');
  const giants = taba.obstacles.filter(o => o.kind === 'giant_tree');
  assert.ok(giants.length >= 12 && giants.every(o => o.height >= 14 && o.height <= 22), '>= 12 giant trees, 14-22 m');
  const aramaia = by.map_aramaia_city;
  assert.equal(aramaia.lighting.preset, 'sunshaft');
  assert.equal(aramaia.ground.pattern, 'stone');
  assert.ok(aramaia.lighting.ambientIntensity <= 0.15);
  assert.equal(aramaia.lighting.spot.color, '#ffd36a');
  assert.ok(aramaia.obstacles.some(o => o.kind === 'pyramid_wall') && aramaia.obstacles.some(o => o.kind === 'pillar'));
});

test('Dona Zefa stands in Taba only, off the fire and facing it, with room for the players round her', () => {
  for (const def of root.towns) assert.equal(!!def.npcSpots.dona_zefa, def.mapId === 'map_kwaioua_taba', def.mapId);
  const taba = root.towns.find(t => t.mapId === 'map_kwaioua_taba'), spot = taba.npcSpots.dona_zefa;
  const toFire = Math.atan2(36 - spot.x, 36 - spot.z) * 180 / Math.PI;
  assert.ok(Math.abs(spot.facing - toFire) <= 5, `faces ${spot.facing}, the fire is at ${toFire}`);
  for (const [id, other] of Object.entries(taba.npcSpots)) if (id !== 'dona_zefa') assert.ok(Math.hypot(other.x - spot.x, other.z - spot.z) > 5, id);
  for (const o of taba.obstacles) assert.ok(Math.hypot(o.x - spot.x, o.z - spot.z) - obstacleRadius(o) > 1.5, `${o.kind}@${o.x},${o.z}`);
});

test('William walks in every town: no npcSpot and no npc_william POI anywhere', () => {
  for (const def of root.towns) {
    for (const npcId of TOWN_WANDERER_NPC_IDS) {
      assert.equal(def.npcSpots[npcId], undefined, `${def.mapId} still has a ${npcId} spot`);
      assert.ok(!def.pointsOfInterest.some(p => p.id === `npc_${npcId}`), `${def.mapId} still has npc_${npcId}`);
    }
  }
});

test('validateTownScenes accepts the catalogue and rejects broken entries', () => {
  assert.deepStrictEqual(validateTownScenes(root, maps), []);
  const bad = JSON.parse(JSON.stringify(root));
  bad.towns[0].mapId = 'map_nope';
  assert.ok(validateTownScenes(bad, maps).some(e => e.includes('map_nope')));
  const noSpot = JSON.parse(JSON.stringify(root));
  const npc = Object.keys(noSpot.towns[1].npcSpots)[0];
  delete noSpot.towns[1].npcSpots[npc];
  assert.ok(validateTownScenes(noSpot, maps).some(e => e.includes(npc)));
});

test('giant_tree is an obstacle kind with a 1.6 m default footprint and a 0..2 crown variant', () => {
  const ok = JSON.parse(JSON.stringify(root));
  ok.towns[0].obstacles.push({ kind: 'giant_tree', x: 2, z: 2, height: 18, variant: 2 });
  assert.deepStrictEqual(validateTownScenes(ok, maps), []);
  assert.equal(obstacleRadius({ kind: 'giant_tree', x: 0, z: 0 }), 1.6);
  const bad = JSON.parse(JSON.stringify(root));
  bad.towns[0].obstacles.push({ kind: 'giant_tree', x: 2, z: 2, height: 18, variant: 7 });
  assert.ok(validateTownScenes(bad, maps).length > 0, 'variant 7 rejected');
});

test('validator rejects a malformed ground mix', () => {
  const bad = JSON.parse(JSON.stringify(root));
  bad.towns.find(t => t.mapId === 'map_town').ground.mix = { color: '#5d8c36', coverage: 2 };
  assert.ok(validateTownScenes(bad, maps).some(e => e.includes('ground.mix')));
});

test('Caelum at noon, walled, with stone houses and no balcony (S9)', () => {
  const caelum = root.towns.find(t => t.mapId === 'map_emperial_capital_caelum');
  assert.equal(caelum.lighting.preset, 'day');
  assert.ok(caelum.lighting.sun && caelum.lighting.sun.intensity >= 1.4, 'strong noon sun');
  assert.ok(caelum.lighting.ambientIntensity >= 0.5, 'bright ambient');
  assert.equal(caelum.lighting.points.length, 0, 'no lamp lights by day');
  const houses = caelum.obstacles.filter(o => o.kind === 'house');
  assert.ok(houses.length >= 14 && houses.length <= 18, `about 16 houses (got ${houses.length})`);
  assert.equal(caelum.obstacles.filter(o => o.kind === 'balcony').length, 0, 'the balconies are retired');
  assert.ok(caelum.obstacles.filter(o => o.kind === 'city_wall').length >= 2, 'high walls');
  assert.ok(!(caelum.npcSpots.oracle.y > 0), 'Oracle on the ground, by her tent');
});

test('Father Marcelus stands in the middle of every town, on the ground, next to its landmark', () => {
  const landmarks = {
    map_kwaioua_taba: 'campfire', map_aramaia_city: 'altar', map_outpost: 'building',
  };
  // Sierra (S8): the well stays in the middle, Father Marcelus stands on the church steps instead.
  const sierra = root.towns.find(t => t.mapId === 'map_town');
  assert.ok(sierra.obstacles.find(o => o.kind === 'well' && o.x === 36 && o.z === 36), 'map_town: well in the middle');
  const church = sierra.obstacles.find(o => o.kind === 'building' && o.style === 'church');
  const marcelus = sierra.npcSpots.father_marcelus;
  assert.ok(church && !(marcelus.y > 0) && marcelus.interior === undefined, 'map_town: Father Marcelus outside the church, on the ground');
  assert.ok(Math.hypot(marcelus.x - buildingDoorCenter(church).x, marcelus.z - buildingDoorCenter(church).z) <= 3.5, 'map_town: Father Marcelus by the church door');
  // Caelum (S9): the fountain stays in the middle, Father Marcelus stands on the chapel's steps.
  const caelum = root.towns.find(t => t.mapId === 'map_emperial_capital_caelum');
  assert.ok(caelum.obstacles.find(o => o.kind === 'fountain' && o.x === 36 && o.z === 36), 'Caelum: fountain in the middle');
  const chapel = caelum.obstacles.find(o => o.kind === 'house' && o.variant === 'stone_turret' && Math.hypot(o.x - caelum.npcSpots.father_marcelus.x, o.z - caelum.npcSpots.father_marcelus.z) <= 6);
  assert.ok(chapel && !(caelum.npcSpots.father_marcelus.y > 0), 'Caelum: Father Marcelus on the ground before the chapel');
  for (const [mapId, kind] of Object.entries(landmarks)) {
    const def = root.towns.find(t => t.mapId === mapId);
    const landmark = def.obstacles.find(o => o.kind === kind && o.x === 36 && o.z === 36);
    assert.ok(landmark, `${mapId}: ${kind} in the middle`);
    const spot = def.npcSpots.father_marcelus;
    assert.ok(!(spot.y > 0), `${mapId}: Father Marcelus on the ground`);
    const gap = Math.hypot(spot.x - landmark.x, spot.z - landmark.z) - obstacleRadius(landmark);
    assert.ok(gap > 0 && gap <= 2.5, `${mapId}: Father Marcelus next to the ${kind} (gap ${gap.toFixed(2)})`);
  }
});

test('Kwaioua Taba has a campfire in the middle', () => {
  const taba = root.towns.find(t => t.mapId === 'map_kwaioua_taba');
  const fire = taba.obstacles.find(o => o.kind === 'campfire' && o.x === 36 && o.z === 36);
  assert.ok(fire, 'campfire at (36,36)');
  const r = obstacleRadius(fire);
  for (const poi of taba.pointsOfInterest) {
    assert.ok(Math.hypot(poi.x - 36, poi.z - 36) >= r + 0.4 + poi.radius, `${poi.id} too close to the fire`);
  }
  assert.ok(!taba.pointsOfInterest.some(p => p.id === 'patio'), 'patio POI replaced');
});

test('Outpost has a wide tower with an interior whose top the camera never sees, its NPCs outside by the door', () => {
  const outpost = root.towns.find(t => t.mapId === 'map_outpost');
  assert.ok(outpost, 'Outpost scene');
  const tower = outpost.obstacles.find(o => o.kind === 'building' && o.style === 'tower');
  assert.ok(tower, 'Outpost tower');
  assert.equal(tower.id, 'outpost_tower');
  assert.equal(tower.shape, 'round');
  assert.equal(tower.r, 6.5, 'diameter 13 (spec 7)');
  const maxCameraHeight = 70 * Math.sin((55 * Math.PI) / 180);
  assert.ok(tower.wallHeight >= 80 && 80 > maxCameraHeight, `tower height ${tower.wallHeight} vs camera ${maxCameraHeight}`);
  const door = { x: tower.x + Math.sin((tower.door.angleDeg * Math.PI) / 180) * tower.r, z: tower.z + Math.cos((tower.door.angleDeg * Math.PI) / 180) * tower.r };
  for (const npcId of ['storage', 'mailbox', 'father_marcelus']) { // William walks: no spot
    const spot = outpost.npcSpots[npcId];
    assert.ok(spot && spot.interior == null && Math.hypot(spot.x - tower.x, spot.z - tower.z) > tower.r, `${npcId} outside the tower`);
    assert.ok(Math.hypot(spot.x - door.x, spot.z - door.z) <= 5, `${npcId} near the door`);
  }
  assert.ok(!Object.values(outpost.npcSpots).some(s => s.interior), 'no NPC inside the tower (the Outpost has no quest giver)');
  const inside = outpost.pointsOfInterest.filter(p => Math.hypot(p.x - tower.x, p.z - tower.z) < tower.r - (tower.wallThickness ?? 0.5));
  assert.ok(inside.length >= 2 && inside.length <= 3, `2-3 wander POIs inside the tower, got ${inside.length}`);
  assert.ok(inside.every(p => p.weight < 1), 'interior POIs weigh less than any outdoor POI');
});

for (const [mapId, kind, replaced] of [['map_aramaia_city', 'altar', 'sunshaft'], ['map_town', 'well', 'square']]) {
  test(`${mapId}: ${kind} in the middle of the town`, () => {
    const def = root.towns.find(t => t.mapId === mapId);
    const centre = def.obstacles.find(o => o.kind === kind && o.x === 36 && o.z === 36);
    assert.ok(centre, `${kind} at (36,36)`);
    const r = obstacleRadius(centre);
    for (const poi of def.pointsOfInterest) {
      assert.ok(Math.hypot(poi.x - 36, poi.z - 36) >= r + 0.4 + poi.radius, `${poi.id} overlaps the ${kind}`);
    }
    assert.ok(!def.pointsOfInterest.some(p => p.id === replaced), `${replaced} POI replaced`);
  });
}

// Caelum copy with the house at (59,47) turned into a balcony whose stairs face west (foot at 52,47).
function caelumWithBalcony({ y = 3.2, poi = [52.5, 47.5], spot = [59, 47] } = {}) {
  const copy = JSON.parse(JSON.stringify(root));
  const caelum = copy.towns.find(t => t.mapId === 'map_emperial_capital_caelum');
  caelum.obstacles = caelum.obstacles.filter(o => !(['house', 'balcony'].includes(o.kind) && o.x === 59 && o.z === 47));
  caelum.obstacles.push({ kind: 'balcony', x: 59, z: 47, w: 7, d: 6, height: 3.2, stairs: 'w' });
  caelum.npcSpots.oracle = { x: spot[0], z: spot[1], facing: -90, y };
  const p = caelum.pointsOfInterest.find(q => q.id === 'npc_oracle');
  p.x = poi[0]; p.z = poi[1]; p.lookAt = [59, 47];
  return copy;
}

test('validator: an NPC up on a balcony is valid with a POI by the stairs foot', () => {
  assert.deepStrictEqual(validateTownScenes(caelumWithBalcony(), maps), []);
});

test('validator: an NPC up on a balcony needs a POI by the stairs foot', () => {
  const errors = validateTownScenes(caelumWithBalcony({ poi: [40.69, 59] }), maps);
  assert.ok(errors.some(e => e.includes('oracle') && e.includes('stairs')), errors.join('\n'));
});

test('validator: an elevated NPC must stand on a balcony', () => {
  const errors = validateTownScenes(caelumWithBalcony({ spot: [42.49, 59], poi: [40.69, 59] }), maps);
  assert.ok(errors.some(e => e.includes('oracle') && e.includes('balcony')), errors.join('\n'));
});

test('validator: a balcony needs w, d, height and stairs', () => {
  const copy = caelumWithBalcony();
  delete copy.towns.find(t => t.mapId === 'map_emperial_capital_caelum').obstacles.at(-1).stairs;
  assert.ok(validateTownScenes(copy, maps).some(e => e.includes('balcony')));
});

test('scripts/validate-town-scenes.js exits 0', () => {
  const run = spawnSync(process.execPath, [path.join(repo, 'scripts/validate-town-scenes.js')], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr || run.stdout);
});

test('DataService loads town scenes', () => {
  const { DataService } = require(path.join(repo, 'apps/api/dist/apps/api/src/modules/data/data.service'));
  const cwd = process.cwd();
  process.chdir(path.join(repo, 'apps/api'));
  try {
    const data = new DataService();
    data.onModuleInit();
    assert.deepStrictEqual(data.getTownSceneMapIds().sort(), TOWNS);
    assert.equal(data.getTownScene('map_town').mapId, 'map_town');
    assert.equal(data.getTownScene('map_outpost').mapId, 'map_outpost');
  } finally {
    process.chdir(cwd);
  }
});

let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log(`ok - ${name}`); } catch (e) { failed++; console.error(`FAIL - ${name}\n  ${e.message}`); }
}
if (failed) { console.error(`${failed}/${tests.length} failed`); process.exit(1); }
console.log(`${tests.length}/${tests.length} passed`);
