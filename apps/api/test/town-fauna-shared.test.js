// Direct-execution Node test: `node apps/api/test/town-fauna-shared.test.js`
// (after `pnpm --filter @nanommo/shared build`).
// Town fauna (S11): shared types, the leg interpolator and the catalogue rules.
const assert = require('node:assert/strict');
const { faunaPoseAt, validateTownScenes, TOWN_FAUNA_SPECIES } = require('../../../packages/shared/dist');

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const leg = (over = {}) => ({
  animalId: 'a1', species: 'chicken', rev: 1,
  from: { x: 10, z: 10 }, to: { x: 20, z: 10 }, startAt: 1000, endAt: 3000, gait: 'walk', ...over,
});

// --- faunaPoseAt -----------------------------------------------------------
{
  assert.deepEqual(TOWN_FAUNA_SPECIES, ['chicken', 'dog', 'cat', 'macaw', 'monkey']);
  const l = leg();
  const p0 = faunaPoseAt(l, 1000);
  assert.ok(near(p0.x, 10) && near(p0.z, 10) && near(p0.y, 0), 'at startAt the pose is `from`');
  assert.equal(p0.gait, 'walk');
  const pm = faunaPoseAt(l, 2000);
  assert.ok(near(pm.x, 15) && near(pm.z, 10), 'midpoint is halfway');
  assert.equal(pm.gait, 'walk');
  const p1 = faunaPoseAt(l, 3000);
  assert.ok(near(p1.x, 20) && near(p1.z, 10), 'at endAt the pose is `to`');
  const after = faunaPoseAt(l, 9000);
  assert.ok(near(after.x, 20) && near(after.z, 10));
  assert.equal(after.gait, 'idle', 'after endAt a moving gait settles to idle');
  const before = faunaPoseAt(l, 0);
  assert.ok(near(before.x, 10) && near(before.z, 10), 'before startAt the pose is `from`');
  assert.equal(before.gait, 'idle');
  // facing points along the motion: +x → atan2(1, 0) = π/2
  assert.ok(near(pm.facing, Math.PI / 2), `facing +x, got ${pm.facing}`);
  const back = faunaPoseAt(leg({ from: { x: 5, z: 20 }, to: { x: 5, z: 10 } }), 2000);
  assert.ok(near(Math.abs(back.facing), Math.PI), 'facing -z is ±π');
}
{
  // 'hidden' and 'lie' are kept after the leg ends.
  assert.equal(faunaPoseAt(leg({ gait: 'hidden' }), 2000).gait, 'hidden');
  assert.equal(faunaPoseAt(leg({ gait: 'hidden' }), 9000).gait, 'hidden');
  assert.equal(faunaPoseAt(leg({ gait: 'lie', to: { x: 10, z: 10 } }), 9000).gait, 'lie');
}
{
  // A fly leg peaks at its midpoint at min(6, 0.35·distance) above the straight line.
  const short = leg({ gait: 'fly' }); // distance 10 → 3.5
  assert.ok(near(faunaPoseAt(short, 2000).y, 3.5), `fly peak ${faunaPoseAt(short, 2000).y}`);
  assert.ok(faunaPoseAt(short, 1500).y < 3.5 && faunaPoseAt(short, 1500).y > 0);
  assert.ok(near(faunaPoseAt(short, 3000).y, 0), 'lands at to.y');
  const long = leg({ gait: 'fly', to: { x: 50, z: 10 } }); // distance 40 → capped at 6
  assert.ok(near(faunaPoseAt(long, 2000).y, 6));
  const up = leg({ gait: 'fly', from: { x: 0, z: 0, y: 2 }, to: { x: 10, z: 0, y: 4 } });
  assert.ok(near(faunaPoseAt(up, 2000).y, 3 + 3.5), 'arc rides on the interpolated height');
  assert.ok(near(faunaPoseAt(up, 3000).y, 4));
}
{
  // A climb leg walks x/z first at from.y, then climbs y in place.
  const c = leg({ gait: 'climb', from: { x: 0, z: 0, y: 0 }, to: { x: 3, z: 4, y: 5 } }); // 5 m across, 5 m up
  const q = faunaPoseAt(c, 1500); // quarter: halfway across, still on the ground
  assert.ok(near(q.x, 1.5) && near(q.z, 2) && near(q.y, 0), `climb quarter ${JSON.stringify(q)}`);
  const h = faunaPoseAt(c, 2000);
  assert.ok(near(h.x, 3) && near(h.z, 4) && near(h.y, 0), 'x/z arrive before climbing');
  const tq = faunaPoseAt(c, 2500);
  assert.ok(near(tq.x, 3) && near(tq.z, 4) && near(tq.y, 2.5), 'then y rises');
  assert.equal(faunaPoseAt(c, 9000).y, 5, 'ends up at to.y');
}

