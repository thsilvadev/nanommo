import * as THREE from 'three';
import { faunaPoseAt, type TownFaunaLeg } from '@nanommo/shared';
import { FAUNA_SCALE, TownFauna, faunaSoundVolume, type FaunaAudio } from './town-fauna';

const CLIPS: Record<string, string[]> = {
  chicken: ['idle', 'walk', 'peck', 'sit'],
  dog: ['idle', 'walk', 'run', 'lie', 'sit'],
  cat: ['idle', 'walk', 'sit'],
  macaw: ['idle', 'fly'],
  monkey: ['idle', 'walk', 'run', 'sit', 'happy', 'jump', 'eat'],
};
/** Stand-in for GLTFLoader: an empty rig with the species' named clips. */
const load = async (url: string) => {
  const species = Object.keys(CLIPS).find((s) => url.endsWith(`${s}.glb`))!;
  const scene = new THREE.Group();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshBasicMaterial()));
  return { scene, animations: CLIPS[species].map((n) => new THREE.AnimationClip(n, 1, [])) };
};

const T = 1_000_000;
const leg = (over: Partial<TownFaunaLeg> = {}): TownFaunaLeg => ({
  animalId: 'hen', species: 'chicken', rev: 1, from: { x: 10, z: 10 }, to: { x: 20, z: 10 },
  startAt: T, endAt: T + 2000, gait: 'walk', sound: null, followId: null, ...over,
});

