#!/usr/bin/env node
// Sierra Village (map_town) layout generator: writes the `map_town` entry of town_scenes.json from
// screen-space data (sx right, sy down, metres from the town centre) through townScreenToWorld.
// Edit THIS file, not the JSON, then run:
//   pnpm --filter @nanommo/shared build && node scripts/town-layouts/sierra.mjs && node scripts/sync-frontend-data.js
// Checked by apps/api/test/town-sierra-layout.test.js (the Smashing Spree must still fit 500 vases).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const { townScreenToWorld, TOWN_SCREEN_ALIGNED_ROT: ROT } = require(path.join(root, 'packages/shared/dist'));

const SIZE = { w: 72, h: 72 };
const round = (v) => Math.round(v * 100) / 100;
/** Screen offset → rounded world point. */
const W = (sx, sy) => { const p = townScreenToWorld({ size: SIZE }, sx, sy); return { x: round(p.x), z: round(p.z) }; };
const WP = (sx, sy) => { const p = W(sx, sy); return [p.x, p.z]; };
/** The coop in the skirt (screen north-east): a prop, and the chicken's pen. */
const COOP = W(30, -33);
/** Facing (deg, 0 = +z) of a screen direction. */
const facing = (dsx, dsy) => { const a = townScreenToWorld({ size: SIZE }, dsx, dsy); return round((Math.atan2(a.x - 36, a.z - 36) * 180) / Math.PI); };
/** `rot` that turns a rect's local +z to a screen direction (ROT: +z = screen down). */
const SCREEN_ROT = { down: ROT, up: ROT + 180, right: ROT + 90, left: ROT - 90 };

const SQUARE = 26;
const HALF = SQUARE / 2;
const PALETTE = ['#e8cf7a', '#d98c7f', '#9cc79a', '#8fb3d9', '#b59ad1', '#e8a96b', '#7fc4bf', '#d9a3bd'];

const obstacles = [];
const rect = (kind, sx, sy, w, d, extra = {}) => obstacles.push({ kind, ...W(sx, sy), w, d, rot: ROT, ...extra });
const circle = (kind, sx, sy, extra = {}) => obstacles.push({ kind, ...W(sx, sy), ...extra });

// The well stays in the centre; a toy pinwheel spins above its roof (the hours ring from the church bell).
obstacles.push({ kind: 'well', x: 36, z: 36, r: 1.4, height: 3 });

// Church (north): its steps reach the square's north edge; Father Marcelus outside on them.
rect('building', 0, -21, 12, 9, { id: 'church', shape: 'rect', style: 'church', wallHeight: 6.5, door: { angleDeg: 45, width: 2.2 }, roofColor: '#7a6a8a' });
// Bar (south-west), door to screen-down, serving hatch (to the right of the door) towards the square.
rect('building', -20, 10, 10, 7, { id: 'bar', shape: 'rect', style: 'tavern', wallHeight: 4.2, door: { angleDeg: 45, width: 1.8 }, roofColor: '#b8574a' });

// Terrace (south-west quadrant): tavern tables, at least 2.2 m apart, walkways between.
for (const [sx, sy] of [[-9, 3.8], [-4.8, 3.8], [-9, 8.2], [-4.8, 8.2], [-9, 12.4], [-4.8, 12.4]]) circle('table_set', sx, sy, { variant: 'tavern' });

// Garden (north-east quadrant): two flower beds, four benches, the Oracle among them.
rect('garden_bed', 5.5, -9.2, 4.2, 1.6);
rect('garden_bed', 10.2, -4, 1.6, 4.2);
obstacles.push({ kind: 'bench', ...W(5.5, -11.9), w: 1.8, d: 0.6, rot: SCREEN_ROT.down });
obstacles.push({ kind: 'bench', ...W(5.5, -6.4), w: 1.8, d: 0.6, rot: SCREEN_ROT.up });
obstacles.push({ kind: 'bench', ...W(12.4, -8.6), w: 1.8, d: 0.6, rot: SCREEN_ROT.left });
obstacles.push({ kind: 'bench', ...W(7.4, -2.6), w: 1.8, d: 0.6, rot: SCREEN_ROT.right });

