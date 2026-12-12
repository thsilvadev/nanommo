import type * as THREE from 'three';
import type { MonsterModel, Three } from './monster-model';

/** The portrait's lights and camera: the whole Idle body, a little room above, turned toward the player (left). */
export function monsterPortraitStage(three: Three, model: MonsterModel): { scene: THREE.Scene; camera: THREE.PerspectiveCamera } {
  const scene = new three.Scene();
  scene.add(new three.HemisphereLight('#ffffff', '#4a3a2a', 2.2));
  const sun = new three.DirectionalLight('#ffffff', 2);
  sun.position.set(-3, 6, 5);
  scene.add(sun, model.object3d);
  const size = model.frameBox.getSize(new three.Vector3()), center = model.frameBox.getCenter(new three.Vector3());
  const camera = new three.PerspectiveCamera(30, 1, 0.05, 200);
  const span = Math.max(size.y, size.x * 0.8, size.z * 0.8) * 1.35;
  const dist = span / (2 * Math.tan((15 * Math.PI) / 180));
  const yaw = (-35 * Math.PI) / 180;
  camera.position.set(center.x + Math.sin(yaw) * dist, center.y + span * 0.12, center.z + Math.cos(yaw) * dist);
  camera.lookAt(center.x, center.y, center.z);
  return { scene, camera };
}
