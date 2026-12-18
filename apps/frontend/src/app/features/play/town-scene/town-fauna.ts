/**
 * Town animals (cidades vivas §10): the server decides each animal's legs
 * (`TownFaunaLeg`, via TownStore); this draws them. Every client poses an
 * animal with the shared `faunaPoseAt` from the server clock, so everyone sees
 * the same animal in the same place. Animals are never pick targets.
 *
 * Models: assets/fauna/<species>.glb (tools/fauna-assets), lowercase clips.
 * What a model lacks is done here: the chicken runs and flies on its walk clip
 * (faster, with a flutter), the dog barks by opening its jaw bone.
 */
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { faunaPoseAt, type TownFaunaGait, type TownFaunaLeg, type TownFaunaSpecies } from '@nanommo/shared';

export type FaunaSoundName = 'fauna_cluck' | 'fauna_squawk' | 'fauna_bark';
export interface FaunaAudio { playAt(name: FaunaSoundName, opts: { volume: number; rate: number }): void }
type GltfLike = { scene: THREE.Object3D; animations: THREE.AnimationClip[] };
type Loader = (url: string) => Promise<GltfLike>;

/** Full volume up to this far from the camera target, silent beyond FAUNA_SOUND_SILENT_M. */
export const FAUNA_SOUND_FULL_M = 6;
export const FAUNA_SOUND_SILENT_M = 45;
/** A sound found this late (a tab coming back, a slow frame) is skipped, not played late. */
export const FAUNA_SOUND_LATE_MS = 1500;

/** 0..1 loudness for a sound this far from the camera target (quadratic falloff). */
export function faunaSoundVolume(distance: number): number {
  if (distance <= FAUNA_SOUND_FULL_M) return 1;
  if (distance >= FAUNA_SOUND_SILENT_M) return 0;
  const k = (FAUNA_SOUND_SILENT_M - distance) / (FAUNA_SOUND_SILENT_M - FAUNA_SOUND_FULL_M);
  return k * k;
}

/** Loudness of each sound kind before the distance falloff. */
const SOUND_LEVEL: Record<string, number> = { cluck: 0.45, squawk: 0.6, bark: 0.6 };

/** Clip and playback speed per gait (missing clips fall back to walk, then idle). */
const GAIT_CLIPS: Record<TownFaunaSpecies, Partial<Record<TownFaunaGait, [string, number]>>> = {
  chicken: { idle: ['idle', 1], walk: ['walk', 1.1], run: ['walk', 2.6], fly: ['walk', 3.4], lie: ['sit', 1], poke: ['peck', 1] },
  dog: { idle: ['idle', 1], walk: ['walk', 1], run: ['run', 1.05], fly: ['run', 1.2], lie: ['lie', 1], poke: ['sit', 1] },
  cat: { idle: ['idle', 1], walk: ['walk', 1], run: ['run', 1], lie: ['lie', 1], climb: ['run', 0.8], poke: ['idle', 1] },
  macaw: { idle: ['idle', 1], fly: ['fly', 1], walk: ['idle', 1], run: ['fly', 1.3] },
  monkey: { idle: ['idle', 1], walk: ['walk', 1], run: ['run', 1], climb: ['climb', 1], unicycle: ['idle', 1], poke: ['poke', 1] },
};
/** How fast an animal turns to face its way (radians per second). */
const TURN_SPEED = 9;
const CROSSFADE_S = 0.18;

interface Animal {
  id: string;
  species: TownFaunaSpecies;
  leg: TownFaunaLeg;
  root: THREE.Group;
  model: THREE.Object3D | null;
  mixer: THREE.AnimationMixer | null;
  clips: Map<string, THREE.AnimationClip>;
  action: THREE.AnimationAction | null;
  clip: string | null;
  timeScale: number;
  facing: number;
  /** Rev whose sound already played (or was skipped). */
  soundRev: number;
  jaw: THREE.Object3D | null;
  /** The jaw's rest rotation (clips that do not move it leave it there). */
  jawRest: number;
  loading: Promise<void>;
}

function releaseMixer(animal: Animal): void {
  if (!animal.mixer) return;
  animal.mixer.stopAllAction();
  if (animal.model) animal.mixer.uncacheRoot(animal.model);
}

