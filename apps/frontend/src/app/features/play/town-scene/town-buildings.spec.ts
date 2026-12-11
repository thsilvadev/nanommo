import * as THREE from 'three';
import { buildingDoorCenter, townWorldToScreen, type TownObstacle, type TownSceneDef } from '@nanommo/shared';
import { BUILDING_BRAZIER_LIGHT, buildBuilding, buildingFadeMaterials, type BuildingPart } from './town-buildings';
import { buildTownWorld } from './town-world';

const PARTS: BuildingPart[] = ['roof', 'wall-front', 'wall-base', 'wall-back', 'interior', 'floor'];

/** A material cache like town-world's (same colour + params → same instance). */
function context() {
  const owned: Array<{ dispose(): void }> = [];
  const cache = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const key = color + JSON.stringify(extra);
    let m = cache.get(key);
    if (!m) { m = new THREE.MeshStandardMaterial({ color, flatShading: true, ...extra }); cache.set(key, m); owned.push(m); }
    return m;
  };
  const geo = <T extends THREE.BufferGeometry>(g: T) => { owned.push(g); return g; };
  const own = <T extends { dispose(): void }>(item: T) => { owned.push(item); return item; };
  return { ctx: { mat, geo, own }, dispose: () => owned.forEach(o => o.dispose()) };
}

/** Builds and places the building the way town-world does (position + rotation.y = rot). */
function place(o: TownObstacle, ctx: ReturnType<typeof context>['ctx']): THREE.Group {
  const g = buildBuilding(o, ctx);
  g.position.set(o.x, 0, o.z);
  g.rotation.y = ((o.rot ?? 0) * Math.PI) / 180;
  g.updateMatrixWorld(true);
  return g;
}

const meshes = (root: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  root.traverse(c => { if ((c as THREE.Mesh).isMesh) out.push(c as THREE.Mesh); });
  return out;
};
const materialsOf = (m: THREE.Mesh) => (Array.isArray(m.material) ? m.material : [m.material]);
const isFadeable = (m: THREE.Material) => m.userData['townFade'] !== undefined;

const tower = (x = 30, z = 30): TownObstacle => ({
  kind: 'building', id: 'tower', shape: 'round', style: 'tower', x, z, r: 6.5, wallHeight: 90,
  door: { angleDeg: 45, width: 2.4 },
});
const house = (): TownObstacle => ({
  kind: 'building', id: 'house', shape: 'rect', style: 'house', x: 20, z: 24, w: 8, d: 6, rot: 45, wallHeight: 4,
  door: { angleDeg: 45, width: 1.6 },
});

