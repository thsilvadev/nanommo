import * as THREE from 'three';
import type { TownDecor, TownSceneDef } from '@nanommo/shared';
import { buildTownDecor, decorLayout, skirtColorAt } from './town-decor';
import { buildTownWorld } from './town-world';
import { isWebglAvailable } from '../../../shared/character-viewer/character-viewer.component';
import { loadSceneryModels, sceneryGeometry, type SceneryKind } from '../../../shared/scenery/scenery-geometry';

const baseDef = (decor?: TownDecor): TownSceneDef => ({
  mapId: 'map_test',
  size: { w: 72, h: 72 },
  ground: { base: '#7a8a5a', accent: '#5a6a3a', pattern: 'grass' },
  lighting: {
    preset: 'day', ambient: '#ffffff', ambientIntensity: 0.5,
    sun: { color: '#ffffff', intensity: 1, dir: [-1, -2, -1] }, points: [{ x: 10, z: 10, color: '#ffaa55', intensity: 1, range: 8 }], spot: null,
  },
  fog: { color: '#a0b0c0', near: 60, far: 160 },
  obstacles: [{ kind: 'house', x: 20, z: 20, w: 6, d: 5 }, { kind: 'tree', x: 50, z: 50 }],
  npcSpots: {},
  pointsOfInterest: [],
  spawn: { x: 36, z: 36 },
  ...(decor ? { decor } : {}),
});

const skirt: TownDecor['skirt'] = { extent: 64, ground: { base: '#4a6a3a', accent: '#3a5a2a', pattern: 'grass' }, fadeTo: '#0d1a10' };

const decorDef = (): TownSceneDef => baseDef({
  skirt,
  zones: [
    { id: 'ring', shape: { ring: { inner: 0, outer: 64 } }, seed: 'test:ring', scatter: [
      { kind: 'trunk', density: 0.004, scale: [0.8, 1.3], minGap: 6 },
      { kind: 'bush', density: 0.01, scale: [0.7, 1.4], minGap: 2, tint: '#2e4a20' },
    ] },
    // A poly crossing the square: only the low kind may land inside it.
    { id: 'meadow', shape: { poly: [[-20, -20], [30, -20], [30, 30], [-20, 30]] }, seed: 'test:meadow', scatter: [
      { kind: 'sprout', density: 0.05, scale: [0.9, 1.4], minGap: 0.8 },
      { kind: 'rock', density: 0.01, scale: [0.5, 1.2], minGap: 2 },
    ] },
  ],
  props: [{ kind: 'column', x: -10, z: 40, rot: 90, scale: 1.2 }],
});

/** Distance (m) from (x, z) to the 72×72 square (0 inside). */
const toSquare = (x: number, z: number) => Math.hypot(Math.max(0, -x, x - 72), Math.max(0, -z, z - 72));
const inSquare = (x: number, z: number) => x >= 0 && x <= 72 && z >= 0 && z <= 72;