// --- validator -------------------------------------------------------------
function makeDef(fauna) {
  const pois = [];
  for (let i = 0; i < 16; i++) pois.push({ id: `p${i}`, x: 6 + (i % 4) * 4, z: 6 + Math.floor(i / 4) * 4, radius: 1.5, weight: 1 });
  return {
    mapId: 'map_fix', size: { w: 60, h: 60 },
    ground: { base: '#555555', accent: '#444444', pattern: 'stone' },
    lighting: { preset: 'day', ambient: '#ffffff', ambientIntensity: 0.5, sun: null, points: [], spot: null },
    fog: { color: '#000000', near: 20, far: 60 },
    obstacles: [{ kind: 'house', x: 40, z: 40, w: 6, d: 6 }],
    npcSpots: {}, pointsOfInterest: pois, spawn: { x: 10, z: 30 }, fauna,
  };
}
const maps = { maps: [{ id: 'map_fix', type: 'town', npcIds: [] }] };
const itemIds = new Set(['mat_meat']);
const check = fauna => validateTownScenes({ towns: [makeDef(fauna)] }, maps, { itemIds });
const chicken = over => ({ id: 'c1', species: 'chicken', home: { x: 20, z: 20, radius: 6 }, pen: { x: -5, z: 30 }, ...over });
{
  assert.deepEqual(check(undefined), [], 'fauna is optional');
  assert.deepEqual(check([chicken()]), [], 'a chicken with a pen outside the square is valid');
  assert.match(check([chicken({ pen: { x: 30, z: 30 } })]).join(';'), /pen .*outside/i, 'pen inside the square is rejected');
  assert.match(check([chicken({ pen: undefined })]).join(';'), /chicken .*pen/i, 'a chicken needs a pen');
  assert.match(check([chicken(), chicken()]).join(';'), /duplicate fauna id/i);
  assert.match(check([chicken({ species: 'dragon' })]).join(';'), /species/i);
  assert.match(check([chicken({ home: { x: 40, z: 40, radius: 6 } })]).join(';'), /home .*blocked|home .*free/i, 'home inside a house is rejected');
  assert.match(check([chicken({ home: { x: 20, z: 20, radius: 0 } })]).join(';'), /radius/i);
  const dog = { id: 'd1', species: 'dog', home: { x: 20, z: 20, radius: 6 }, follows: { itemId: 'mat_meat' } };
  assert.deepEqual(check([dog]), []);
  assert.match(check([{ ...dog, follows: { itemId: 'mat_nope' } }]).join(';'), /mat_nope/);
  // Without itemIds the item rule is skipped (the frontend has no item set at hand).
  assert.deepEqual(validateTownScenes({ towns: [makeDef([{ ...dog, follows: { itemId: 'mat_nope' } }])] }, maps), []);
}

// S12: macaws and monkeys need >= 3 perches; a cat needs something to follow; pair is a macaw option.
{
  const perches = [{ x: 10, z: 10, y: 5 }, { x: 30, z: 10, y: 5 }, { x: 10, z: 50, y: 4 }];
  const macaw = over => ({ id: 'm1', species: 'macaw', pair: true, home: { x: 20, z: 20, radius: 10 }, perches, ...over });
  assert.deepEqual(check([macaw()]), [], 'a macaw pair with 3 perches is valid');
  assert.deepEqual(check([macaw({ pair: false })]), [], 'pair: false is accepted');
  assert.match(check([macaw({ perches: undefined })]).join(';'), /macaw .*perches/i, 'a macaw without perches is rejected');
  assert.match(check([macaw({ perches: perches.slice(0, 2) })]).join(';'), /perches/i, 'two perches are not enough');
  assert.match(check([macaw({ pair: 'yes' })]).join(';'), /pair/i);
  const monkey = over => ({ id: 'k1', species: 'monkey', home: { x: 20, z: 20, radius: 10 }, perches, ...over });
  assert.deepEqual(check([monkey()]), []);
  assert.match(check([monkey({ perches: [] })]).join(';'), /monkey .*perches/i, 'a monkey without perches is rejected');
  const cat = over => ({ id: 't1', species: 'cat', home: { x: 20, z: 20, radius: 10 }, follows: { itemId: 'mat_meat' }, ...over });
  assert.deepEqual(check([cat()]), []);
  assert.match(check([cat({ follows: undefined })]).join(';'), /cat .*follows/i, 'a cat without follows is rejected');
}

console.log('town-fauna-shared: OK');
