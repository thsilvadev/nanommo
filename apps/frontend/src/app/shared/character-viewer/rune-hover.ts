/**
 * A rune is not gripped: the arm is held out, palm up and hand open, and the rune floats over it
 * with a slow bob. Posed procedurally over the animated arm (like the greatsword); the arm goes
 * back to the clip while the character casts, gathers, strikes with that hand, is stunned or dies.
 */
import * as THREE from 'three';
import type { AnimationState } from '../character-animation/animation-state';
import { orientBone, twoBoneIk, worldPosition } from './arm-ik';
import type { BodyAsset, Fist } from './body-asset';
import { gripMatrix } from './grip';

export interface HeldRune {
  side: 'right' | 'left';
  /** The rune, child of the hand bone. */
  item: THREE.Object3D;
  fist: Fist;
  /** Local rotations of the fingers of an open, relaxed hand. */
  open: Map<string, THREE.Quaternion>;
}

const BOB_M = 0.012, BOB_MS = 2600, SPIN_MS = 9000;
const WEIGHT_TAU_MS = 130;
/** Hand from the shoulder in body space (x: outwards): low in front, the elbow well open. */
const REACH = { out: 0.07, down: 0.22, front: 0.36 };
/** How closed the open hand is (0 straight, 1 fist). */
const RELAXED = 0.22;
/** The forearm takes this share of the turn that brings the palm up, so the wrist does not wring. */
const FOREARM_SHARE = 0.6;

/** How much the rune arm is held out in a pose: 0 whenever that arm has something else to do. */
export function runeHoldWeight(state: AnimationState): 0 | 1 {
  if (state.cast || state.offHandStrike || state.base === 'Dance') return 0;
  return state.oneShot && state.oneShot.clip !== 'Attack' ? 0 : 1;
}

export function holdRune(body: Pick<BodyAsset, 'fists' | 'fistPose' | 'bind'>, side: 'right' | 'left', item: THREE.Object3D): HeldRune {
  gripMatrix(body.fists[side], 'rune').decompose(item.position, item.quaternion, item.scale);
  const open = new Map<string, THREE.Quaternion>(), s = side === 'right' ? 'r' : 'l';
  for (const [name, fist] of body.fistPose) {
    const own = body.bind.get(name), joint = Number(/_0(\d)_/.exec(name)?.[1]);
    const parent = body.bind.get(joint > 1 ? name.replace(`_0${joint}_`, `_0${joint - 1}_`) : `hand_${s}`);
    if (!name.endsWith(`_${s}`) || !own || !parent) continue;
    open.set(name, new THREE.Quaternion().setFromRotationMatrix(parent.clone().invert().multiply(own)).slerp(fist, RELAXED));
  }
  return { side, item, fist: body.fists[side], open };
}

/** The arm's blend weight, and the bones to put back before the mixer poses the next frame. */
export class RuneState {
  weight = 0;
  private fresh = true;
  readonly restoreList: Array<[THREE.Bone, THREE.Quaternion]> = [];
  restore(): void { for (const [bone, quaternion] of this.restoreList.splice(0)) bone.quaternion.copy(quaternion); }
  /** Eases towards `target`; the first frame snaps. */
  blend(target: number, dtMs: number): number {
    this.weight = this.fresh ? target : this.weight + (target - this.weight) * (1 - Math.exp(-Math.max(0, dtMs) / WEIGHT_TAU_MS));
    this.fresh = false;
    return this.weight;
  }
}

/** Floats the rune and holds the arm out under it by `target` (eased). Call after the mixer posed the frame. */
export function poseRuneArm(state: RuneState, bones: Map<string, THREE.Bone>, root: THREE.Object3D, rune: HeldRune | null, target: number, nowMs: number, dtMs: number): void {
  if (!rune) return;
  const base = gripMatrix(rune.fist, 'rune');
  rune.item.position.setFromMatrixPosition(base).addScaledVector(rune.fist.palm, BOB_M * Math.sin((nowMs / BOB_MS) * 2 * Math.PI));
  rune.item.quaternion.setFromRotationMatrix(base).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ((nowMs % SPIN_MS) / SPIN_MS) * 2 * Math.PI));
  const weight = state.blend(target, dtMs);
  if (weight < 0.01) return;
  const s = rune.side === 'right' ? 'r' : 'l', out = rune.side === 'right' ? -1 : 1;
  const upper = bones.get(`upperarm_${s}`), lower = bones.get(`lowerarm_${s}`), hand = bones.get(`hand_${s}`);
  if (!upper || !lower || !hand) return;
  for (const bone of [upper, lower, hand]) state.restoreList.push([bone, bone.quaternion.clone()]);
  for (const [name, open] of rune.open) {
    const bone = bones.get(name);
    if (!bone) continue;
    state.restoreList.push([bone, bone.quaternion.clone()]);
    bone.quaternion.slerp(open, weight);
  }
  root.updateMatrixWorld(true);
  const toWorld = (p: THREE.Vector3) => root.localToWorld(p.clone());
  const rootQuat = root.getWorldQuaternion(new THREE.Quaternion());
  const shoulder = root.worldToLocal(worldPosition(upper));
  twoBoneIk(bones, s, toWorld(shoulder.clone().add(new THREE.Vector3(out * REACH.out, -REACH.down, REACH.front))), toWorld(shoulder.clone().add(new THREE.Vector3(out * 0.25, -1, -0.35))), weight);
  // palm to the sky, fingers forward and a little out
  const palm = new THREE.Vector3(0, 1, 0), along = new THREE.Vector3(out * 0.25, 0, 1).normalize();
  const frame = (a: THREE.Vector3, p: THREE.Vector3) => {
    const x = a.clone().addScaledVector(p, -a.dot(p)).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, p.clone().normalize(), new THREE.Vector3().crossVectors(x, p).normalize()));
  };
  const goal = frame(along.applyQuaternion(rootQuat), palm.applyQuaternion(rootQuat)).multiply(frame(rune.fist.along, rune.fist.palm).invert());
  const axis = worldPosition(hand).sub(worldPosition(lower)).normalize();
  const turn = goal.clone().multiply(hand.getWorldQuaternion(new THREE.Quaternion()).invert());
  let angle = 2 * Math.atan2(turn.x * axis.x + turn.y * axis.y + turn.z * axis.z, turn.w);
  angle = Math.atan2(Math.sin(angle), Math.cos(angle));
  orientBone(lower, new THREE.Quaternion().setFromAxisAngle(axis, angle * FOREARM_SHARE).multiply(lower.getWorldQuaternion(new THREE.Quaternion())), weight);
  orientBone(hand, goal, weight);
}