describe('town decor', () => {
  it('decorLayout is deterministic', () => {
    const a = decorLayout(decorDef());
    const b = decorLayout(decorDef());
    expect(a.length).toBeGreaterThan(50);
    expect(a).toEqual(b);
  });

  it('a different zone seed gives a different layout', () => {
    const def = decorDef();
    const other = decorDef();
    other.decor!.zones![0].seed = 'test:ring:2';
    const ring = (d: TownSceneDef) => decorLayout(d).filter(i => i.kind === 'trunk');
    expect(ring(def)).not.toEqual(ring(other));
  });

  it('honours minGap between instances of the same zone', () => {
    const def = decorDef();
    const items = decorLayout({ ...def, decor: { ...def.decor!, zones: [def.decor!.zones![0]], props: [] } });
    const trunks = items.filter(i => i.kind === 'trunk');
    expect(trunks.length).toBeGreaterThan(5);
    for (let i = 0; i < trunks.length; i++) for (let j = i + 1; j < trunks.length; j++) {
      expect(Math.hypot(trunks[i].x - trunks[j].x, trunks[i].z - trunks[j].z)).not.toBeLessThan(6);
    }
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      expect(Math.hypot(items[i].x - items[j].x, items[i].z - items[j].z)).not.toBeLessThan(2);
    }
  });

  it('never puts a tall kind inside the walkable square (low kinds may)', () => {
    const items = decorLayout(decorDef());
    expect(items.filter(i => i.kind === 'trunk' && inSquare(i.x, i.z))).toEqual([]);
    expect(items.filter(i => i.kind === 'rock' && inSquare(i.x, i.z))).toEqual([]);
    expect(items.filter(i => i.kind === 'bush' && inSquare(i.x, i.z))).toEqual([]);
    expect(items.some(i => i.kind === 'sprout' && inSquare(i.x, i.z))).toBeTrue();
  });

  it('a ring {inner 0, outer 64} keeps every instance within 64 m of the square', () => {
    const ring = decorLayout(decorDef()).filter(i => i.kind === 'trunk' || i.kind === 'bush');
    expect(ring.length).toBeGreaterThan(20);
    for (const i of ring) expect(toSquare(i.x, i.z)).toBeLessThanOrEqual(64);
    const band = decorLayout(baseDef({ skirt, zones: [
      { id: 'band', shape: { ring: { inner: 20, outer: 40 } }, seed: 'band', scatter: [{ kind: 'tree', density: 0.003, scale: [1, 1], minGap: 5 }] },
    ] }));
    expect(band.length).toBeGreaterThan(10);
    for (const i of band) { expect(toSquare(i.x, i.z)).toBeGreaterThanOrEqual(20); expect(toSquare(i.x, i.z)).toBeLessThanOrEqual(40); }
  });

  it('poly zones stay inside their polygon, props come through with their rotation, scale and tint', () => {
    const items = decorLayout(decorDef());
    for (const i of items.filter(x => x.kind === 'sprout' || x.kind === 'rock')) {
      expect(i.x).toBeGreaterThanOrEqual(-20); expect(i.x).toBeLessThanOrEqual(30);
      expect(i.z).toBeGreaterThanOrEqual(-20); expect(i.z).toBeLessThanOrEqual(30);
    }
    const column = items.find(i => i.kind === 'column')!;
    expect(column).toEqual({ kind: 'column', x: -10, z: 40, rotY: Math.PI / 2, scale: 1.2, tint: null });
    expect(items.filter(i => i.kind === 'bush').every(i => i.tint === '#2e4a20')).toBeTrue();
    for (const i of items.filter(x => x.kind === 'trunk')) { expect(i.scale).toBeGreaterThanOrEqual(0.8); expect(i.scale).toBeLessThanOrEqual(1.3); }
  });

  it('skirtColorAt keeps the town ground inside and fades the skirt to fadeTo', () => {
    const def = decorDef();
    expect(skirtColorAt(def, 36, 36)).toBe('#7a8a5a');
    expect(skirtColorAt(def, -0.001, 36)).toBe('#4a6a3a');
    expect(skirtColorAt(def, -64, 36)).toBe('#0d1a10');
    expect(skirtColorAt(def, 72 + 200, 36)).toBe('#0d1a10');
    const mid = new THREE.Color(skirtColorAt(def, -32, 36));
    const near = new THREE.Color('#4a6a3a'), far = new THREE.Color('#0d1a10');
    expect(mid.g).toBeLessThan(near.g);
    expect(mid.g).toBeGreaterThan(far.g);
  });

  it('builds one instanced mesh per kind plus the skirt (draw calls <= kinds + 1)', async () => {
    const def = decorDef();
    const built = buildTownDecor(def);
    await built.loaded;
    const kinds = new Set(decorLayout(def).map(i => i.kind));
    expect(built.drawCalls).toBeLessThanOrEqual(kinds.size + 1);
    expect(built.triangles).toBeGreaterThan(0);
    const meshes = built.group.children.filter(c => (c as THREE.InstancedMesh).isInstancedMesh) as THREE.InstancedMesh[];
    expect(meshes.length).toBe(kinds.size);
    for (const m of meshes) expect(m.instanceColor).not.toBeNull();
    const skirtMesh = built.group.getObjectByName('decor-skirt') as THREE.Mesh;
    expect(skirtMesh).toBeTruthy();
    expect(skirtMesh.receiveShadow).toBeTrue();
    // The skirt runs from -extent to size + extent.
    skirtMesh.geometry.computeBoundingBox();
    const box = skirtMesh.geometry.boundingBox!;
    expect(box.min.x).toBeCloseTo(-64); expect(box.max.x).toBeCloseTo(136);
    expect(box.min.z).toBeCloseTo(-64); expect(box.max.z).toBeCloseTo(136);
    built.dispose();
  });

  it('dispose frees every geometry, material and texture it made, never the shared scenery geometries', () => {
    const geometryDispose = spyOn(THREE.BufferGeometry.prototype, 'dispose').and.callThrough();
    const materialDispose = spyOn(THREE.Material.prototype, 'dispose').and.callThrough();
    const textureDispose = spyOn(THREE.Texture.prototype, 'dispose').and.callThrough();
    const meshDispose = spyOn(THREE.InstancedMesh.prototype, 'dispose').and.callThrough();
    const built = buildTownDecor(decorDef());
    const meshes: THREE.Mesh[] = [];
    built.group.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    const shared = new Set<THREE.BufferGeometry>(['trunk', 'bush', 'sprout', 'rock', 'column'].map(k => sceneryGeometry(k as SceneryKind)));
    built.dispose();
    const disposedGeometries = new Set(geometryDispose.calls.all().map(c => c.object));
    const disposedMaterials = new Set(materialDispose.calls.all().map(c => c.object));
    const disposedMeshes = new Set(meshDispose.calls.all().map(c => c.object));
    for (const mesh of meshes) {
      for (const m of ([] as THREE.Material[]).concat(mesh.material)) expect(disposedMaterials.has(m)).withContext(mesh.name).toBeTrue();
      if (shared.has(mesh.geometry)) expect(disposedGeometries.has(mesh.geometry)).withContext(mesh.name).toBeFalse();
      else expect(disposedGeometries.has(mesh.geometry)).withContext(mesh.name).toBeTrue();
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) expect(disposedMeshes.has(mesh)).withContext(mesh.name).toBeTrue();
    }
    for (const g of shared) expect(disposedGeometries.has(g)).toBeFalse();
    const skirtMaterial = (built.group.getObjectByName('decor-skirt') as THREE.Mesh | undefined)?.material as THREE.MeshStandardMaterial | undefined;
    const map = skirtMaterial?.map ?? null;
    expect(map).not.toBeNull();
    expect(textureDispose.calls.all().some(c => c.object === map)).toBeTrue();
  });

  it('the camp kinds (palisade, tent, cart) are procedural, low-poly and vertex-coloured, and render as decor props', () => {
    for (const kind of ['palisade', 'tent', 'cart'] as SceneryKind[]) {
      const g = sceneryGeometry(kind);
      const tris = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
      expect(g.getAttribute('color')).withContext(kind).toBeTruthy();
      expect(g.getAttribute('normal')).withContext(kind).toBeTruthy();
      expect(tris).withContext(kind).toBeLessThan(800);
      g.computeBoundingBox();
      expect(g.boundingBox!.min.y).withContext(kind).toBeGreaterThanOrEqual(-0.05); // the cart's shafts rest a few cm into the ground
      expect(g.boundingBox!.max.y).withContext(kind).toBeLessThan(3.5);
    }
    const built = buildTownDecor(baseDef({ skirt, props: [
      { kind: 'palisade', x: 20, z: -10 }, { kind: 'tent', x: -9, z: 30, rot: 90 }, { kind: 'cart', x: -7, z: 19 },
    ] }));
    try {
      for (const kind of ['palisade', 'tent', 'cart']) expect(built.group.getObjectByName(`decor:${kind}`)).withContext(kind).toBeTruthy();
    } finally { built.dispose(); }
  });

  it('modelled kinds arrive later, and never after dispose', async () => {
    const def = baseDef({ skirt, zones: [
      { id: 'ferns', shape: { ring: { inner: 2, outer: 20 } }, seed: 'ferns', scatter: [{ kind: 'fern', density: 0.01, scale: [1, 2], minGap: 2 }] },
    ] });
    let models: Map<SceneryKind, THREE.BufferGeometry> | null = null;
    try { models = await loadSceneryModels(); } catch { pending('props.glb is not served in this run'); }
    const late = buildTownDecor(def);
    late.dispose();
    await late.loaded;
    expect(late.group.children.some(c => c.name === 'decor:fern')).toBeFalse();
    const built = buildTownDecor(def);
    await built.loaded;
    const fern = built.group.getObjectByName('decor:fern') as THREE.InstancedMesh;
    expect(fern).toBeTruthy();
    expect(fern.geometry).toBe(models!.get('fern')!);
    expect(built.drawCalls).toBe(2);
    const geometryDispose = spyOn(THREE.BufferGeometry.prototype, 'dispose').and.callThrough();
    built.dispose();
    expect(geometryDispose.calls.all().some(c => c.object === fern.geometry)).toBeFalse();
  });

  it('the skirt shader compiles and renders under fog (real WebGL)', () => {
    if (!isWebglAvailable()) pending('WebGL is not available in this browser');
    const errors = spyOn(console, 'error').and.callThrough();
    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(64, 64);
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog('#a0b0c0', 60, 160);
    scene.add(new THREE.HemisphereLight('#ffffff', '#444444', 1));
    const built = buildTownDecor(decorDef());
    scene.add(built.group);
    const camera = new THREE.PerspectiveCamera(30, 1, 1, 400);
    camera.position.set(-40, 60, -40); camera.lookAt(36, 0, 36);
    renderer.render(scene, camera);
    expect(errors).not.toHaveBeenCalled();
    expect(renderer.info.programs!.length).toBeGreaterThan(0);
    built.dispose();
    renderer.dispose();
  });

  describe('buildTownWorld', () => {
    /** The child names buildTownWorld has always produced for a town without decor. */
    const legacyNames = (def: TownSceneDef) => [
      'ground',
      ...(def.ground.mix ? ['ground-mix'] : []),
      ...def.obstacles.map(o => `obstacle:${o.kind}`),
      ...(def.lighting.sun ? [''] : []), // sun target
      ...(def.lighting.spot ? [''] : []), // spot target
      '', // ambient
      ...(def.lighting.sun ? [''] : []),
      ...(def.lighting.spot ? [''] : []),
      ...def.lighting.points.map(() => ''),
    ];

    it('a town without decor renders exactly as before (same children, same shadow box)', () => {
      const def = baseDef();
      const world = buildTownWorld(def);
      expect(world.group.children.map(c => c.name)).toEqual(legacyNames(def));
      const cam = (world.mainLight as THREE.DirectionalLight).shadow.camera;
      expect(cam.right).toBeCloseTo(72 * 0.75);
      world.dispose();
    });

    it('every catalogue town still builds the legacy children', async () => {
      const all = await fetch('/data/town_scenes.json').then(r => r.json());
      for (const def of all.towns as TownSceneDef[]) {
        if (def.decor) continue;
        const world = buildTownWorld(def);
        expect(world.group.children.map(c => (c.name === 'campfire-light' ? '' : c.name))).withContext(def.mapId).toEqual(legacyNames(def));
        world.dispose();
      }
    });

    it('a town with decor adds the decor group, widens the shadow box to the square + 8 m and disposes the decor', () => {
      const def = decorDef();
      const world = buildTownWorld(def);
      const names = world.group.children.map(c => c.name);
      expect(names.filter(n => n !== 'town-decor')).toEqual(legacyNames(def));
      const decor = world.group.getObjectByName('town-decor')!;
      expect(decor).toBeTruthy();
      decor.traverse(o => { if ((o as THREE.InstancedMesh).isInstancedMesh) expect(o.castShadow).toBeFalse(); });
      const cam = (world.mainLight as THREE.DirectionalLight).shadow.camera;
      expect(cam.right).toBeCloseTo((36 + 8) * Math.SQRT2);
      expect(cam.right).toBeLessThan(36 + 64);
      const meshDispose = spyOn(THREE.InstancedMesh.prototype, 'dispose').and.callThrough();
      world.dispose();
      expect(meshDispose).toHaveBeenCalled();
    });
  });
});

