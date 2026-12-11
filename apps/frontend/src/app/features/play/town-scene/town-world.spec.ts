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

describe('buildTownWorld: campfire size', () => {
  const fire = (r: number): TownObstacle => ({ kind: 'campfire', x: 36, z: 36, r });
  const flameHeight = (world: ReturnType<typeof buildTownWorld>) => {
    let top = 0;
    world.group.traverse(c => { if (c.name === 'flame') { c.updateMatrixWorld(true); top = Math.max(top, new THREE.Box3().setFromObject(c).max.y); } });
    return top;
  };

  it('a 4x campfire has 4x flames and a ring 4x as wide', () => {
    const small = buildTownWorld(def([fire(1.2)]));
    const big = buildTownWorld(def([fire(4.8)]));
    try {
      small.update(0); big.update(0);
      expect(flameHeight(big) / flameHeight(small)).toBeCloseTo(4, 1);
      const ring = (w: ReturnType<typeof buildTownWorld>) => boxOf(w, 'obstacle:campfire').getSize(new THREE.Vector3()).x;
      expect(ring(big) / ring(small)).toBeGreaterThan(3.5);
    } finally { small.dispose(); big.dispose(); }
  });

  it('only a big campfire (r >= 3) gets the ember emitter', () => {
    const small = buildTownWorld(def([fire(1.2)]));
    const big = buildTownWorld(def([fire(4.8)]));
    try {
      expect(small.group.getObjectByName('town-embers')).toBeUndefined();
      expect(big.group.getObjectByName('town-embers')).toBeDefined();
    } finally { small.dispose(); big.dispose(); }
  });

  it('the campfire light casts no shadow, the moon does', () => {
    const d = def([fire(4.8)]);
    d.lighting.points = [{ x: 36, z: 36, color: '#ffb060', intensity: 3.2, range: 40 }];
    const world = buildTownWorld(d);
    try {
      const light = world.group.getObjectByName('campfire-light') as THREE.PointLight;
      expect(light.castShadow).toBeFalse();
      expect(world.mainLight!.castShadow).toBeTrue();
    } finally { world.dispose(); }
  });
});

describe('buildTownWorld: ground darkening to the edge', () => {
  it('ground.edge adds one overlay, clear in the middle and opaque at the border (seamless with the skirt)', () => {
    const d = def([]);
    d.ground = { ...d.ground, edge: '#22401c' };
    const world = buildTownWorld(d);
    try {
      const overlay = world.group.getObjectByName('ground-edge') as THREE.Mesh;
      expect(overlay).toBeDefined();
      const canvas = ((overlay.material as THREE.MeshStandardMaterial).map!.image) as HTMLCanvasElement;
      const ctx = canvas.getContext('2d')!;
      const alpha = (u: number, v: number) => ctx.getImageData(Math.min(canvas.width - 1, Math.floor(u * canvas.width)), Math.min(canvas.height - 1, Math.floor(v * canvas.height)), 1, 1).data[3];
      expect(alpha(0.5, 0.5)).toBe(0);
      expect(alpha(0.65, 0.5)).toBeLessThan(40);
      expect(alpha(0.999, 0.5)).toBeGreaterThan(245);
      expect(alpha(0, 0)).toBeGreaterThan(245);
      expect(alpha(0.85, 0.5)).toBeGreaterThan(alpha(0.75, 0.5));
    } finally { world.dispose(); }
  });

  it('no ground.edge, no overlay', () => {
    const world = buildTownWorld(def([]));
    try { expect(world.group.getObjectByName('ground-edge')).toBeUndefined(); } finally { world.dispose(); }
  });
});

describe('buildTownWorld: meadow ground', () => {
  it('a meadow town builds a ground whose program cache key carries the meadow', () => {
    const meadow: TownSceneDef = { ...def([]), ground: { base: '#7c9a4a', accent: '#6a8a3e', pattern: 'meadow' } };
    const world = buildTownWorld(meadow);
    try {
      const ground = world.group.getObjectByName('ground') as THREE.Mesh;
      const material = ground.material as THREE.Material;
      expect(material.customProgramCacheKey()).toContain('meadow');
      expect((material as THREE.MeshStandardMaterial).map!.wrapS).toBe(THREE.RepeatWrapping);
    } finally { world.dispose(); }
  });

  it('other patterns keep their plain ground', () => {
    const world = buildTownWorld(def([]));
    try {
      const ground = world.group.getObjectByName('ground') as THREE.Mesh;
      expect((ground.material as THREE.Material).customProgramCacheKey()).not.toContain('meadow');
    } finally { world.dispose(); }
  });
});
