#!/usr/bin/env node
// Caelum (map_emperial_capital_caelum) layout generator: writes Caelum's entry of town_scenes.json from
// screen-space data (sx right, sy down, metres from the town centre) through townScreenToWorld.
// Edit THIS file, not the JSON, then run:
//   pnpm --filter @nanommo/shared build && node scripts/town-layouts/caelum.mjs && node scripts/sync-frontend-data.js
// Checked by apps/api/test/town-caelum-layout.test.js.
//
// A walled capital: high crenellated walls on the two upper screen edges (inside the 72×72 square, so S10 can
// make their top walkable without the nav or the API's move clamp leaving the square), a low wide parapet on the
// two lower edges, a 10 m avenue from the gate (top corner) to the bottom corner, a 6 m street from left to
// right, a noble fountain where they cross, stone houses lining both. Outside: snow and pines south-west,
// a wasteland of ruined barracks and black mud ponds south-east, far peaks in the fog to the north.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const { townScreenToWorld, TOWN_SCREEN_ALIGNED_ROT: ROT } = require(path.join(root, 'packages/shared/dist'));

const MAP_ID = 'map_emperial_capital_caelum';
const SIZE = { w: 72, h: 72 };
const round = (v) => Math.round(v * 100) / 100;
/** Screen offset → rounded world point. */
const W = (sx, sy) => { const p = townScreenToWorld({ size: SIZE }, sx, sy); return { x: round(p.x), z: round(p.z) }; };
const WP = (sx, sy) => { const p = W(sx, sy); return [p.x, p.z]; };
/** Facing (deg, 0 = +z) of a screen direction. */
const facing = (dsx, dsy) => { const a = townScreenToWorld({ size: SIZE }, dsx, dsy); return round((Math.atan2(a.x - 36, a.z - 36) * 180) / Math.PI); };
/** `rot` that turns a rect's local +z to a screen direction (ROT: +z = screen down). */
const SCREEN_ROT = { down: ROT, up: ROT + 180, right: ROT + 90, left: ROT - 90 };

// Walls (world): high walls on x ∈ [0, 6] and z ∈ [0, 6]; the parapet on x ∈ [68, 72] and z ∈ [68, 72].
const WALL_T = 6;
const WALL_H = 14;
const PARAPET_T = 4;
// Roads (screen): the avenue |sx| <= 5, the street |sy| <= 3; houses stand 1.5 m back from the paving.
const AVENUE_HALF = 5;
const STREET_HALF = 3;
const SETBACK = 1.5;
const PLAZA_R = 11;
const FOUNTAIN_R = 4.5;

const obstacles = [];
const rect = (kind, sx, sy, w, d, extra = {}) => obstacles.push({ kind, ...W(sx, sy), w, d, rot: ROT, ...extra });
const circle = (kind, sx, sy, extra = {}) => obstacles.push({ kind, ...W(sx, sy), ...extra });

// High walls (world-aligned rects) and the gatehouse at the top corner, where the avenue ends.
obstacles.push({ kind: 'city_wall', x: WALL_T / 2, z: 36, w: WALL_T, d: 72, height: WALL_H, towers: 'end' });
obstacles.push({ kind: 'city_wall', x: 36 + WALL_T / 2, z: WALL_T / 2, w: 72 - WALL_T, d: WALL_T, height: WALL_H, towers: 'end' });
const TOP = -36 * Math.SQRT2; // screen sy of the top corner
// Long enough that its towers flank the gate instead of covering it.
rect('city_wall', 0, TOP + 6, 28, 7, { height: 18, towers: true, variant: 'gate' });
// Low parapet, a gap at the bottom corner between two gate posts.
const GAP = 6;
obstacles.push({ kind: 'parapet', x: 72 - PARAPET_T / 2, z: (WALL_T + 72 - GAP) / 2, w: PARAPET_T, d: 72 - GAP - WALL_T, height: 1.2 });
obstacles.push({ kind: 'parapet', x: (WALL_T + 72 - GAP) / 2, z: 72 - PARAPET_T / 2, w: 72 - GAP - WALL_T, d: PARAPET_T, height: 1.2 });
obstacles.push({ kind: 'pillar', x: 72 - PARAPET_T / 2, z: 72 - GAP - 0.4, r: 0.7, height: 3.2 });
obstacles.push({ kind: 'pillar', x: 72 - GAP - 0.4, z: 72 - PARAPET_T / 2, r: 0.7, height: 3.2 });

// The noble fountain in the crossing.
obstacles.push({ kind: 'fountain', x: 36, z: 36, r: FOUNTAIN_R, height: 2 });