/** Disposes every geometry, material and texture under `root`. */
function freeObject(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (!material) continue;
      for (const value of Object.values(material)) if ((value as THREE.Texture)?.isTexture) (value as THREE.Texture).dispose();
      material.dispose();
    }
  });
}

export class TownFauna {
  readonly group = new THREE.Group();
  private readonly animals = new Map<string, Animal>();
  private readonly models = new Map<TownFaunaSpecies, Promise<GltfLike>>();
  /** Models that finished loading (their GPU resources are freed on dispose). */
  private readonly loaded = new Set<GltfLike>();
  private disposed = false;

  constructor(
    scene: THREE.Object3D,
    private readonly assetBase: string,
    private readonly audio?: FaunaAudio,
    private readonly load: Loader = defaultLoader(),
  ) {
    this.group.name = 'fauna';
    scene.add(this.group);
  }

  /** Every animal's latest leg; an older rev than the one held is ignored; animals not listed are removed. */
  setLegs(legs: readonly TownFaunaLeg[]): void {
    if (this.disposed) return;
    const listed = new Set<string>();
    for (const leg of legs) {
      listed.add(leg.animalId);
      const animal = this.animals.get(leg.animalId);
      if (!animal) { this.animals.set(leg.animalId, this.create(leg)); continue; }
      if (leg.rev > animal.leg.rev) animal.leg = leg;
    }
    for (const [id, animal] of this.animals) {
      if (listed.has(id)) continue;
      this.group.remove(animal.root);
      releaseMixer(animal);
      this.animals.delete(id);
    }
  }

  /** Resolves once every animal handed so far has its model (tests; the scene just draws them when ready). */
  async whenLoaded(): Promise<void> {
    await Promise.all([...this.animals.values()].map((a) => a.loading));
  }

  update(nowMs: number, dtMs: number, camTarget: { x: number; z: number }): void {
    const dt = Math.max(0, dtMs) / 1000;
    for (const animal of this.animals.values()) {
      const { leg } = animal;
      const pose = faunaPoseAt(leg, nowMs);
      const moving = leg.from.x !== leg.to.x || leg.from.z !== leg.to.z;
      animal.root.visible = pose.gait !== 'hidden';
      animal.root.position.set(pose.x, pose.y, pose.z);
      if (moving && pose.gait !== 'idle') animal.facing = turnToward(animal.facing, pose.facing, TURN_SPEED * dt);
      animal.root.rotation.y = animal.facing;
      this.playGait(animal, pose.gait, leg.rev);
      animal.mixer?.update(dt);
      this.procedural(animal, pose.gait, nowMs);
      this.sound(animal, nowMs, pose, camTarget);
    }
  }

  /** What is drawn for an animal (tests and the dev perf readout). */
  inspect(id: string): { position: THREE.Vector3; visible: boolean; clip: string | null; timeScale: number } | null {
    const a = this.animals.get(id);
    return a ? { position: a.root.position.clone(), visible: a.root.visible, clip: a.clip, timeScale: a.timeScale } : null;
  }

  dispose(): void {
    this.disposed = true;
    for (const a of this.animals.values()) releaseMixer(a);
    this.animals.clear();
    this.group.removeFromParent();
    // Clones share the templates' geometries, materials and textures: free them
    // once from each loaded model (one still loading is freed when it lands).
    for (const gltf of this.loaded) freeObject(gltf.scene);
    this.loaded.clear();
    this.models.clear();
  }

