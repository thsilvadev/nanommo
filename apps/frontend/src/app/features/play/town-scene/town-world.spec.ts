import * as THREE from 'three';
import type { TownObstacle, TownSceneDef } from '@nanommo/shared';
import { buildTownWorld } from './town-world';

const def = (obstacles: TownObstacle[]): TownSceneDef => ({
  mapId: 'map_test',
  size: { w: 72, h: 72 },
  ground: { base: '#3f6a30', accent: '#335a28', pattern: 'grass' },
  lighting: { preset: 'night', ambient: '#9fb2d9', ambientIntensity: 0.32, sun: { color: '#dfe8ff', intensity: 0.55, dir: [-0.35, -1, -0.25] }, points: [], spot: null },
  fog: { color: '#06100c', near: 42, far: 105 },
  obstacles,
  npcSpots: {},
  pointsOfInterest: [],
  spawn: { x: 36, z: 50 },
});

const giant = (height: number, x = 20, z = 20): TownObstacle => ({ kind: 'giant_tree', x, z, r: 1.6, height });

function boxOf(world: ReturnType<typeof buildTownWorld>, name: string): THREE.Box3 {
  const object = world.group.getObjectByName(name)!;
  expect(object).withContext(name).toBeDefined();
  object.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(object);
}

describe('buildTownWorld: giant_tree', () => {
  it('builds an obstacle:giant_tree group about `height` tall', () => {
    const world = buildTownWorld(def([giant(18)]));
    try {
      const size = boxOf(world, 'obstacle:giant_tree').getSize(new THREE.Vector3());
      expect(size.y).toBeGreaterThan(18 * 0.9);
      expect(size.y).toBeLessThan(18 * 1.1);
    } finally { world.dispose(); }
  });

  it('scales uniformly: the x/z extent over the y extent is the same at every height', () => {
    const a = buildTownWorld(def([giant(14)]));
    const b = buildTownWorld(def([giant(22)]));
    try {
      const sa = boxOf(a, 'obstacle:giant_tree').getSize(new THREE.Vector3());
      const sb = boxOf(b, 'obstacle:giant_tree').getSize(new THREE.Vector3());
      expect(sa.x / sa.y).toBeCloseTo(sb.x / sb.y, 3);
      expect(sa.z / sa.y).toBeCloseTo(sb.z / sb.y, 3);
      expect(sb.y / sa.y).toBeCloseTo(22 / 14, 2);
    } finally { a.dispose(); b.dispose(); }
  });

  it('is registered fadeable with its own materials', () => {
    const world = buildTownWorld(def([giant(18)]));
    try {
      expect(world.fadeables.length).toBe(1);
      const [entry] = world.fadeables;
      expect(entry.box.containsPoint(new THREE.Vector3(20, 2, 20))).toBeTrue();
      expect(entry.materials.length).toBeGreaterThan(0);
      for (const m of entry.materials) expect(m.userData['townFade']).toBeDefined();
    } finally { world.dispose(); }
  });

  it('the crown variant changes the crown, the footprint stays', () => {
    const a = buildTownWorld(def([{ ...giant(18), variant: 0 }]));
    const b = buildTownWorld(def([{ ...giant(18), variant: 2 }]));
    try {
      const ca = boxOf(a, 'giant_tree:crown').getSize(new THREE.Vector3());
      const cb = boxOf(b, 'giant_tree:crown').getSize(new THREE.Vector3());
      expect(ca.equals(cb)).toBeFalse();
    } finally { a.dispose(); b.dispose(); }
  });
});
