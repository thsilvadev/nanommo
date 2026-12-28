/**
 * Where hand items are carried while their owner is at ease in town: swords, staffs, bows and
 * shields on the back, over the cape; daggers, rods and runes at the waist, on the side of the hand
 * that wields them. Everything is worked out in the body's bind space (facing +Z, its right at -X)
 * against the points of what is worn, so any outfit and either body is cleared.
 */
import * as THREE from 'three';
import type { HandWeaponType } from '@nanommo/shared';

export interface StowItem {
  side: 'right' | 'left';
  type: HandWeaponType;
  /** The item's vertices in its own space: grip at the origin, long axis +Y (shield: outwards +Z). */
  points: Float32Array;
}
export interface StowPlacement { side: 'right' | 'left'; bone: 'spine_03' | 'pelvis'; matrix: THREE.Matrix4 }
/** Bind-space heights the items hang from. */
export interface StowLandmarks { neck: number; chest: number; waist: number }

const WAIST: readonly HandWeaponType[] = ['dagger', 'rod', 'rune'];
export function stowPlace(type: HandWeaponType): 'back' | 'waist' { return WAIST.includes(type) ? 'waist' : 'back'; }

const RAD = Math.PI / 180;
/** Tilt from upright (degrees), the height of the item's middle between the waist (0) and the neck (1), and whether its front (+X) looks backwards. */
const BACK: Partial<Record<HandWeaponType, { tilt: number; middle: number; down: boolean; scale?: number; turn?: boolean }>> = {
  sword: { tilt: 36, middle: 0.45, down: true },
  greatsword: { tilt: 27, middle: 0.02, down: true },
  staff: { tilt: 27, middle: 0.12, down: false, turn: true },
  bow: { tilt: 26, middle: 0.35, down: false, scale: 1.1 },
};
const AIR = 0.012;
/** A blade, a staff or a bow hangs clear of the cape, so it neither brushes it nor loses its glow in it. */
const CLEAR = 0.04;
const BIN = 0.03;
const STRAPS = 0.045;
/** What hangs at the waist presses the skirt in. */
const SKIRT = 0.02;

function transformed(points: Float32Array, matrix: THREE.Matrix4): Float32Array {
  const out = new Float32Array(points.length), v = new THREE.Vector3();
  for (let i = 0; i < points.length; i += 3) v.fromArray(points, i).applyMatrix4(matrix).toArray(out, i);
  return out;
}
const range = (points: Float32Array, axis: number): [number, number] => {
  let lo = Infinity, hi = -Infinity;
  for (let i = axis; i < points.length; i += 3) { lo = Math.min(lo, points[i]); hi = Math.max(hi, points[i]); }
  return [lo, hi];
};

/**
 * Rests an item, already turned and centred at z = 0, on what is behind the back: it leans with the
 * surface (up to `steepest`, a tangent) and moves back until every part of it is clear.
 */
function restOnBack(item: Float32Array, worn: Float32Array[], direction: THREE.Vector2, middle: THREE.Vector2, steepest = 0.25): THREE.Matrix4 {
  const along = (x: number, y: number) => (x - middle.x) * direction.x + (y - middle.y) * direction.y;
  const across = (x: number, y: number) => (x - middle.x) * direction.y - (y - middle.y) * direction.x;
  // how deep the item reaches towards the back, and how far the worn things stick out, per slice along it
  const reach = new Map<number, { inner: number; left: number; right: number }>();
  for (let i = 0; i < item.length; i += 3) {
    const bin = Math.round(along(item[i], item[i + 1]) / BIN), c = across(item[i], item[i + 1]);
    for (const b of [bin - 1, bin, bin + 1]) {
      const slot = reach.get(b) ?? { inner: -Infinity, left: Infinity, right: -Infinity };
      slot.inner = Math.max(slot.inner, item[i + 2]); slot.left = Math.min(slot.left, c); slot.right = Math.max(slot.right, c);
      reach.set(b, slot);
    }
  }
  const need = new Map<number, number>();
  for (const points of worn) for (let i = 0; i < points.length; i += 3) {
    if (points[i + 2] > 0.05) continue; // the front of the body
    const bin = Math.round(along(points[i], points[i + 1]) / BIN), slot = reach.get(bin);
    if (!slot) continue;
    const c = across(points[i], points[i + 1]);
    if (c < slot.left - 0.02 || c > slot.right + 0.02) continue;
    need.set(bin, Math.max(need.get(bin) ?? -Infinity, slot.inner - points[i + 2] + AIR));
  }
  let best = { cost: Infinity, base: 0.15, slope: 0 };
  for (let slope = -steepest; slope <= steepest + 1e-4; slope += 0.025) {
    let base = -Infinity;
    for (const [bin, back] of need) base = Math.max(base, back - slope * bin * BIN);
    const cost = base + Math.abs(slope) * 0.02;
    if (base > -Infinity && cost < best.cost) best = { cost, base, slope };
  }
  // a shear is a lean for angles this small, and it keeps the slices where they were measured
  const lean = new THREE.Matrix4().set(
    1, 0, 0, 0,
    0, 1, 0, 0,
    -best.slope * direction.x, -best.slope * direction.y, 1, -best.base + best.slope * (middle.x * direction.x + middle.y * direction.y),
    0, 0, 0, 1);
  return lean;
}

