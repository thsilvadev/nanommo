import * as THREE from 'three';
import { buildingDoorCenter, type TownObstacle, type TownSceneDef } from '@nanommo/shared';
import { INTERIOR_CLOSE_M, INTERIOR_OPEN_M, TownInteriors } from './town-interiors';
import { buildTownWorld, type TownWorld } from './town-world';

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
  const uniforms = () => world.fadeables.find(e => e.buildingId === 'tower')!.materials.map(m => (m.userData['townFade'] as { uniform: { value: number } }).uniform.value);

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
});
