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

describe('buildTownWorld: Sierra furniture and house fronts', () => {
  const meshesOf = (o: THREE.Object3D) => { const out: THREE.Mesh[] = []; o.traverse(c => { if ((c as THREE.Mesh).isMesh) out.push(c as THREE.Mesh); }); return out; };

  it('every furniture kind builds a non-empty group', () => {
    const kinds: TownObstacle[] = [
      { kind: 'table_set', x: 10, z: 10, variant: 'tavern' },
      { kind: 'table_set', x: 14, z: 10, variant: 'bistro' },
      { kind: 'bench', x: 20, z: 10, w: 2, d: 0.8 },
      { kind: 'garden_bed', x: 26, z: 10, w: 3, d: 1.5 },
      { kind: 'shed', x: 34, z: 10, w: 4, d: 3 },
      { kind: 'water', x: 44, z: 10, w: 3, d: 8 },
    ];
    const world = buildTownWorld(def(kinds));
    try {
      const groups = world.group.children.filter(c => c.name.startsWith('obstacle:'));
      expect(groups.length).toBe(kinds.length);
      for (const g of groups) expect(meshesOf(g).length).withContext(g.name).toBeGreaterThan(0);
    } finally { world.dispose(); }
  });

  it('a house honours roofColor', () => {
    const world = buildTownWorld(def([{ kind: 'house', x: 20, z: 20, w: 6, d: 5, roofColor: '#8fb3d9' }]));
    try {
      const roof = world.group.getObjectByName('roof') as THREE.Mesh;
      expect('#' + (roof.material as THREE.MeshStandardMaterial).color.getHexString()).toBe('#8fb3d9');
    } finally { world.dispose(); }
  });

  it('a house puts its door (and flower boxes) on its front', () => {
    for (const [front, axis, sign] of [['s', 'z', 1], ['n', 'z', -1], ['e', 'x', 1], ['w', 'x', -1]] as const) {
      const world = buildTownWorld(def([{ kind: 'house', x: 20, z: 20, w: 6, d: 5, front, flowerBoxes: true }]));
      try {
        const door = world.group.getObjectByName('door')!;
        expect(door).withContext(front).toBeDefined();
        expect(door.position[axis] * sign).withContext(front).toBeGreaterThan(2);
        const boxes: THREE.Object3D[] = [];
        world.group.traverse(c => { if (c.name === 'flower-box') boxes.push(c); });
        expect(boxes.length).withContext(front).toBeGreaterThan(0);
        for (const b of boxes) expect(b.position[axis] * sign).withContext(front).toBeGreaterThan(2);
        for (const b of boxes) { let meshes = 0; b.traverse(c => { if ((c as THREE.Mesh).isMesh) meshes++; }); expect(meshes).withContext(`${front} flower-box meshes`).toBeGreaterThan(0); }
      } finally { world.dispose(); }
    }
  });

  it('a bench keeps its place: the seat slats spread over its depth and the group sits on its spot', () => {
    const world = buildTownWorld(def([{ kind: 'bench', x: 30, z: 30, w: 1.6, d: 0.6 }]));
    try {
      const bench = world.group.getObjectByName('obstacle:bench')!;
      expect(bench.position.x).toBeCloseTo(30, 6);
      expect(bench.position.z).toBeCloseTo(30, 6);
      const box = new THREE.Box3().setFromObject(bench);
      expect(box.max.z - box.min.z).toBeGreaterThan(0.4);
      expect((box.max.z + box.min.z) / 2).toBeCloseTo(30, 0);
    } finally { world.dispose(); }
  });

  it('bistro tables in one town share one checkered cloth material', () => {
    const world = buildTownWorld(def([{ kind: 'table_set', variant: 'bistro', x: 20, z: 20, r: 1.2 }, { kind: 'table_set', variant: 'bistro', x: 30, z: 30, r: 1.2 }]));
    try {
      const mats = new Set<THREE.Material>();
      world.group.traverse(c => { if (c.name === 'checkered-cloth') mats.add((c as THREE.Mesh).material as THREE.Material); });
      expect(mats.size).toBe(1);
    } finally { world.dispose(); }
  });

  it('table_set variants differ: the bistro has a checkered cloth', () => {
    const checkered = (variant: string) => {
      const world = buildTownWorld(def([{ kind: 'table_set', x: 10, z: 10, variant }]));
      try {
        let found = false;
        world.group.traverse(c => { if (c.name === 'checkered-cloth' && ((c as THREE.Mesh).material as THREE.MeshStandardMaterial).map) found = true; });
        return found;
      } finally { world.dispose(); }
    };
    expect(checkered('bistro')).toBeTrue();
    expect(checkered('tavern')).toBeFalse();
  });

  it('a shed fades over your character', () => {
    const world = buildTownWorld(def([{ kind: 'shed', x: 34, z: 10, w: 4, d: 3 }]));
    try { expect(world.fadeables.length).toBe(1); } finally { world.dispose(); }
  });
});