describe('TownFauna', () => {
  let scene: THREE.Scene;
  let sounds: Array<{ name: string; opts: { volume: number; rate: number } }>;
  let fauna: TownFauna;
  const audio: FaunaAudio = { playAt: (name, opts) => sounds.push({ name, opts }) };

  beforeEach(() => {
    scene = new THREE.Scene();
    sounds = [];
    fauna = new TownFauna(scene, '/assets/fauna/', audio, load);
  });
  afterEach(() => fauna.dispose());

  it('places the chicken where faunaPoseAt says, facing its way', async () => {
    const l = leg();
    fauna.setLegs([l]);
    await fauna.whenLoaded();
    fauna.update(T + 1000, 16, { x: 15, z: 10 });
    const seen = fauna.inspect('hen')!;
    const pose = faunaPoseAt(l, T + 1000);
    expect(seen.position.x).toBeCloseTo(pose.x, 5);
    expect(seen.position.z).toBeCloseTo(pose.z, 5);
    expect(seen.visible).toBeTrue();
    expect(seen.clip).toBe('walk');
    expect(scene.getObjectByName('fauna:hen')).toBeTruthy();
  });

  it('a run leg plays the run clip (the chicken, which has none, runs its walk faster)', async () => {
    fauna.setLegs([leg({ gait: 'run' }), leg({ animalId: 'rex', species: 'dog', gait: 'run' })]);
    await fauna.whenLoaded();
    fauna.update(T + 500, 16, { x: 15, z: 10 });
    expect(fauna.inspect('rex')!.clip).toBe('run');
    const hen = fauna.inspect('hen')!;
    expect(hen.clip).toBe('walk');
    expect(hen.timeScale).toBeGreaterThan(1.5);
  });

  it('a lying dog lies; a hidden animal is not drawn; an ended leg idles', async () => {
    fauna.setLegs([leg({ animalId: 'rex', species: 'dog', gait: 'lie', to: { x: 10, z: 10 } }), leg({ gait: 'hidden' })]);
    await fauna.whenLoaded();
    fauna.update(T + 500, 16, { x: 10, z: 10 });
    expect(fauna.inspect('rex')!.clip).toBe('lie');
    expect(fauna.inspect('hen')!.visible).toBeFalse();
    fauna.setLegs([leg({ animalId: 'rex', species: 'dog', rev: 2, gait: 'walk' })]);
    fauna.update(T + 9000, 16, { x: 10, z: 10 });
    expect(fauna.inspect('rex')!.clip).toBe('idle');
  });

  it('keeps the newest leg: an older rev handed later is ignored', async () => {
    fauna.setLegs([leg({ rev: 5, to: { x: 30, z: 10 } })]);
    fauna.setLegs([leg({ rev: 4, to: { x: 0, z: 10 } })]);
    await fauna.whenLoaded();
    fauna.update(T + 2000, 16, { x: 15, z: 10 });
    expect(fauna.inspect('hen')!.position.x).toBeCloseTo(30, 5);
  });

  it('plays a leg sound exactly once, when its moment passes', async () => {
    fauna.setLegs([leg({ sound: { kind: 'cluck', at: T + 300 } })]);
    await fauna.whenLoaded();
    fauna.update(T + 100, 16, { x: 12, z: 10 });
    expect(sounds.length).toBe(0);
    fauna.update(T + 320, 16, { x: 12, z: 10 });
    fauna.update(T + 400, 16, { x: 12, z: 10 });
    fauna.update(T + 1400, 16, { x: 12, z: 10 });
    expect(sounds.map((s) => s.name)).toEqual(['fauna_cluck']);
    // The same leg handed again (a snapshot) does not replay it; the next leg's sound plays.
    fauna.setLegs([leg({ sound: { kind: 'cluck', at: T + 300 } })]);
    fauna.update(T + 1500, 16, { x: 12, z: 10 });
    expect(sounds.length).toBe(1);
    fauna.setLegs([leg({ rev: 2, startAt: T + 2000, endAt: T + 3000, sound: { kind: 'squawk', at: T + 2000 } })]);
    fauna.update(T + 2010, 16, { x: 12, z: 10 });
    expect(sounds.map((s) => s.name)).toEqual(['fauna_cluck', 'fauna_squawk']);
  });

  it('skips a sound heard much later (a tab coming back) instead of playing it late', async () => {
    fauna.setLegs([leg({ sound: { kind: 'bark', at: T } })]);
    await fauna.whenLoaded();
    fauna.update(T + 5000, 16, { x: 12, z: 10 });
    expect(sounds.length).toBe(0);
  });

  it('the volume falls off with the distance to the camera target', async () => {
    expect(faunaSoundVolume(0)).toBe(1);
    expect(faunaSoundVolume(5)).toBeGreaterThan(faunaSoundVolume(20));
    expect(faunaSoundVolume(20)).toBeGreaterThan(faunaSoundVolume(35));
    expect(faunaSoundVolume(80)).toBe(0);
    fauna.setLegs([
      leg({ animalId: 'near', sound: { kind: 'cluck', at: T + 10 } }),
      leg({ animalId: 'far', from: { x: 40, z: 10 }, to: { x: 40, z: 10 }, sound: { kind: 'cluck', at: T + 10 } }),
    ]);
    await fauna.whenLoaded();
    fauna.update(T + 20, 16, { x: 10, z: 10 });
    expect(sounds.length).toBe(2);
    const near = sounds[0].opts.volume;
    const far = sounds[1].opts.volume;
    expect(near).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(0);
  });

  it('a silent animal far away makes no sound call at all', async () => {
    fauna.setLegs([leg({ from: { x: 90, z: 90 }, to: { x: 90, z: 90 }, sound: { kind: 'cluck', at: T + 10 } })]);
    await fauna.whenLoaded();
    fauna.update(T + 20, 16, { x: 0, z: 0 });
    expect(sounds.length).toBe(0);
  });

  it('an animal missing from the legs is removed', async () => {
    fauna.setLegs([leg(), leg({ animalId: 'rex', species: 'dog' })]);
    await fauna.whenLoaded();
    fauna.setLegs([leg({ animalId: 'rex', species: 'dog' })]);
    expect(fauna.inspect('hen')).toBeNull();
    expect(scene.getObjectByName('fauna:hen')).toBeFalsy();
  });

  it('dispose frees the models: geometries, materials and textures (no GPU leak per town visit)', async () => {
    const map = new THREE.Texture();
    const geometry = new THREE.BoxGeometry(0.3, 0.3, 0.3);
    const material = new THREE.MeshStandardMaterial({ map });
    const freed: string[] = [];
    map.addEventListener('dispose', () => freed.push('texture'));
    geometry.addEventListener('dispose', () => freed.push('geometry'));
    material.addEventListener('dispose', () => freed.push('material'));
    const own = new TownFauna(new THREE.Scene(), '/assets/fauna/', audio, async () => {
      const root = new THREE.Group();
      root.add(new THREE.Mesh(geometry, material));
      return { scene: root, animations: [new THREE.AnimationClip('idle', 1, [])] };
    });
    own.setLegs([leg()]);
    await own.whenLoaded();
    own.dispose();
    expect(freed).toContain('geometry');
    expect(freed).toContain('material');
    expect(freed).toContain('texture');
  });

  it('a removed animal releases its animation mixer', async () => {
    const uncache = spyOn(THREE.AnimationMixer.prototype, 'uncacheRoot').and.callThrough();
    fauna.setLegs([leg(), leg({ animalId: 'rex', species: 'dog' })]);
    await fauna.whenLoaded();
    fauna.setLegs([leg({ animalId: 'rex', species: 'dog' })]);
    expect(uncache).toHaveBeenCalledTimes(1);
  });

  it('a pair entry draws two birds sharing the leg, the second at a constant offset', async () => {
    const pair = new TownFauna(new THREE.Scene(), '/assets/fauna/', audio, load, new Set(['araras']));
    const fly = leg({ animalId: 'araras', species: 'macaw', gait: 'fly', from: { x: 10, z: 10, y: 8 }, to: { x: 30, z: 20, y: 9 } });
    pair.setLegs([fly]);
    await pair.whenLoaded();
    const gaps: number[] = [];
    for (const t of [T + 300, T + 1100, T + 1900]) {
      pair.update(t, 16, { x: 0, z: 0 });
      const birds = pair.inspect('araras')!.birds;
      expect(birds.length).toBe(2);
      gaps.push(birds[0].distanceTo(birds[1]));
      const pose = faunaPoseAt(fly, t);
      expect(birds[0].x).toBeCloseTo(pose.x, 5);
      expect(birds[0].z).toBeCloseTo(pose.z, 5);
    }
    const expected = Math.hypot(0.9, 0.3, 0.6) * FAUNA_SCALE;
    for (const g of gaps) expect(g).toBeCloseTo(expected, 4);
    pair.dispose();
  });

  it('a macaw that is not a pair is one bird', async () => {
    fauna.setLegs([leg({ animalId: 'solo', species: 'macaw', gait: 'idle' })]);
    await fauna.whenLoaded();
    fauna.update(T + 100, 16, { x: 0, z: 0 });
    expect(fauna.inspect('solo')!.birds.length).toBe(1);
  });

  it('the monkey rides a unicycle only on unicycle legs', async () => {
    fauna.setLegs([leg({ animalId: 'mico', species: 'monkey', gait: 'unicycle' })]);
    await fauna.whenLoaded();
    fauna.update(T + 500, 16, { x: 0, z: 0 });
    expect(fauna.inspect('mico')!.unicycle).toBeTrue();
    const wheelAt = fauna.unicycleWheelAngle('mico')!;
    fauna.update(T + 1000, 16, { x: 0, z: 0 });
    expect(fauna.unicycleWheelAngle('mico')!).not.toBeCloseTo(wheelAt, 3);
    fauna.setLegs([leg({ animalId: 'mico', species: 'monkey', gait: 'walk', rev: 2 })]);
    fauna.update(T + 1100, 16, { x: 0, z: 0 });
    expect(fauna.inspect('mico')!.unicycle).toBeFalse();
  });

  it('the four-legged monkey runs its run clip, sits on the unicycle, stands up to poke, and climbs nose-up', async () => {
    fauna.setLegs([leg({ animalId: 'mico', species: 'monkey', gait: 'run' })]);
    await fauna.whenLoaded();
    fauna.update(T + 500, 16, { x: 0, z: 0 });
    expect(fauna.inspect('mico')!.clip).toBe('run');
    fauna.setLegs([leg({ animalId: 'mico', species: 'monkey', gait: 'unicycle', rev: 2 })]);
    fauna.update(T + 600, 16, { x: 0, z: 0 });
    expect(fauna.inspect('mico')!.clip).toBe('sit');
    fauna.setLegs([leg({ animalId: 'mico', species: 'monkey', gait: 'poke', rev: 3, to: { x: 10, z: 10 } })]);
    fauna.update(T + 700, 16, { x: 0, z: 0 });
    expect(fauna.inspect('mico')!.clip).toBe('happy');
    // A climb: 1 m across to the column's foot, then 4 m up. Across: level; up: pitched nose-up.
    const climb = leg({ animalId: 'mico', species: 'monkey', gait: 'climb', rev: 4, from: { x: 10, z: 10 }, to: { x: 11, z: 10, y: 4 }, startAt: T, endAt: T + 5000 });
    fauna.setLegs([climb]);
    const model = () => scene.getObjectByName('fauna:mico')!.children.find((c) => c.type === 'Group' && c.name !== 'unicycle')!;
    fauna.update(T + 500, 16, { x: 0, z: 0 });
    expect(model().rotation.x).withContext('crossing the floor').toBe(0);
    fauna.update(T + 3000, 16, { x: 0, z: 0 });
    expect(model().rotation.x).withContext('up the column').toBeCloseTo(-Math.PI / 2, 5);
    expect(model().rotation.y).toBe(0);
    fauna.update(T + 5000, 16, { x: 0, z: 0 });
    expect(model().rotation.x).withContext('on top').toBe(0);
    // Climbing down: nose up too (it backs down, still facing the stone).
    fauna.setLegs([{ ...climb, rev: 5, from: { x: 11, z: 10, y: 4 }, to: { x: 11.0001, z: 10 } }]);
    fauna.update(T + 3000, 16, { x: 0, z: 0 });
    expect(model().rotation.x).toBeCloseTo(-Math.PI / 2, 5);
    expect(model().rotation.y).toBe(0);
  });

  it('only the monkey has a hit box (a click makes it flee); the chicken and the others never catch a click', async () => {
    fauna.setLegs([leg(), leg({ animalId: 'mico', species: 'monkey' }), leg({ animalId: 'tom', species: 'cat' })]);
    await fauna.whenLoaded();
    const targets = fauna.pickTargets();
    expect(targets.map((t) => t.userData['faunaId']).sort()).toEqual(['mico']);
    fauna.update(T + 3000, 16, { x: 0, z: 0 });
    fauna.setLegs([leg(), leg({ animalId: 'mico', species: 'monkey', gait: 'hidden', rev: 5 })]);
    fauna.update(T + 3100, 16, { x: 0, z: 0 });
    expect(fauna.pickTargets().map((t) => t.userData['faunaId'])).withContext('a hidden monkey cannot be clicked').toEqual([]);
  });

  it('every animal is drawn at FAUNA_SCALE (1.8×), its hit box and unicycle with it', async () => {
    expect(FAUNA_SCALE).toBe(1.8);
    fauna.setLegs([leg(), leg({ animalId: 'mico', species: 'monkey', gait: 'unicycle' })]);
    await fauna.whenLoaded();
    fauna.update(T + 500, 16, { x: 0, z: 0 });
    for (const id of ['hen', 'mico']) {
      const model = scene.getObjectByName(`fauna:${id}`)!;
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model.children.find((c) => c.type === 'Group' && c.name !== 'unicycle')!);
      expect(box.max.x - box.min.x).withContext(id).toBeCloseTo(0.3 * FAUNA_SCALE, 3);
    }
    const hit = fauna.pickTargets().find((t) => t.userData['faunaId'] === 'mico')!;
    const hitBox = new THREE.Box3().setFromObject(hit);
    expect(hitBox.max.y - hitBox.min.y).toBeCloseTo(0.85 * FAUNA_SCALE, 3);
    expect(scene.getObjectByName('unicycle')!.getWorldScale(new THREE.Vector3()).y).toBeCloseTo(FAUNA_SCALE, 5);
  });

  it('animals are never pick targets', async () => {
    fauna.setLegs([leg()]);
    await fauna.whenLoaded();
    scene.traverse((o) => expect(o.userData['pick']).toBeUndefined());
  });
});
