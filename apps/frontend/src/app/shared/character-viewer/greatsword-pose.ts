/**
 * The two-handed greatsword, posed procedurally over the animated arms (like the bow shot):
 * at rest both hands hold the hilt at the waist on the side opposite the dominant hand, the
 * blade hanging back with its tip on the ground; the attack is a rising diagonal slash from
 * there, up and across the body. The dominant hand carries the sword (the weapon is attached
 * to it); the other hand is placed on the hilt by two-bone IK.
 */
import * as THREE from 'three';
import { orientBone, twoBoneIk, worldPosition } from './arm-ik';
import type { AnimationState } from '../character-animation/animation-state';

/** A greatsword in hand: where it sits in hand-bone space and how long its blade is. */
export interface HeldGreatsword {
  side: 'right' | 'left';
  /** Item frame in hand-bone space (grip at the origin, blade along +Y). */
  grip: THREE.Matrix4;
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
  /** Spine yaw (rad, about +Y). */
  twist: number;
  /** How much the blade is pitched so its tip rests on the ground (0..1). */
  grounded: number;
}

export interface BodyMeasures { hipY: number; chestY: number; headY: number; hipX: number }

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** From the hand, along the hilt towards the pommel, to the off hand. */
const OFF_HAND_SPACING_M = 0.14;
const TIP_CLEARANCE_M = 0.02;
const WEIGHT_TAU_MS = 120;

interface Key { at: number; hand: (b: BodyMeasures, out: number) => THREE.Vector3; blade: (out: number) => THREE.Vector3; twist: (out: number) => number; grounded: number }
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
// `out` is the dominant side's sign on X (−1 for a right-hander); the hold is on the other side.
const HOLD: Key = { at: 0, hand: (b, out) => v(-out * (b.hipX + 0.04), b.hipY - 0.02, 0.16), blade: (out) => v(-out * 0.45, -0.55, -0.7), twist: () => 0, grounded: 1 };
const KEYS: Key[] = [
  HOLD,
  // Load: a little lower and back, shoulders turned towards the sword.
  { at: 0.06, hand: (b, out) => v(-out * (b.hipX + 0.08), b.hipY - 0.06, 0.1), blade: (out) => v(-out * 0.5, -0.5, -0.7), twist: (out) => -out * 0.25, grounded: 1 },
  // The blow: the blade crosses the front at mid height (the hit is at the start of the swing).
  { at: 0.18, hand: (b) => v(0, b.chestY - 0.22, 0.42), blade: (out) => v(out * 0.25, 0.15, 0.95), twist: () => 0, grounded: 0 },
  // Follow-through: high on the dominant side, blade up.
  { at: 0.32, hand: (b, out) => v(out * 0.28, b.headY + 0.02, 0.18), blade: (out) => v(out * 0.55, 0.8, -0.15), twist: (out) => out * 0.3, grounded: 0 },
  { at: 0.55, hand: (b, out) => v(out * 0.28, b.headY + 0.02, 0.18), blade: (out) => v(out * 0.55, 0.8, -0.15), twist: (out) => out * 0.3, grounded: 0 },
  // Down in front, then trailing back to the hip.
  { at: 0.78, hand: (b, out) => v(-out * 0.05, b.chestY - 0.12, 0.3), blade: () => v(0, -0.2, 0.98), twist: () => 0, grounded: 0 },
  { ...HOLD, at: 1 },
];

/** Hand, blade and spine targets for the hold (`slash` null) or a point of the slash (0..1). */
export function greatswordKeys(side: 'right' | 'left', slash: number | null, body: BodyMeasures): GreatswordKeys {
  const out = side === 'right' ? -1 : 1;
  const p = slash === null ? 0 : Math.max(0, Math.min(1, slash));
  let i = 0;
  while (i < KEYS.length - 2 && p > KEYS[i + 1].at) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const t = smooth((p - a.at) / (b.at - a.at));
  const blade = a.blade(out).normalize().lerp(b.blade(out).normalize(), t).normalize();
  return {
    hand: a.hand(body, out).lerp(b.hand(body, out), t),
    blade,
    twist: a.twist(out) + (b.twist(out) - a.twist(out)) * t,
    grounded: a.grounded + (b.grounded - a.grounded) * t,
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
 * Poses the arms (and a little of the spine) for the hold or the slash. `target` is how much the
 * hold applies now (0 during death, stun, sitting…; flinches lower it), eased over ~120 ms.
 */
export function poseGreatsword(state: GreatswordState, bones: Map<string, THREE.Bone>, root: THREE.Object3D, held: HeldGreatsword | null, slash: number | null, target: number, dtMs: number): void {
  const weight = state.blend(held ? target : 0, dtMs);
  if (!held || weight < 0.01) return;
  const side = held.side === 'right' ? 'r' : 'l', other = side === 'r' ? 'l' : 'r';
  const names = [`upperarm_${side}`, `lowerarm_${side}`, `hand_${side}`, 'spine_03', ...(held.offHandFree ? [`upperarm_${other}`, `lowerarm_${other}`, `hand_${other}`] : [])];
  for (const name of names) {
    const bone = bones.get(name);
    if (!bone) return;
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
  // The spine turns into the swing (keeps the elbows out of the chest).
  const spine = bones.get('spine_03')!;
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0).applyQuaternion(rootQuat), keys.twist);
  orientBone(spine, turn.multiply(spine.getWorldQuaternion(new THREE.Quaternion())), weight);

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
  // Off hand on the hilt, towards the pommel; elbow down and out on its own side.
  hand.updateMatrixWorld(true);
  const grip = new THREE.Vector3().setFromMatrixPosition(held.grip).applyMatrix4(hand.matrixWorld);
  const offHand = grip.addScaledVector(blade.clone().applyQuaternion(rootQuat), -OFF_HAND_SPACING_M);
  twoBoneIk(bones, other, offHand, toWorld(local(`upperarm_${other}`).add(new THREE.Vector3(-out * 0.5, -1, -0.3))), weight);
}

/** Where the blade's tip is (world space), for tests and the arena's effects. */
export function greatswordTip(bones: Map<string, THREE.Bone>, held: HeldGreatsword): THREE.Vector3 {
  const hand = bones.get(held.side === 'right' ? 'hand_r' : 'hand_l')!;
  hand.updateMatrixWorld(true);
  return new THREE.Vector3(0, held.length, 0).applyMatrix4(held.grip).applyMatrix4(hand.matrixWorld);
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
