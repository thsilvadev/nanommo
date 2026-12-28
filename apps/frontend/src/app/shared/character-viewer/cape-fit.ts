/**
 * Fits a cape over whatever is worn under it, in the body's bind space (facing +Z): the cape leans
 * away from the legs and skirts as far as needed, and what would still poke through it is tucked
 * under it. Any body piece works with any cape, so neither has to be made for the other.
 */
import * as THREE from 'three';

const CELL = 0.02;
const RAD = Math.PI / 180;
/** Room between the cape and what it covers. */
const AIR = 0.014;
const SLEEVE_AIR = 0.065;
const COLLAR = 0.05;
const NAPE_AIR = 0.028;
/** The most a cape leans because of the clothes under it (in a fight the torso is already bent forward). */
export const CAPE_MAX_LEAN = { town: 9 * RAD, field: 3 * RAD };
/** Upright in town: the back no longer leans forward, so the cape hangs away from the legs by itself. */
export const CAPE_TOWN_LEAN = { male: 9 * RAD, female: 12 * RAD };
/** The bind pose has the arms stretched out: at rest they hang this much lower. */
const ARM_DROP = 78 * RAD;

/** The side of the cape that faces the body, as a height map: the forward-most z over each (x, y) cell. */
export class CapeSurface {
  private readonly cells = new Map<number, number>();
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
          const z = points[a + 2] * (1 - v - w) + points[b + 2] * v + points[c + 2] * w, k = key(i, j);
          this.cells.set(k, Math.max(this.cells.get(k) ?? -Infinity, z));
        }
      }
    }
    this.top = top;
  }
  /** Depth of the cape over (x, y), or null beside it. */
  at(x: number, y: number): number | null { return this.cells.get(key(Math.round(x / CELL), Math.round(y / CELL))) ?? null; }
}
const key = (i: number, j: number) => (i + 512) * 4096 + (j + 512);

/** How far the cape must lean (radians, about its top edge) to clear `worn`, up to `most`. */
export function capeLean(cape: CapeSurface, worn: Float32Array[], most: number): number {
  let lean = 0;
  for (const points of worn) for (let i = 0; i < points.length; i += 3) {
    const lever = cape.top - points[i + 1];
    if (lever < 0.3 || points[i + 2] > 0) continue; // near the shoulders a lean moves nothing: see tuck()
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

interface Points { getX(i: number): number; getY(i: number): number; getZ(i: number): number; setZ(i: number, z: number): unknown; count: number }
/** The shoulder joints, and how much of each vertex the arm carries (0..1). */
export interface Arms { shoulder: { x: number; y: number }; weight(i: number): number }

/**
 * Pulls every vertex that is behind the cape (or touching it) in front of it. Sleeves are checked
 * where they are with the arms down, which only turns them about the shoulder: the depth stays.
 * Returns how many moved.
 */
export function tuckUnder(cape: CapeSurface, points: Points, arms?: Arms): number {
  let moved = 0;
  for (let i = 0; i < points.count; i++) {
    if (points.getZ(i) > 0.02) continue;
    let x = points.getX(i), y = points.getY(i);
    // between the shoulder blades the clothes bend with other bones than the cape's
    let air = y > cape.top - 0.2 ? AIR + NAPE_AIR : AIR;
    const carried = arms?.weight(i) ?? 0;
    if (arms && carried > 0.05) {
      const s = x < 0 ? -1 : 1, dx = Math.abs(x) - arms.shoulder.x, dy = y - arms.shoulder.y, a = ARM_DROP * carried;
      x = s * (arms.shoulder.x + dx * Math.cos(a) + dy * Math.sin(a));
      y = arms.shoulder.y + dy * Math.cos(a) - dx * Math.sin(a);
      air += SLEEVE_AIR * carried; // arms also swing
    }
    // a collar standing just over the edge folds down through the cape: it counts as under it
    const z = cape.at(x, y > cape.top - CELL && y < cape.top + COLLAR ? cape.top - CELL : y);
    if (z !== null && points.getZ(i) < z + air) { points.setZ(i, z + air); moved++; }
  }
  return moved;
}
