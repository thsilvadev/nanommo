/**
 * Building meshes by style (spec §5.3, §7): walls with a door gap, a roof, a
 * floor and, for the Outpost tower, a furnished interior. Built in the
 * obstacle's local frame: town-world places the group at (x, 0, z) with
 * rotation.y = rot, the inverse of TownNav's world → local map R(+rot).
 *
 * Every mesh carries `userData.buildingId` and `userData.part`. Parts that
 * dissolve on reveal (`roof`, `wall-front`) and the back walls (which only fade
 * when they hide your character, §5.2) draw with materials cloned for this
 * building and made fadeable; the rest share the town's material cache.
 * Back walls get their own clones: they fade on occlusion only, never on reveal.
 */
import * as THREE from 'three';
import { buildingDoorCenter, type TownObstacle } from '@nanommo/shared';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeFadeable } from './town-fade';

/**
 * - `wall-front`: wall facing the camera (outward normal · (1,1)/√2 > 0); dissolves on reveal.
 * - `wall-base`: the tower's camera-side shell below 1 m; stays so the outline reads.
 * - `wall-back`: the other walls; opaque while revealed, fade only when they hide your character (occlusion).
 */
export type BuildingPart = 'roof' | 'wall-front' | 'wall-base' | 'wall-back' | 'interior' | 'floor';

/** Name of the tower brazier's light; town-world adds it to the campfire flicker. */
export const BUILDING_BRAZIER_LIGHT = 'building-brazier-light';

