/**
 * What stands behind the ring: the low brick walls, the gate with its path, and the long thatched hall
 * under the tournament's board.
 */
import * as THREE from 'three';
import { BACK_WALL_Z, LAWN_Y, RING_EDGE_M, STAND_X, stadiumRandom } from './stadium-layout';
import { box, tinted, type StadiumParts } from './stadium-geometry';
import { BRICK_TILE_M, STONE_TILE_M, THATCH_TILE_M } from './stadium-textures';

const PLASTER = '#f4e7c8', PLASTER_SHADE = '#e2cfa4', BEAM = '#8a3f2c', DARK = '#2b2430';

/** A plastered wall `length` long with brick panels on the side facing +z, laid with `place`. */
export function brickWall(parts: StadiumParts, length: number, height: number, place: THREE.Matrix4): void {
  const panels = Math.max(1, Math.round(length / 6.4)), step = length / panels;
  const stone: THREE.BufferGeometry[] = [
    box(length, height, 0.6, 0, 0, 0, { color: PLASTER, tile: STONE_TILE_M, foot: 0.72 }),
    box(length + 0.1, 0.3, 1, 0, height - 0.02, 0, { color: '#fff6de', tile: STONE_TILE_M }),
  ];
  const brick: THREE.BufferGeometry[] = [];
  for (let i = 0; i < panels; i++) {
    const x = -length / 2 + step * (i + 0.5);
    // Two offset boxes: the stepped ends of the panel show the plaster biting into the brick.
    brick.push(box(step - 1.1, height * 0.4, 0.1, x, height * 0.18, 0.32, { tile: BRICK_TILE_M, foot: 0.85 }));
    brick.push(box(step - 1.7, height * 0.26, 0.1, x, height * 0.58, 0.32, { tile: BRICK_TILE_M }));
  }
  for (const g of [...stone, ...brick]) g.applyMatrix4(place);
  parts.add('stone', ...stone); parts.add('brick', ...brick);
}

interface ThatchShape { /** Half length and depth at the eaves. */ eave: [number, number]; /** Half length of the ridge. */ ridge: number; height: number; /** 2: round; higher: squarer. */ square: number }