// Bistro (south-east quadrant): Uncle Phillip's counter (his NPC props) and round tables with checkered cloths.
for (const [sx, sy] of [[4, 4], [8.6, 3.8], [4, 8.6], [8.4, 8.2], [4.6, 12.3]]) circle('table_set', sx, sy, { variant: 'bistro', r: 1.2 });

// Forge (north-west quadrant): Loren under the shed's front overhang, the mailbox beside her.
rect('shed', -8, -9.2, 4.6, 2.8, { height: 3 });

// Lamp posts on the square's corners carry the bunting.
for (const [sx, sy] of [[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]]) circle('lamp', sx, sy, { r: 0.3, height: 3.4 });

// Houses round the square, fronts towards it, every one its own pastel roof (neighbours never share one).
// The south row (sy > HALF) stays under 4.5 m with the variation (height × 1.1).
const houses = [
  // [sx, sy, w, d, front, height] in ring order (clockwise from the north-west).
  [-16, -20.5, 7, 5, 's', 5.4],
  [16, -20.5, 7, 5, 's', 5.4],
  [21.5, -7, 5, 7, 'w', 5],
  [21.5, 7.5, 5, 7, 'w', 5],
  [17, 20.5, 7, 5, 'n', 4],
  [7.5, 21, 6, 5, 'n', 4],
  [-7.5, 21, 6, 5, 'n', 4],
  [-17.5, 21.5, 6, 5, 'n', 4],
  [-22, -7.5, 5, 7, 'e', 5],
];
// Ring order through the palette; the ninth repeats a colour from across the square (#8fb3d9, the east house).
const ROOFS = [...PALETTE, PALETTE[3]];
houses.forEach(([sx, sy, w, d, front, height], i) => rect('house', sx, sy, w, d, { height, front, roofColor: ROOFS[i], flowerBoxes: true }));

// A few trees at the town's edges (behind the houses).
for (const [sx, sy] of [[-28, -17], [28, -17], [30, 14], [-31, 3], [0, -34], [-8, -30], [9, -31], [28, 26], [-27, 25]]) circle('tree', sx, sy, { r: 1, height: 5.5 });

// The stream across the screen-west corner, a 3 m dry gap under the bridge.
const STREAM_SX = -38;
rect('water', STREAM_SX, -8.5, 2.6, 14);
rect('water', STREAM_SX, 8.5, 2.6, 14);

// Christmas 2026: Santa's tree beside him, south of the well (remove with his spot and POI after the season).
circle('christmas_tree', -1.6, 6.6, { r: 1.1, height: 5.2, availableUntil: '2027-01-16T00:00:00-03:00' });

// The Teleporter's magic stone (Caelum and Kwaiouá), west of the well.
const WAYSTONE = [-6.8, -1.6];
circle('waystone', ...WAYSTONE, { r: 1.4, height: 5 });

// NPCs.
const npcSpots = {
  father_marcelus: { ...W(-2.4, -14.9), facing: facing(0, 1) },
  // On the way in from the spawn: new players look for her at level 5 (she used to be inside the bar, unseen).
  cecilia: { ...W(-2.4, 11.2), facing: facing(0, 1) },
  storage: { ...W(-13, 11.6), facing: facing(0, 1) },
  oracle: { ...W(8.4, -7.4), facing: facing(-1, 1) },
  uncle_phillip: { ...W(10.6, 11), facing: facing(-1, -1) },
  blacksmith_loren: { ...W(-8, -6.3), facing: facing(0, 1) },
  mailbox: { ...W(-3.6, -6.6), facing: facing(0, 1) },
  santa_claus: { ...W(1, 7), facing: facing(0, 1) },
  teleporter: { ...W(WAYSTONE[0], WAYSTONE[1] + 2.3), facing: facing(0, 1) },
};