type MatFn = (color: string, extra?: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;
type GeoFn = <T extends THREE.BufferGeometry>(g: T) => T;
type OwnFn = <T extends { dispose(): void }>(item: T) => T;

export interface BuildingPalette { wall: string; roof: string; wood: string; stone: string; thatch: string }
export interface BuildingCtx { mat: MatFn; geo: GeoFn; own: OwnFn; palette?: BuildingPalette }

const DEFAULT_PALETTE: BuildingPalette = { wall: '#d8c39a', roof: '#a8553a', wood: '#7a5636', stone: '#9a9487', thatch: '#c9a85e' };
const DEFAULT_THICKNESS = 0.5;
/** The tower's camera-side shell keeps this much (m) when it dissolves. */
const TOWER_BASE_HEIGHT = 1;
/** Radial segments of a full circle (the tower is 90 m tall: keep it low). */
const ROUND_SEGMENTS = 20;
const DOUBLE = { side: THREE.DoubleSide } as const;
const FADE_PARTS: ReadonlySet<BuildingPart> = new Set(['roof', 'wall-front', 'wall-back']);

const STYLE_WALL_HEIGHT: Record<NonNullable<TownObstacle['style']>, number> = { tower: 90, church: 6.5, tavern: 4.2, house: 3.6, oca: 2.4 };

interface Kit {
  o: TownObstacle;
  p: BuildingPalette;
  geo: GeoFn;
  /** Shared material (opaque parts). */
  mat: MatFn;
  /** Material for a part: fadeable clone (per building) for roof / wall-front and, separately, wall-back; shared otherwise. */
  partMat(part: BuildingPart, color: string, extra?: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial;
  /** Adds a tagged mesh to `parent`. */
  add(parent: THREE.Object3D, part: BuildingPart, geometry: THREE.BufferGeometry, material: THREE.Material, name?: string): THREE.Mesh;
  /** Rotation (rad) of the obstacle. */
  rot: number;
}

/** Name of the church bell's pivot group (swung by town-world). */
export const CHURCH_BELL_PIVOT = 'church-bell-pivot';

export function buildBuilding(o: TownObstacle, ctx: BuildingCtx): THREE.Group {
  const g = new THREE.Group();
  g.name = 'obstacle:building';
  g.userData['buildingId'] = o.id;
  // Two clone sets: roof + wall-front share one uFade (reveal ∧ occlusion), wall-back another (occlusion only).
  const clones = { reveal: new Map<THREE.Material, THREE.MeshStandardMaterial>(), back: new Map<THREE.Material, THREE.MeshStandardMaterial>() };
  const kit: Kit = {
    o,
    p: ctx.palette ?? DEFAULT_PALETTE,
    geo: ctx.geo,
    mat: ctx.mat,
    rot: ((o.rot ?? 0) * Math.PI) / 180,
    partMat(part, color, extra) {
      const shared = ctx.mat(color, extra);
      if (!FADE_PARTS.has(part)) return shared;
      const set = part === 'wall-back' ? clones.back : clones.reveal;
      let clone = set.get(shared);
      if (!clone) { clone = ctx.own(shared.clone()); makeFadeable(clone); set.set(shared, clone); }
      return clone;
    },
    add(parent, part, geometry, material, name) {
      const m = new THREE.Mesh(geometry, material);
      m.name = name ?? part;
      m.userData['buildingId'] = o.id;
      m.userData['part'] = part;
      parent.add(m);
      return m;
    },
  };
  if (o.shape === 'round') buildRound(g, kit);
  else buildRect(g, kit);
  return g;
}

/** Unique fadeable materials of a built building (roof, wall-front and wall-back parts), for the occlusion fade entry. */
export function buildingFadeMaterials(root: THREE.Object3D): THREE.Material[] {
  const out = new Set<THREE.Material>();
  root.traverse(c => {
    const m = c as THREE.Mesh;
    if (!m.isMesh || !FADE_PARTS.has(m.userData['part'])) return;
    for (const material of Array.isArray(m.material) ? m.material : [m.material]) out.add(material);
  });
  return [...out];
}

// ---------------------------------------------------------------- frames

/** Local direction angle (0 = +z, π/2 = +x) is on the camera side when its world normal · (1,1)/√2 > 0. */
function facesCamera(kit: Kit, localAngle: number): boolean {
  return Math.cos(localAngle + kit.rot - Math.PI / 4) > 1e-6;
}

/** World offset → local (TownNav's R(+rot)). */
function toLocal(kit: Kit, dx: number, dz: number): [number, number] {
  const c = Math.cos(kit.rot);
  const s = Math.sin(kit.rot);
  return [dx * c - dz * s, dx * s + dz * c];
}

/** Door frame: a group named `door` at the door centre (outer wall face), its +z pointing out. */
function doorGroup(kit: Kit, parent: THREE.Object3D, lx: number, lz: number, angle: number): THREE.Group {
  const door = new THREE.Group();
  door.name = 'door';
  door.userData['buildingId'] = kit.o.id;
  door.position.set(lx, 0, lz);
  door.rotation.y = angle;
  parent.add(door);
  return door;
}

const wallThickness = (o: TownObstacle) => o.wallThickness ?? DEFAULT_THICKNESS;
const wallHeightOf = (o: TownObstacle) => o.wallHeight ?? o.height ?? STYLE_WALL_HEIGHT[o.style ?? 'house'];

function wallColor(kit: Kit): string {
  switch (kit.o.style) {
    case 'tower': case 'church': return kit.p.stone;
    case 'oca': return kit.p.thatch;
    default: return kit.p.wall;
  }
}
function roofColor(kit: Kit): string {
  return kit.o.roofColor ?? (kit.o.style === 'oca' ? kit.p.thatch : kit.p.roof);
}
function floorColor(kit: Kit): string {
  switch (kit.o.style) {
    case 'church': return kit.p.stone;
    case 'oca': return '#7a5a3a';
    default: return kit.p.wood;
  }
}

// ---------------------------------------------------------------- rect

function buildRect(g: THREE.Group, kit: Kit): void {
  const { o, geo } = kit;
  const w = o.w ?? 6;
  const d = o.d ?? 6;
  const t = wallThickness(o);
  const h = wallHeightOf(o);
  const color = wallColor(kit);

  // Door centre in the local frame and the wall it sits on.
  let doorWall: 'x+' | 'x-' | 'z+' | 'z-' | null = null;
  let doorAlong = 0;
  let doorX = 0;
  let doorZ = 0;
  if (o.door) {
    const c = buildingDoorCenter(o);
    [doorX, doorZ] = toLocal(kit, c.x - o.x, c.z - o.z);
    if (Math.abs(Math.abs(doorX) - w / 2) < 1e-3) { doorWall = doorX > 0 ? 'x+' : 'x-'; doorAlong = doorZ; }
    else { doorWall = doorZ > 0 ? 'z+' : 'z-'; doorAlong = doorX; }
  }
  const doorW = o.door?.width ?? 0;
  const doorH = Math.min(h - 0.5, 2.8);

  const walls: Array<{ id: 'x+' | 'x-' | 'z+' | 'z-'; angle: number; len: number }> = [
    { id: 'z+', angle: 0, len: w },
    { id: 'z-', angle: Math.PI, len: w },
    { id: 'x+', angle: Math.PI / 2, len: d - 2 * t },
    { id: 'x-', angle: -Math.PI / 2, len: d - 2 * t },
  ];
  for (const wall of walls) {
    const part: BuildingPart = facesCamera(kit, wall.angle) ? 'wall-front' : 'wall-back';
    const material = kit.partMat(part, color);
    const alongX = wall.id[0] === 'z';
    const offset = (alongX ? d : w) / 2 - t / 2;
    const sign = wall.id[1] === '+' ? 1 : -1;
    // Pieces along the wall: [from, to, y0, y1].
    const pieces: Array<[number, number, number, number]> = [];
    const half = wall.len / 2;
    if (doorWall === wall.id) {
      const a = Math.max(-half, doorAlong - doorW / 2);
      const b = Math.min(half, doorAlong + doorW / 2);
      pieces.push([-half, a, 0, h], [b, half, 0, h], [a, b, doorH, h]);
    } else {
      pieces.push([-half, half, 0, h]);
    }
    for (const [from, to, y0, y1] of pieces) {
      const len = to - from;
      if (len <= 1e-3 || y1 - y0 <= 1e-3) continue;
      const box = geo(new THREE.BoxGeometry(alongX ? len : t, y1 - y0, alongX ? t : len));
      const m = kit.add(g, part, box, material, `wall:${wall.id}`);
      const mid = (from + to) / 2;
      if (alongX) m.position.set(mid, (y0 + y1) / 2, sign * offset); else m.position.set(sign * offset, (y0 + y1) / 2, mid);
    }
    if (doorWall === wall.id) {
      const [dx, dz] = alongX ? [doorAlong, sign * (d / 2)] : [sign * (w / 2), doorAlong];
      rectDoorFrame(kit, doorGroup(kit, g, dx, dz, wall.angle), part, doorW, doorH, t);
    }
  }

  // Floor.
  const floor = kit.add(g, 'floor', geo(new THREE.BoxGeometry(w - 2 * t, 0.06, d - 2 * t)), kit.mat(floorColor(kit)));
  floor.position.y = 0.03;

  // Roof by style, over the walls with an overhang.
  const overhang = 0.4;
  const rw = w + 2 * overhang;
  const rd = d + 2 * overhang;
  const short = Math.min(rw, rd);
  const roofMat = kit.partMat('roof', roofColor(kit), DOUBLE);
  const roof = o.style === 'tavern'
    ? kit.add(g, 'roof', geo(gableRoof(rw, rd, short * 0.5)), roofMat)
    : o.style === 'oca'
      ? kit.add(g, 'roof', geo(gableRoof(rw, rd, short * 0.75)), roofMat)
      : kit.add(g, 'roof', geo(pyramidRoof(rw, rd, short * (o.style === 'church' ? 0.85 : 0.45))), roofMat);
  roof.position.y = h - 0.12;
  if (o.style === 'tavern' || o.style === 'oca') {
    // Close the gable ends under the slopes.
    const alongX = rw >= rd;
    const end = geo(gableEnd(alongX ? d : w, alongX ? rd : rw, short * (o.style === 'oca' ? 0.75 : 0.5)));
    for (const side of [-1, 1]) {
      const angle = alongX ? side * Math.PI / 2 : (side > 0 ? 0 : Math.PI);
      const part: BuildingPart = facesCamera(kit, angle) ? 'wall-front' : 'wall-back';
      const m = kit.add(g, part, end, kit.partMat(part, color, DOUBLE), 'gable-end');
      m.position.y = h - 0.12;
      if (alongX) { m.rotation.y = Math.PI / 2; m.position.x = side * (w / 2 - t / 2); } else m.position.z = side * (d / 2 - t / 2);
    }
  }

  const shell: RectShell = { w, d, t, h, doorWall: doorWall ?? 'z+', doorAlong, doorW, doorH, roofH: o.style === 'church' ? short * 0.85 : short * 0.5 };
  if (o.style === 'tavern') furnishTavern(kit, g, shell);
  else if (o.style === 'church') furnishChurch(kit, g, shell);
}

// ---------------------------------------------------------------- furnished rect styles (Sierra)

type WallId = 'x+' | 'x-' | 'z+' | 'z-';
interface RectShell { w: number; d: number; t: number; h: number; doorWall: WallId; doorAlong: number; doorW: number; doorH: number; roofH: number }
const WALL_ANGLE: Record<WallId, number> = { 'z+': 0, 'x+': Math.PI / 2, 'z-': Math.PI, 'x-': -Math.PI / 2 };

/** The wall at a local angle (0 = +z, π/2 = +x). */
function wallAt(angle: number): WallId {
  const k = ((Math.round(angle / (Math.PI / 2)) % 4) + 4) % 4;
  return (['z+', 'x+', 'z-', 'x-'] as const)[k];
}

/**
 * A wall's frame: `at(along, y, out)` is a point on its outer face (out > 0 outside, < 0 inside); a mesh with
 * rotation.y = `angle` has its +z pointing out of the wall and its +x along it.
 */
function wallFrame(kit: Kit, s: RectShell, id: WallId) {
  const angle = WALL_ANGLE[id];
  const n = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
  const along = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle));
  const half = (id[0] === 'z' ? s.d : s.w) / 2;
  const len = id[0] === 'z' ? s.w : s.d;
  const part: BuildingPart = facesCamera(kit, angle) ? 'wall-front' : 'wall-back';
  const at = (a: number, y: number, out: number) => n.clone().multiplyScalar(half + out).addScaledVector(along, a).setY(y);
  /** The door's centre along this wall (RectShell.doorAlong is a raw local x or z). */
  const doorA = s.doorAlong * (id[0] === 'z' ? along.x : along.z);
  return { id, angle, n, along, half, len, part, at, doorA };
}

