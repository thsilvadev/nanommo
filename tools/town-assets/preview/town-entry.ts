// Town screenshot harness (bundled by shoot-town.mjs): the real TownRuntime, the real
// town_scenes.json and a synthetic roster (the self plus `stress` wanderers), on a fixed clock.
import { defaultAppearance, Mulberry32, mulberry32Seed, type TownRosterEntry, type TownSceneDef } from '@nanommo/shared';
import { createTownRuntime, type TownRuntime } from '../../../apps/frontend/src/app/features/play/town-scene/town-runtime';

interface Setup { mapId: string; now: number; stress: number }

const SELF_ID = 'self';
/** Gear the synthetic characters wear (a few looks, so a crowd isn't one uniform). */
const OUTFITS: Array<TownRosterEntry['equipment']> = [
  {},
  { head: 'equip_head_phys_t2', body: 'equip_body_phys_t3', cape: 'equip_cape_phys_t3', shoes: 'equip_shoes_holy_t4', mainHand: 'equip_bow_t1' },
  { body: 'equip_body_phys_t3', mainHand: 'equip_sword_t3', offHand: 'equip_shield_t2' },
  { head: 'equip_head_magic_t2', body: 'equip_body_magic_t2', mainHand: 'equip_staff_t2' },
];

let runtime: TownRuntime | null = null;
let def: TownSceneDef | null = null;
let clock = 0;
let stress = 0;

function entry(id: string, name: string, seedKey: string): TownRosterEntry {
  const prng = new Mulberry32(mulberry32Seed(seedKey));
  const rand = () => prng.next();
  const female = rand() < 0.5;
  return {
    characterId: id, name, level: 1 + Math.floor(rand() * 60),
    appearance: { ...defaultAppearance(), hair: Math.floor(rand() * 4), hairColor: Math.floor(rand() * 6) },
    sex: female ? 'female' : 'male', heightCm: female ? 160 + Math.floor(rand() * 15) : 170 + Math.floor(rand() * 18),
    seed: mulberry32Seed(seedKey), online: true, sleeping: null, wakeFrom: null, move: null, emote: null,
    lastSeenAt: new Date(clock).toISOString(), equipment: OUTFITS[Math.floor(rand() * OUTFITS.length)],
  };
}

/** The self standing still at (x, z) (a click-to-move that only starts in an hour). */
function selfAt(x: number, z: number): TownRosterEntry {
  return { ...entry(SELF_ID, 'You', 'harness:self'), equipment: OUTFITS[1], move: { fromX: x, fromZ: z, toX: x, toZ: z, at: clock + 3_600_000 } };
}

(window as any).setup = async (opts: Setup) => {
  clock = opts.now;
  stress = opts.stress;
  const [scenes, maps, npcs] = await Promise.all(['town_scenes.json', 'maps.json', 'npc_catalog.json'].map((f) => fetch(`/data/${f}`).then((r) => r.json())));
  def = (scenes.towns as TownSceneDef[]).find((t) => t.mapId === opts.mapId) ?? null;
  if (!def) throw new Error(`No town scene for ${opts.mapId}`);
  const npcNames: Record<string, string> = {};
  for (const npc of npcs.npcs ?? []) if (npc?.id) npcNames[npc.id] = npc.name ?? npc.id;
  const npcIds: string[] = (maps.maps ?? []).find((m: { id: string }) => m.id === opts.mapId)?.npcIds ?? [];
  runtime = await createTownRuntime(document.getElementById('host')!, {
    def, now: () => clock, assetBase: '/assets/character/', catalogUrl: '/data/appearance_catalog.json', npcNames, selfId: SELF_ID,
    // Later runtimes read the town's NPC ids (wanderers); older ones ignore the extra field.
    ...({ npcIds } as object),
  });
  // Frames are driven by `shoot`, never by requestAnimationFrame: shots are reproducible.
  (runtime as any).stopLoop();
  return { npcIds };
};

/**
 * Shots: default (spawn, distance 40), max_n/s/e/w (distance 70, target at that
 * screen corner of the square), close (close-up level 1 at the spawn),
 * self:<x>,<z> (self standing there, distance 40, camera on it).
 */
(window as any).shoot = async (name: string) => {
  const rt = runtime!, d = def!;
  const cam = (rt as any).cam;
  const { w, h } = d.size;
  const corners: Record<string, [number, number]> = { max_n: [0, 0], max_s: [w, h], max_e: [w, 0], max_w: [0, h] };
  let self: [number, number] = [d.spawn.x, d.spawn.z];
  const m = /^self:(-?[\d.]+),(-?[\d.]+)$/.exec(name);
  if (m) self = [Number(m[1]), Number(m[2])];
  const roster = [selfAt(self[0], self[1]), ...Array.from({ length: stress }, (_, i) => entry(`stress-${i}`, `Walker ${i + 1}`, `harness:${i}`))];
  // Same ids every shot: entries update in place (no spawn aura after the first roster).
  rt.setCharacters(roster, SELF_ID);
  await rt.settled();
  // Camera: top-down at a distance, or the close-up level 1.
  cam._level = null;
  if (name === 'close') {
    cam.centerOn(d.spawn.x, d.spawn.z);
    cam._level = 1;
  } else {
    cam.goalDistance = name in corners ? 70 : 40;
    const [tx, tz] = corners[name] ?? self;
    cam.centerOn(tx, tz);
  }
  cam.step(Infinity);
  // A few frames: mixers settle, fades ease (dt 50 ms × 30 = 1.5 s of easing).
  for (let i = 0; i < 30; i++) (rt as any).tick(50);
  const info = (rt as any).renderer.info.render;
  const p = cam.camera.position;
  return { calls: info.calls, triangles: info.triangles, camera: [p.x, p.y, p.z].map((v: number) => +v.toFixed(1)), target: [+cam.target.x.toFixed(1), +cam.target.z.toFixed(1)], distance: +cam.viewDistance.toFixed(1) };
};