// Points of interest.
const poi = (id, sx, sy, weight = 1, radius = 1.4, look = null) => ({ id, ...W(sx, sy), radius, weight, ...(look ? { lookAt: WP(...look) } : {}) });
const pointsOfInterest = [
  poi('npc_father_marcelus', -2.4, -12.9, 3, 1.4, [-2.4, -14.9]),
  poi('npc_cecilia', -1.6, 13, 2, 1, [-2.4, 11.2]),
  poi('npc_storage', -11.4, 10.2, 3, 1.2, [-13, 11.6]),
  poi('npc_oracle', 8.0, -5.4, 3, 1.2, [8.4, -7.4]),
  poi('npc_uncle_phillip', 10.8, 8.6, 3, 1.2, [10.6, 11]),
  poi('npc_blacksmith_loren', -8, -4.3, 3, 1.4, [-8, -6.3]),
  poi('npc_mailbox', -3.6, -4.4, 2, 1.2, [-3.6, -6.6]),
  poi('npc_santa_claus', 1, 9, 3, 1.2, [1, 7]),
  poi('npc_teleporter', -6.8, 2.4, 2, 1, [WAYSTONE[0], WAYSTONE[1] + 2.3]),
  poi('well_n', 0, -2.9, 2, 1, [0, 0]),
  poi('well_e', 2.9, 0, 2, 1, [0, 0]),
  poi('well_s', 0, 2.9, 2, 1, [0, 0]),
  poi('well_w', -2.9, 0, 2, 1, [0, 0]),
  poi('terrace', -6.9, 6.0, 2, 1.2),
  poi('garden', 2.4, -5.6, 2, 1.2, [5.5, -9.2]),
  poi('bistro', 6.3, 6.2, 2, 1.2),
  poi('forge', -11.8, -5.0, 1.5, 1.2, [-8, -9.2]),
  poi('bridge', -34.6, 0, 1.5, 1.2, [STREAM_SX, 0]),
  poi('far_bank', -43, 0, 1, 1.2, [STREAM_SX, 0]),
  poi('church_nave', 0, -21.5, 0.5, 1.2),
  poi('south_path', 0, 24, 1, 1.4),
  poi('east_path', 26, 0, 1, 1.4),
];

// Paths from the square's edge midpoints to the town's exits (the west one over the bridge), one to the church door.
const PATH = '#b08a5a';
const paths = [
  { points: [WP(0, HALF - 1), WP(0, 30), WP(0.8, 42), WP(0, 56)], width: 2.6, color: PATH },
  { points: [WP(HALF - 1, 0), WP(30, 0.6), WP(42, -0.4), WP(56, 0)], width: 2.6, color: PATH },
  { points: [WP(-HALF + 1, 0), WP(-28, -0.6), WP(STREAM_SX, 0), WP(-48, 0.6), WP(-58, 0)], width: 2.4, color: PATH },
  { points: [WP(0, -HALF + 1), WP(0, -16.6)], width: 2.6, color: PATH },
];