/** Adds a box to `parent` at `pos`, turned by `angle` about y. */
function box(kit: Kit, parent: THREE.Object3D, part: BuildingPart, size: [number, number, number], material: THREE.Material, pos: THREE.Vector3, angle: number, name: string): THREE.Mesh {
  const m = kit.add(parent, part, kit.geo(new THREE.BoxGeometry(...size)), material, name);
  m.position.copy(pos);
  m.rotation.y = angle;
  return m;
}

/**
 * Tavern: half-timbered walls; inside, a long counter with stools before the back wall, a shelf of bottles
 * behind it and barrels at one end; a serving hatch on the wall to the right of the door (seen from outside:
 * Sierra's bar opens it towards the square) and a hanging sign with a mug beside the door.
 */
function furnishTavern(kit: Kit, g: THREE.Group, s: RectShell): void {
  const door = wallFrame(kit, s, s.doorWall);
  const back = wallFrame(kit, s, wallAt(door.angle + Math.PI));
  const right = wallFrame(kit, s, wallAt(door.angle + Math.PI / 2));
  // Half-timbering: dark beams on every wall's outer face (a sill, a beam over the door line, the top plate, posts).
  for (const id of ['z+', 'z-', 'x+', 'x-'] as const) {
    const f = wallFrame(kit, s, id);
    const beam = kit.partMat(f.part, '#4a3424');
    const len = f.len;
    for (const y of [s.doorH + 0.25, s.h - 0.12]) box(kit, g, f.part, [len, 0.16, 0.08], beam, f.at(0, y, 0.04), f.angle, 'timber');
    if (id !== s.doorWall) box(kit, g, f.part, [len, 0.16, 0.08], beam, f.at(0, 0.3, 0.04), f.angle, 'timber');
    const posts = Math.max(2, Math.round(len / 1.8) + 1);
    for (let i = 0; i < posts; i++) {
      const a = -len / 2 + 0.1 + ((len - 0.2) * i) / (posts - 1);
      if (id === s.doorWall && Math.abs(a - f.doorA) < s.doorW / 2 + 0.3) continue;
      box(kit, g, f.part, [0.14, s.h - 0.1, 0.08], beam, f.at(a, (s.h - 0.1) / 2, 0.04), f.angle, 'timber');
      // A brace between posts on the upper storey.
      if (i < posts - 1 && i % 2 === 0) {
        const brace = box(kit, g, f.part, [Math.hypot((len - 0.2) / (posts - 1), s.h - s.doorH - 0.6) * 0.9, 0.1, 0.06], beam, f.at(a + (len - 0.2) / (posts - 1) / 2, (s.doorH + 0.35 + s.h - 0.2) / 2, 0.05), f.angle, 'timber');
        brace.rotateZ(Math.atan2(s.h - s.doorH - 0.6, (len - 0.2) / (posts - 1)));
      }
    }
  }
  // Interior, from the back wall inwards.
  const wood = kit.mat('#7a4e2c'), dark = kit.mat('#4a3020');
  const inner = -(s.t + 0.05);
  const counterLen = Math.max(2, back.len * 0.55);
  box(kit, g, 'interior', [counterLen, 1.05, 0.6], wood, back.at(0, 0.525, inner - 1.3), back.angle, 'counter');
  box(kit, g, 'interior', [counterLen + 0.1, 0.06, 0.7], dark, back.at(0, 1.08, inner - 1.3), back.angle, 'counter-top');
  const stoolGeo = kit.geo(new THREE.CylinderGeometry(0.2, 0.18, 0.7, 8));
  for (let i = 0; i < 3; i++) {
    const m = kit.add(g, 'interior', stoolGeo, wood, 'stool');
    m.position.copy(back.at(-counterLen / 3 + (i * counterLen) / 3, 0.35, inner - 2.0));
  }
  for (const y of [1.45, 2.05]) box(kit, g, 'interior', [counterLen, 0.06, 0.3], dark, back.at(0, y, inner - 0.15), back.angle, 'shelf');
  const bottleGeo = kit.geo(new THREE.CylinderGeometry(0.05, 0.06, 0.3, 6));
  const glass = ['#3f7a4a', '#7a4a2a', '#9a8a4a', '#4a5a8a'];
  for (const [row, y] of [1.63, 2.23].entries()) {
    for (let i = 0; i < 7; i++) {
      const m = kit.add(g, 'interior', bottleGeo, kit.mat(glass[(i + row) % glass.length], { roughness: 0.3 }), 'bottle');
      m.position.copy(back.at(-counterLen / 2 + 0.25 + (i * (counterLen - 0.5)) / 6, y, inner - 0.15));
    }
  }
  const barrelGeo = kit.geo(new THREE.CylinderGeometry(0.42, 0.42, 0.95, 10));
  const end = back.len / 2 - 0.75;
  for (const [a, out, y] of [[end, inner - 0.6, 0.475], [end, inner - 1.5, 0.475], [end - 0.05, inner - 1.05, 1.42]] as const) {
    const m = kit.add(g, 'interior', barrelGeo, kit.mat('#8a5a32'), 'barrel');
    m.position.copy(back.at(a, y, out));
  }
  // Serving hatch: a dark opening with a frame, a ledge and an awning, on the wall right of the door.
  const hatch = kit.partMat(right.part, '#2a1e16');
  const frame = kit.partMat(right.part, '#4a3424');
  box(kit, g, right.part, [1.8, 1.0, 0.06], hatch, right.at(0, 1.55, 0.03), right.angle, 'serving-hatch');
  box(kit, g, right.part, [2.0, 0.1, 0.4], frame, right.at(0, 1.02, 0.2), right.angle, 'hatch-ledge');
  for (const a of [-0.95, 0.95]) box(kit, g, right.part, [0.12, 1.1, 0.1], frame, right.at(a, 1.55, 0.06), right.angle, 'hatch-frame');
  const awning = box(kit, g, right.part, [2.3, 0.06, 0.9], kit.partMat(right.part, '#b8473a', DOUBLE), right.at(0, 2.3, 0.4), right.angle, 'hatch-awning');
  awning.rotateX(0.35);
  // Hanging sign with a mug, beside the door.
  const side = door.doorA + s.doorW / 2 + 0.45;
  box(kit, g, door.part, [0.08, 0.08, 0.8], frame, door.at(side, s.doorH + 0.55, 0.4), door.angle, 'sign-bracket');
  box(kit, g, door.part, [0.06, 0.55, 0.6], kit.partMat(door.part, '#c9a06a'), door.at(side, s.doorH + 0.2, 0.5), door.angle, 'tavern-sign');
  for (const dx of [-0.05, 0.05]) {
    const mug = kit.add(g, door.part, kit.geo(new THREE.CylinderGeometry(0.09, 0.08, 0.2, 8)), kit.partMat(door.part, '#e8d8a8'), 'sign-mug');
    mug.position.copy(door.at(side, s.doorH + 0.2, 0.5)).addScaledVector(door.along, dx);
  }
}