/** Bind-space placement of each item. `worn`: the vertices of the body and of everything worn on it, cape included. */
export function stowItems(items: StowItem[], worn: Float32Array[], at: StowLandmarks): StowPlacement[] {
  const around = [...worn], placed = new Map<StowItem, StowPlacement>();
  // blades first, the shield over them
  for (const item of [...items].sort((a, b) => Number(a.type === 'shield') - Number(b.type === 'shield'))) {
    const s = item.side === 'right' ? -1 : 1;
    let matrix: THREE.Matrix4;
    if (stowPlace(item.type) === 'waist') matrix = atWaist(item, s, worn, at);
    else {
      const own = new THREE.Matrix4(), rule = BACK[item.type];
      const middle = new THREE.Vector2(0, THREE.MathUtils.lerp(at.waist, at.neck, rule?.middle ?? 0.5));
      const direction = new THREE.Vector2(0, 1);
      if (rule) {
        // the end that sticks out over a shoulder: the hilt over the hand that draws it; a bow is held in the other one
        const shoulder = item.type === 'bow' ? -s : s;
        direction.set(shoulder * Math.sin(rule.tilt * RAD), Math.cos(rule.tilt * RAD));
        const [lo, hi] = range(item.points, 1), scale = rule.scale ?? 1;
        const y = new THREE.Vector3(direction.x, direction.y, 0).multiplyScalar(rule.down ? -1 : 1);
        // flat against the back: the item's X lies on it (a blade's width, a bow's curve)
        let z = new THREE.Vector3(0, 0, -1), x = new THREE.Vector3().crossVectors(y, z);
        if (rule.turn) [x, z] = [z.clone().negate(), x];
        own.makeBasis(x, y, z).scale(new THREE.Vector3(scale, scale, scale));
        own.setPosition(new THREE.Vector3(middle.x, middle.y, 0).addScaledVector(y, (-(lo + hi) / 2) * scale));
        // centred across as well: a bow's limbs and string are all to one side of its grip
        const cross = new THREE.Vector3(direction.y, -direction.x, 0), turnedPoints = transformed(item.points, own);
        let left = Infinity, right = -Infinity;
        for (let i = 0; i < turnedPoints.length; i += 3) { const c = (turnedPoints[i] - middle.x) * cross.x + (turnedPoints[i + 1] - middle.y) * cross.y; left = Math.min(left, c); right = Math.max(right, c); }
        own.premultiply(new THREE.Matrix4().makeTranslation(cross.multiplyScalar(-(left + right) / 2)));
      } else {
        const [lo, hi] = range(item.points, 1);
        own.makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
        own.setPosition(0, middle.y - (lo + hi) / 2, 0);
      }
      const turned = transformed(item.points, own);
      matrix = restOnBack(turned, around, direction, middle).multiply(own);
      if (item.type !== 'shield') matrix.premultiply(new THREE.Matrix4().makeTranslation(0, 0, AIR - CLEAR));
      // a shield's straps sink between it and what it covers
      if (item.type === 'shield') matrix.premultiply(new THREE.Matrix4().makeTranslation(0, 0, STRAPS));
    }
    around.push(transformed(item.points, matrix));
    placed.set(item, { side: item.side, bone: stowPlace(item.type) === 'waist' ? 'pelvis' : 'spine_03', matrix });
  }
  return items.map((item) => placed.get(item)!);
}

/** On the hip, blade or head down and a little back, leaning out with the skirt; a rune hangs smaller, further to the front. */
function atWaist(item: StowItem, s: number, worn: Float32Array[], at: StowLandmarks): THREE.Matrix4 {
  const own = new THREE.Matrix4(), rune = item.type === 'rune', scale = rune ? 0.8 : 1;
  // worked out as if the hip were the back: `turn` takes the side of the body to -Z
  const turn = new THREE.Matrix4().makeRotationY((s * Math.PI) / 2), back = turn.clone().invert();
  const tilt = 24 * RAD, y = rune ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, -Math.cos(tilt), -Math.sin(tilt));
  const z = new THREE.Vector3(s, 0, 0), x = new THREE.Vector3().crossVectors(y, z);
  own.makeBasis(x, y, z).scale(new THREE.Vector3(scale, scale, scale));
  const [lo, hi] = range(item.points, 1);
  own.setPosition(rune
    ? new THREE.Vector3(0, at.waist - 0.1, 0.085).addScaledVector(y, (-(lo + hi) / 2) * scale)
    : new THREE.Vector3(0, at.waist - 0.02, 0.05));
  const turned = transformed(item.points, turn.clone().multiply(own));
  // arms are stretched out in the bind pose: only the trunk and what hangs from it counts
  const trunk = worn.map((points) => {
    const kept: number[] = [];
    for (let i = 0; i < points.length; i += 3) if (points[i + 1] < at.waist + 0.04 && Math.abs(points[i]) < 0.36) kept.push(points[i], points[i + 1], points[i + 2]);
    return transformed(Float32Array.from(kept), turn);
  });
  const middle = new THREE.Vector2(0, at.waist - 0.1);
  return back.multiply(restOnBack(turned, trunk, new THREE.Vector2(0, 1), middle, rune ? 0 : 0.45)).multiply(new THREE.Matrix4().makeTranslation(0, 0, rune ? 2.5 * SKIRT : SKIRT)).multiply(turn).multiply(own);
}
