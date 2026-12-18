/**
 * Town animals (cidades vivas §10): the server decides each animal's legs
 * (`TownFaunaLeg`, via TownStore); this draws them. Every client poses an
 * animal with the shared `faunaPoseAt` from the server clock, so everyone sees
 * the same animal in the same place. Animals are never pick targets.
 *
 * Models: assets/fauna/<species>.glb (tools/fauna-assets), lowercase clips.
 * What a model lacks is done here: the chicken runs and flies on its walk clip
 * (faster, with a flutter), the dog barks by opening its jaw bone, the cat
 * runs on a faster walk, the monkey (a four-legged macaque) climbs on its walk
 * clip pitched nose-up against the column and rides, sitting, a unicycle built here. A `pair` entry (the macaws) is drawn as two birds.
 * Only the monkey can be clicked (`pickTargets`): it flees, seen by everyone. The chicken reacts only to players walking up to it.
 * Every animal is drawn at FAUNA_SCALE: its root is scaled, so models, the pair's second bird,
 * the hit box and the unicycle grow together; positions (the leg's) are world metres.
 */
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { TOWN_FAUNA_SCALE, faunaPoseAt, type TownFaunaGait, type TownFaunaLeg, type TownFaunaSpecies } from '@nanommo/shared';

export type FaunaSoundName = 'fauna_cluck' | 'fauna_squawk' | 'fauna_bark' | 'fauna_meow' | 'fauna_macaw_scream'
  | 'fauna_monkey_scream' | 'fauna_monkey_hoot' | 'fauna_monkey_chatter';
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
const SOUND_LEVEL: Record<string, number> = {
  cluck: 0.45, squawk: 0.6, bark: 0.6, meow: 0.5, macaw_scream: 0.75, monkey_scream: 0.7, monkey_hoot: 0.55, monkey_chatter: 0.5,
};

/** How much bigger than their models the animals are drawn (cidades vivas feedback: +80%). */
export const FAUNA_SCALE = TOWN_FAUNA_SCALE;
/** Species with a hit box: a click makes the monkey flee. */
const CLICKABLE = new Set<TownFaunaSpecies>(['monkey']);

/** The second bird of a pair, in the leg's local frame (model units, scaled with the root) (x right, y up, z ahead), and its flap phase shift. */
export const FAUNA_PAIR_OFFSET = new THREE.Vector3(0.9, 0.3, 0.6);
const PAIR_PHASE = 0.25;
/** The monkey's unicycle: wheel radius and the seat height it stands on. */
const WHEEL_R = 0.17;
const SEAT_Y = 0.5;
/** Model units the climbing monkey is lifted by, about half its body length (it pivots at its feet). */
const MONKEY_CLIMB_LIFT = 0.3;

/** Clip and playback speed per gait (missing clips fall back to walk, then idle). */
const GAIT_CLIPS: Record<TownFaunaSpecies, Partial<Record<TownFaunaGait, [string, number]>>> = {
  chicken: { idle: ['idle', 1], walk: ['walk', 1.1], run: ['walk', 2.6], fly: ['walk', 3.4], lie: ['sit', 1], poke: ['peck', 1] },
  dog: { idle: ['idle', 1], walk: ['walk', 1], run: ['run', 1.05], fly: ['run', 1.2], lie: ['lie', 1], poke: ['sit', 1] },
  cat: { idle: ['idle', 1], walk: ['walk', 1.1], run: ['walk', 2.3], lie: ['sit', 1], poke: ['swoosh', 1] },
  macaw: { idle: ['idle', 1], fly: ['fly', 1], walk: ['idle', 1], run: ['fly', 1.3] },
  monkey: { idle: ['idle', 1], walk: ['walk', 1], run: ['run', 1], climb: ['walk', 1.3], unicycle: ['sit', 1], poke: ['happy', 1] },
};
/** How fast an animal turns to face its way (radians per second). */
const TURN_SPEED = 9;
const CROSSFADE_S = 0.18;

/** One drawn model with its own mixer (a pair has two). */
interface Rig {
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  action: THREE.AnimationAction | null;
  /** Fraction of a clip this rig runs ahead (the second bird flaps out of step). */
  phase: number;
}

interface Animal {
  id: string;
  species: TownFaunaSpecies;
  leg: TownFaunaLeg;
  root: THREE.Group;
  /** The main model (and the pair's first bird); rigs[1] is the second bird. */
  model: THREE.Object3D | null;
  rigs: Rig[];
  clips: Map<string, THREE.AnimationClip>;
  clip: string | null;
  timeScale: number;
  /** Clickable box (the monkey). */
  hit: THREE.Mesh | null;
  /** The monkey's unicycle and its wheel's turn (radians). */
  unicycle: THREE.Group | null;
  wheel: THREE.Object3D | null;
  wheelAngle: number;
  lastX: number;
  lastZ: number;
  facing: number;
  /** Rev whose sound already played (or was skipped). */
  soundRev: number;
  jaw: THREE.Object3D | null;
  /** The jaw's rest rotation (clips that do not move it leave it there). */
  jawRest: number;
  loading: Promise<void>;
}

