/**
 * Fits a cape over whatever is worn under it, in the body's bind space (facing +Z): the cape leans
 * away from the legs and skirts as far as needed, and what would still poke through it is tucked
 * under it. Any body piece works with any cape, so neither has to be made for the other.
 */
import * as THREE from 'three';
import { posed, skinOf } from './cape-poses';

const CELL = 0.02;
const RAD = Math.PI / 180;
/** Room between the cape and what it covers. */
const AIR = 0.014;
const COLLAR = 0.05;
/** The most a cape leans because of the clothes under it (in a fight the torso is already bent forward). */
export const CAPE_MAX_LEAN = { town: 9 * RAD, field: 3 * RAD };
/** Upright in town: the back no longer leans forward, so the cape hangs away from the legs by itself. */
export const CAPE_TOWN_LEAN = { male: 9 * RAD, female: 12 * RAD };
/** The side of the cape that faces the body, as a height map: the forward-most z over each (x, y) cell. */
export class CapeSurface {
  private readonly cells = new Float32Array(GRID * GRID).fill(-Infinity);
  private wide: Float32Array | null = null;
  readonly top: number;
  constructor(points: Float32Array, index: ArrayLike<number>) {
    let top = -Infinity;
    for (let t = 0; t + 2 < index.length; t += 3) {
      const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3];
      const ax = points[a], ay = points[a + 1], bx = points[b], by = points[b + 1], cx = points[c], cy = points[c + 1];
      top = Math.max(top, ay, by, cy);
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-9) continue;
      for (let i = Math.floor(Math.min(ax, bx, cx) / CELL); i <= Math.ceil(Math.max(ax, bx, cx) / CELL); i++) {
        for (let j = Math.floor(Math.min(ay, by, cy) / CELL); j <= Math.ceil(Math.max(ay, by, cy) / CELL); j++) {
          const x = i * CELL, y = j * CELL;
          const v = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area, w = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area;
          if (v < -0.02 || w < -0.02 || v + w > 1.02) continue;
          const z = points[a + 2] * (1 - v - w) + points[b + 2] * v + points[c + 2] * w, k = cell(i, j);
          if (k >= 0 && z > this.cells[k]) this.cells[k] = z;
        }
      }
    }
    this.top = top;
  }
  /** Depth of the cape over (x, y), or null beside it. */
  at(x: number, y: number): number | null {
    const k = cell(Math.round(x / CELL), Math.round(y / CELL));
    return k >= 0 && this.cells[k] > -Infinity ? this.cells[k] : null;
  }
  /** The same, also just past the edge: a triangle with one corner there still crosses the cape. */
  near(x: number, y: number): number | null {
    const k = cell(Math.round(x / CELL), Math.round(y / CELL));
    this.wide ??= this.grow();
    return k >= 0 && this.wide[k] > -Infinity ? this.wide[k] : null;
  }
  /** The cape grown by three cells all round, each new cell as deep as the forward-most one it touches. */
  private grow(): Float32Array {
    const out = this.cells.slice(), last = Math.round(this.top / CELL) - 1;
    for (let i = -63; i < 64; i++) for (let j = -7; j < 120; j++) {
      const k = cell(i, j);
      // a collar standing just over the edge folds down through the cape: it counts as under it
      const under = j > last && j <= last + 1 + COLLAR / CELL ? this.cells[cell(i, last)] : this.cells[k];
      if (under > -Infinity) { out[k] = under; continue; }
      for (let a = 0; a < AROUND.length; a++) { const n = cell(i + AROUND[a][0], j + AROUND[a][1]); if (n >= 0 && this.cells[n] > out[k]) out[k] = this.cells[n]; }
    }
    return out;
  }
}
const AROUND = [1, 2, 3].flatMap((n) => [[n, 0], [-n, 0], [0, n], [0, -n], [n, n], [-n, n], [n, -n], [-n, -n]]);
/** The grid covers 2.56 m each way: x from the middle, y from just under the floor. */
const GRID = 128;
const cell = (i: number, j: number) => (i > -64 && i < 64 && j > -8 && j < 120 ? (i + 64) * GRID + j + 8 : -1);

/** How far the cape must lean (radians, about its top edge) to clear `worn`, up to `most`. */
export function capeLean(cape: CapeSurface, worn: Float32Array[], most: number): number {
  let lean = 0;
  for (const points of worn) for (let i = 0; i < points.length; i += 3) {
    const lever = cape.top - points[i + 1];
    if (lever < 0.3 || points[i + 2] > 0) continue; // near the shoulders a lean moves nothing: see tuckUnder()
    const z = cape.at(points[i], points[i + 1]);
    if (z !== null) lean = Math.max(lean, Math.atan2(z - points[i + 2] + AIR, lever));
  }
  return Math.min(lean, most);
}