// Houses on the sidewalks, fronts toward the road; slate roofs from #56708f to #6b86a6.
const ROOFS = ['#56708f', '#5b7594', '#607a99', '#657f9e', '#6b86a6', '#5d7896', '#62809f', '#58728f'];
let roofIndex = 0;
const house = (sx, sy, w, d, front, variant = 'stone', height = 6.2) =>
  rect('house', sx, sy, w, d, { height, front, variant, roofColor: ROOFS[roofIndex++ % ROOFS.length] });
const AX = AVENUE_HALF + SETBACK; // near face of an avenue house (|sx|)
const SY = STREET_HALF + SETBACK; // near face of a street house (|sy|)
// Avenue houses: 6 deep (screen x), 7 along the avenue.
for (const [side, sy, variant] of [
  [-1, -18.5, 'stone_turret'], [-1, -27, 'stone'],
  [1, -27, 'stone'],
  [-1, 16.5, 'stone'], [-1, 25, 'stone_turret'],
  [1, 16.5, 'stone_turret'], [1, 25, 'stone'],
]) house(side * (AX + 3), sy, 6, 7, side < 0 ? 'e' : 'w', variant);
// Street houses: 7 along the street, 6 deep (screen y).
for (const [sx, side, variant] of [
  [-17, -1, 'stone'], [-26, -1, 'stone_turret'],
  [26, -1, 'stone'],
  [-17, 1, 'stone_turret'], [-26, 1, 'stone'],
  [17.5, 1, 'stone'], [26.5, 1, 'stone_turret'],
]) house(sx, side * (SY + 3), 7, 6, side < 0 ? 's' : 'n', variant);
// The chapel (north-east, on the street): Father Marcelus on its steps.
const CHAPEL = { sx: 15.5, sy: -(SY + 3.5), w: 8, d: 7 };
house(CHAPEL.sx, CHAPEL.sy, CHAPEL.w, CHAPEL.d, 's', 'stone_turret', 7.5);
// The corner smithy (north-west): a forge shed facing the plaza, Spitz in front of it.
const SMITHY = { sx: -11, sy: -11.2, w: 4.6, d: 2.8 };
rect('shed', SMITHY.sx, SMITHY.sy, SMITHY.w, SMITHY.d, { height: 3, roofColor: '#56708f' });
// The Oracle's purple tent (south-east, behind the corner).
const TENT = { sx: 19, sy: 19, r: 1.6 };
circle('tent', TENT.sx, TENT.sy, { r: TENT.r, height: 3.6, roofColor: '#6a3f96' });

// Lamps every ~8 m on both sides of the avenue; banners in pairs at the plaza and at the gate.
const LAMP_SX = AVENUE_HALF + 0.8;
for (const sy of [-34, -26, -18, 14, 22, 30, 37]) for (const side of [-1, 1]) circle('lamp', side * LAMP_SX, sy, { r: 0.3, height: 3.6 });
const BLUE = '#2a4a8a', GOLD = '#c99a2e';
for (const [sx, sy, variant] of [
  [-LAMP_SX, -PLAZA_R - 0.5, BLUE], [LAMP_SX, -PLAZA_R - 0.5, GOLD],
  [-LAMP_SX, PLAZA_R + 0.5, GOLD], [LAMP_SX, PLAZA_R + 0.5, BLUE],
  [-LAMP_SX, TOP + 19, BLUE], [LAMP_SX, TOP + 19, BLUE],
]) circle('banner', sx, sy, { height: 6.5, variant, rot: SCREEN_ROT.down });

// Christmas 2026: Santa's tree beside him, on the plaza (remove with his spot and POI after the season).
circle('christmas_tree', 10.6, 4.6, { r: 1.1, height: 5.2, availableUntil: '2027-01-16T00:00:00-03:00' });

// The Teleporter's magic stone (Sierra), on the plaza's north-east side.
const WAYSTONE = [7, -7.4];
circle('waystone', ...WAYSTONE, { r: 1.4, height: 5 });

// NPCs (all outside; only Santa gives a quest).
const SANTA = [8, 5];
const SPITZ = [SMITHY.sx, SMITHY.sy + SMITHY.d / 2 + 2.1];
const MARCELUS = [CHAPEL.sx, CHAPEL.sy + CHAPEL.d / 2 + 1.6];
const ORACLE = [TENT.sx - 1.6, TENT.sy + 2.4];
const STORAGE = [-3.6, 8.6];
const MAILBOX = [3.6, 8.4];
const npcSpots = {
  storage: { ...W(...STORAGE), facing: facing(0, 1) },
  mailbox: { ...W(...MAILBOX), facing: facing(0, 1) },
  father_marcelus: { ...W(...MARCELUS), facing: facing(0, 1) },
  whitesmith_spitz: { ...W(...SPITZ), facing: facing(0, 1) },
  oracle: { ...W(...ORACLE), facing: facing(-0.5, 1) },
  santa_claus: { ...W(...SANTA), facing: facing(0, 1) },
  teleporter: { ...W(WAYSTONE[0], WAYSTONE[1] + 2.3), facing: facing(0, 1) },
};