describe('buildBuilding', () => {
  it('a round tower tags every mesh with its building id and a part', () => {
    const { ctx, dispose } = context();
    try {
      const g = place(tower(), ctx);
      const all = meshes(g);
      expect(all.length).toBeGreaterThan(10);
      for (const m of all) {
        expect(m.userData['buildingId']).withContext(m.name).toBe('tower');
        expect(PARTS).withContext(m.name).toContain(m.userData['part']);
      }
      const parts = new Set(all.map(m => m.userData['part']));
      for (const p of ['roof', 'wall-front', 'wall-base', 'wall-back', 'interior', 'floor']) expect(parts).toContain(p);
    } finally { dispose(); }
  });

  it('every wall-front mesh sits on the camera side of the building, the tower base stays below 1 m', () => {
    const { ctx, dispose } = context();
    try {
      for (const o of [tower(), house(), { ...tower(40, 40), door: { angleDeg: 0, width: 2.4 } }]) {
        const g = place(o, ctx);
        const fronts = meshes(g).filter(m => m.userData['part'] === 'wall-front');
        expect(fronts.length).toBeGreaterThan(0);
        for (const m of fronts) {
          const c = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3());
          expect((c.x - o.x + c.z - o.z) / Math.SQRT2).withContext(`${o.id} ${m.name}`).toBeGreaterThan(0);
        }
        for (const m of meshes(g).filter(mm => mm.userData['part'] === 'wall-base')) {
          expect(new THREE.Box3().setFromObject(m).max.y).toBeLessThanOrEqual(1.001);
        }
      }
    } finally { dispose(); }
  });

  it('roof, wall-front and wall-back materials are fadeable; the rest use the shared cache', () => {
    const { ctx, dispose } = context();
    try {
      const g = place(tower(), ctx);
      for (const m of meshes(g)) {
        const fade = ['roof', 'wall-front', 'wall-back'].includes(m.userData['part']);
        for (const material of materialsOf(m)) expect(isFadeable(material)).withContext(`${m.userData['part']} ${m.name}`).toBe(fade);
      }
      const fadeMats = buildingFadeMaterials(g);
      expect(fadeMats.length).toBeGreaterThan(0);
      expect(fadeMats.every(isFadeable)).toBeTrue();
      // The back walls are in the occlusion entry too (§5.2), with clones of their own (they never dissolve on reveal).
      const byPart = (part: string) => new Set(meshes(g).filter(m => m.userData['part'] === part).flatMap(materialsOf));
      const back = byPart('wall-back');
      expect(back.size).toBeGreaterThan(0);
      for (const m of back) { expect(fadeMats).toContain(m); expect(byPart('wall-front').has(m)).toBeFalse(); expect(byPart('roof').has(m)).toBeFalse(); }
    } finally { dispose(); }
  });

  it('two buildings never share a fadeable material', () => {
    const { ctx, dispose } = context();
    try {
      const a = buildingFadeMaterials(place(tower(30, 30), ctx));
      const b = buildingFadeMaterials(place({ ...tower(60, 60), id: 'tower2' }, ctx));
      for (const m of a) expect(b).not.toContain(m);
      const h1 = buildingFadeMaterials(place(house(), ctx));
      const h2 = buildingFadeMaterials(place({ ...house(), id: 'house2' }, ctx));
      for (const m of h1) expect(h2).not.toContain(m);
    } finally { dispose(); }
  });

  it('a rect house turned 45 deg puts its door at buildingDoorCenter', () => {
    const { ctx, dispose } = context();
    try {
      for (const o of [house(), { ...house(), rot: 0, door: { angleDeg: 0, width: 1.6 } }, { ...house(), rot: 0, door: { angleDeg: 90, width: 1.6 } }]) {
        const g = place(o, ctx);
        const door = g.getObjectByName('door')!;
        expect(door).withContext(String(o.id)).toBeDefined();
        const at = door.getWorldPosition(new THREE.Vector3());
        const want = buildingDoorCenter(o);
        expect(Math.hypot(at.x - want.x, at.z - want.z)).withContext(`rot ${o.rot} door ${o.door!.angleDeg}`).toBeLessThan(0.2);
      }
      const t = tower();
      const door = place(t, ctx).getObjectByName('door')!.getWorldPosition(new THREE.Vector3());
      const want = buildingDoorCenter(t);
      expect(Math.hypot(door.x - want.x, door.z - want.z)).toBeLessThan(0.2);
    } finally { dispose(); }
  });

  it('church, tavern, oca and house build walls, a roof and a floor', () => {
    const { ctx, dispose } = context();
    try {
      for (const style of ['church', 'tavern', 'oca', 'house'] as const) {
        for (const shape of ['rect', 'round'] as const) {
          const o: TownObstacle = { kind: 'building', id: `${style}-${shape}`, shape, style, x: 30, z: 30, w: 9, d: 7, r: 5, door: { angleDeg: 45, width: 1.6 } };
          const parts = new Set<string>(meshes(place(o, ctx)).map(m => m.userData['part'] as string));
          for (const p of ['roof', 'wall-front', 'wall-back', 'floor']) expect(parts).withContext(`${style} ${shape}`).toContain(p);
        }
      }
    } finally { dispose(); }
  });

  it('a round oca is dressed: thatch dome, pole walls on both halves, leaf bundles and furniture inside, few draw calls', () => {
    const { ctx, dispose } = context();
    try {
      const oca: TownObstacle = { kind: 'building', id: 'oca_paje', style: 'oca', shape: 'round', x: 29.88, z: 21.22, r: 4.2, wallHeight: 2.2, door: { angleDeg: 45, width: 2 } };
      const g = place(oca, ctx);
      const all = meshes(g);
      const named = (name: string) => all.filter(m => m.name === name);
      expect(named('oca-dome').length).withContext('dome').toBe(1);
      expect(named('oca-dome')[0].userData['part']).toBe('roof');
      const poles = named('oca-poles');
      expect(new Set(poles.map(m => m.userData['part']))).toEqual(new Set(['wall-front', 'wall-back']));
      expect(named('oca-leaf-bundles').length).toBeGreaterThan(0);
      const inside = all.filter(m => m.userData['part'] === 'interior');
      expect(inside.length).toBeGreaterThanOrEqual(3);
      // Furniture stays inside the walls, clear of the door's walk-in strip and of the Pajé's corner.
      const center = new THREE.Vector3(oca.x, 0, oca.z);
      for (const m of inside) {
        const p = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3());
        expect(Math.hypot(p.x - center.x, p.z - center.z)).withContext(m.name).toBeLessThan(4.2 - 0.5);
      }
      // The dome rises over the walls, as a dome (wider than tall at its base).
      const dome = new THREE.Box3().setFromObject(named('oca-dome')[0]);
      expect(dome.min.y).toBeLessThan(2.2);
      expect(dome.max.x - dome.min.x).toBeGreaterThan(dome.max.y - dome.min.y);
      expect(all.length).toBeLessThan(30);
    } finally { dispose(); }
  });

  it('the tower brazier is one shadowless warm point light, and the tower stays modest in triangles', () => {
    const { ctx, dispose } = context();
    try {
      const g = place(tower(), ctx);
      const lights: THREE.PointLight[] = [];
      g.traverse(c => { if ((c as THREE.PointLight).isPointLight) lights.push(c as THREE.PointLight); });
      expect(lights.length).toBe(1);
      expect(lights[0].name).toBe(BUILDING_BRAZIER_LIGHT);
      expect(lights[0].color.getHexString()).toBe('ffb060');
      expect(lights[0].distance).toBe(11);
      expect(lights[0].castShadow).toBeFalse();
      let tris = 0;
      for (const m of meshes(g)) {
        const geometry = m.geometry;
        tris += (geometry.index ? geometry.index.count : geometry.attributes['position'].count) / 3;
      }
      expect(tris).toBeLessThan(4000);
    } finally { dispose(); }
  });
});

