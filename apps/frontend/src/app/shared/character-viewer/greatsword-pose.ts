/**
 * The greatsword, posed procedurally over the animated arms (like the bow shot): at rest it is
 * dragged, the dominant hand alone on the hilt beside its hip, the blade trailing back with its
 * tip on the ground; the attack swings it up from behind, across the front and high to the other
 * side, two-handed, and only slows down in GREATSWORD_HOLDS. The dominant hand carries the sword
 * (the weapon is attached to it); the other hand takes the hilt by two-bone IK during the swing.
 */
import * as THREE from 'three';
import { orientBone, twoBoneIk, worldPosition } from './arm-ik';
import type { AnimationState } from '../character-animation/animation-state';

/** A greatsword in hand: where it sits in hand-bone space and how long its blade is. */
export interface HeldGreatsword {
  side: 'right' | 'left';
  /** Item frame in hand-bone space (grip at the origin, blade along +Y). */
  grip: THREE.Matrix4;
  /**
   * The same grip measured on the other hand's fist (its hand-bone space). The off hand is placed so
   * this frame lies on the hilt, turned like the main grip; without it, only its wrist is put there.
   */
  offGrip?: THREE.Matrix4;
  /** Grip to tip, metres. */
  length: number;
  /** False when the off hand holds its own item (shield, rune): it is left alone. */
  offHandFree: boolean;
  /** Finger rotations of the closed fist (bone name → local rotation): the hands close on the hilt. */
  fist?: Map<string, THREE.Quaternion>;
}

/** Targets in body space (+Z forward, +Y up, the character's right is −X). */
export interface GreatswordKeys {
  hand: THREE.Vector3;
  /** Unit direction of the blade. */
  blade: THREE.Vector3;
  /** Torso yaw over the hips (rad, about +Y): the shoulders' line against the hips' line. */
  twist: number;
  /** How much the blade is pitched so its tip rests on the ground (0..1). */
  grounded: number;
  /** Where the back of the hands (the knuckles) face, before it is squared to the blade. */
  knuckles: THREE.Vector3;
}

export interface BodyMeasures { hipY: number; chestY: number; headY: number; hipX: number }

/** From the grip, along the hilt towards the pommel, to the off hand's grip. */
export const OFF_HAND_SPACING_M = 0.14;
const TIP_CLEARANCE_M = 0.02;
const WEIGHT_TAU_MS = 120;
/** Stretches of the slash (0..1) where the sword may slow down and stand still: the start, the held top, the end. */
export const GREATSWORD_HOLDS: ReadonlyArray<[number, number]> = [[0, 0.02], [0.32, 0.55], [0.97, 1]];
/** How the torso's turn is shared along the spine (spine_01, 02, 03), so it never bends at one joint. */
const SPINE_SHARE: ReadonlyArray<[string, number]> = [['spine_01', 0.25], ['spine_02', 0.35], ['spine_03', 0.4]];

/**
 * A key of the slash. `rest` keys are where the sword stands still (velocity zero, inside a hold);
 * through the others it keeps moving (Catmull-Rom tangents, timed by `at`).
 */
interface Key { at: number; rest?: boolean; hand: (b: BodyMeasures, out: number) => THREE.Vector3; blade: (out: number) => THREE.Vector3; knuckles: (out: number) => THREE.Vector3; twist: (out: number) => number; grounded: number }
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
// `out` is the dominant side's sign on X (−1 for a right-hander).
// At rest the sword is dragged: the dominant hand alone on the hilt beside and a little behind its hip, the arm
// nearly straight, the blade trailing back and out with its tip on the ground. The other hand is free.
const HOLD: Key = { at: 0, rest: true, hand: (b, out) => v(out * (b.hipX + 0.13), b.chestY - 0.36, -0.1), blade: (out) => v(out * 0.35, -0.5, -0.8), knuckles: (out) => v(out, 0, 0.2), twist: (out) => out * 0.12, grounded: 1 };
// The follow-through: raised high over the dominant shoulder, both hands on the hilt.
const TOP: Key = { at: 0.34, rest: true, hand: (b, out) => v(out * 0.36, b.headY - 0.04, 0.32), blade: (out) => v(out * 0.5, 0.78, -0.35), knuckles: (out) => v(out * 0.55, 0.1, 0.85), twist: (out) => out * 0.3, grounded: 0 };
const KEYS: Key[] = [
  HOLD,
  // The blow: swung forward and up from behind, the blade crosses the front at mid height (the hit is at the start of the swing).
  { at: 0.18, hand: (b) => v(0, b.chestY - 0.25, 0.38), blade: (out) => v(-out * 0.2, 0.1, 0.97), knuckles: (out) => v(out * 0.3, 1, 0), twist: () => 0, grounded: 0 },
  TOP,
  { ...TOP, at: 0.53 },
  // Down in front, then let back to the drag.
  { at: 0.78, hand: (b, out) => v(out * 0.05, b.chestY - 0.2, 0.3), blade: (out) => v(out * 0.2, -0.4, 0.9), knuckles: (out) => v(out * 0.3, 1, 0.1), twist: () => 0, grounded: 0 },
  { ...HOLD, at: 1 },
];

