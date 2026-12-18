// Fauna stage page (bundled by stage.mjs): the real TownRuntime of one town, its animal replaying a
// looping reel of legs decided by the real server brain, the camera following it. `seek(t)` (stills).
import { defaultAppearance, mulberry32Seed, type TownFaunaLeg, type TownRosterEntry, type TownSceneDef } from '@nanommo/shared';
import { createTownRuntime } from '../../apps/frontend/src/app/features/play/town-scene/town-runtime';
import { TOWN_TO_CAMERA } from '../../apps/frontend/src/app/features/play/town-scene/npc-occlusion';

interface Part { name: string; start: number; end: number; legs: TownFaunaLeg[] }
const STAGE = (window as any).STAGE as { mapId: string; animalId: string; self: { x: number; z: number }; reel: Part[]; total: number };

/** Reel time (ms) = performance time + offset, looping. */
let offset = 0;
const reelNow = () => (((performance.now() + offset) % STAGE.total) + STAGE.total) % STAGE.total;
(window as any).seek = (t: number) => { offset = t - performance.now(); };

(async () => {
  const [scenes, maps, npcs] = await Promise.all(['town_scenes.json', 'maps.json', 'npc_catalog.json'].map((f) => fetch(`/data/${f}`).then((r) => r.json())));
  const def = (scenes.towns as TownSceneDef[]).find((t) => t.mapId === STAGE.mapId)!;
  const npcNames: Record<string, string> = {};
  for (const npc of npcs.npcs ?? []) if (npc?.id) npcNames[npc.id] = npc.name ?? npc.id;
  const npcIds: string[] = (maps.maps ?? []).find((m: { id: string }) => m.id === STAGE.mapId)?.npcIds ?? [];
  const rt = await createTownRuntime(document.getElementById('host')!, {
    def, now: reelNow, assetBase: '/assets/character/', catalogUrl: '/data/appearance_catalog.json', npcNames, npcIds, selfId: 'self',
  }) as any;
  const { x, z } = STAGE.self;
  const self: TownRosterEntry = {
    characterId: 'self', name: 'You', level: 30, appearance: defaultAppearance(), sex: 'male', heightCm: 178,
    seed: mulberry32Seed('stage:self'), online: true, sleeping: null, wakeFrom: null, emote: null, lastSeenAt: new Date().toISOString(),
    equipment: { body: 'equip_body_phys_t3', mainHand: 'equip_sword_t3', offHand: 'equip_shield_t2' },
    // Standing still (a move that starts in a year).
    move: { fromX: x, fromZ: z, toX: x, toZ: z, at: Date.now() + 3e10, fromLevel: null, toLevel: null },
  } as TownRosterEntry;
  rt.setCharacters([self], 'self');

  const hud = document.getElementById('hud')!;
  const cam = rt.cam;
  // The game's closest close-up (the mouse wheel still zooms out).
  cam._level = 0;
  let rev = 0;
  let current: TownFaunaLeg | null = null;
  let loop = -1;
  let wasHigh = false;
  const frame = () => {
    const t = reelNow();
    const lap = Math.floor((performance.now() + offset) / STAGE.total);
    const part = STAGE.reel.find((p) => t >= p.start && t < p.end + 1500) ?? STAGE.reel[0];
    let leg = part.legs[0];
    for (const l of part.legs) if (l.startAt <= t) leg = l;
    if (leg !== current || lap !== loop) {
      current = leg;
      loop = lap;
      rt.setFauna([{ ...leg, rev: ++rev }]);
    }
    const seen = rt.faunaInspect(STAGE.animalId);
    if (seen) {
      // On the ground: the game's closest close-up; up a column (or climbing): the regular camera 18 m off,
      // aimed at the animal itself, not at the floor under it. Switched only when that changes (the wheel still zooms).
      const high = seen.position.y > 0.6;
      if (high !== wasHigh) { wasHigh = high; if (high) { cam._level = null; cam.goalDistance = 18; } else cam._level = 0; }
      const back = high ? seen.position.y / TOWN_TO_CAMERA.y : 0;
      cam.centerOn(seen.position.x - TOWN_TO_CAMERA.x * back, seen.position.z - TOWN_TO_CAMERA.z * back);
    }
    hud.textContent = `${part.name} · ${leg.gait}${leg.to.y ? ` (y ${leg.to.y.toFixed(1)})` : ''} · ${(t / 1000).toFixed(1)} / ${(STAGE.total / 1000).toFixed(0)} s`;
    requestAnimationFrame(frame);
  };
  frame();
  await rt.faunaLoaded();
  await rt.settled?.();
  (window as any).rt = rt;
  (window as any).stageReady = true;
})().catch((e) => { document.getElementById('hud')!.textContent = String(e); console.error(e); });
