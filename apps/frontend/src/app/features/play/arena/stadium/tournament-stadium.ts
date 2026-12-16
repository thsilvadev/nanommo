/**
 * The tournament's scenery: a martial arts stadium round the battle grid. Static and procedural; nothing
 * here knows about the battle. Its shadows are drawn once, since nothing that casts them moves.
 */
import * as THREE from 'three';
import { arenaSkyDome } from '../arena-scenery';
import { StadiumParts, buildLawn, buildRing, buildRubble, type StadiumMaterial } from './stadium-geometry';
import { BOARD_AT, buildBackWall, buildGate, buildHall } from './stadium-buildings';
import { buildCrowd, buildStands, crowdFans } from './stadium-crowd';
import { buildDecor } from './stadium-decor';
import { stadiumDaylight } from './stadium-daylight';
import { StadiumTorches, buildTorchPosts } from './stadium-torches';
import { BACK_WALL_Z, LAWN_Y } from './stadium-layout';
import { LAWN_TILE_M, brickTexture, emblemTexture, lawnTexture, ringTexture, signTexture, stoneTexture, thatchTexture } from './stadium-textures';

/** Clear colour: the sky's haze, also what shows where nothing is drawn. */
export const STADIUM_BACKGROUND = '#a8d8f4';
/** Where the sun shines from at noon (relative to the middle of the ring). */
const SUN_AT = new THREE.Vector3(-34, 62, 44);
/**
 * The moon, in the sky behind the gate: low enough (degrees over the horizon) to rise over the hall in the broadcast
 * shot, right of the board, in the gap of sky between the board and the right-hand sail.
 */
const MOON_ELEVATION_DEG = 10, MOON_BEARING_DEG = 7;
const MOON_DIR = bearing(MOON_ELEVATION_DEG, MOON_BEARING_DEG);
/**
 * The moonlight comes from behind the gate, near the moon's bearing, but from higher up: from the disc's height the
 * hall's shadow would cover the whole ring; from here it stops short of it.
 */
const MOONLIGHT_DIR = bearing(35, 7);
function bearing(elevationDeg: number, rightDeg: number): THREE.Vector3 {
  const e = (elevationDeg * Math.PI) / 180, r = (rightDeg * Math.PI) / 180;
  return new THREE.Vector3(Math.cos(e) * Math.sin(r), Math.sin(e), -Math.cos(e) * Math.cos(r));
}
/** Flat things that catch shadows but are too low to throw any. */
const NO_CAST: ReadonlySet<StadiumMaterial> = new Set(['lawn', 'ring']);

/** What the stands need from a match. */
export interface StadiumCrowdFrame { teams: [string, string]; swellA: number; swellB: number }