// Points of interest.
const poi = (id, sx, sy, weight = 1, radius = 1.4, look = null) => ({ id, ...W(sx, sy), radius, weight, ...(look ? { lookAt: WP(...look) } : {}) });
const below = ([sx, sy], dy = 2, dx = 0) => [sx + dx, sy + dy];
const pointsOfInterest = [
  poi('npc_storage', ...below(STORAGE, 2), 3, 1.2, STORAGE),
  poi('npc_mailbox', ...below(MAILBOX, 1.8), 2, 1.2, MAILBOX),
  poi('npc_father_marcelus', ...below(MARCELUS, 2), 3, 1.2, MARCELUS),
  poi('npc_whitesmith_spitz', ...below(SPITZ, 2), 3, 1.2, SPITZ),
  poi('npc_oracle', ...below(ORACLE, 2, -0.8), 3, 1.2, ORACLE),
  poi('npc_santa_claus', ...below(SANTA, 2), 3, 1.2, SANTA),
  poi('fountain_n', 0, -7, 2, 1, [0, 0]),
  poi('fountain_e', 7, 0, 2, 1, [0, 0]),
  poi('fountain_s', 0, 7, 2, 1, [0, 0]),
  poi('fountain_w', -7, 0, 2, 1, [0, 0]),
  poi('gate', 0, TOP + 14, 1.5, 1.4, [0, TOP + 9]),
  poi('street_west', -36, 0, 1, 1.4),
  poi('street_east', 36, 0, 1, 1.4),
  poi('avenue_south', 0, 34, 1.5, 1.4),
  poi('avenue_north', 0, -24, 1.5, 1.4),
  poi('shop_nw', -AX + 0.8, -27, 0.8, 1, [-AX - 3, -27]),
  poi('shop_sw', -AX + 0.8, 25, 0.8, 1, [-AX - 3, 25]),
  poi('shop_se', AX - 0.8, 16.5, 0.8, 1, [AX + 3, 16.5]),
  poi('shop_ne', 26, -SY + 0.8, 0.8, 1, [26, -SY - 3]),
  poi('npc_teleporter', 7.4, -3.4, 2, 1.2, [WAYSTONE[0], WAYSTONE[1] + 2.3]),
  poi('plaza_sw', -7, 7.5, 1, 1.4),
  poi('south_gate', 0, 44, 0.8, 1.2),
];

// The wall walk (S10): both high walls' tops, an L inset from the merlons, up to where the end towers stand.
// Its stair is inside the left wall: an arched door in the inner face at z = 40. The archer posts (and their
// wander POIs, low weight) stay on the left wall, close enough to the stair for a wander leg's walk to look like one.
const DECK_ID = 'caelum_wall';
const DECK_END = 65.2;
const ARCHERS = [22, 31, 49, 58];
const decks = [{
  id: DECK_ID,
  y: WALL_H,
  rects: [{ x: 0.8, z: 0.8, w: 4.4, d: round(DECK_END - 0.8) }, { x: 0.8, z: 0.8, w: round(DECK_END - 0.8), d: 4.4 }],
  stair: { door: { x: 6.8, z: 40 }, landing: { x: 3, z: 40 }, ms: 4000 },
  // The gatehouse crosses the corner, taller than the walkway (its inner face is x + z = 13.4): walk through, never stop inside.
  noStop: [[[0, 0], [14.3, 0], [0, 14.3]]],
  props: [
    ...ARCHERS.map((z) => ({ kind: 'quiver', x: 1, z: z + 1.4 })),
    ...ARCHERS.map((z) => ({ kind: 'torch', x: 0.7, z: z - 1.6, rot: 90 })),
    { kind: 'target', x: 1.5, z: 15, rot: 0 },
    { kind: 'target', x: 3.1, z: 14.6, rot: 0 },
    // The right wall: no wander post, the same dressing.
    ...[24, 42, 58].flatMap((x) => [{ kind: 'quiver', x: x + 1.4, z: 1 }, { kind: 'torch', x: x - 1.6, z: 0.7, rot: 0 }]),
  ],
}];
for (const [i, z] of ARCHERS.entries()) pointsOfInterest.push({ id: `archer_post_${i + 1}`, x: 1.8, z, radius: 0.9, weight: 1, lookAt: [-20, z], level: DECK_ID });