/** How much the off hand is on the hilt: free while dragging, taking the hilt for the swing and letting go after it. */
export function offHandShare(slash: number | null): number {
  if (slash === null) return 0;
  const p = Math.max(0, Math.min(1, slash));
  const smooth = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
  return Math.min(smooth((p - 0.05) / 0.12), smooth((1 - p) / 0.15));
}

/** Cubic Hermite through the keys (one channel): zero velocity at rest keys, Catmull-Rom tangents elsewhere. */
function spline(values: number[], p: number): number {
  let i = 0;
  while (i < KEYS.length - 2 && p > KEYS[i + 1].at) i++;
  const t0 = KEYS[i].at, t1 = KEYS[i + 1].at, dt = t1 - t0;
  const slope = (k: number) => {
    if (KEYS[k].rest || k === 0 || k === KEYS.length - 1) return 0;
    const before = (values[k] - values[k - 1]) / (KEYS[k].at - KEYS[k - 1].at);
    const after = (values[k + 1] - values[k]) / (KEYS[k + 1].at - KEYS[k].at);
    // Non-uniform Catmull-Rom: the neighbours' slopes weighted by the other interval's length.
    return (before * (KEYS[k + 1].at - KEYS[k].at) + after * (KEYS[k].at - KEYS[k - 1].at)) / (KEYS[k + 1].at - KEYS[k - 1].at);
  };
  const u = Math.max(0, Math.min(1, (p - t0) / dt)), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * values[i] + (u3 - 2 * u2 + u) * dt * slope(i) + (-2 * u3 + 3 * u2) * values[i + 1] + (u3 - u2) * dt * slope(i + 1);
}

/** Hand, blade and torso targets for the hold (`slash` null) or a point of the slash (0..1). */
export function greatswordKeys(side: 'right' | 'left', slash: number | null, body: BodyMeasures): GreatswordKeys {
  const out = side === 'right' ? -1 : 1;
  const p = slash === null ? 0 : Math.max(0, Math.min(1, slash));
  const hands = KEYS.map((k) => k.hand(body, out)), blades = KEYS.map((k) => k.blade(out).normalize()), knuckles = KEYS.map((k) => k.knuckles(out).normalize());
  const curve = (pick: (i: number) => number) => spline(KEYS.map((_, i) => pick(i)), p);
  const blade = v(curve((i) => blades[i].x), curve((i) => blades[i].y), curve((i) => blades[i].z));
  if (blade.lengthSq() < 1e-8) blade.copy(blades[0]);
  return {
    hand: v(curve((i) => hands[i].x), curve((i) => hands[i].y), curve((i) => hands[i].z)),
    blade: blade.normalize(),
    twist: curve((i) => KEYS[i].twist(out)),
    grounded: Math.max(0, Math.min(1, curve((i) => KEYS[i].grounded))),
    knuckles: v(curve((i) => knuckles[i].x), curve((i) => knuckles[i].y), curve((i) => knuckles[i].z)),
  };
}

/** The blade pitched about its heading so the tip (at `length` from `hand`) rests on the ground (y = 0). */
export function groundBlade(hand: THREE.Vector3, blade: THREE.Vector3, length: number): THREE.Vector3 {
  const y = Math.max(-0.98, Math.min(-0.05, -(hand.y - TIP_CLEARANCE_M) / Math.max(0.1, length)));
  const heading = new THREE.Vector2(blade.x, blade.z);
  if (heading.lengthSq() < 1e-8) heading.set(0, -1);
  heading.normalize().multiplyScalar(Math.sqrt(1 - y * y));
  return new THREE.Vector3(heading.x, y, heading.y);
}

/** Per-character state: the hold's blend weight and the bones to restore before the next mixer pass. */
export class GreatswordState {
  weight = 0;
  private fresh = true;
  readonly restoreList: Array<[THREE.Bone, THREE.Quaternion]> = [];
  /** Puts back what the last pose overrode (call before the mixer poses the frame). */
  restore(): void { for (const [bone, quaternion] of this.restoreList.splice(0)) bone.quaternion.copy(quaternion); }
  /** Eases the weight towards `target` (the first frame snaps). */
  blend(target: number, dtMs: number): number {
    this.weight = this.fresh ? target : this.weight + (target - this.weight) * (1 - Math.exp(-Math.max(0, dtMs) / WEIGHT_TAU_MS));
    this.fresh = false;
    return this.weight;
  }
}