/**
 * Church: a bell tower inside the footprint at a back corner of the screen-north wall (it never hides the
 * square), stained glass on the side walls, pews either side of an aisle towards the altar and its candles,
 * and wide steps before the door.
 */
function furnishChurch(kit: Kit, g: THREE.Group, s: RectShell): void {
  const door = wallFrame(kit, s, s.doorWall);
  // The wall facing screen north: world (-1, -1) in the local frame.
  const [nx, nz] = toLocal(kit, -1, -1);
  const north = (['z+', 'z-', 'x+', 'x-'] as const).map(id => wallFrame(kit, s, id)).sort((a, b) => (b.n.x * nx + b.n.z * nz) - (a.n.x * nx + a.n.z * nz))[0];
  const stone = kit.p.stone;
  const towerW = 2.8;
  const towerH = s.h + s.roofH + 1.2;
  const towerAt = north.at(-(north.len / 2 - towerW / 2 - 0.1), 0, -(towerW / 2));
  const towerMat = kit.partMat('wall-back', stone);
  const body = box(kit, g, 'wall-back', [towerW, towerH, towerW], towerMat, towerAt.clone().setY(towerH / 2), north.angle, 'bell-tower');
  void body;
  const belfryY = towerH + 0.9;
  for (const [ax, az] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const pillar = box(kit, g, 'wall-back', [0.45, 1.8, 0.45], towerMat, towerAt.clone().setY(belfryY), north.angle, 'belfry-pillar');
    pillar.translateX(ax * (towerW / 2 - 0.22)); pillar.translateZ(az * (towerW / 2 - 0.22));
  }
  const cap = kit.add(g, 'wall-back', kit.geo(pyramidRoof(towerW + 0.5, towerW + 0.5, 2.4)), kit.partMat('wall-back', roofColor(kit), DOUBLE), 'belfry-roof');
  cap.position.copy(towerAt).setY(towerH + 1.8);
  cap.rotation.y = north.angle;
  // The bell hangs from a pivot under the belfry roof: town-world swings it (church-bell.ts) when it strikes the hours.
  const pivot = new THREE.Group();
  pivot.name = CHURCH_BELL_PIVOT;
  pivot.position.copy(towerAt).setY(belfryY + 0.62);
  pivot.rotation.y = north.angle;
  g.add(pivot);
  const bellMat = kit.partMat('wall-back', '#c9993a', { metalness: 0.6, roughness: 0.35, side: THREE.DoubleSide });
  kit.add(pivot, 'wall-back', kit.geo(new THREE.CylinderGeometry(0.25, 0.55, 0.8, 12, 1, true)), bellMat, 'church-bell').position.y = -0.52;
  kit.add(pivot, 'wall-back', kit.geo(new THREE.SphereGeometry(0.25, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)), bellMat, 'church-bell-crown').position.y = -0.12;
  kit.add(pivot, 'wall-back', kit.geo(new THREE.SphereGeometry(0.1, 8, 6)), kit.partMat('wall-back', '#6b5530', { metalness: 0.4 }), 'church-bell-clapper').position.y = -0.82;
  // Stained glass: two windows on each wall beside the door wall, inside and out.
  const colours = ['#d94a4a', '#4a7ad9', '#e8c040', '#5aa86a'];
  for (const id of [wallAt(door.angle + Math.PI / 2), wallAt(door.angle - Math.PI / 2)]) {
    const f = wallFrame(kit, s, id);
    for (const a of [-f.len * 0.22, f.len * 0.22]) {
      for (const out of [0.03, -s.t - 0.03]) {
        box(kit, g, f.part, [1.1, 2.1, 0.05], kit.partMat(f.part, '#6a6458'), f.at(a, s.h * 0.55, out), f.angle, 'window-frame');
        colours.forEach((c, k) => {
          const pane = box(kit, g, f.part, [0.42, 0.85, 0.06], kit.partMat(f.part, c, { emissive: c, emissiveIntensity: 0.65 }), f.at(a + (k % 2 ? 0.22 : -0.22), s.h * 0.55 + (k < 2 ? 0.45 : -0.45), out + Math.sign(out) * 0.012), f.angle, 'stained-glass');
          void pane;
        });
      }
    }
  }
  // Pews in rows either side of the aisle (door → altar), the altar and candles before the back wall.
  const back = wallFrame(kit, s, wallAt(door.angle + Math.PI));
  const depth = door.half + back.half - 2 * s.t;
  const pewWood = kit.mat('#7a5232');
  const pewLen = Math.max(1, (back.len - 2 * s.t - s.doorW - 1.2) / 2);
  const rows = Math.max(1, Math.floor((depth - 4.2) / 1.1));
  for (let r = 0; r < rows; r++) {
    const fromDoor = 1.6 + r * 1.1;
    for (const side of [-1, 1]) {
      const along = door.doorA + side * (s.doorW / 2 + 0.3 + pewLen / 2);
      const pos = door.at(along, 0.25, -s.t - fromDoor);
      box(kit, g, 'interior', [pewLen, 0.08, 0.45], pewWood, pos.clone().setY(0.45), door.angle, 'pew');
      box(kit, g, 'interior', [pewLen, 0.45, 0.06], pewWood, door.at(along, 0.75, -s.t - fromDoor - 0.22), door.angle, 'pew-back');
      box(kit, g, 'interior', [pewLen, 0.45, 0.06], pewWood, door.at(along, 0.22, -s.t - fromDoor + 0.18), door.angle, 'pew-foot');
    }
  }
  box(kit, g, 'interior', [2.2, 1.0, 0.9], kit.mat('#e8e0cc'), back.at(0, 0.5, -s.t - 1.0), back.angle, 'altar');
  box(kit, g, 'interior', [2.3, 0.04, 1.0], kit.mat('#a83a3a'), back.at(0, 1.02, -s.t - 1.0), back.angle, 'altar-cloth');
  const candleGeo = kit.geo(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 6));
  const flameGeo = kit.geo(new THREE.ConeGeometry(0.035, 0.1, 5));
  const flame = kit.mat('#ffd27a', { emissive: '#ffb040', emissiveIntensity: 1.2, toneMapped: false });
  const candles: Array<[number, number, number]> = [[-0.7, 1.19, -1.0], [0, 1.19, -1.0], [0.7, 1.19, -1.0], [-1.6, 1.25, -1.4], [1.6, 1.25, -1.4]];
  for (const [a, y, out] of candles) {
    const c = kit.add(g, 'interior', candleGeo, kit.mat('#f4ecd8'), 'candle');
    c.position.copy(back.at(a, y, -s.t + out));
    const f = kit.add(g, 'interior', flameGeo, flame, 'candle-flame');
    f.position.copy(back.at(a, y + 0.2, -s.t + out));
    if (y > 1.2) {
      const stand = kit.add(g, 'interior', kit.geo(new THREE.CylinderGeometry(0.05, 0.12, 1.1, 6)), kit.mat('#3a3a40', { metalness: 0.5 }), 'candle-stand');
      stand.position.copy(back.at(a, 0.55, -s.t + out));
    }
  }
  // Wide steps before the door.
  const steps = kit.mat(kit.p.stone);
  box(kit, g, 'floor', [s.doorW + 2.6, 0.16, 1.5], steps, door.at(door.doorA, 0.08, 0.75), door.angle, 'church-steps');
  box(kit, g, 'floor', [s.doorW + 1.6, 0.16, 0.8], steps, door.at(door.doorA, 0.24, 0.4), door.angle, 'church-steps');
}