// Paving (world polygons): the avenue along x = z, the street along x + z = 72, a round plaza.
const TONES = ['#e9e1cf', '#ddd3bd', '#cfc4ab'];
const aw = AVENUE_HALF * Math.SQRT2, sw = STREET_HALF * Math.SQRT2;
const plaza = Array.from({ length: 28 }, (_, i) => {
  const a = (i / 28) * Math.PI * 2;
  return [round(36 + Math.cos(a) * PLAZA_R), round(36 + Math.sin(a) * PLAZA_R)];
});
const paved = [
  { poly: [[round(aw), 0], [72, round(72 - aw)], [round(72 - aw), 72], [0, round(aw)]], pattern: 'cobble', tones: TONES },
  { poly: [[0, round(72 - sw)], [round(72 - sw), 0], [72, round(sw)], [round(sw), 72]], pattern: 'cobble', tones: TONES },
  { poly: plaza, pattern: 'cobble', tones: TONES },
];

// Outside: snow south-west (z > 72), wasteland south-east (x > 72), peaks far north.
const E = 64;
const SNOW = [[-E, 72], [72, 72], [72 + E, 72 + E], [-E, 72 + E]];
const WASTE = [[72, -E], [72 + E, -E], [72 + E, 72 + E], [72, 72]];
const zones = [
  { id: 'snow_pines', shape: { poly: [[-E, 74], [70, 74], [70 + E, 74 + E], [-E, 72 + E]] }, seed: 'caelum:snow', scatter: [
    { kind: 'pine', density: 0.012, scale: [0.8, 1.35], minGap: 3.2 },
    { kind: 'snow', density: 0.03, scale: [1.5, 3.5], minGap: 1.5, tint: '#d3dbe6' },
    { kind: 'rock', density: 0.002, scale: [0.8, 1.6], minGap: 5, tint: '#d8dde4' },
  ] },
  { id: 'waste', shape: { poly: [[74, -E], [74 + E, -E], [74 + E, 70 + E], [74, 70]] }, seed: 'caelum:waste', scatter: [
    { kind: 'mudpond', density: 0.004, scale: [0.9, 1.8], minGap: 5 },
    { kind: 'deadtree', density: 0.003, scale: [0.9, 1.4], minGap: 6, tint: '#6a5a4a' },
    { kind: 'crag', density: 0.0015, scale: [0.8, 1.5], minGap: 8, tint: '#5a4c40' },
  ] },
];
const props = [
  // The hill at the foot of which the pines grow, and snow on it.
  { kind: 'hill', ...W(-78, 44), scale: 34, tint: '#e9eef3' },
  { kind: 'hill', ...W(-44, 76), scale: 24, tint: '#e4eaf0' },
  // Ruined barracks in the wasteland.
  ...[[30, 33, 20], [44, 16, -15], [40, 30, 70], [58, 4, 40], [24, 46, -30], [60, 24, 10]].map(([sx, sy, rot]) => ({ kind: 'shack', ...W(sx, sy), rot: SCREEN_ROT.down + rot })),
  // Far peaks to the north, half lost in the fog.
  ...[[-70, -62, 22], [-40, -80, 26], [-8, -92, 30], [26, -84, 24], [58, -66, 22], [-90, -40, 18], [86, -42, 18]].map(([sx, sy, scale]) => ({ kind: 'peak', ...W(sx, sy), scale })),
];

// Town animals (cidades vivas §10.2): a cat around the fountain plaza, drawn to whoever carries the most milk.
const fauna = [
  { id: 'caelum_cat', species: 'cat', home: { ...W(0, 9), radius: 10 }, follows: { itemId: 'mat_milk' } },
];

const scenes = JSON.parse(fs.readFileSync(path.join(root, 'town_scenes.json'), 'utf8'));
const index = scenes.towns.findIndex((t) => t.mapId === MAP_ID);
const previous = scenes.towns[index];
scenes.towns[index] = {
  mapId: MAP_ID,
  size: SIZE,
  ground: { base: '#b7b0a1', accent: '#a39b8a', pattern: 'cobblestone', paved },
  // Clear midday, as before.
  lighting: previous.lighting,
  fog: previous.fog,
  obstacles,
  npcSpots,
  pointsOfInterest,
  spawn: W(0, 37),
  decks,
  decor: {
    skirt: {
      extent: 64,
      ground: { base: '#9a968c', accent: '#8a867c', pattern: 'stone' },
      fadeTo: '#dfe6f0',
      regions: [{ poly: SNOW, color: '#eef2f6' }, { poly: WASTE, color: '#3a322b' }],
    },
    zones,
    props,
  },
  fauna,
};
fs.writeFileSync(path.join(root, 'town_scenes.json'), `${JSON.stringify(scenes, null, 2)}\n`);
console.log(`${MAP_ID}: ${obstacles.length} obstacles, ${pointsOfInterest.length} POIs, ${props.length} decor props`);