describe('town decor: Sierra kinds', () => {
  const SIERRA_KINDS = ['windmill', 'wheat', 'coop', 'bridge', 'bunting', 'clothesline', 'water'] as const;

  it('every Sierra decor kind is a non-empty, vertex-coloured procedural geometry', () => {
    for (const kind of SIERRA_KINDS) {
      const g = sceneryGeometry(kind as SceneryKind);
      expect(g.getAttribute('position').count).withContext(kind).toBeGreaterThan(0);
      expect(g.getAttribute('color')).withContext(kind).toBeDefined();
    }
  });

  it('wheat stays light: at most 40 triangles per tuft', () => {
    const g = sceneryGeometry('wheat' as SceneryKind);
    const tris = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    expect(tris).toBeLessThanOrEqual(40);
  });

  it('a windmill turns its sails from the shared clock: same clock, same pose', () => {
    const def = baseDef({ skirt, props: [{ kind: 'windmill', x: -20, z: 30 }] });
    const a = buildTownDecor(def), b = buildTownDecor(def);
    try {
      const sails = (built: ReturnType<typeof buildTownDecor>) => built.group.getObjectByName('decor:windmill_sails') as THREE.InstancedMesh;
      expect(sails(a)).toBeDefined();
      const at = (built: ReturnType<typeof buildTownDecor>, now: number) => { built.update(now); const m = new THREE.Matrix4(); sails(built).getMatrixAt(0, m); return m.elements.slice(); };
      expect(at(a, 12345)).toEqual(at(b, 12345));
      expect(at(a, 12345)).not.toEqual(at(a, 14000));
    } finally { a.dispose(); b.dispose(); }
  });

  it('bunting and clothesline spans run from (x, z) to `to`', () => {
    const def = baseDef({ skirt, props: [
      { kind: 'bunting', x: 36, z: 36, to: [46, 36], heights: [4, 3] },
      { kind: 'clothesline', x: -10, z: 10, to: [-10, 16] },
    ] });
    const built = buildTownDecor(def);
    try {
      const bunting = built.group.getObjectByName('decor:bunting') as THREE.Mesh;
      bunting.geometry.computeBoundingBox();
      const box = bunting.geometry.boundingBox!.clone().applyMatrix4(bunting.matrixWorld);
      expect(box.min.x).toBeCloseTo(36, 0);
      expect(box.max.x).toBeCloseTo(46, 0);
      expect(box.max.y).toBeGreaterThan(3.5);
      expect(built.group.getObjectByName('decor:clothesline')).toBeDefined();
    } finally { built.dispose(); }
  });
});