describe('buildTownWorld with a building', () => {
  const def = (): TownSceneDef => ({
    mapId: 'map_test',
    size: { w: 72, h: 72 },
    ground: { base: '#7a8a5a', accent: '#5a6a3a', pattern: 'grass' },
    lighting: { preset: 'day', ambient: '#ffffff', ambientIntensity: 0.5, sun: { color: '#ffffff', intensity: 1, dir: [-1, -2, -1] }, points: [], spot: null },
    fog: { color: '#a0b0c0', near: 60, far: 160 },
    obstacles: [tower(), { kind: 'house', x: 10, z: 10, w: 6, d: 5 }],
    npcSpots: {},
    pointsOfInterest: [],
    spawn: { x: 36, z: 50 },
  });

  it('registers one fade entry per building with only its roof, wall-front and wall-back materials, tagged with its id', () => {
    const world = buildTownWorld(def());
    try {
      const entries = world.fadeables.filter(e => e.buildingId === 'tower');
      expect(entries.length).toBe(1);
      const [entry] = entries;
      expect(entry.box.containsPoint(new THREE.Vector3(30, 1, 30))).toBeTrue();
      const building = world.group.children.find(c => c.userData['buildingId'] === 'tower')!;
      const expected = new Set<THREE.Material>();
      const others = new Set<THREE.Material>();
      for (const m of meshes(building)) {
        const fade = ['roof', 'wall-front', 'wall-back'].includes(m.userData['part']);
        for (const material of materialsOf(m)) (fade ? expected : others).add(material);
      }
      expect(new Set(entry.materials)).toEqual(expected);
      for (const m of others) expect(entry.materials).not.toContain(m);
      // The plain house keeps the generic entry, without a building id.
      expect(world.fadeables.filter(e => e.buildingId === undefined).length).toBe(1);
    } finally {
      world.dispose();
    }
  });

  it('the brazier light flickers with the campfire clock', () => {
    const world = buildTownWorld(def());
    try {
      let light: THREE.PointLight | undefined;
      world.group.traverse(c => { if (c.name === BUILDING_BRAZIER_LIGHT) light = c as THREE.PointLight; });
      expect(light).toBeDefined();
      world.update(0);
      const a = light!.intensity;
      world.update(137);
      expect(light!.intensity).not.toBe(a);
    } finally {
      world.dispose();
    }
  });
});