/** Leans the cape back by `angle` about its top edge. */
export function leanCape(points: Float32Array, top: number, angle: number): THREE.Matrix4 {
  let z = 0, n = 0;
  for (let i = 0; i < points.length; i += 3) if (points[i + 1] > top - 0.08) { z += points[i + 2]; n++; }
  z /= n || 1;
  return new THREE.Matrix4().makeTranslation(0, top, z).multiply(new THREE.Matrix4().makeRotationX(angle)).multiply(new THREE.Matrix4().makeTranslation(0, -top, -z));
}

/** The vertices plus points over every large triangle, so a sparse mesh is still felt as a surface. */
export function overSurface(points: Float32Array, index: ArrayLike<number>, step = 0.03): Float32Array {
  const out = Array.from(points), at = (i: number) => new THREE.Vector3().fromArray(points, i * 3);
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = at(index[t]), b = at(index[t + 1]), c = at(index[t + 2]);
    const n = Math.min(40, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / step));
    for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n && n > 1; j++) {
      const u = i / n, v = j / n, w = 1 - u - v;
      out.push(a.x * w + b.x * u + c.x * v, a.y * w + b.y * u + c.y * v, a.z * w + b.z * u + c.z * v);
    }
  }
  return Float32Array.from(out);
}

/**
 * Pulls whatever is behind the cape (or touching it) in front of it, in each of `frames` (see
 * cape-poses.ts): the back of a robe, and the sleeves where the arms really go. `points` is the
 * piece in bind space, changed in place. Returns how many vertices moved.
 */
export function tuckUnder(cape: CapeSurface, points: Float32Array, geometry: THREE.BufferGeometry, frames: THREE.Matrix4[][]): number {
  const push = new Float32Array(points.length / 3), { joints, weights } = skinOf(geometry);
  for (const frame of frames) {
    const at = posed(points, geometry, frame);
    for (let i = 0; i < push.length; i++) {
      if (at[i * 3 + 2] > 0) continue; // in front of the body: no cape there
      const z = cape.near(at[i * 3], at[i * 3 + 1]);
      if (z === null) continue;
      const short = z + AIR - at[i * 3 + 2];
      if (short <= 0) continue;
      // how far the vertex goes forward in this pose for each metre forward in the bind pose
      let share = 0;
      for (let k = 0; k < 4; k++) share += weights[i * 4 + k] * frame[joints[i * 4 + k]].elements[10];
      push[i] = Math.max(push[i], short / Math.max(0.6, share));
    }
  }
  let moved = 0;
  for (let i = 0; i < push.length; i++) if (push[i] > 0) { points[i * 3 + 2] += push[i]; moved++; }
  // a large triangle can still cross the cape between its corners
  const index = geometry.getIndex()?.array;
  if (!index) return moved;
  const rest = new Float32Array(push.length);
  for (const frame of frames) {
    const at = posed(points, geometry, frame);
    for (let t = 0; t + 2 < index.length; t += 3) {
      const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
      const wide = Math.max(Math.abs(at[a] - at[b]), Math.abs(at[b] - at[c]), Math.abs(at[c] - at[a]), Math.abs(at[a + 1] - at[b + 1]), Math.abs(at[b + 1] - at[c + 1]), Math.abs(at[c + 1] - at[a + 1]));
      if (wide < CELL || Math.min(at[a + 2], at[b + 2], at[c + 2]) > 0) continue;
      if (cape.near(at[a], at[a + 1]) === null && cape.near(at[b], at[b + 1]) === null && cape.near(at[c], at[c + 1]) === null) continue;
      for (const share of INSIDE) {
        const x = at[a] * share[0] + at[b] * share[1] + at[c] * share[2], y = at[a + 1] * share[0] + at[b + 1] * share[1] + at[c + 1] * share[2];
        const over = cape.at(x, y);
        if (over === null) continue;
        const short = over + AIR - (at[a + 2] * share[0] + at[b + 2] * share[1] + at[c + 2] * share[2]);
        if (short > 0) for (let k = 0; k < 3; k++) rest[index[t + k]] = Math.max(rest[index[t + k]], short);
      }
    }
  }
  for (let i = 0; i < rest.length; i++) if (rest[i] > 0) points[i * 3 + 2] += rest[i] * 1.4;
  return moved;
}
/** Where a triangle is checked between its corners. */
const INSIDE = Array.from({ length: 36 }, (_, n) => [n % 6, Math.floor(n / 6)]).filter(([u, v]) => u + v <= 5).map(([u, v]) => [1 - (u + v) / 5, u / 5, v / 5]);