/** Two jambs and a lintel (wood) round the door gap, in the door group's frame. */
function rectDoorFrame(kit: Kit, door: THREE.Group, part: BuildingPart, width: number, height: number, t: number): void {
  const wood = kit.partMat(part, kit.p.wood);
  const jamb = kit.geo(new THREE.BoxGeometry(0.18, height, t + 0.08));
  for (const side of [-1, 1]) kit.add(door, part, jamb, wood, 'door-jamb').position.set(side * (width / 2 + 0.09), height / 2, -t / 2);
  kit.add(door, part, kit.geo(new THREE.BoxGeometry(width + 0.36, 0.2, t + 0.08)), wood, 'door-lintel').position.set(0, height + 0.1, -t / 2);
}

function flatTriangles(positions: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Four slopes to one apex over a w×d rectangle (base at y = 0). */
function pyramidRoof(w: number, d: number, h: number): THREE.BufferGeometry {
  const a = w / 2;
  const b = d / 2;
  const c = [[-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b]];
  const apex = [0, h, 0];
  const tris: number[][] = [];
  for (let i = 0; i < 4; i++) tris.push(c[i], apex, c[(i + 1) % 4]);
  return flatTriangles(tris.flat());
}

/** Two slopes meeting at a ridge along the longer side (open ends). */
function gableRoof(w: number, d: number, h: number): THREE.BufferGeometry {
  const alongX = w >= d;
  const a = (alongX ? w : d) / 2;
  const b = (alongX ? d : w) / 2;
  const P = (u: number, y: number, v: number) => (alongX ? [u, y, v] : [v, y, u]);
  const c1 = P(-a, 0, -b), c2 = P(a, 0, -b), c3 = P(a, 0, b), c4 = P(-a, 0, b);
  const r1 = P(-a, h, 0), r2 = P(a, h, 0);
  return flatTriangles([c1, r1, r2, c1, r2, c2, c3, r2, r1, c3, r1, c4].flat());
}

/** Triangle closing a gable end (XY plane, x across `span`), shaped to the roof slope over `roofSpan`. */
function gableEnd(span: number, roofSpan: number, roofH: number): THREE.BufferGeometry {
  const half = span / 2;
  const at = (x: number) => roofH * (1 - Math.abs(x) / (roofSpan / 2)) - 0.03;
  return flatTriangles([-half, 0, 0, half, 0, 0, half, at(half), 0, -half, 0, 0, half, at(half), 0, 0, at(0), 0, -half, 0, 0, 0, at(0), 0, -half, at(-half), 0]);
}

// ---------------------------------------------------------------- round

interface Arc { a0: number; a1: number }

/** Local angles (rad, 0 = +z) of the camera-side half circle: world angles (-45°, 135°). */
function frontArc(kit: Kit): Arc {
  return { a0: -Math.PI / 4 - kit.rot, a1: (3 * Math.PI) / 4 - kit.rot };
}

/**
 * One slice of a hollow, possibly tapering shell between angles and heights:
 * an outer and an inner open cylinder (double-sided material).
 */
function shellSlice(
  kit: Kit, parent: THREE.Object3D, part: BuildingPart, material: THREE.Material,
  outer: { r0: number; r1: number }, t: number, y0: number, y1: number, outerArc: Arc, innerArc: Arc = outerArc,
): void {
  const h = y1 - y0;
  if (h <= 1e-3) return;
  for (const [arc, rb, rt, name] of [[outerArc, outer.r0, outer.r1, 'shell-outer'], [innerArc, outer.r0 - t, outer.r1 - t, 'shell-inner']] as const) {
    const len = arc.a1 - arc.a0;
    if (len <= 1e-4) continue;
    const segs = Math.max(2, Math.round((ROUND_SEGMENTS * len) / (2 * Math.PI)));
    const m = kit.add(parent, part, kit.geo(new THREE.CylinderGeometry(rt, rb, h, segs, 1, true, arc.a0, len)), material, name);
    m.position.y = y0 + h / 2;
  }
}

/** Flat ring sector (top of a cut shell) at height y between radii. */
function ringCap(kit: Kit, parent: THREE.Object3D, part: BuildingPart, material: THREE.Material, ri: number, ro: number, y: number, arc: Arc): void {
  const len = arc.a1 - arc.a0;
  const segs = Math.max(2, Math.round((ROUND_SEGMENTS * len) / (2 * Math.PI)));
  // RingGeometry angle a (from +x, CCW in XY) lands at local angle θ = π/2 - a after rotation.x = +π/2.
  const m = kit.add(parent, part, kit.geo(new THREE.RingGeometry(ri, ro, segs, 1, Math.PI / 2 - arc.a1, len)), material, 'shell-cap');
  m.rotation.x = Math.PI / 2;
  m.position.y = y;
}

function buildRound(g: THREE.Group, kit: Kit): void {
  const { o } = kit;
  const r = o.r ?? 4;
  const t = wallThickness(o);
  const h = wallHeightOf(o);
  const tower = o.style === 'tower';
  const color = wallColor(kit);
  const front = frontArc(kit);
  const back: Arc = { a0: front.a1, a1: front.a0 + 2 * Math.PI };
  const doorWidth = o.door?.width ?? 0;
  const doorAngle = o.door ? (o.door.angleDeg * Math.PI) / 180 - kit.rot : 0;
  // Bring the door angle into the front arc's range.
  const delta = o.door ? front.a0 + ((((doorAngle - front.a0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) : 0;
  const gapOuter = o.door ? Math.asin(Math.min(1, doorWidth / 2 / r)) : 0;
  const gapInner = o.door ? Math.asin(Math.min(1, doorWidth / 2 / (r - t))) : 0;
  const doorSpring = tower ? 2.4 : Math.min(h - 0.5, 2.6);
  const doorTop = tower ? doorSpring + doorWidth / 2 : doorSpring;

  // Tiers: the tower tapers in three stretches; other round buildings are one straight wall.
  const radii = tower ? [r, r * 0.86, r * 0.74] : [r];
  const tierH = h / radii.length;
  const frontMat = kit.partMat('wall-front', color, DOUBLE);
  const backMat = kit.partMat('wall-back', color, DOUBLE);
  const baseMat = kit.partMat('wall-base', color, DOUBLE);
  const radiusAt = (i: number, y: number) => {
    const r0 = radii[i];
    const r1 = radii[i + 1] ?? (tower ? r0 * 0.96 : r0);
    return r0 + (r1 - r0) * ((y - tierH * i) / tierH);
  };
  const slice = (part: BuildingPart, material: THREE.Material, i: number, y0: number, y1: number, outerArc: Arc, innerArc?: Arc) =>
    shellSlice(kit, g, part, material, { r0: radiusAt(i, y0), r1: radiusAt(i, y1) }, t, y0, y1, outerArc, innerArc);

  radii.forEach((_, i) => {
    const y0 = tierH * i;
    const y1 = tierH * (i + 1);
    slice('wall-back', backMat, i, y0, y1, back);
    if (i === 0 && o.door) {
      const leftO: Arc = { a0: front.a0, a1: delta - gapOuter };
      const leftI: Arc = { a0: front.a0, a1: delta - gapInner };
      const rightO: Arc = { a0: delta + gapOuter, a1: front.a1 };
      const rightI: Arc = { a0: delta + gapInner, a1: front.a1 };
      const overO: Arc = { a0: delta - gapOuter, a1: delta + gapOuter };
      const overI: Arc = { a0: delta - gapInner, a1: delta + gapInner };
      const split = tower ? TOWER_BASE_HEIGHT : 0;
      if (tower) {
        slice('wall-base', baseMat, i, 0, split, leftO, leftI);
        slice('wall-base', baseMat, i, 0, split, rightO, rightI);
        // Top of the base, seen from above once the shell over it dissolves.
        const rb = radiusAt(0, split);
        ringCap(kit, g, 'wall-base', baseMat, rb - t, rb, split, leftO);
        ringCap(kit, g, 'wall-base', baseMat, rb - t, rb, split, rightO);
      }
      slice('wall-front', frontMat, i, split, y1, leftO, leftI);
      slice('wall-front', frontMat, i, split, y1, rightO, rightI);
      slice('wall-front', frontMat, i, doorTop, y1, overO, overI);
    } else {
      slice('wall-front', frontMat, i, y0, y1, front);
    }
    if (tower) {
      // Stone band at the top of each stretch, split like the shell.
      const rb = radiusAt(i, y1 - 0.01) + 0.15;
      for (const [part, material, arc] of [['wall-back', backMat, back], ['wall-front', frontMat, front]] as const) {
        const len = arc.a1 - arc.a0;
        const band = kit.add(g, part, kit.geo(new THREE.CylinderGeometry(rb, rb, 0.5, Math.max(2, Math.round((ROUND_SEGMENTS * len) / (2 * Math.PI))), 1, true, arc.a0, len)), material, 'band');
        band.position.y = y1 - 0.25;
      }
    }
  });

  // Door: frame at the outer wall on the door axis.
  if (o.door) {
    const door = doorGroup(kit, g, Math.sin(delta) * r, Math.cos(delta) * r, delta);
    if (tower) towerDoor(kit, door, doorWidth, doorSpring, t);
    else rectDoorFrame(kit, door, 'wall-front', doorWidth, doorSpring, t);
  }

  if (tower) {
    buildTowerTop(kit, g, radiusAt(2, h), h);
    buildTowerInterior(kit, g, r - t, front);
  } else {
    const floor = kit.add(g, 'floor', kit.geo(new THREE.CylinderGeometry(r - t, r - t, 0.06, 16)), kit.mat(floorColor(kit)));
    floor.position.y = 0.03;
    if (o.style === 'oca') { buildOca(kit, g, r, t, h, front, o.door ? { angle: delta, gap: gapOuter } : null); return; }
    const roofH = o.style === 'church' ? r * 1.2 : r * 0.7;
    const roof = kit.add(g, 'roof', kit.geo(new THREE.ConeGeometry(r + 0.5, roofH, 16)), kit.partMat('roof', roofColor(kit), DOUBLE));
    roof.position.y = h - 0.12 + roofH / 2;
  }
}

/** Arched opening: jambs (split at 1 m like the shell), a spandrel filling the arch and a stone archivolt. */
function towerDoor(kit: Kit, door: THREE.Group, width: number, spring: number, t: number): void {
  const stone = kit.p.stone;
  const depth = t + 0.12;
  const base = Math.min(TOWER_BASE_HEIGHT, spring);
  for (const side of [-1, 1]) {
    const x = side * (width / 2 + 0.12);
    kit.add(door, 'wall-base', kit.geo(new THREE.BoxGeometry(0.24, base, depth)), kit.partMat('wall-base', stone), 'door-jamb').position.set(x, base / 2, -t / 2);
    kit.add(door, 'wall-front', kit.geo(new THREE.BoxGeometry(0.24, spring - base, depth)), kit.partMat('wall-front', stone), 'door-jamb').position.set(x, base + (spring - base) / 2, -t / 2);
  }
  const half = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-half - 0.24, spring);
  shape.lineTo(-half - 0.24, spring + half + 0.3);
  shape.lineTo(half + 0.24, spring + half + 0.3);
  shape.lineTo(half + 0.24, spring);
  shape.lineTo(half, spring);
  shape.absarc(0, spring, half, 0, Math.PI, false);
  shape.lineTo(-half - 0.24, spring);
  const spandrel = kit.add(door, 'wall-front', kit.geo(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 })), kit.partMat('wall-front', stone, DOUBLE), 'door-arch');
  spandrel.position.z = -t - 0.06;
  const archivolt = kit.add(door, 'wall-front', kit.geo(new THREE.TorusGeometry(half + 0.12, 0.14, 4, 8, Math.PI)), kit.partMat('wall-front', kit.p.wall), 'door-archivolt');
  archivolt.position.set(0, spring, 0.1);
}

/** Cap and merlons at the very top (never on screen, but it closes the shell for the shadows). */
function buildTowerTop(kit: Kit, g: THREE.Group, topR: number, h: number): void {
  const roofMat = kit.partMat('roof', kit.p.stone);
  kit.add(g, 'roof', kit.geo(new THREE.CylinderGeometry(topR + 0.2, topR + 0.2, 0.6, ROUND_SEGMENTS)), roofMat, 'cap').position.y = h - 0.3;
  const merlon = kit.geo(new THREE.BoxGeometry(0.8, 1.2, 0.8));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    kit.add(g, 'roof', merlon, roofMat, 'merlon').position.set(Math.sin(a) * (topR - 0.4), h + 0.6, Math.cos(a) * (topR - 0.4));
  }
}

