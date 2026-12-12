import * as THREE from 'three';
import { buildingDoorCenter, type TownObstacle, type TownSceneDef } from '@nanommo/shared';
import { INTERIOR_CLOSE_M, INTERIOR_OPEN_M, TownInteriors } from './town-interiors';
import { buildTownWorld, type TownWorld } from './town-world';
import { TownCamera } from './town-camera';
import { TownFader } from './town-fade';

const tower: TownObstacle = { kind: 'building', id: 'tower', shape: 'round', style: 'tower', x: 30, z: 30, r: 6.5, wallHeight: 20, door: { angleDeg: 45, width: 2.4 } };
const def = (): TownSceneDef => ({
  mapId: 'map_test', size: { w: 72, h: 72 },
  ground: { base: '#7a8a5a', accent: '#5a6a3a', pattern: 'grass' },
  lighting: { preset: 'day', ambient: '#ffffff', ambientIntensity: 0.5, sun: { color: '#ffffff', intensity: 1, dir: [-1, -2, -1] }, points: [], spot: null },
  fog: { color: '#a0b0c0', near: 60, far: 160 },
  obstacles: [tower, { kind: 'house', x: 10, z: 10, w: 6, d: 5 }],
  npcSpots: {}, pointsOfInterest: [], spawn: { x: 36, z: 50 },
});

/** A point `d` m from the door centre, along the door's outward normal (negative d: inside). */
const fromDoor = (d: number) => {
  const c = buildingDoorCenter(tower);
  const n = Math.SQRT1_2;
  return { x: c.x + n * d, z: c.z + n * d };
};