function releaseMixer(animal: Animal): void {
  for (const rig of animal.rigs) {
    rig.mixer.stopAllAction();
    rig.mixer.uncacheRoot(rig.model);
  }
}

/** A small circus unicycle (wheel, fork, seat), feet of the rider at SEAT_Y. */
function buildUnicycle(): { group: THREE.Group; wheel: THREE.Object3D } {
  const group = new THREE.Group();
  group.name = 'unicycle';
  const red = new THREE.MeshStandardMaterial({ color: 0xc8372d, roughness: 0.55 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9bec4, metalness: 0.6, roughness: 0.35 });
  const tyre = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9 });
  const wheel = new THREE.Group();
  wheel.position.y = WHEEL_R;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(WHEEL_R - 0.02, 0.025, 8, 24), tyre);
  rim.rotation.y = Math.PI / 2;
  wheel.add(rim);
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.012, (WHEEL_R - 0.03) * 2, 0.012), steel);
    spoke.rotation.x = (i * Math.PI) / 4;
    wheel.add(spoke);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10), red);
  hub.rotation.z = Math.PI / 2;
  wheel.add(hub);
  group.add(wheel);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.018, SEAT_Y - WHEEL_R, 0.018), red);
    leg.position.set(side * 0.04, WHEEL_R + (SEAT_Y - WHEEL_R) / 2 - 0.03, 0);
    group.add(leg);
  }
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.035, 0.2), red);
  seat.position.y = SEAT_Y - 0.03;
  group.add(seat);
  group.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
  group.visible = false;
  return { group, wheel };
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
  private readonly hitGeometry = new THREE.BoxGeometry(0.6, 0.85, 0.6).translate(0, 0.42, 0);
  private readonly hitMaterial = new THREE.MeshBasicMaterial({ visible: false });

  constructor(
    scene: THREE.Object3D,
    private readonly assetBase: string,
    private readonly audio?: FaunaAudio,
    private readonly load: Loader = defaultLoader(),
    /** Entries drawn as a pair (`TownFaunaDef.pair`). */
    private readonly pairs: ReadonlySet<string> = new Set(),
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
      for (const rig of animal.rigs) rig.mixer.update(dt);
      this.procedural(animal, pose.gait, nowMs);
      this.ride(animal, pose);
      this.sound(animal, nowMs, pose, camTarget);
    }
  }

  /** What is drawn for an animal (tests and the dev perf readout); `birds`: world positions of each drawn model. */
  inspect(id: string): { position: THREE.Vector3; visible: boolean; clip: string | null; timeScale: number; birds: THREE.Vector3[]; unicycle: boolean } | null {
    const a = this.animals.get(id);
    if (!a) return null;
    a.root.updateMatrixWorld(true);
    const birds = a.rigs.map((r) => r.model.getWorldPosition(new THREE.Vector3()));
    return { position: a.root.position.clone(), visible: a.root.visible, clip: a.clip, timeScale: a.timeScale, birds, unicycle: !!a.unicycle?.visible };
  }

  /** The unicycle wheel's turn in radians (tests), or null without a unicycle. */
  unicycleWheelAngle(id: string): number | null {
    const a = this.animals.get(id);
    return a?.unicycle ? a.wheelAngle : null;
  }

  /** Click targets: the visible monkeys' hit boxes (`userData.faunaId`). Other animals are never clickable. */
  pickTargets(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const a of this.animals.values()) if (a.hit && a.root.visible) out.push(a.hit);
    return out;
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
    freeObject(this.group);
    this.hitGeometry.dispose();
    this.hitMaterial.dispose();
  }

  private create(leg: TownFaunaLeg): Animal {
    const root = new THREE.Group();
    root.name = `fauna:${leg.animalId}`;
    root.scale.setScalar(FAUNA_SCALE);
    const start = faunaPoseAt(leg, leg.startAt);
    const animal: Animal = {
      id: leg.animalId, species: leg.species, leg, root, model: null, rigs: [], clips: new Map(), clip: null, timeScale: 1,
      hit: null, unicycle: null, wheel: null, wheelAngle: 0, lastX: start.x, lastZ: start.z,
      facing: start.facing, soundRev: 0, jaw: null, jawRest: 0, loading: Promise.resolve(),
    };
    this.group.add(root);
    if (CLICKABLE.has(leg.species)) {
      animal.hit = new THREE.Mesh(this.hitGeometry, this.hitMaterial);
      animal.hit.name = `fauna-hit:${leg.animalId}`;
      animal.hit.userData['faunaId'] = leg.animalId;
      root.add(animal.hit);
    }
    if (leg.species === 'monkey') {
      const { group, wheel } = buildUnicycle();
      animal.unicycle = group;
      animal.wheel = wheel;
      root.add(group);
    }
    const copies = this.pairs.has(leg.animalId) ? 2 : 1;
    animal.loading = this.model(leg.species).then((gltf) => {
      if (this.disposed || this.animals.get(animal.id) !== animal) return;
      for (const clip of gltf.animations) animal.clips.set(clip.name, clip);
      for (let i = 0; i < copies; i++) {
        const model = cloneSkinned(gltf.scene);
        model.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = false; mesh.frustumCulled = false; }
        });
        if (i === 1) model.position.copy(FAUNA_PAIR_OFFSET);
        animal.rigs.push({ model, mixer: new THREE.AnimationMixer(model), action: null, phase: i === 1 ? PAIR_PHASE : 0 });
        root.add(model);
      }
      animal.model = animal.rigs[0].model;
      animal.jaw = animal.model.getObjectByName('SnoutLower_metarig') ?? null;
      animal.jawRest = animal.jaw?.rotation.x ?? 0;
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

  /**
   * Crossfades every rig to the gait's clip. Idle variety, the same on every
   * client (from the leg's rev): the chicken pecks on every other idle leg, a
   * macaw preens on every third, the cat swishes its tail on every third.
   */
  private playGait(animal: Animal, gait: TownFaunaGait, rev: number): void {
    if (!animal.rigs.length) return;
    let [name, timeScale] = GAIT_CLIPS[animal.species][gait] ?? ['idle', 1];
    if (gait === 'idle') {
      const variant = animal.species === 'chicken' && rev % 2 === 1 ? 'peck'
        : animal.species === 'macaw' && rev % 3 === 0 ? 'preen'
        : animal.species === 'cat' && rev % 3 === 0 ? 'swoosh' : null;
      if (variant && animal.clips.has(variant)) name = variant;
    }
    if (!animal.clips.has(name)) name = animal.clips.has('walk') && gait !== 'idle' && gait !== 'lie' ? 'walk' : 'idle';
    const clip = animal.clips.get(name);
    if (!clip) return;
    if (animal.clip === name) {
      if (animal.timeScale !== timeScale) for (const rig of animal.rigs) rig.action?.setEffectiveTimeScale(timeScale);
      animal.timeScale = timeScale;
      return;
    }
    for (const rig of animal.rigs) {
      const next = rig.mixer.clipAction(clip);
      next.reset().setEffectiveTimeScale(timeScale).setEffectiveWeight(1).play();
      next.time = (rig.phase * clip.duration) % Math.max(clip.duration, 1e-6);
      if (rig.action) next.crossFadeFrom(rig.action, CROSSFADE_S, false);
      rig.action = next;
    }
    animal.clip = name;
    animal.timeScale = timeScale;
  }

  /** The monkey on its unicycle: shown only on unicycle legs, the wheel turning with the distance ridden. */
  private ride(animal: Animal, pose: { x: number; z: number; gait: TownFaunaGait }): void {
    if (!animal.unicycle) return;
    const riding = pose.gait === 'unicycle';
    animal.unicycle.visible = riding;
    if (animal.model) animal.model.position.y = riding ? SEAT_Y : animal.model.position.y;
    if (animal.hit) animal.hit.position.y = riding ? SEAT_Y : 0;
    const moved = Math.hypot(pose.x - animal.lastX, pose.z - animal.lastZ);
    animal.lastX = pose.x;
    animal.lastZ = pose.z;
    if (riding && moved < 5) {
      animal.wheelAngle += moved / (WHEEL_R * FAUNA_SCALE);
      if (animal.wheel) animal.wheel.rotation.x = animal.wheelAngle;
    }
  }

  /** Motion the models have no clip for: a flutter while flying, the dog's jaw while barking. */
  private procedural(animal: Animal, gait: TownFaunaGait, nowMs: number): void {
    const model = animal.model;
    if (!model) return;
    if (gait === 'fly' && animal.species === 'chicken') {
      model.rotation.x = -0.45;
      model.position.y = Math.abs(Math.sin(nowMs / 45)) * 0.06;
      model.rotation.z = Math.sin(nowMs / 30) * 0.12;
    } else if (animal.species === 'monkey' && climbingUp(animal.leg, nowMs)) {
      // On all fours up (or, backwards, down) the column face: nose up, paws on the stone (every climb leg
      // steps a little inward, so the animal already faces the column), lifted so the hind legs clear the floor.
      model.rotation.x = -Math.PI / 2;
      model.rotation.y = 0;
      model.rotation.z = 0;
      model.position.y = MONKEY_CLIMB_LIFT;
    } else {
      model.rotation.x = 0;
      model.rotation.y = 0;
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
    // A little pitch variation, the same on every client (from the leg's rev, which is clock-sized: keep it in safe integers).
    const rate = 0.93 + (((leg.rev % 1_000_003) * 7919) % 1000) / 1000 * 0.14;
    this.audio.playAt(`fauna_${sound.kind}` as FaunaSoundName, { volume, rate });
  }
}

/** The vertical part of a climb leg: across done, height still changing (faunaPoseAt climbs after crossing). */
function climbingUp(leg: TownFaunaLeg, nowMs: number): boolean {
  if (leg.gait !== 'climb' || nowMs >= leg.endAt || nowMs < leg.startAt) return false;
  const fy = leg.from.y ?? 0;
  const ty = leg.to.y ?? 0;
  if (Math.abs(ty - fy) < 0.05) return false;
  const pose = faunaPoseAt(leg, nowMs);
  return Math.hypot(pose.x - leg.to.x, pose.z - leg.to.z) < 1e-6;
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