/** A bulging thatched roof standing on `y`: a smooth hump over a rounded rectangle, with a ragged fringe. */
export function thatchRoof(parts: StadiumParts, shape: ThatchShape, x: number, y: number, z: number): void {
  const random = stadiumRandom(Math.round(shape.eave[0] * 977));
  const around = 120, up = 14, positions: number[] = [], uvs: number[] = [], index: number[] = [];
  const spread = (a: number) => {
    const c = Math.cos(a), s = Math.sin(a), k = 2 / shape.square;
    return [Math.sign(c) * Math.abs(c) ** k, Math.sign(s) * Math.abs(s) ** k];
  };
  const rows = up + 2;
  const tips = Array.from({ length: around + 1 }, () => random() * 0.3);
  let u = 0;
  for (let i = 0; i <= around; i++) {
    const [cx, cz] = spread(-Math.PI / 2 + (i / around) * Math.PI * 2);
    if (i > 0) {
      const [px, pz] = spread(-Math.PI / 2 + ((i - 1) / around) * Math.PI * 2);
      u += Math.hypot((cx - px) * shape.eave[0], (cz - pz) * shape.eave[1]) / THATCH_TILE_M;
    }
    for (let j = 0; j < rows; j++) {
      const t = Math.max(0, j - 1) / up, out = Math.cos((t * Math.PI) / 2) ** 0.85, tip = j === 0;
      const lx = (shape.ridge + (shape.eave[0] - shape.ridge) * out) * (tip ? 0.985 : 1), lz = shape.eave[1] * out * (tip ? 0.97 : 1);
      positions.push(cx * lx, tip ? -0.45 - tips[i % around] : shape.height * Math.sin((t * Math.PI) / 2), cz * lz);
      uvs.push(u, tip ? -0.15 : (t * Math.hypot(shape.eave[1], shape.height)) / THATCH_TILE_M);
    }
  }
  for (let i = 0; i < around; i++) for (let j = 0; j < rows - 1; j++) {
    const a = i * rows + j, b = a + rows;
    index.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  parts.add('thatch', tinted(g, '#ffffff', (p) => {
    const rise = Math.max(0, p.y) / shape.height;
    // Layers of straw: a darker line where each one ends, the fringe in shade.
    const layer = 0.1 * Math.max(0, Math.sin(rise * 19)) ** 6;
    return p.y < -0.01 ? 0.5 : 0.82 + 0.2 * rise - layer;
  }).translate(x, y, z));
  // The dark under the eaves.
  const under = new THREE.CircleGeometry(1, 48).rotateX(Math.PI / 2).scale(shape.eave[0] * 0.97, 1, shape.eave[1] * 0.96);
  parts.add('plain', tinted(under, '#6b4a2c').translate(x, y - 0.35, z));
}

/** A flat shape facing +z, drawn just in front of a wall. */
function decal(shape: THREE.Shape, color: string, x: number, y: number, z: number): THREE.BufferGeometry {
  return tinted(new THREE.ShapeGeometry(shape, 20), color).translate(x, y, z);
}

function arch(width: number, height: number): THREE.Shape {
  const r = width / 2, s = new THREE.Shape();
  s.moveTo(-r, 0); s.lineTo(-r, height - r); s.absarc(0, height - r, r, Math.PI, 0, true); s.lineTo(r, 0); s.closePath();
  return s;
}

function oval(rx: number, ry: number): THREE.Shape {
  const s = new THREE.Shape();
  s.absellipse(0, 0, rx, ry, 0, Math.PI * 2, false, 0);
  return s;
}

/** The low walls closing the lawn, left and right of the gate. */
export function buildBackWall(parts: StadiumParts): void {
  const inner = 5.4, length = STAND_X + 1 - inner;
  for (const side of [-1, 1]) brickWall(parts, length, 2.5, new THREE.Matrix4().makeTranslation(side * (inner + length / 2), LAWN_Y, BACK_WALL_Z));
}

/** The gatehouse the fighters come out of, and the paved way to the ring. */
export function buildGate(parts: StadiumParts): void {
  const front = BACK_WALL_Z + 2.4, height = 4.9;
  parts.add('stone', box(9.6, height, 7, 0, LAWN_Y, front - 3.5, { color: PLASTER, tile: STONE_TILE_M, foot: 0.8 }));
  for (const x of [-4, 4]) {
    parts.add('stone', box(2, height, 0.8, x, LAWN_Y, front + 0.3, { color: '#fff3d6', tile: STONE_TILE_M, foot: 0.8 }));
    parts.add('brick', box(1.15, height * 0.5, 0.12, x, LAWN_Y + 1.1, front + 0.72, { tile: BRICK_TILE_M }));
  }
  parts.add('stone', box(6, 0.7, 0.5, 0, LAWN_Y + height - 0.75, front + 0.2, { color: PLASTER_SHADE, tile: STONE_TILE_M }));
  parts.add('plain', decal(arch(4.3, 4.1), PLASTER_SHADE, 0, LAWN_Y, front + 0.04), decal(arch(3.5, 3.7), DARK, 0, LAWN_Y, front + 0.08));
  thatchRoof(parts, { eave: [7, 5.6], ridge: 0.4, height: 3.7, square: 2.5 }, 0, LAWN_Y + height, front - 2.9);
  parts.add('plain', tinted(new THREE.SphereGeometry(0.55, 14, 10), '#e8b93c').translate(0, LAWN_Y + height + 4, front - 2.9),
    tinted(new THREE.ConeGeometry(0.22, 1.1, 10), '#e8b93c').translate(0, LAWN_Y + height + 4.8, front - 2.9),
    tinted(new THREE.CylinderGeometry(0.75, 0.95, 0.4, 14), BEAM).translate(0, LAWN_Y + height + 3.6, front - 2.9));

  // The way: paving, curbs, and steps up to the ring.
  const from = front + 0.4, to = -RING_EDGE_M, length = to - from;
  parts.add('stone', box(4.4, 0.12, length, 0, LAWN_Y, (from + to) / 2, { color: '#d8d2c2', tile: STONE_TILE_M }));
  for (let i = 1; i < 5; i++) parts.add('plain', box(4.4, 0.01, 0.07, 0, LAWN_Y + 0.12, from + (i * length) / 5, { color: '#8d8674' }));
  for (const x of [-2.5, 2.5]) parts.add('stone', box(0.6, 0.6, length, x, LAWN_Y, (from + to) / 2, { color: '#efe8d6', tile: STONE_TILE_M, foot: 0.75 }));
  for (let i = 0; i < 3; i++) parts.add('stone', box(4.4, 0.3 * (i + 1), 0.55, 0, LAWN_Y, to - 0.2 - 0.55 * (2.5 - i), { color: '#ddd6c5', tile: STONE_TILE_M, foot: 0.85 }));
}

/** Front of the hall's wall (world z) and the height of its eaves. */
export const HALL_FRONT_Z = -35, HALL_EAVE_Y = 3.7;

/** The foot of the board over the eaves. */
const BOARD_UP = 4.2;
/** Middle of the board's picture (world y, z). */
export const BOARD_AT = { y: HALL_EAVE_Y + BOARD_UP + 2, z: HALL_FRONT_Z + 1.5 };

/** The long hall under its thatched roof, two lower wings, and the board with the horned helm. */
export function buildHall(parts: StadiumParts): void {
  const hall = (x: number, half: number, depth: number, z: number, eave: number, height: number, ridge: number) => {
    parts.add('stone', box(half * 2, eave - LAWN_Y, depth, x, LAWN_Y, z - depth / 2, { color: PLASTER, tile: STONE_TILE_M, foot: 0.7 }));
    parts.add('plain', box(half * 2 + 0.2, 0.45, 0.4, x, eave - 1, z + 0.1, { color: BEAM }), box(half * 2 + 0.2, 0.5, 0.3, x, LAWN_Y, z + 0.1, { color: BEAM }));
    const windows = Math.max(2, Math.round((half * 2) / 5.6)), step = (half * 2) / windows;
    for (let i = 0; i < windows; i++) {
      const wx = x - half + step * (i + 0.5), y = LAWN_Y + (eave - LAWN_Y) * 0.5;
      parts.add('plain', decal(oval(1.75, 0.95), '#c9b384', wx, y, z + 0.04), decal(oval(1.45, 0.7), '#3a2a3c', wx, y, z + 0.08));
      if (i) parts.add('plain', box(0.35, eave - LAWN_Y, 0.35, x - half + step * i, LAWN_Y, z + 0.1, { color: BEAM }));
    }
    thatchRoof(parts, { eave: [half + 3, depth / 2 + 3], ridge, height, square: 4.5 }, x, eave, z - depth / 2);
    const cap = new THREE.CylinderGeometry(0.5, 0.5, ridge * 2 - 1.5, 10).rotateZ(Math.PI / 2);
    parts.add('plain', tinted(cap, '#b98236', (_, n) => 0.7 + 0.3 * Math.max(0, n.y)).translate(x, eave + height - 0.2, z - depth / 2));
  };
  hall(0, 23, 13, HALL_FRONT_Z, HALL_EAVE_Y, 6.7, 15);
  for (const side of [-1, 1]) hall(side * 38, 12, 9, HALL_FRONT_Z - 6, 3.2, 5, 7);

  // The board stands on the roof, over the gate.
  const z = HALL_FRONT_Z + 1.4, y = HALL_EAVE_Y + BOARD_UP;
  parts.add('plain',
    box(17.4, 4, 0.5, 0, y, z - 0.3, { color: '#6d2f26' }),
    box(17.8, 0.35, 0.9, 0, y + 3.9, z - 0.3, { color: '#47242a' }),
    box(17.8, 0.3, 0.9, 0, y - 0.15, z - 0.3, { color: '#47242a' }));
  for (const x of [-8.5, -4.2, 4.2, 8.5]) parts.add('plain', box(0.5, 4.4, 0.7, x, y - 0.1, z - 0.35, { color: '#47242a' }));
  for (const x of [-6, 6]) parts.add('plain', box(0.6, 3, 3, x, y - 2.4, z - 2, { color: BEAM }));
  buildHelm(parts, 0, y + 4.2, z - 0.3);
}

/** A horned helm crowning the board. */
function buildHelm(parts: StadiumParts, x: number, y: number, z: number): void {
  const steel = '#4b5260', gold = '#e0a92e';
  const pieces = [
    tinted(new THREE.SphereGeometry(1.15, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.62).scale(1, 1.05, 0.9), steel).translate(0, 0.75, 0),
    box(2.5, 0.28, 1.2, 0, 0.3, 0.55, { color: gold }),
    box(0.26, 1.2, 0.3, 0, 0.5, 0.95, { color: gold }),
    box(0.62, 0.22, 0.1, -0.55, 0.02, 1.06, { color: '#ffdf6b' }), box(0.62, 0.22, 0.1, 0.55, 0.02, 1.06, { color: '#ffdf6b' }),
    box(2.1, 0.75, 1.3, 0, -0.42, 0.35, { color: '#31363f' }),
  ];
  for (const side of [-1, 1]) {
    const horn = new THREE.TorusGeometry(1.25, 0.26, 8, 14, Math.PI * 0.55);
    const position = horn.getAttribute('position');
    // Thin towards the tip.
    for (let i = 0; i < position.count; i++) {
      const a = Math.atan2(position.getY(i), position.getX(i)), k = 1 - 0.85 * (a / (Math.PI * 0.55));
      const cx = Math.cos(a) * 1.25, cy = Math.sin(a) * 1.25;
      position.setXYZ(i, cx + (position.getX(i) - cx) * k, cy + (position.getY(i) - cy) * k, position.getZ(i) * k);
    }
    horn.computeVertexNormals();
    horn.rotateZ(-0.35);
    if (side < 0) horn.rotateY(Math.PI);
    pieces.push(tinted(horn, '#efe2c2').translate(side * 0.95, 0.85, 0));
  }
  parts.add('plain', ...pieces.map((g) => g.translate(x, y + 0.35, z)));
}
