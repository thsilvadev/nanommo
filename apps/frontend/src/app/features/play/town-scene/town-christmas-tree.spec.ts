import * as THREE from 'three';
import type { TownSceneDef } from '@nanommo/shared';
import { CHRISTMAS_LIGHT_STEP_MS, buildChristmasTree, christmasLight } from './town-christmas-tree';
import { NPC_VISUALS, npcDancing } from './npc-visuals';
import { TownFader } from './town-fade';
import { buildTownWorld } from './town-world';

describe('christmas tree', () => {
  const build = () => {
    const animators: Array<(now: number) => void> = [];
    const tree = buildChristmasTree(1.1, 5.2, (color, extra) => new THREE.MeshStandardMaterial({ color, ...extra }), (g) => g, animators);
    return { tree, animators };
  };

  it('stays cheap to draw and about as tall as asked', () => {
    const { tree } = build();
    let meshes = 0;
    tree.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes++; });
    expect(meshes).toBeLessThanOrEqual(18);
    const box = new THREE.Box3().setFromObject(tree);
    expect(box.max.y).toBeGreaterThan(5);
    expect(box.max.y).toBeLessThan(5.8);
    expect(box.min.y).toBeGreaterThan(-0.02);
  });

  it('light strings take turns on the shared clock', () => {
    const peak = CHRISTMAS_LIGHT_STEP_MS * 0.8;
    expect(christmasLight(0, peak)).toBeCloseTo(1, 5);
    expect(christmasLight(2, peak)).toBeLessThan(0.5);
    expect(christmasLight(1, peak + CHRISTMAS_LIGHT_STEP_MS)).toBeCloseTo(1, 5);
    const { tree, animators } = build();
    const glow = (now: number) => { animators.forEach((a) => a(now)); return tree.children.filter((c) => c.name === 'christmas-lights').map((c) => ((c as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity); };
    expect(glow(peak)).not.toEqual(glow(peak + CHRISTMAS_LIGHT_STEP_MS));
  });

  it('fades only when it hides the character, not for someone standing beside it', () => {
    const def: TownSceneDef = {
      mapId: 'map_test', size: { w: 72, h: 72 }, ground: { base: '#3f6a30', accent: '#335a28', pattern: 'grass' },
      lighting: { preset: 'night', ambient: '#9fb2d9', ambientIntensity: 0.32, sun: { color: '#dfe8ff', intensity: 0.55, dir: [-0.35, -1, -0.25] }, points: [], spot: null },
      fog: { color: '#06100c', near: 42, far: 105 },
      obstacles: [{ kind: 'christmas_tree', x: 20, z: 20, r: 1.1, height: 5.2 }], npcSpots: {}, pointsOfInterest: [], spawn: { x: 36, z: 50 },
    };
    const world = buildTownWorld(def);
    const fader = new TownFader(world.fadeables);
    const eye = (x: number, z: number) => new THREE.Vector3(x + 12, 14, z + 12);
    fader.update(eye(22.1, 18.4), { x: 22.1, z: 18.4 }, 5000);
    expect(fader.fadeOf(0)).toBe(1);
    fader.update(eye(18, 18), { x: 18, z: 18 }, 5000);
    expect(fader.fadeOf(0)).toBeLessThan(0.5);
    world.dispose();
  });

  it('Santa dances the last 7 s of every 20 s', () => {
    expect(NPC_VISUALS['santa_claus'].dances).toBeTrue();
    expect(npcDancing(12_999)).toBeFalse();
    expect(npcDancing(13_000)).toBeTrue();
    expect(npcDancing(20_000)).toBeFalse();
  });
});