describe('TownInteriors', () => {
  let world: TownWorld;
  let interiors: TownInteriors;
  /** uFade values of the tower's materials on meshes of the given parts (default: the ones that dissolve on reveal). */
  const uniforms = (parts: string[] = ['roof', 'wall-front']) => {
    const mats = new Set<THREE.Material>();
    world.group.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.isMesh && m.userData['buildingId'] === 'tower' && parts.includes(m.userData['part'])) mats.add(m.material as THREE.Material);
    });
    expect(mats.size).withContext(parts.join()).toBeGreaterThan(0);
    return [...mats].map(m => (m.userData['townFade'] as { uniform: { value: number } }).uniform.value);
  };

  beforeEach(() => {
    world = buildTownWorld(def());
    interiors = new TownInteriors(def(), world.group);
  });
  afterEach(() => world.dispose());

  it('opens within 4 m of the door and stays open until 4.5 m (hysteresis)', () => {
    expect(INTERIOR_OPEN_M).toBe(4);
    expect(INTERIOR_CLOSE_M).toBe(4.5);
    interiors.update(fromDoor(10), 16);
    expect(interiors.isRevealed('tower')).toBeFalse();
    interiors.update(fromDoor(4.3), 16); // approaching: still closed
    expect(interiors.isRevealed('tower')).toBeFalse();
    interiors.update(fromDoor(3.9), 16);
    expect(interiors.isRevealed('tower')).toBeTrue();
    interiors.update(fromDoor(4.3), 16); // backing off: still open
    expect(interiors.isRevealed('tower')).toBeTrue();
    interiors.update(fromDoor(4.6), 16);
    expect(interiors.isRevealed('tower')).toBeFalse();
  });

  it('doorway: approaching from outside, 3.9 m opens, 4.3 m stays open, 4.6 m closes', () => {
    interiors.update(fromDoor(3.9), 16);
    expect(interiors.isRevealed('tower')).toBeTrue();
    interiors.update(fromDoor(4.3), 16);
    expect(interiors.isRevealed('tower')).toBeTrue();
    interiors.update(fromDoor(4.6), 16);
    expect(interiors.isRevealed('tower')).toBeFalse();
  });

  it('a null update does not consume the first-frame snap', () => {
    interiors.update(null, 16);
    interiors.update({ x: 30, z: 30 }, 16);
    expect(interiors.isRevealed('tower')).toBeTrue();
    for (const v of uniforms()) expect(v).toBeCloseTo(0.15, 5);
  });

  it('a closed building is see-through only while its occlusion fade is below 0.5', () => {
    const faded = new TownInteriors(def(), world.group, () => 0.25);
    faded.update(null, 16);
    expect(faded.isSeeThrough('tower')).toBeTrue();
    interiors.update(null, 16);
    expect(interiors.isSeeThrough('tower')).toBeFalse();
  });

  it('being inside the interior reveals, even far from the door', () => {
    interiors.update({ x: 30 - 3, z: 30 - 3 }, 16);
    expect(interiors.isRevealed('tower')).toBeTrue();
  });

  it('a null self closes everything', () => {
    interiors.update(fromDoor(1), 16);
    expect(interiors.isRevealed('tower')).toBeTrue();
    interiors.update(null, 16);
    expect(interiors.isRevealed('tower')).toBeFalse();
  });

  it('the first update with self inside snaps open with no ease from closed', () => {
    interiors.update({ x: 30, z: 30 }, 16);
    expect(interiors.isRevealed('tower')).toBeTrue();
    for (const v of uniforms()) expect(v).toBeCloseTo(0.15, 5);
  });

  it('eases afterwards (about 200 ms) and composes with the occlusion fade by min()', () => {
    interiors.update(null, 16);
    for (const v of uniforms()) expect(v).toBe(1);
    interiors.update({ x: 30, z: 30 }, 100);
    for (const v of uniforms()) { expect(v).toBeGreaterThan(0.15); expect(v).toBeLessThan(1); }
    for (let i = 0; i < 60; i++) interiors.update({ x: 30, z: 30 }, 50);
    for (const v of uniforms()) expect(v).toBeCloseTo(0.15, 3);
    // Closed again: back to 1, but never above the occlusion fade.
    const occluded = new TownInteriors(def(), world.group, () => 0.25);
    for (let i = 0; i < 60; i++) occluded.update(null, 50);
    for (const v of uniforms()) expect(v).toBeCloseTo(0.25, 3);
  });

  it('the back wall fades with the occlusion only: opaque while revealed, see-through when it hides you', () => {
    const occluded = new TownInteriors(def(), world.group, () => 0.25);
    occluded.update({ x: 30, z: 30 }, 16); // inside: revealed
    for (const v of uniforms(['wall-back'])) expect(v).toBe(1);
    for (const v of uniforms()) expect(v).toBeCloseTo(0.15, 5);
    for (let i = 0; i < 60; i++) occluded.update({ x: 30 - 9, z: 30 - 9 }, 50); // behind the tower, far from the door
    expect(occluded.isRevealed('tower')).toBeFalse();
    for (const v of uniforms(['wall-back'])) expect(v).toBeCloseTo(0.25, 5);
    for (const v of uniforms()) expect(v).toBeCloseTo(0.25, 3);
  });

  it('back walls draw with their own clones (never shared with the roof or front walls)', () => {
    const back = new Set<THREE.Material>(), front = new Set<THREE.Material>();
    world.group.traverse((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh || m.userData['buildingId'] !== 'tower') return;
      if (m.userData['part'] === 'wall-back') back.add(m.material as THREE.Material);
      if (m.userData['part'] === 'roof' || m.userData['part'] === 'wall-front') front.add(m.material as THREE.Material);
    });
    expect(back.size).toBeGreaterThan(0);
    for (const m of back) expect(front.has(m)).toBeFalse();
    const entry = world.fadeables.find(e => e.buildingId === 'tower')!;
    for (const m of back) expect(entry.materials).toContain(m);
  });

  it('a click stops on the drawn shell only: closed and opaque, or the back wall of a revealed building', () => {
    const meshOf = (part: string) => {
      let found: THREE.Mesh | undefined;
      world.group.traverse((c) => { if (!found && (c as THREE.Mesh).isMesh && c.userData['buildingId'] === 'tower' && c.userData['part'] === part) found = c as THREE.Mesh; });
      return found!;
    };
    let occlusion = 1;
    const ti = new TownInteriors(def(), world.group, () => occlusion);
    ti.update(null, 16);
    expect(ti.blocksClick(meshOf('wall-back'))).withContext('closed back').toBeTrue();
    expect(ti.blocksClick(meshOf('wall-front'))).withContext('closed front').toBeTrue();
    occlusion = 0.25;
    expect(ti.blocksClick(meshOf('wall-back'))).withContext('see-through back').toBeFalse();
    expect(ti.blocksClick(meshOf('wall-front'))).withContext('see-through front').toBeFalse();
    ti.update({ x: 30, z: 30 }, 16);
    expect(ti.blocksClick(meshOf('wall-back'))).withContext('revealed back').toBeTrue();
    expect(ti.blocksClick(meshOf('wall-front'))).withContext('revealed front').toBeFalse();
  });

  it('forceOpen reveals regardless of the player; null releases it', () => {
    interiors.update(null, 16);
    interiors.forceOpen('tower');
    expect(interiors.isRevealed('tower')).toBeTrue();
    interiors.forceOpen(null);
    expect(interiors.isRevealed('tower')).toBeFalse();
  });

  it('exposes the shell meshes of closed buildings only to the pick', () => {
    interiors.update(null, 16);
    expect(interiors.isRevealed('nope')).toBeFalse();
    expect(interiors.shellTargets().length).toBeGreaterThan(0);
    for (const m of interiors.shellTargets()) expect(m instanceof THREE.Mesh).toBeTrue();
  });

  describe('the real Outpost tower (fader then interiors, as the runtime ticks)', () => {
    let outpost: TownSceneDef;
    let real: TownWorld;
    beforeEach(async () => {
      outpost = (await fetch('/data/town_scenes.json').then(r => r.json())).towns.find((t: TownSceneDef) => t.mapId === 'map_outpost');
      real = buildTownWorld(outpost);
    });
    afterEach(() => real.dispose());

    /** Ticks a camera centred on self, the fader and the interiors for 1.5 s; returns the tower's wall-back uFade values. */
    const settle = (self: { x: number; z: number }) => {
      const cam = new TownCamera(1600, 900, outpost);
      cam.centerOn(self.x, self.z);
      cam.step(Infinity);
      const fader = new TownFader(real.fadeables);
      const index = real.fadeables.findIndex(e => e.buildingId === 'outpost_tower');
      const ti = new TownInteriors(outpost, real.group, (id) => id === 'outpost_tower' ? fader.fadeOf(index) : 1);
      for (let i = 0; i < 30; i++) { fader.update(cam.camera.position, self, 50); ti.update(self, 50); }
      const back = new Set<THREE.Material>();
      real.group.traverse((c) => { if ((c as THREE.Mesh).isMesh && c.userData['buildingId'] === 'outpost_tower' && c.userData['part'] === 'wall-back') back.add((c as THREE.Mesh).material as THREE.Material); });
      expect(back.size).toBeGreaterThan(0);
      return { ti, values: [...back].map(m => (m.userData['townFade'] as { uniform: { value: number } }).uniform.value) };
    };

    it('you behind the tower (POI tower_base_w, 28.4, 36): the back wall dissolves so you show through', () => {
      const { ti, values } = settle({ x: 28.4, z: 36 });
      expect(ti.isRevealed('outpost_tower')).toBeFalse();
      for (const v of values) expect(v).toBeLessThan(1);
      expect(ti.isSeeThrough('outpost_tower')).toBeTrue();
    });

    it('you inside the tower: the back wall stays opaque', () => {
      const { ti, values } = settle({ x: 36, z: 36 });
      expect(ti.isRevealed('outpost_tower')).toBeTrue();
      for (const v of values) expect(v).toBe(1);
    });
  });
});