  private create(leg: TownFaunaLeg): Animal {
    const root = new THREE.Group();
    root.name = `fauna:${leg.animalId}`;
    const start = faunaPoseAt(leg, leg.startAt);
    const animal: Animal = {
      id: leg.animalId, species: leg.species, leg, root, model: null, mixer: null, clips: new Map(), action: null, clip: null, timeScale: 1,
      facing: start.facing, soundRev: 0, jaw: null, jawRest: 0, loading: Promise.resolve(),
    };
    this.group.add(root);
    animal.loading = this.model(leg.species).then((gltf) => {
      if (this.disposed || this.animals.get(animal.id) !== animal) return;
      const model = cloneSkinned(gltf.scene);
      model.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = false; mesh.frustumCulled = false; }
      });
      animal.model = model;
      animal.mixer = new THREE.AnimationMixer(model);
      for (const clip of gltf.animations) animal.clips.set(clip.name, clip);
      animal.jaw = model.getObjectByName('SnoutLower_metarig') ?? null;
      animal.jawRest = animal.jaw?.rotation.x ?? 0;
      root.add(model);
    }).catch(() => { /* A missing model only hides this animal. */ });
    return animal;
  }

  private model(species: TownFaunaSpecies): Promise<GltfLike> {
    let pending = this.models.get(species);
    if (!pending) {
      pending = this.load(`${this.assetBase}${species}.glb`);
      pending.then((gltf) => (this.disposed ? freeObject(gltf.scene) : this.loaded.add(gltf))).catch(() => undefined);
      this.models.set(species, pending);
    }
    return pending;
  }

  /** Crossfades to the gait's clip; the chicken pecks on every other idle leg. */
  private playGait(animal: Animal, gait: TownFaunaGait, rev: number): void {
    if (!animal.mixer) return;
    let [name, timeScale] = GAIT_CLIPS[animal.species][gait] ?? ['idle', 1];
    if (animal.species === 'chicken' && gait === 'idle' && rev % 2 === 1 && animal.clips.has('peck')) name = 'peck';
    if (!animal.clips.has(name)) name = animal.clips.has('walk') && gait !== 'idle' && gait !== 'lie' ? 'walk' : 'idle';
    const clip = animal.clips.get(name);
    if (!clip) return;
    if (animal.clip === name) {
      if (animal.action && animal.timeScale !== timeScale) animal.action.setEffectiveTimeScale(timeScale);
      animal.timeScale = timeScale;
      return;
    }
    const next = animal.mixer.clipAction(clip);
    next.reset().setEffectiveTimeScale(timeScale).setEffectiveWeight(1).play();
    if (animal.action) next.crossFadeFrom(animal.action, CROSSFADE_S, false);
    animal.action = next;
    animal.clip = name;
    animal.timeScale = timeScale;
  }

  /** Motion the models have no clip for: a flutter while flying, the dog's jaw while barking. */
  private procedural(animal: Animal, gait: TownFaunaGait, nowMs: number): void {
    const model = animal.model;
    if (!model) return;
    if (gait === 'fly' && animal.species === 'chicken') {
      model.rotation.x = -0.45;
      model.position.y = Math.abs(Math.sin(nowMs / 45)) * 0.06;
      model.rotation.z = Math.sin(nowMs / 30) * 0.12;
    } else {
      model.rotation.x = 0;
      model.rotation.z = 0;
      model.position.y = 0;
    }
    if (animal.jaw) {
      const sound = animal.leg.sound;
      const t = sound?.kind === 'bark' ? nowMs - sound.at : -1;
      const open = t >= 0 && t < 700 ? Math.max(0, Math.sin((t / 700) * Math.PI * 4)) * 0.45 : 0;
      animal.jaw.rotation.x = animal.jawRest + open;
    }
  }

  /** Plays the leg's sound once, at its moment, louder near the camera target. */
  private sound(animal: Animal, nowMs: number, pose: { x: number; z: number }, camTarget: { x: number; z: number }): void {
    const { leg } = animal;
    const sound = leg.sound;
    if (!sound || animal.soundRev >= leg.rev || nowMs < sound.at) return;
    animal.soundRev = leg.rev;
    if (nowMs - sound.at > FAUNA_SOUND_LATE_MS || !this.audio || !animal.root.visible) return;
    const volume = faunaSoundVolume(Math.hypot(pose.x - camTarget.x, pose.z - camTarget.z)) * (SOUND_LEVEL[sound.kind] ?? 0.5);
    if (volume <= 0) return;
    // A little pitch variation, the same on every client (from the leg's rev).
    const rate = 0.93 + ((leg.rev * 2654435761) % 1000) / 1000 * 0.14;
    this.audio.playAt(`fauna_${sound.kind}` as FaunaSoundName, { volume, rate });
  }
}

function turnToward(from: number, to: number, maxStep: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d) <= maxStep ? to : from + Math.sign(d) * maxStep;
}

function defaultLoader(): Loader {
  let loader: Promise<{ loadAsync(url: string): Promise<GltfLike> }> | null = null;
  return async (url) => {
    loader ??= import('three/examples/jsm/loaders/GLTFLoader.js').then((m) => new m.GLTFLoader());
    return (await loader).loadAsync(url);
  };
}
