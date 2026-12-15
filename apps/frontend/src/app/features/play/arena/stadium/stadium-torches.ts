/**
 * Torches round the ring: dark wooden posts with an iron bowl (static, merged with the stadium), and the flames,
 * lit one after another at nightfall (`torchLight`). Flames are two instanced meshes (fire and glow); four point
 * lights at the ring's corners carry the warm light onto the fighters.
 */
import * as THREE from 'three';
import { BACK_WALL_Z, LAWN_Y } from './stadium-layout';
import { box, tinted, type StadiumParts } from './stadium-geometry';
import { torchLight } from './stadium-daylight';

/** Corners, the back edge of the ring, and the gate; the front edge stays clear so no torch hides a fighter. */
export const TORCH_SPOTS: ReadonlyArray<{ x: number; z: number; light: boolean }> = [
  { x: -15.6, z: 15.6, light: true }, { x: 15.6, z: 15.6, light: true }, { x: -15.6, z: -15.6, light: true }, { x: 15.6, z: -15.6, light: true },
  { x: -7.2, z: -15.6, light: false }, { x: 7.2, z: -15.6, light: false },
  { x: -5.2, z: BACK_WALL_Z + 1.4, light: false }, { x: 5.2, z: BACK_WALL_Z + 1.4, light: false },
];
/** The bowl's rim, above the ring floor (y = 0). */
const BOWL_Y = 2.5;
const POST_H = BOWL_Y - LAWN_Y - 0.25;

export function buildTorchPosts(parts: StadiumParts): void {
  for (const { x, z } of TORCH_SPOTS) {
    parts.add('plain', box(0.22, POST_H, 0.22, x, LAWN_Y, z, { color: '#4a3424', foot: 0.6 }));
    const bowl = new THREE.CylinderGeometry(0.34, 0.16, 0.3, 10, 1, false);
    parts.add('plain', tinted(bowl, '#2d2a28', (_p, n) => 0.6 + 0.4 * Math.max(0, n.y)).translate(x, BOWL_Y - 0.12, z));
  }
}

const LIGHT_COLOR = '#ffab52';
const LIGHT_INTENSITY = 9;

export class StadiumTorches {
  readonly group = new THREE.Group();
  readonly flames: THREE.InstancedMesh;
  private readonly glow: THREE.InstancedMesh;
  readonly lights: THREE.PointLight[] = [];
  private readonly matrix = new THREE.Matrix4();
  private readonly scale = new THREE.Vector3();
  private readonly position = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();

  constructor(private readonly calm: boolean) {
    this.group.name = 'arena:stadium:torches';
    const fire = new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    const halo = new THREE.MeshBasicMaterial({ color: '#ff7a1f', transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false });
    this.flames = new THREE.InstancedMesh(new THREE.ConeGeometry(0.26, 0.85, 9, 1, true).translate(0, 0.42, 0), fire, TORCH_SPOTS.length);
    this.glow = new THREE.InstancedMesh(new THREE.SphereGeometry(0.75, 12, 8), halo, TORCH_SPOTS.length);
    this.flames.name = 'arena:stadium:torch-flames';
    this.glow.name = 'arena:stadium:torch-glow';
    for (const mesh of [this.flames, this.glow]) { mesh.frustumCulled = false; mesh.visible = false; this.group.add(mesh); }
    for (const spot of TORCH_SPOTS.filter((s) => s.light)) {
      const light = new THREE.PointLight(LIGHT_COLOR, 0, 22, 1.6);
      light.position.set(spot.x * 0.94, BOWL_Y + 0.6, spot.z * 0.94);
      this.lights.push(light);
      this.group.add(light);
    }
  }

  /** `elapsedMs`: battle time (null: no battle, unlit); `timeS`: a running clock for the flicker. */
  update(elapsedMs: number | null, timeS: number): void {
    let any = false;
    let lightIndex = 0;
    TORCH_SPOTS.forEach((spot, i) => {
      const lit = torchLight(elapsedMs, i);
      if (lit > 0) any = true;
      const flicker = this.calm ? 1 : 1 + 0.12 * Math.sin(timeS * 13 + i * 1.7) + 0.07 * Math.sin(timeS * 7.3 + i * 2.9);
      this.position.set(spot.x, BOWL_Y, spot.z);
      this.scale.set(lit * (0.9 + 0.1 * flicker), Math.max(1e-4, lit * flicker), lit * (0.9 + 0.1 * flicker));
      this.flames.setMatrixAt(i, this.matrix.compose(this.position, this.quaternion, this.scale));
      this.position.y = BOWL_Y + 0.4;
      this.scale.setScalar(Math.max(1e-4, lit * (0.92 + 0.08 * flicker)));
      this.glow.setMatrixAt(i, this.matrix.compose(this.position, this.quaternion, this.scale));
      if (spot.light) this.lights[lightIndex++].intensity = lit * LIGHT_INTENSITY * (0.9 + 0.1 * flicker);
    });
    this.flames.visible = this.glow.visible = any;
    this.flames.instanceMatrix.needsUpdate = this.glow.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [this.flames, this.glow]) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); mesh.dispose(); }
    for (const light of this.lights) light.dispose();
  }
}