describe('buildBuilding: Sierra church and tavern', () => {
  const SIZE = { size: { w: 72, h: 72 } };
  const church = (): TownObstacle => ({
    kind: 'building', id: 'church', shape: 'rect', style: 'church', x: 22, z: 22, w: 12, d: 9, rot: 45, wallHeight: 6.5,
    door: { angleDeg: 45, width: 2.2 },
  });
  const tavern = (): TownObstacle => ({
    kind: 'building', id: 'tavern', shape: 'rect', style: 'tavern', x: 30, z: 44, w: 10, d: 7, rot: 45, wallHeight: 4.2,
    door: { angleDeg: 45, width: 1.8 },
  });
  const centre = (m: THREE.Object3D) => new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3());

  it("the church's bell tower stands on the screen-north side of the building", () => {
    const { ctx, dispose } = context();
    try {
      const o = church();
      const g = place(o, ctx);
      const tower = g.getObjectByName('bell-tower')!;
      expect(tower).toBeDefined();
      const c = centre(tower);
      expect(townWorldToScreen(SIZE, c.x, c.z).sy).toBeLessThan(townWorldToScreen(SIZE, o.x, o.z).sy - 1);
      // It rises over the roof.
      expect(new THREE.Box3().setFromObject(tower).max.y).toBeGreaterThan(new THREE.Box3().setFromObject(g.getObjectByName('roof')!).max.y);
    } finally { dispose(); }
  });

  it('the church has stained glass, pews, an altar and candles, and steps before its door', () => {
    const { ctx, dispose } = context();
    try {
      const g = place(church(), ctx);
      const names = new Set(meshes(g).map(m => m.name));
      for (const n of ['stained-glass', 'pew', 'altar', 'candle', 'church-steps']) expect(names).withContext(n).toContain(n);
      const glass = meshes(g).find(m => m.name === 'stained-glass')!;
      expect((glass.material as THREE.MeshStandardMaterial).emissiveIntensity).toBeGreaterThan(0);
      for (const n of ['pew', 'altar', 'candle']) expect(meshes(g).filter(m => m.name === n).every(m => m.userData['part'] === 'interior')).withContext(n).toBeTrue();
    } finally { dispose(); }
  });

  it('the tavern has a counter, barrels and bottles inside, a serving hatch and a sign with a mug', () => {
    const { ctx, dispose } = context();
    try {
      const g = place(tavern(), ctx);
      const byName = (n: string) => meshes(g).filter(m => m.name === n);
      for (const n of ['counter', 'barrel', 'bottle']) {
        expect(byName(n).length).withContext(n).toBeGreaterThan(0);
        expect(byName(n).every(m => m.userData['part'] === 'interior')).withContext(n).toBeTrue();
      }
      expect(byName('serving-hatch').length).toBeGreaterThan(0);
      expect(byName('tavern-sign').length).toBeGreaterThan(0);
      expect(byName('timber').length).toBeGreaterThan(0);
    } finally { dispose(); }
  });

  it('both put their door in a wall-front frame', () => {
    const { ctx, dispose } = context();
    try {
      for (const o of [church(), tavern()]) {
        const door = place(o, ctx).getObjectByName('door')!;
        expect(meshes(door).some(m => m.userData['part'] === 'wall-front')).withContext(String(o.id)).toBeTrue();
      }
    } finally { dispose(); }
  });
});