describe('buildTownWorld: Caelum walls, banners, stone houses and the fountain', () => {
  const worldVerts = (o: THREE.Object3D) => {
    let top = o;
    while (top.parent) top = top.parent;
    top.updateMatrixWorld(true);
    const out: THREE.Vector3[] = [];
    o.traverse(c => {
      const m = c as THREE.Mesh;
      if (!m.isMesh) return;
      const pos = m.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
    });
    return out;
  };

  it('a city_wall has a walkable top slab named wall-top at its height', () => {
    const world = buildTownWorld(def([{ kind: 'city_wall', x: 3, z: 36, w: 6, d: 72, height: 14, towers: true }]));
    try {
      const top = world.group.getObjectByName('wall-top') as THREE.Mesh;
      expect(top).toBeDefined();
      const box = new THREE.Box3().setFromObject(top);
      expect(box.max.y).toBeCloseTo(14, 1);
      expect(box.max.x - box.min.x).toBeGreaterThan(4.5);
      expect(box.max.z - box.min.z).toBeGreaterThan(60);
      expect(world.group.getObjectByName('wall-tower')).withContext('towers').toBeDefined();
    } finally { world.dispose(); }
  });

  it('towers: true puts a tower at both ends, \'end\' only at the +length end', () => {
    const towerZs = (towers: TownObstacle['towers']) => {
      const world = buildTownWorld(def([{ kind: 'city_wall', x: 3, z: 36, w: 6, d: 72, height: 14, towers }]));
      try {
        world.group.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(world.group.getObjectByName('wall-tower')!);
        return [box.min.z, box.max.z];
      } finally { world.dispose(); }
    };
    const both = towerZs(true), end = towerZs('end');
    expect(both[0]).toBeLessThan(10);
    expect(both[1]).toBeGreaterThan(62);
    expect(end[0]).toBeGreaterThan(60);
    expect(end[1]).toBeGreaterThan(70);
  });

  it('a deck adds one mesh: an arched stair door proud of the wall face, and its props on the walkway', () => {
    const base = def([{ kind: 'city_wall', x: 3, z: 36, w: 6, d: 72, height: 14 }]);
    const world = buildTownWorld({ ...base, decks: [{
      id: 'wall', y: 14, rects: [{ x: 0.8, z: 0.8, w: 4.4, d: 60 }],
      stair: { door: { x: 6.8, z: 40 }, landing: { x: 3, z: 40 }, ms: 4000 }, props: [{ kind: 'target', x: 2, z: 20 }],
    }] });
    try {
      const details: THREE.Object3D[] = [];
      world.group.traverse((o) => { if (o.name === 'deck-details') details.push(o); });
      expect(details.length).toBe(1);
      const points = worldVerts(details[0]);
      const door = points.filter((p) => p.y < 13);
      expect(Math.min(...door.map((p) => p.x))).toBeGreaterThan(5.8);
      expect(Math.max(...door.map((p) => p.x))).toBeLessThan(7.2);
      for (const p of door) expect(Math.abs(p.z - 40)).toBeLessThan(2.6);
      expect(points.some((p) => p.y > 14.5 && Math.hypot(p.x - 2, p.z - 20) < 1)).toBeTrue();
      expect(world.walls.length).toBe(1);
    } finally { world.dispose(); }
  });

  it('merlons stand on the outer edge of the wall (away from the town centre)', () => {
    for (const [wall, outside] of [
      [{ kind: 'city_wall', x: 3, z: 36, w: 6, d: 72, height: 14 }, (v: THREE.Vector3) => v.x < 3],
      [{ kind: 'city_wall', x: 39, z: 3, w: 66, d: 6, height: 14 }, (v: THREE.Vector3) => v.z < 3],
    ] as Array<[TownObstacle, (v: THREE.Vector3) => boolean]>) {
      const world = buildTownWorld(def([wall]));
      try {
        const merlons = world.group.getObjectByName('wall-merlons')!;
        expect(merlons).toBeDefined();
        const verts = worldVerts(merlons);
        expect(verts.length).toBeGreaterThan(0);
        expect(verts.every(outside)).withContext(`${wall.x},${wall.z}`).toBeTrue();
        expect(Math.min(...verts.map(v => v.y))).toBeGreaterThan(13.9);
      } finally { world.dispose(); }
    }
  });

  it('a parapet stays low; walls and parapets never fade', () => {
    const world = buildTownWorld(def([{ kind: 'parapet', x: 70, z: 36, w: 4, d: 60, height: 1.2 }, { kind: 'city_wall', x: 3, z: 36, w: 6, d: 72, height: 14 }]));
    try {
      const box = new THREE.Box3().setFromObject(world.group.getObjectByName('obstacle:parapet')!);
      expect(box.max.y).toBeLessThanOrEqual(1.5);
      expect(box.max.x - box.min.x).toBeGreaterThan(3.5);
      expect(world.fadeables.length).toBe(0);
    } finally { world.dispose(); }
  });

  it('a banner sways with the clock, deterministically, in its colour, and never fades', () => {
    const world = buildTownWorld(def([{ kind: 'banner', x: 30, z: 30, height: 6, variant: '#2a4a8a' }]));
    try {
      const cloth = world.group.getObjectByName('banner-cloth')!;
      expect('#' + ((cloth as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHexString()).toBe('#2a4a8a');
      const T = Date.UTC(2026, 11, 11, 12);
      world.update(T);
      const a = cloth.rotation.toArray().join();
      world.update(T);
      expect(cloth.rotation.toArray().join()).toBe(a);
      world.update(T + 300);
      expect(cloth.rotation.toArray().join()).not.toBe(a);
      expect(world.fadeables.length).toBe(0);
    } finally { world.dispose(); }
  });

  it('stone houses are cream stone; stone_turret adds a conical turret', () => {
    const world = buildTownWorld(def([
      { kind: 'house', x: 20, z: 20, w: 6, d: 5, variant: 'stone', front: 's' },
      { kind: 'house', x: 40, z: 20, w: 6, d: 5, variant: 'stone_turret', front: 's' },
    ]));
    try {
      const houses = world.group.children.filter(c => c.name === 'obstacle:house');
      expect(houses[0].getObjectByName('turret-roof')).toBeUndefined();
      expect(houses[1].getObjectByName('turret-roof')).toBeDefined();
      const wall = (houses[0].children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
      const hsl = wall.color.getHSL({ h: 0, s: 0, l: 0 });
      expect(hsl.l).toBeGreaterThan(0.6);
      const roof = houses[0].getObjectByName('roof') as THREE.Mesh;
      const rc = (roof.material as THREE.MeshStandardMaterial).color;
      expect(rc.b).toBeGreaterThan(rc.r);
    } finally { world.dispose(); }
  });

  it('the noble fountain: octagonal basin, statue, flower beds and railing, sized by r', () => {
    const small = buildTownWorld(def([{ kind: 'fountain', x: 36, z: 36, r: 3 }]));
    const big = buildTownWorld(def([{ kind: 'fountain', x: 36, z: 36, r: 4.5 }]));
    try {
      for (const name of ['fountain-statue', 'fountain-beds', 'fountain-railing', 'fountain-ripple']) {
        expect(big.group.getObjectByName(name)).withContext(name).toBeDefined();
      }
      const width = (w: ReturnType<typeof buildTownWorld>) => new THREE.Box3().setFromObject(w.group.getObjectByName('obstacle:fountain')!).getSize(new THREE.Vector3()).x;
      expect(width(big) / width(small)).toBeCloseTo(1.5, 1);
      expect(width(big)).toBeLessThanOrEqual(2 * 4.5 + 0.8);
    } finally { small.dispose(); big.dispose(); }
  });
});
