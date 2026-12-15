/** Arm posing over animated skeletons: two-bone IK and bone aiming (bow shot, greatsword grip). */
import * as THREE from 'three';

export const worldPosition = (object: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(object.matrixWorld);

/** Rotates `bone` so the direction to `child` points at `target` (world space), blended by `weight`. */
export function aimBone(bone: THREE.Object3D, child: THREE.Object3D, target: THREE.Vector3, weight: number): void {
  const origin = worldPosition(bone);
  const from = worldPosition(child).sub(origin).normalize();
  const to = target.clone().sub(origin).normalize();
  const world = new THREE.Quaternion().setFromUnitVectors(from, to).multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
  orientBone(bone, world, weight);
}

/** Sets a bone's world rotation (blended with its animated one by `weight`). */
export function orientBone(bone: THREE.Object3D, world: THREE.Quaternion, weight: number): void {
  const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.slerp(parent.invert().multiply(world), weight);
  bone.updateMatrixWorld(true);
}

/** Two-bone IK on an arm: hand to `target`, elbow bent towards `pole` (world points). */
export function twoBoneIk(bones: Map<string, THREE.Bone>, side: string, target: THREE.Vector3, pole: THREE.Vector3, weight: number): void {
  if (weight <= 0) return;
  const upper = bones.get(`upperarm_${side}`)!, lower = bones.get(`lowerarm_${side}`)!, hand = bones.get(`hand_${side}`)!;
  upper.updateMatrixWorld(true);
  const shoulder = worldPosition(upper);
  const a = shoulder.distanceTo(worldPosition(lower));
  const b = worldPosition(lower).distanceTo(worldPosition(hand));
  const toTarget = target.clone().sub(shoulder);
  const d = Math.min(Math.max(toTarget.length(), 1e-4), (a + b) * 0.999);
  const dir = toTarget.normalize();
  const cosA = (a * a + d * d - b * b) / (2 * a * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const bend = pole.clone().sub(shoulder);
  bend.addScaledVector(dir, -bend.dot(dir));
  if (bend.lengthSq() < 1e-10) bend.set(0, -1, 0).addScaledVector(dir, -dir.y);
  bend.normalize();
  const elbow = shoulder.clone().addScaledVector(dir, a * cosA).addScaledVector(bend, a * sinA);
  aimBone(upper, lower, elbow, weight);
  aimBone(lower, hand, shoulder.clone().addScaledVector(dir, d), weight);
}