// Skirt (beyond the 72×72 walkable square): meadow, wheat fields with a windmill east, a coop north-east, trees far out.
const poly = (...pts) => pts.map(([sx, sy]) => WP(sx, sy));
const field = (id, pts) => ({ id, shape: { poly: poly(...pts) }, seed: `sierra:${id}`, scatter: [0, 1, 2].map(() => ({ kind: 'wheat', density: 0.2, scale: [1.1, 1.5], minGap: 0.85 })) });
const zones = [
  field('wheat_e', [[47, -13], [64, -13], [64, -3], [55, -3]]),
  field('wheat_se1', [[40, 14], [58, 14], [58, 26], [40, 26]]),
  field('wheat_se2', [[24, 30], [40, 30], [40, 40], [24, 40]]),
  { id: 'near', shape: { ring: { inner: 2, outer: 22 } }, seed: 'sierra:near', scatter: [
    { kind: 'bush', density: 0.006, scale: [0.8, 1.3], minGap: 3 },
    { kind: 'tree', density: 0.0012, scale: [0.8, 1.2], minGap: 8 },
    { kind: 'flowers', density: 0.008, scale: [0.8, 1.2], minGap: 1.6 },
    { kind: 'tuft', density: 0.012, scale: [0.9, 1.4], minGap: 1.2 },
  ] },
  { id: 'far', shape: { ring: { inner: 26, outer: 64 } }, seed: 'sierra:far', scatter: [
    { kind: 'tree', density: 0.0035, scale: [1, 1.5], minGap: 7 },
    { kind: 'bush', density: 0.003, scale: [0.9, 1.5], minGap: 4 },
  ] },
];
const props = [
  // Close enough to the square to show from the default zoom (it used to stand at (62, -18), off every view).
  { kind: 'windmill', ...W(43, -15), rot: SCREEN_ROT.down, scale: 1.2 },
  { kind: 'coop', ...COOP },
  { kind: 'bridge', ...W(STREAM_SX, 0), rot: SCREEN_ROT.right },
  // The stream bed under the bridge and on into the skirt both ways.
  { kind: 'water', ...W(STREAM_SX, 0), rot: ROT, scale: 0.8 },
  ...[16.5, 20.6, 24.7, 28.8, 32.9, 37, 41.1, 45.2].flatMap((sy) => [
    { kind: 'water', ...W(STREAM_SX, sy), rot: ROT },
    { kind: 'water', ...W(STREAM_SX, -sy), rot: ROT },
  ]),
  // Bunting: from the pinwheel's stick above the well (its top at 4.4 m) to the four corner lamps, and across the north and south sides.
  ...[[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]].map(([sx, sy]) => ({ kind: 'bunting', x: 36, z: 36, to: WP(sx, sy), heights: [3.9, 3.4] })),
  { kind: 'bunting', ...W(-HALF, -HALF), to: WP(HALF, -HALF), heights: [3.4, 3.4] },
  { kind: 'bunting', ...W(-HALF, HALF), to: WP(HALF, HALF), heights: [3.4, 3.4] },
  // Clotheslines between back-row houses.
  { kind: 'clothesline', ...W(25.6, -4), to: WP(25.6, 4.5) },
  { kind: 'clothesline', ...W(-20, -25), to: WP(-12, -25) },
];

// Town animals (cidades vivas §10): the chicken pecks round the garden at the square's edge and,
// when cornered, flies into the coop out in the skirt (off the walk grid, so nobody reaches it).
const fauna = [
  { id: 'sierra_chicken', species: 'chicken', home: { ...W(2.4, -5.6), radius: 8 }, pen: { ...COOP } },
];

const scenes = JSON.parse(fs.readFileSync(path.join(root, 'town_scenes.json'), 'utf8'));
const index = scenes.towns.findIndex((t) => t.mapId === 'map_town');
const previous = scenes.towns[index];
scenes.towns[index] = {
  mapId: 'map_town',
  size: SIZE,
  ground: {
    base: '#7c9a4a',
    accent: '#6a8a3e',
    pattern: 'meadow',
    // Grey stone, darker than the old cream, so the pale move marker reads on it; a curb rims it, open at the four paths.
    square: { cx: 36, cz: 36, side: SQUARE, rot: ROT, pattern: 'herringbone', tones: ['#a29d93', '#968f86', '#88837a'], curb: { width: 0.35, height: 0.14, color: '#c4beb2', gap: 3.2 } },
    paths,
  },
  // Lighting kept from the previous Sierra.
  lighting: previous.lighting,
  fog: previous.fog,
  obstacles,
  npcSpots,
  pointsOfInterest,
  spawn: W(0, HALF + 1.5),
  decor: {
    skirt: { extent: 64, ground: { base: '#7c9a4a', accent: '#6a8a3e', pattern: 'meadow' }, fadeTo: '#c9c49a' },
    zones,
    props,
  },
  fauna,
};
fs.writeFileSync(path.join(root, 'town_scenes.json'), `${JSON.stringify(scenes, null, 2)}\n`);
console.log(`map_town: ${obstacles.length} obstacles, ${pointsOfInterest.length} POIs, ${props.length} decor props`);