/** Plank floor, a decorative spiral stair on the back wall, barrels and crates, a brazier with its warm light. */
function buildTowerInterior(kit: Kit, g: THREE.Group, ri: number, front: Arc): void {
  const { p, geo } = kit;
  const back = front.a1 + Math.PI / 2; // centre of the back half (world 225°)
  const at = (angle: number, radius: number): [number, number] => [Math.sin(angle) * radius, Math.cos(angle) * radius];
  const interior = (geometry: THREE.BufferGeometry, material: THREE.Material, name: string) => {
    const m = kit.add(g, 'interior', geometry, material, name);
    m.userData['noShadow'] = true;
    return m;
  };

  // Planks across the disc, two alternating shades.
  const plankW = 0.9;
  const count = Math.ceil((2 * ri) / plankW);
  const shades = [kit.mat(p.wood), kit.mat(`#${new THREE.Color(p.wood).offsetHSL(0, 0, -0.05).getHexString()}`)];
  for (let i = 0; i < count; i++) {
    const u = -ri + plankW * (i + 0.5);
    const len = 2 * Math.sqrt(Math.max(0, ri * ri - u * u));
    if (len < 0.2) continue;
    const plank = kit.add(g, 'floor', geo(new THREE.BoxGeometry(plankW - 0.03, 0.06, len)), shades[i % 2], 'plank');
    plank.position.set(u, 0.03, 0);
  }

  // Spiral stair along the back wall only (it never stands between the camera and the floor).
  const steps = 16;
  const sweep = (160 * Math.PI) / 180;
  const stepAngle = sweep / steps;
  const tread = geo(new THREE.BoxGeometry(ri * stepAngle * 1.05, 0.22, 1));
  for (let i = 0; i < steps; i++) {
    const a = back - sweep / 2 + stepAngle * (i + 0.5);
    const [x, z] = at(a, ri - 0.5);
    const step = interior(tread, kit.mat(p.stone), 'stair-step');
    step.position.set(x, 0.32 * (i + 1) - 0.11, z);
    step.rotation.y = a;
  }

  // Barrels and crates in the back half, inside the stair's ring.
  const barrel = geo(new THREE.CylinderGeometry(0.42, 0.42, 0.95, 10));
  const crate = geo(new THREE.BoxGeometry(0.8, 0.8, 0.8));
  for (const [offset, kind] of [[-0.75, 'barrel'], [-0.55, 'barrel'], [0.55, 'crate'], [0.8, 'crate']] as const) {
    const [x, z] = at(back + offset, ri - 2);
    const m = kind === 'barrel'
      ? interior(barrel, kit.mat(p.wood), 'barrel')
      : interior(crate, kit.mat(`#${new THREE.Color(p.wood).offsetHSL(0, -0.05, 0.08).getHexString()}`), 'crate');
    m.position.set(x, kind === 'barrel' ? 0.475 : 0.4, z);
    m.rotation.y = back + offset;
  }

  // Brazier: an iron bowl on a stand, glowing coals, small flames (named `flame`, so town-world animates them) and one warm light.
  const [bx, bz] = at(back, ri * 0.35);
  const iron = kit.mat('#3a3430', { metalness: 0.5, roughness: 0.6 });
  interior(geo(new THREE.CylinderGeometry(0.12, 0.22, 0.8, 6)), iron, 'brazier-stand').position.set(bx, 0.4, bz);
  interior(geo(new THREE.CylinderGeometry(0.55, 0.32, 0.3, 10)), iron, 'brazier-bowl').position.set(bx, 0.95, bz);
  const coal = interior(geo(new THREE.DodecahedronGeometry(0.42, 0)), kit.mat('#ff5a1a', { emissive: '#ff4a10', emissiveIntensity: 1.4 }), 'brazier-coals');
  coal.position.set(bx, 1.05, bz);
  coal.scale.y = 0.35;
  for (const [color, radius, height, fx, fz] of [['#ff8a2e', 0.26, 0.7, 0, 0], ['#ffd34a', 0.15, 0.45, 0.1, -0.06]] as const) {
    const flameGeo = geo(new THREE.ConeGeometry(radius, height, 6));
    flameGeo.translate(0, height / 2, 0);
    const flame = interior(flameGeo, kit.mat(color, { emissive: color, emissiveIntensity: 0.9, roughness: 1, toneMapped: false }), 'flame');
    flame.position.set(bx + fx, 1.1, bz + fz);
  }
  const light = new THREE.PointLight('#ffb060', 40, 11, 1.6);
  light.name = BUILDING_BRAZIER_LIGHT;
  light.castShadow = false;
  light.position.set(bx, 1.6, bz);
  g.add(light);
}

