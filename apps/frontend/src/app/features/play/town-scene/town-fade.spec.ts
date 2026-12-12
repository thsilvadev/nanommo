import * as THREE from 'three';
import type { TownSceneDef } from '@nanommo/shared';
import { FADE_HIT, TownFader, makeFadeable, occludingBoxes } from './town-fade';
import { TOWN_TO_CAMERA } from './npc-occlusion';
import { buildTownWorld } from './town-world';

/** Camera 40 m from the self along the town view direction (TownCamera's default distance). */
const cameraFor = (x: number, z: number) => new THREE.Vector3(x, 0, z).addScaledVector(TOWN_TO_CAMERA, 40);
/** A 4×5×4 house whose centre sits `along` metres from (x, z) along the ground part of the view direction. */
const houseAt = (x: number, z: number, along: number) => {
  const ground = new THREE.Vector3(TOWN_TO_CAMERA.x, 0, TOWN_TO_CAMERA.z).normalize();
  const c = new THREE.Vector3(x, 0, z).addScaledVector(ground, along);
  return new THREE.Box3(new THREE.Vector3(c.x - 2, 0, c.z - 2), new THREE.Vector3(c.x + 2, 5, c.z + 2));
};
/** Runs the fader for `ms` in 16 ms frames. */
const run = (fader: TownFader, camera: THREE.Vector3, self: { x: number; z: number } | null, ms: number) => {
  for (let t = 0; t < ms; t += 16) fader.update(camera, self, 16);
};

describe('occludingBoxes', () => {
  it('finds a box straddling the camera → self segment, not one behind the self', () => {
    const self = new THREE.Vector3(30, 0, 30);
    const camera = cameraFor(30, 30);
    expect(occludingBoxes(camera, self, [houseAt(30, 30, 3)])).toEqual([0]);
    expect(occludingBoxes(camera, self, [houseAt(30, 30, -4)])).toEqual([]);
  });

  it('returns only the indices of boxes on the line', () => {
    const self = new THREE.Vector3(30, 0, 30);
    const camera = cameraFor(30, 30);
    const off = houseAt(30, 30, 3).translate(new THREE.Vector3(15, 0, -15));
    expect(occludingBoxes(camera, self, [off, houseAt(30, 30, 3)])).toEqual([1]);
  });

  it('the self standing inside a box is hidden by it', () => {
    const self = new THREE.Vector3(30, 0, 30);
    expect(occludingBoxes(cameraFor(30, 30), self, [houseAt(30, 30, 0)])).toEqual([0]);
  });
});

describe('TownFader', () => {
  const entry = (box: THREE.Box3) => ({ box, materials: [new THREE.MeshStandardMaterial()] });

  it('a self on a deck (y 14) never fades a box whose top is at or below its feet, but still fades a taller one', () => {
    // The wall the self stands on (top at 14) and a tower beside it on the camera line (top at 40).
    const wall = houseAt(30, 30, 0);
    wall.max.y = 14;
    const tower = houseAt(30, 30, 3);
    tower.max.y = 40;
    const fader = new TownFader([entry(wall), entry(tower)]);
    const camera = new THREE.Vector3(30, 14, 30).addScaledVector(TOWN_TO_CAMERA, 40);
    for (let t = 0; t < 1000; t += 16) fader.update(camera, { x: 30, z: 30, y: 14 }, 16);
    expect(fader.fadeOf(0)).toBe(1);
    expect(fader.fadeOf(1)).toBeLessThan(0.3);
  });

  it('eases to ~0.25 within a second while the self is behind, and back to 1 after walking away', () => {
    const fader = new TownFader([entry(houseAt(30, 30, 3))]);
    const camera = cameraFor(30, 30);
    run(fader, camera, { x: 30, z: 30 }, 1000);
    expect(fader.fadeOf(0)).toBeCloseTo(FADE_HIT, 1);
    expect(fader.fadeOf(0)).toBeLessThan(0.27);
    // ~200 ms time constant: after 200 ms out of the shadow it is most of the way back, not instantly.
    const away = cameraFor(50, 50);
    run(fader, away, { x: 50, z: 50 }, 200);
    expect(fader.fadeOf(0)).toBeGreaterThan(0.6);
    expect(fader.fadeOf(0)).toBeLessThan(0.9);
    run(fader, away, { x: 50, z: 50 }, 1000);
    expect(fader.fadeOf(0)).toBeGreaterThan(0.99);
  });

  it('self inside a fading house then walking out: the fade recovers', () => {
    const fader = new TownFader([entry(houseAt(30, 30, 0))]);
    run(fader, cameraFor(30, 30), { x: 30, z: 30 }, 1000);
    expect(fader.fadeOf(0)).toBeLessThan(0.27);
    // Walks out to the screen-east, clear of the house.
    run(fader, cameraFor(42, 18), { x: 42, z: 18 }, 1500);
    expect(fader.fadeOf(0)).toBeGreaterThan(0.99);
  });

  it('writes the fade into every material of the entry', () => {
    const e = { box: houseAt(30, 30, 3), materials: [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()] };
    const fader = new TownFader([e]);
    run(fader, cameraFor(30, 30), { x: 30, z: 30 }, 1000);
    for (const m of e.materials) expect(makeFadeable(m).uniform.value).toBeCloseTo(fader.fadeOf(0), 5);
  });

  it('null self leaves every fade at 1', () => {
    const fader = new TownFader([entry(houseAt(30, 30, 3)), entry(houseAt(30, 30, 0))]);
    run(fader, cameraFor(30, 30), null, 1000);
    expect(fader.fadeOf(0)).toBe(1);
    expect(fader.fadeOf(1)).toBe(1);
  });

  it('only the boxes in front of the self fade', () => {
    const fader = new TownFader([entry(houseAt(30, 30, 3)), entry(houseAt(30, 30, -5))]);
    run(fader, cameraFor(30, 30), { x: 30, z: 30 }, 1000);
    expect(fader.fadeOf(0)).toBeLessThan(0.27);
    expect(fader.fadeOf(1)).toBe(1);
  });
});