/**
 * Poses the torso and the arms for the hold or the slash. `target` is how much the hold applies now
 * (0 during death, stun, sitting…; flinches lower it), eased over ~120 ms.
 */
export function poseGreatsword(state: GreatswordState, bones: Map<string, THREE.Bone>, root: THREE.Object3D, held: HeldGreatsword | null, slash: number | null, target: number, dtMs: number): void {
  const weight = state.blend(held ? target : 0, dtMs);
  if (!held || weight < 0.01) return;
  const side = held.side === 'right' ? 'r' : 'l', other = side === 'r' ? 'l' : 'r';
  const names = [...SPINE_SHARE.map(([name]) => name), `upperarm_${side}`, `lowerarm_${side}`, `hand_${side}`, ...(held.offHandFree ? [`upperarm_${other}`, `lowerarm_${other}`, `hand_${other}`] : [])];
  if (!names.every((name) => bones.has(name)) || !bones.has('upperarm_l') || !bones.has('upperarm_r') || !bones.has('thigh_l') || !bones.has('thigh_r')) return;
  for (const name of names) {
    const bone = bones.get(name)!;
    state.restoreList.push([bone, bone.quaternion.clone()]);
  }
  // Both hands close on the hilt (the combat clips open them): the fingers take the closed fist's rotations.
  const offWeight = held.offHandFree ? weight * offHandShare(slash) : 0;
  // The free hand makes a fist too while it waits (the combat guard opens it like a claw).
  const closing = held.offHandFree ? [side, other] : [side];
  for (const [name, fist] of held.fist ?? []) {
    const bone = bones.get(name);
    if (!bone || !closing.includes(name.slice(-1))) continue;
    state.restoreList.push([bone, bone.quaternion.clone()]);
    bone.quaternion.slerp(fist, weight);
  }
  root.updateMatrixWorld(true);
  const local = (name: string) => root.worldToLocal(worldPosition(bones.get(name)!));
  const toWorld = (p: THREE.Vector3) => root.localToWorld(p.clone());
  const rootQuat = root.getWorldQuaternion(new THREE.Quaternion());
  const body: BodyMeasures = {
    hipY: local('pelvis').y, chestY: local('spine_03').y, headY: local('Head').y,
    hipX: Math.abs(local('thigh_l').x - local('thigh_r').x) / 2,
  };
  const keys = greatswordKeys(held.side, slash, body);
  // The torso turns to `twist` over the hips, whatever the clip underneath does (the combat guard
  // already turns it the other way), shared along the spine.
  const yaw = (a: string, b: string) => { const d = local(a).sub(local(b)); return Math.atan2(-d.z, d.x); };
  let turn = keys.twist - (yaw('upperarm_l', 'upperarm_r') - yaw('thigh_l', 'thigh_r'));
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rootQuat);
  for (const [name, share] of SPINE_SHARE) {
    const bone = bones.get(name)!;
    const world = new THREE.Quaternion().setFromAxisAngle(up, turn * share).multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
    orientBone(bone, world, weight);
  }

  const out = held.side === 'right' ? -1 : 1;
  // Dominant hand to the grip, elbow down and out.
  const shoulder = local(`upperarm_${side}`);
  twoBoneIk(bones, side, toWorld(keys.hand), toWorld(shoulder.clone().add(new THREE.Vector3(out * 0.5, -1, -0.3))), weight);
  // Turn the hand so the blade points where the keys say; at rest pitched so the tip touches the ground
  // from where the grip actually is (twice: turning the wrist moves the grip a little).
  const hand = bones.get(`hand_${side}`)!;
  const gripQuat = new THREE.Quaternion().setFromRotationMatrix(held.grip);
  const gripAt = new THREE.Vector3().setFromMatrixPosition(held.grip);
  let blade = keys.blade;
  for (let pass = 0; pass < 2; pass++) {
    hand.updateMatrixWorld(true);
    const gripLocal = root.worldToLocal(gripAt.clone().applyMatrix4(hand.matrixWorld));
    blade = keys.grounded > 0 ? keys.blade.clone().lerp(groundBlade(gripLocal, keys.blade, held.length), keys.grounded).normalize() : keys.blade;
    // The whole hand is turned, not only aimed: the blade along the item's +Y and the backs of the fingers
    // (the item's −Z, away from the palm) towards `knuckles`, so the wrist never rolls the palm upwards.
    orientBone(hand, itemFrame(blade.clone().applyQuaternion(rootQuat), keys.knuckles.clone().applyQuaternion(rootQuat)).multiply(gripQuat.clone().invert()), weight);
  }

  if (offWeight < 0.01) return;
  // Off hand on the hilt, towards the pommel; elbow down and out on its own side. The IK places the
  // wrist, so the palm (its own grip frame) is brought onto the hilt by moving the wrist target by
  // the palm's offset, with the hand turned like the main grip (thumbs towards the blade).
  hand.updateMatrixWorld(true);
  const hilt = gripAt.clone().applyMatrix4(hand.matrixWorld).addScaledVector(blade.clone().applyQuaternion(rootQuat), -OFF_HAND_SPACING_M);
  const offHand = bones.get(`hand_${other}`)!;
  const pole = toWorld(local(`upperarm_${other}`).add(new THREE.Vector3(-out * 0.5, -1, -0.3)));
  if (!held.offGrip) {
    twoBoneIk(bones, other, hilt, pole, offWeight);
    return;
  }
  const turned = hand.getWorldQuaternion(new THREE.Quaternion()).multiply(gripQuat).multiply(new THREE.Quaternion().setFromRotationMatrix(held.offGrip).invert());
  const palm = new THREE.Vector3().setFromMatrixPosition(held.offGrip).multiply(offHand.getWorldScale(new THREE.Vector3())).applyQuaternion(turned);
  // Twice: turning the hand after the IK shifts the wrist a little.
  for (let pass = 0; pass < 2; pass++) {
    twoBoneIk(bones, other, hilt.clone().sub(palm), pole, offWeight);
    orientBone(offHand, turned, offWeight);
  }
}