// ---------------------------------------------------------------- oca

/** Merges parts (UVs dropped, all non-indexed) into one geometry and frees the parts. */
function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map(p => { const g = p.index ? p.toNonIndexed() : p; g.deleteAttribute('uv'); return g; });
  const out = mergeGeometries(flat)!;
  for (const p of [...parts, ...flat]) if (p !== out) p.dispose();
  return out;
}

/** Bakes a per-vertex colour (base colour times `shade(position)`). */
function tinted(g: THREE.BufferGeometry, color: string, shade: (p: THREE.Vector3) => number): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  if (flat !== g) g.dispose();
  const pos = flat.getAttribute('position');
  const base = new THREE.Color(color);
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const l = shade(v.fromBufferAttribute(pos, i));
    colors.set([base.r * l, base.g * l, base.b * l], i * 3);
  }
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return flat;
}

/**
 * The Pajé's oca (round, `style: 'oca'`): a layered thatch dome over a low wall ringed by vertical poles, leaf
 * bundles hanging under the eaves, and a few things of daily life inside (hammock, baskets, clay pots, a mat).
 * The Pajé's own table, gourds and herbs come with his NPC visual (npc-visuals), standing at the back facing
 * the door, so the furniture here keeps clear of that corner and of the walk-in strip from the door.
 */