describe('makeFadeable', () => {
  it('patches once: same uniform, discard by a 4×4 Bayer threshold after the clipping planes', () => {
    const material = new THREE.MeshStandardMaterial();
    const a = makeFadeable(material);
    const b = makeFadeable(material);
    expect(b.uniform).toBe(a.uniform);
    expect(a.uniform.value).toBe(1);
    expect(material.transparent).toBeFalse();
    const shader = { uniforms: {} as Record<string, THREE.IUniform>, fragmentShader: THREE.ShaderLib.standard.fragmentShader, vertexShader: THREE.ShaderLib.standard.vertexShader } as THREE.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, null as unknown as THREE.WebGLRenderer);
    expect(shader.uniforms['uFade']).toBe(a.uniform);
    expect(shader.fragmentShader).toContain('bayer4');
    expect(shader.fragmentShader).toMatch(/#include <clipping_planes_fragment>\s*if \(uFade < 0\.999 && bayer4\(gl_FragCoord\.xy\) > uFade\) discard;/);
    // Shadows keep coming from the full mesh: three's own depth materials draw them.
    expect(material.customProgramCacheKey()).toContain('fade');
  });
});

describe('TownWorld fadeables', () => {
  const def = (): TownSceneDef => ({
    mapId: 'map_test',
    size: { w: 72, h: 72 },
    ground: { base: '#7a8a5a', accent: '#5a6a3a', pattern: 'grass' },
    lighting: { preset: 'day', ambient: '#ffffff', ambientIntensity: 0.5, sun: { color: '#ffffff', intensity: 1, dir: [-1, -2, -1] }, points: [], spot: null },
    fog: { color: '#a0b0c0', near: 60, far: 160 },
    // houseVariation is position-derived: two houses at (almost) the same spot share their colours (the material cache key).
    // The lamp and rock are not fadeable.
    obstacles: [
      { kind: 'house', x: 20, z: 20, w: 6, d: 5 }, { kind: 'house', x: 20, z: 20.0001, w: 6, d: 5 },
      { kind: 'tree', x: 50, z: 50 }, { kind: 'lamp', x: 10, z: 10 }, { kind: 'rock', x: 12, z: 12 },
    ],
    npcSpots: {},
    pointsOfInterest: [],
    spawn: { x: 36, z: 36 },
  });

  it('registers fadeable kinds only, each with its own materials and its world box', () => {
    const world = buildTownWorld(def());
    try {
      expect(world.fadeables.length).toBe(3);
      const [a, b, tree] = world.fadeables;
      expect(a.box.containsPoint(new THREE.Vector3(20, 1, 20))).toBeTrue();
      expect(tree.box.containsPoint(new THREE.Vector3(50, 2, 50))).toBeTrue();
      for (const m of a.materials) expect(b.materials).not.toContain(m);
      // The meshes of each house draw with that house's materials.
      const houses = world.group.children.filter(o => o.name === 'obstacle:house');
      const used = (o: THREE.Object3D) => { const s = new Set<THREE.Material>(); o.traverse(c => { if ((c as THREE.Mesh).isMesh) s.add((c as THREE.Mesh).material as THREE.Material); }); return s; };
      expect([...used(houses[0])].every(m => a.materials.includes(m))).toBeTrue();
      expect([...used(houses[1])].every(m => b.materials.includes(m))).toBeTrue();
      // No depth material override: the shadow pass still draws the full mesh.
      houses[0].traverse(c => expect((c as THREE.Mesh).customDepthMaterial).toBeUndefined());
    } finally {
      world.dispose();
    }
  });

  it('two houses of the same colour fade independently', () => {
    const world = buildTownWorld(def());
    try {
      const fader = new TownFader(world.fadeables);
      // Self screen-north of house 0.
      const box = world.fadeables[0].box;
      const centre = box.getCenter(new THREE.Vector3());
      const ground = new THREE.Vector3(TOWN_TO_CAMERA.x, 0, TOWN_TO_CAMERA.z).normalize();
      const self = centre.clone().addScaledVector(ground, -4.5);
      // House 1 (same colours) is moved off the line: only house 0 stands in the way.
      world.fadeables[1].box.translate(new THREE.Vector3(30, 0, -30));
      run(fader, cameraFor(self.x, self.z), { x: self.x, z: self.z }, 1000);
      expect(fader.fadeOf(0)).toBeLessThan(0.27);
      expect(fader.fadeOf(1)).toBe(1);
      for (const m of world.fadeables[1].materials) expect(makeFadeable(m).uniform.value).toBe(1);
      for (const m of world.fadeables[0].materials) expect(makeFadeable(m).uniform.value).toBeLessThan(0.27);
    } finally {
      world.dispose();
    }
  });
});