/** World rotation of the item: +Y along `blade`, −Z (the back of the hand) towards `knuckles` squared to the blade. */
export function itemFrame(blade: THREE.Vector3, knuckles: THREE.Vector3): THREE.Quaternion {
  const y = blade.clone().normalize();
  const z = knuckles.clone().negate().addScaledVector(y, knuckles.dot(y));
  if (z.lengthSq() < 1e-8) z.set(0, 0, 1).addScaledVector(y, -y.z);
  z.normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

/** Where the blade's tip is (world space), for tests and the arena's effects. */
export function greatswordTip(bones: Map<string, THREE.Bone>, held: HeldGreatsword): THREE.Vector3 {
  const hand = bones.get(held.side === 'right' ? 'hand_r' : 'hand_l')!;
  hand.updateMatrixWorld(true);
  return new THREE.Vector3(0, held.length, 0).applyMatrix4(held.grip).applyMatrix4(hand.matrixWorld);
}

/**
 * Where the hands are on the hilt (world space), for tests: the main grip, the off hand's spot on the
 * hilt (OFF_HAND_SPACING_M towards the pommel) and the off hand's palm (null when it holds its own item).
 */
export function greatswordHilt(bones: Map<string, THREE.Bone>, held: HeldGreatsword): { grip: THREE.Vector3; hilt: THREE.Vector3; offPalm: THREE.Vector3 | null } {
  const hand = bones.get(held.side === 'right' ? 'hand_r' : 'hand_l')!, offHand = bones.get(held.side === 'right' ? 'hand_l' : 'hand_r')!;
  hand.updateMatrixWorld(true);
  const grip = new THREE.Vector3().setFromMatrixPosition(held.grip).applyMatrix4(hand.matrixWorld);
  const blade = greatswordTip(bones, held).sub(grip).normalize();
  const offPalm = held.offHandFree ? new THREE.Vector3().setFromMatrixPosition(held.offGrip ?? new THREE.Matrix4()).applyMatrix4(offHand.matrixWorld) : null;
  return { grip, hilt: grip.clone().addScaledVector(blade, -OFF_HAND_SPACING_M), offPalm };
}

/** Where the back of the sword hand faces (world space, unit): the item's −Z. */
export function greatswordBackOfHand(bones: Map<string, THREE.Bone>, held: HeldGreatsword): THREE.Vector3 {
  const hand = bones.get(held.side === 'right' ? 'hand_r' : 'hand_l')!;
  const item = hand.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromRotationMatrix(held.grip));
  return new THREE.Vector3(0, 0, -1).applyQuaternion(item).normalize();
}

/** How much the hold applies in a pose: none while dead, stunned, kneeling, gathering or dancing; lowered by a flinch. */
export function greatswordHoldWeight(state: AnimationState): number {
  const clip = state.oneShot?.clip;
  if (clip === 'Dead' || clip === 'Stun' || clip === 'Kneel' || clip === 'Gather' || state.base === 'Dance') return 0;
  return state.hit ? 0.6 : 1;
}

/** Grip-to-tip length of a held item along its +Y (item units), from its meshes. */
export function itemLength(item: THREE.Object3D): number {
  item.updateMatrixWorld(true);
  const toItem = item.matrixWorld.clone().invert();
  let top = 0;
  item.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox!.clone().applyMatrix4(toItem.clone().multiply(mesh.matrixWorld));
    top = Math.max(top, box.max.y);
  });
  return top;
}
