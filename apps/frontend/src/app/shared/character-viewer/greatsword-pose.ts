/**
 * The two-handed greatsword, posed procedurally over the animated arms (like the bow shot):
 * at rest both hands hold the hilt beside the hip opposite the dominant hand (the scabbard's
 * side), in front of the thigh, the torso turned towards it and the blade trailing back and out
 * with its tip on the ground; the attack is a rising diagonal slash from there, up and across
 * the body, that only slows down in GREATSWORD_HOLDS. The dominant hand carries the sword (the
 * weapon is attached to it); the other hand is placed on the hilt by two-bone IK.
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
interface Key { at: number; rest?: boolean; hand: (b: BodyMeasures, out: number) => THREE.Vector3; blade: (out: number) => THREE.Vector3; twist: (out: number) => number; grounded: number }
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
// `out` is the dominant side's sign on X (−1 for a right-hander); the hold is on the other side (the scabbard's).
// At rest: the grip beside the scabbard hip, in front of the thigh; the blade back and out (|x| ≥ |z|) to the ground;
// the torso turned towards it, which also brings the off hand to the hilt without crossing the belly.
const HOLD: Key = { at: 0, rest: true, hand: (b, out) => v(-out * (b.hipX + 0.13), b.hipY - 0.02, 0.21), blade: (out) => v(-out * 0.72, -0.5, -0.48), twist: (out) => -out * 0.3, grounded: 1 };
const TOP: Key = { at: 0.34, rest: true, hand: (b, out) => v(out * 0.28, b.headY + 0.02, 0.18), blade: (out) => v(out * 0.55, 0.8, -0.15), twist: (out) => out * 0.3, grounded: 0 };
const KEYS: Key[] = [
  HOLD,
  // The blow: the blade crosses the front at mid height (the hit is at the start of the swing).
  { at: 0.18, hand: (b) => v(0, b.chestY - 0.22, 0.42), blade: (out) => v(out * 0.25, 0.15, 0.95), twist: () => 0, grounded: 0 },
  // Follow-through: high on the dominant side, blade up, held there.
  TOP,
  { ...TOP, at: 0.53 },
  // Down in front, then trailing back to the hip.
  { at: 0.78, hand: (b, out) => v(-out * 0.05, b.chestY - 0.12, 0.3), blade: () => v(0, -0.2, 0.98), twist: () => 0, grounded: 0 },
  { ...HOLD, at: 1 },
];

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
  const hands = KEYS.map((k) => k.hand(body, out)), blades = KEYS.map((k) => k.blade(out).normalize());
  const curve = (pick: (i: number) => number) => spline(KEYS.map((_, i) => pick(i)), p);
  const blade = v(curve((i) => blades[i].x), curve((i) => blades[i].y), curve((i) => blades[i].z));
  if (blade.lengthSq() < 1e-8) blade.copy(blades[0]);
  return {
    hand: v(curve((i) => hands[i].x), curve((i) => hands[i].y), curve((i) => hands[i].z)),
    blade: blade.normalize(),
    twist: curve((i) => KEYS[i].twist(out)),
    grounded: Math.max(0, Math.min(1, curve((i) => KEYS[i].grounded))),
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
    const handWorld = hand.getWorldQuaternion(new THREE.Quaternion());
    const current = new THREE.Vector3(0, 1, 0).applyQuaternion(gripQuat).applyQuaternion(handWorld).normalize();
    const wanted = blade.clone().applyQuaternion(rootQuat).normalize();
    orientBone(hand, new THREE.Quaternion().setFromUnitVectors(current, wanted).multiply(handWorld), weight);
  }

  if (!held.offHandFree) return;
  // Off hand on the hilt, towards the pommel; elbow down and out on its own side. The IK places the
  // wrist, so the palm (its own grip frame) is brought onto the hilt by moving the wrist target by
  // the palm's offset, with the hand turned like the main grip (thumbs towards the blade).
  hand.updateMatrixWorld(true);
  const hilt = gripAt.clone().applyMatrix4(hand.matrixWorld).addScaledVector(blade.clone().applyQuaternion(rootQuat), -OFF_HAND_SPACING_M);
  const offHand = bones.get(`hand_${other}`)!;
  const pole = toWorld(local(`upperarm_${other}`).add(new THREE.Vector3(-out * 0.5, -1, -0.3)));
  if (!held.offGrip) {
    twoBoneIk(bones, other, hilt, pole, weight);
    return;
  }
  const turned = hand.getWorldQuaternion(new THREE.Quaternion()).multiply(gripQuat).multiply(new THREE.Quaternion().setFromRotationMatrix(held.offGrip).invert());
  const palm = new THREE.Vector3().setFromMatrixPosition(held.offGrip).multiply(offHand.getWorldScale(new THREE.Vector3())).applyQuaternion(turned);
  twoBoneIk(bones, other, hilt.clone().sub(palm), pole, weight);
  orientBone(offHand, turned, weight);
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