describe('town decor: Caelum outskirts', () => {
  const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

  it('pine, shack and mudpond are non-empty, vertex-coloured and low-poly', () => {
    for (const [kind, max] of [['pine', 200], ['shack', 400], ['mudpond', 60]] as const) {
      const g = sceneryGeometry(kind as SceneryKind);
      expect(g.getAttribute('position').count).withContext(kind).toBeGreaterThan(0);
      expect(g.getAttribute('color')).withContext(kind).toBeDefined();
      expect(tris(g)).withContext(kind).toBeLessThanOrEqual(max);
    }
    const pond = sceneryGeometry('mudpond' as SceneryKind);
    pond.computeBoundingBox();
    expect(pond.boundingBox!.max.y).toBeLessThan(0.1);
  });

  it('a pine carries snow: its top vertices are near white', () => {
    const g = sceneryGeometry('pine' as SceneryKind);
    const pos = g.getAttribute('position'), color = g.getAttribute('color');
    let top = 0;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) > pos.getY(top)) top = i;
    expect(Math.min(color.getX(top), color.getY(top), color.getZ(top))).toBeGreaterThan(0.85);
  });

  it('skirt regions paint their polygon: one extra vertex attribute, the skirt still one draw call', () => {
    const def = baseDef({ skirt: { ...skirt, regions: [{ poly: [[0, 72], [72, 72], [72, 140], [0, 140]], color: '#eef2f6' }] } });
    const built = buildTownDecor(def);
    try {
      const mesh = built.group.getObjectByName('decor-skirt') as THREE.Mesh;
      const region = mesh.geometry.getAttribute('skirtRegion');
      expect(region).toBeDefined();
      const pos = mesh.geometry.getAttribute('position');
      let inside = -1, outside = -1;
      for (let i = 0; i < pos.count; i++) {
        if (pos.getZ(i) > 100 && pos.getX(i) > 20 && pos.getX(i) < 50) inside = i;
        if (pos.getZ(i) < -20) outside = i;
      }
      expect(region.getW(inside)).toBeCloseTo(1, 2);
      expect(region.getW(outside)).toBe(0);
    } finally { built.dispose(); }
  });
});