export class TournamentStadium {
  readonly group = new THREE.Group();
  /** Lights of a bright noon, high over the spectator's left shoulder. */
  readonly sun = new THREE.DirectionalLight('#fff3dc', 2.7);
  readonly hemi = new THREE.HemisphereLight('#e4f1ff', '#8a9a5c', 1.5);
  private readonly time = { value: 0 };
  /** Stands still for people who asked their system for less motion. */
  private readonly crowdTime = { value: 0 };
  private readonly calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  private readonly crowd: THREE.InstancedMesh;
  /** The match's two sides in the stands. */
  private readonly fans = crowdFans();
  private readonly sky: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly torches: StadiumTorches;
  /** Clear colour of the scene for the current light (the runtime paints it). */
  background = STADIUM_BACKGROUND;
  private lastLight = '';
  /** The directional light has moved since the shadows were last drawn. */
  private shadowsDirty = false;
  private readonly lightDir = new THREE.Vector3();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];

  constructor(anisotropy: number) {
    this.group.name = 'arena:stadium';
    const parts = new StadiumParts();
    buildLawn(parts, LAWN_TILE_M);
    buildRing(parts);
    buildRubble(parts);
    buildBackWall(parts);
    buildGate(parts);
    buildHall(parts);
    buildStands(parts);
    buildDecor(parts);
    buildTorchPosts(parts);

    const maps: Partial<Record<StadiumMaterial, THREE.Texture>> = {
      ring: ringTexture(anisotropy), lawn: lawnTexture(anisotropy), stone: stoneTexture(anisotropy),
      brick: brickTexture(anisotropy), thatch: thatchTexture(anisotropy),
    };
    this.textures.push(...Object.values(maps));
    for (const [key, geometry] of parts.merge()) {
      const material = new THREE.MeshLambertMaterial({ map: maps[key] ?? null, vertexColors: true, side: key === 'foliage' ? THREE.DoubleSide : THREE.FrontSide });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `arena:stadium:${key}`;
      mesh.receiveShadow = true;
      mesh.castShadow = !NO_CAST.has(key);
      this.geometries.push(geometry); this.materials.push(material);
      this.group.add(mesh);
    }

    this.picture('sign', signTexture(anisotropy), new THREE.PlaneGeometry(15.8, 3.2), 0, BOARD_AT.y, BOARD_AT.z);
    this.picture('emblem', emblemTexture(anisotropy), new THREE.CircleGeometry(1.05, 32), 0, LAWN_Y + 1.75, BACK_WALL_Z + 2.55);

    const crowd = this.crowd = buildCrowd(this.crowdTime, this.fans);
    this.geometries.push(crowd.geometry); this.materials.push(crowd.material);
    this.group.add(crowd);

    const sky = this.sky = arenaSkyDome({ zenith: '#0f63d8', mid: '#3f9cf0', horizon: '#a8d8f4', below: '#a6d488', spread: 0.4, clouds: 0.75, cloudColor: '#ffffff' }, this.time);
    sky.material.uniforms['uMoonDir'].value.copy(MOON_DIR);
    this.geometries.push(sky.geometry); this.materials.push(sky.material);
    this.group.add(sky);

    this.sun.position.copy(SUN_AT);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.06;
    Object.assign(this.sun.shadow.camera, { left: -52, right: 52, top: 46, bottom: -46, near: 10, far: 170 });
    this.group.add(this.sun, this.sun.target, this.hemi);

    this.torches = new StadiumTorches(this.calm);
    this.group.add(this.torches.group);
  }

  /** A painted board facing the spectator. */
  private picture(name: string, map: THREE.Texture, geometry: THREE.BufferGeometry, x: number, y: number, z: number): void {
    const material = new THREE.MeshLambertMaterial({ map });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `arena:stadium:${name}`;
    mesh.position.set(x, y, z);
    this.geometries.push(geometry); this.materials.push(material); this.textures.push(map);
    this.group.add(mesh);
  }

  /**
   * `elapsedMs`: time into the battle on screen (null outside a battle): noon → sunset from 90 s → moonlit night
   * from 150 s → dawn from 210 s → noon again in sudden death (240 s on).
   * `crowd`: the match's team colours and each side's cheer (0..1); the fans of each side wear and cheer for it.
   */
  update(nowMs: number, elapsedMs: number | null = null, crowd?: StadiumCrowdFrame): void {
    this.time.value = (nowMs % 600_000) / 1000;
    if (!this.calm) this.crowdTime.value = this.time.value;
    const fans = this.fans;
    fans.on.value = crowd ? 1 : 0;
    if (crowd) { fans.teamA.value.set(crowd.teams[0]); fans.teamB.value.set(crowd.teams[1]); }
    fans.swellA.value = crowd && !this.calm ? crowd.swellA : 0;
    fans.swellB.value = crowd && !this.calm ? crowd.swellB : 0;
    const light = stadiumDaylight(elapsedMs);
    const key = JSON.stringify(light);
    if (key !== this.lastLight) {
      this.lastLight = key;
      this.sun.color.set(light.sun.color); this.sun.intensity = light.sun.intensity;
      this.hemi.color.set(light.hemi.sky); this.hemi.groundColor.set(light.hemi.ground); this.hemi.intensity = light.hemi.intensity;
      const u = this.sky.material.uniforms;
      u['uZenith'].value.set(light.sky.zenith); u['uMid'].value.set(light.sky.mid); u['uHorizon'].value.set(light.sky.horizon);
      u['uCloud'].value.set('#ffffff').lerp(new THREE.Color('#3a4466'), light.dusk);
      u['uBelow'].value.set('#a6d488').lerp(new THREE.Color('#1c2a22'), light.dusk);
      this.background = light.background;
      u['uMoon'].value = light.moon.visible;
      // By night the light comes from the moon; it turns in steps, each one asking for the shadows again.
      const dir = this.lightDir.copy(SUN_AT).normalize().lerp(MOONLIGHT_DIR, light.moon.intensity).normalize().multiplyScalar(SUN_AT.length());
      if (!dir.equals(this.sun.position)) { this.sun.position.copy(dir); this.shadowsDirty = true; }
    }
    this.torches.update(elapsedMs, this.time.value);
  }

  /** Whether the stadium's shadows need drawing again (the light has moved); resets the request. */
  takeShadowsDirty(): boolean {
    const dirty = this.shadowsDirty;
    this.shadowsDirty = false;
    return dirty;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    for (const texture of this.textures) texture.dispose();
    this.crowd.dispose();
    this.torches.dispose();
    this.sun.dispose();
    this.hemi.dispose();
  }
}