function buildOca(kit: Kit, g: THREE.Group, r: number, t: number, h: number, front: Arc, door: { angle: number; gap: number } | null): void {
  const { p } = kit;
  const ri = r - t;
  const doorAngle = door?.angle ?? Math.PI / 4;
  const at = (angle: number, radius: number): [number, number] => [Math.sin(angle) * radius, Math.cos(angle) * radius];
  const inFront = (a: number) => {
    const u = (((a - front.a0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    return u < front.a1 - front.a0;
  };
  const interior = (geometry: THREE.BufferGeometry, material: THREE.Material, name: string) => {
    const m = kit.add(g, 'interior', kit.geo(geometry), material, name);
    m.userData['noShadow'] = true;
    return m;
  };
  const vertexColored = { vertexColors: true } as const;

  // Thatch dome: a squashed half sphere from just under the wall top, banded like layered palm thatch, a knot on top.
  const domeR = r + 0.55;
  const domeH = r * 0.95;
  const shell = new THREE.SphereGeometry(domeR, 18, 7, 0, Math.PI * 2, 0, Math.PI / 2);
  shell.scale(1, domeH / domeR, 1);
  shell.translate(0, h - 0.3, 0);
  const knot = new THREE.ConeGeometry(0.5, 0.9, 7);
  knot.translate(0, h - 0.3 + domeH + 0.3, 0);
  const dome = tinted(merged([shell, knot]), p.thatch, (v) => {
    const band = Math.floor((v.y - h) / 0.55);
    return (band % 2 ? 0.82 : 1) * (0.78 + 0.22 * Math.min(1, Math.max(0, (v.y - h) / domeH))) + 0.04 * Math.sin(Math.atan2(v.x, v.z) * 23);
  });
  kit.add(g, 'roof', kit.geo(dome), kit.partMat('roof', '#ffffff', { ...vertexColored, side: THREE.DoubleSide }), 'oca-dome');

  // Vertical poles round the wall, split like the shell (camera side dissolves on reveal), none across the door.
  const poles: Record<'wall-front' | 'wall-back', THREE.BufferGeometry[]> = { 'wall-front': [], 'wall-back': [] };
  const count = Math.round((2 * Math.PI * r) / 0.55);
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2;
    if (door && Math.abs(Math.atan2(Math.sin(a - door.angle), Math.cos(a - door.angle))) < door.gap + 0.12) continue;
    const ph = h + 0.15 + 0.12 * Math.sin(k * 2.7);
    const pole = new THREE.CylinderGeometry(0.07, 0.09, ph, 5);
    const [x, z] = at(a, r + 0.04);
    pole.translate(x, ph / 2, z);
    poles[inFront(a) ? 'wall-front' : 'wall-back'].push(pole);
  }
  for (const part of ['wall-front', 'wall-back'] as const) {
    if (poles[part].length) kit.add(g, part, kit.geo(merged(poles[part])), kit.partMat(part, kit.p.wood), 'oca-poles');
  }

  // Leaf bundles hanging under the eaves, all round inside the wall.
  const bundles: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 9; k++) {
    const a = doorAngle + 0.5 + (k / 9) * (2 * Math.PI - 1);
    const [x, z] = at(a, ri - 0.35);
    const cone = new THREE.ConeGeometry(0.22, 0.75, 5);
    cone.rotateX(Math.PI);
    cone.translate(x, h - 0.45, z);
    bundles.push(tinted(cone, '#5c7a3a', (v) => 0.7 + 0.3 * Math.min(1, Math.max(0, (v.y - (h - 0.85)) / 0.75)) + 0.08 * (k % 3)));
  }
  interior(merged(bundles), kit.mat('#ffffff', vertexColored), 'oca-leaf-bundles');

  // Hammock across one side wall: two posts and a sagging cloth.
  const side = doorAngle + Math.PI / 2;
  const [hx, hz] = at(side, ri - 1);
  const across = side + Math.PI / 2;
  const posts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const post = new THREE.CylinderGeometry(0.08, 0.1, 1.5, 5);
    post.translate(hx + Math.sin(across) * 1.25 * s, 0.75, hz + Math.cos(across) * 1.25 * s);
    posts.push(post);
  }
  interior(merged(posts), kit.mat(p.wood), 'oca-hammock-posts');
  const cloth = new THREE.SphereGeometry(1, 10, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  cloth.scale(1.2, 0.35, 0.42);
  cloth.rotateY(across - Math.PI / 2);
  cloth.translate(hx, 1.05, hz);
  interior(cloth, kit.mat('#b0603a', { side: THREE.DoubleSide }), 'oca-hammock');

  // Baskets and clay pots by the other side wall; a woven mat on the floor by the hammock.
  const other = doorAngle - Math.PI / 2;
  const baskets: THREE.BufferGeometry[] = [];
  for (const [da, rad, s] of [[-0.35, ri - 0.6, 1], [-0.1, ri - 0.55, 0.8], [-0.55, ri - 0.9, 0.7]] as const) {
    const b = new THREE.CylinderGeometry(0.32 * s, 0.24 * s, 0.42 * s, 8, 1, true);
    const [x, z] = at(other + da, rad);
    b.translate(x, 0.21 * s, z);
    baskets.push(b);
  }
  interior(merged(baskets), kit.mat('#a07a44', { side: THREE.DoubleSide }), 'oca-baskets');
  const pots: THREE.BufferGeometry[] = [];
  for (const [da, rad, s] of [[0.3, ri - 0.55, 1], [0.5, ri - 0.6, 0.75]] as const) {
    const pot = new THREE.SphereGeometry(0.3 * s, 8, 6);
    pot.scale(1, 1.15, 1);
    const [x, z] = at(other + da, rad);
    pot.translate(x, 0.32 * s, z);
    pots.push(pot);
  }
  interior(merged(pots), kit.mat('#9a5236'), 'oca-pots');
  const mat = new THREE.CylinderGeometry(0.85, 0.85, 0.03, 12);
  const [mx, mz] = at(doorAngle + 0.95, 1.7);
  mat.scale(1, 1, 0.65);
  mat.translate(mx, 0.075, mz);
  interior(mat, kit.mat('#c8a464'), 'oca-mat');
}
