/**
 * The tournament's scenery: a martial arts stadium round the battle grid. Static and procedural; nothing
 * here knows about the battle. Its shadows are drawn once, since nothing that casts them moves.
 */
import * as THREE from 'three';
import { arenaSkyDome } from '../arena-scenery';
import { StadiumParts, buildLawn, buildRing, buildRubble, type StadiumMaterial } from './stadium-geometry';
import { LAWN_TILE_M, lawnTexture, ringTexture, stoneTexture } from './stadium-textures';

/** Clear colour: the sky's haze, also what shows where nothing is drawn. */
export const STADIUM_BACKGROUND = '#a8d8f4';
/** Flat things that catch shadows but are too low to throw any. */
const NO_CAST: ReadonlySet<StadiumMaterial> = new Set(['lawn', 'ring']);

export class TournamentStadium {
  readonly group = new THREE.Group();
  /** Lights of a bright noon, high over the spectator's left shoulder. */
  readonly sun = new THREE.DirectionalLight('#fff3dc', 2.7);
  readonly hemi = new THREE.HemisphereLight('#e4f1ff', '#8a9a5c', 1.5);
  private readonly time = { value: 0 };
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];

  constructor(anisotropy: number) {
    this.group.name = 'arena:stadium';
    const parts = new StadiumParts();
    buildLawn(parts, LAWN_TILE_M);
    buildRing(parts);
    buildRubble(parts);

    const maps: Partial<Record<StadiumMaterial, THREE.Texture>> = {
      ring: ringTexture(anisotropy), lawn: lawnTexture(anisotropy), stone: stoneTexture(anisotropy),
    };
    this.textures.push(...Object.values(maps));
    for (const [key, geometry] of parts.merge()) {
      const material = new THREE.MeshLambertMaterial({ map: maps[key] ?? null, vertexColors: true });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `arena:stadium:${key}`;
      mesh.receiveShadow = true;
      mesh.castShadow = !NO_CAST.has(key);
      this.geometries.push(geometry); this.materials.push(material);
      this.group.add(mesh);
    }

    const sky = arenaSkyDome({ zenith: '#0f63d8', mid: '#3f9cf0', horizon: '#a8d8f4', below: '#a6d488', spread: 0.4, clouds: 0.75, cloudColor: '#ffffff' }, this.time);
    this.geometries.push(sky.geometry); this.materials.push(sky.material);
    this.group.add(sky);

    this.sun.position.set(-34, 62, 44);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.06;
    Object.assign(this.sun.shadow.camera, { left: -52, right: 52, top: 46, bottom: -46, near: 10, far: 170 });
    this.group.add(this.sun, this.sun.target, this.hemi);
  }

  update(nowMs: number): void {
    this.time.value = (nowMs % 600_000) / 1000;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    for (const texture of this.textures) texture.dispose();
    this.sun.dispose();
    this.hemi.dispose();
  }
}
