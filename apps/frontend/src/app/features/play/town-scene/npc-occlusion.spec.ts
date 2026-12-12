import { TOWN_WANDERER_NPC_IDS, type TownSceneDef } from '@nanommo/shared';
import { buildTownWorld } from './town-world';
import { hiddenFraction, occluders } from './npc-occlusion';

describe('No NPC is hidden by the town', () => {
  it('every NPC is fully visible from the town camera (centred on it or panned up to 4 u, default and closest zoom)', async () => {
    const towns: TownSceneDef[] = (await fetch('/data/town_scenes.json').then(r => r.json())).towns;
    for (const def of towns) {
      const world = buildTownWorld(def);
      const meshes = occluders(world.group);
      for (const [npcId, spot] of Object.entries(def.npcSpots)) {
        if ((TOWN_WANDERER_NPC_IDS as readonly string[]).includes(npcId)) continue; // William walks: no fixed place to check
        // An NPC standing inside a building is only on show with that building open: its own shell does not count.
        const own = spot.interior ? meshes.filter((m) => m.userData['buildingId'] !== spot.interior) : meshes;
        expect(hiddenFraction(own, spot.x, spot.z, spot.y ?? 0)).withContext(`${def.mapId} ${npcId}`).toBe(0);
      }
      world.dispose();
    }
  }, 120_000);

  it('the check sees a pillar standing between an NPC and the camera', async () => {
    const towns: TownSceneDef[] = (await fetch('/data/town_scenes.json').then(r => r.json())).towns;
    const aramaia = towns.find(t => t.mapId === 'map_aramaia_city')!;
    const world = buildTownWorld(aramaia);
    // Right behind the pillar at (30, 30), on the side away from the camera.
    expect(hiddenFraction(occluders(world.group), 28.5, 28.5)).toBeGreaterThan(0.5);
    world.dispose();
  });

  it('a banner pole between the camera and an NPC does not count as hiding', () => {
    const def: TownSceneDef = {
      mapId: 'map_test', size: { w: 72, h: 72 },
      ground: { base: '#9aa0ab', accent: '#7c838f', pattern: 'cobblestone' },
      lighting: { preset: 'day', ambient: '#ffffff', ambientIntensity: 0.5, sun: null, points: [], spot: null },
      fog: { color: '#dfe6f0', near: 55, far: 110 },
      // Right on the camera side of an NPC standing at (30, 30).
      obstacles: [{ kind: 'banner', x: 31, z: 31, height: 6, variant: '#2a4a8a' }],
      npcSpots: {}, pointsOfInterest: [], spawn: { x: 36, z: 36 },
    };
    const world = buildTownWorld(def);
    expect(occluders(world.group).length).toBe(0);
    expect(hiddenFraction(occluders(world.group), 30, 30)).toBe(0);
    world.dispose();
  });
});
