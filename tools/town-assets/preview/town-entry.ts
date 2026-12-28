// Town screenshot harness (bundled by shoot-town.mjs): the real TownRuntime, the real
// town_scenes.json and a synthetic roster (the self plus `stress` wanderers from the dev stress
// feed, town-stress.ts), on a fixed clock. `perf()` runs the real render loop on a live clock.
import { defaultAppearance, Mulberry32, mulberry32Seed, type AppearanceCatalog, type TownFaunaGait, type TownFaunaLeg, type TownRosterEntry, type TownSceneDef } from '@nanommo/shared';
import { createTownRuntime, type TownRuntime } from '../../../apps/frontend/src/app/features/play/town-scene/town-runtime';
import { townStressEntries } from '../../../apps/frontend/src/app/features/play/town-scene/town-stress';
import { TOWN_TO_CAMERA } from '../../../apps/frontend/src/app/features/play/town-scene/npc-occlusion';
import { auraMaterial } from '../../../apps/frontend/src/app/shared/character-viewer/gear-aura';
import { TownPerfMeter } from '../../../apps/frontend/src/app/features/play/town-scene/town-perf';

interface Setup { mapId: string; now: number; stress: number; cap?: number; noFauna?: boolean; essence?: boolean; clan?: boolean; souls?: boolean }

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
/** Set while `perf()` runs: the clock then advances in real time from `clock`. */
let liveSince: number | null = null;
let walkers: TownRosterEntry[] = [];
/** --no-fauna: the town without its animals (perf baseline). */
let noFauna = false;
/** --clan: the --stress crowd stands together in rows around the self, as for a group photo. */
let clan = false;
/** --souls: how many each one holds. */
let souls = 0;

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
  const level = deckOver(x, z)?.id ?? null;
  return { ...entry(SELF_ID, 'You', 'harness:self'), souls, equipment: OUTFITS[1], move: { fromX: x, fromZ: z, toX: x, toZ: z, at: clock + 3_600_000, fromLevel: level, toLevel: level } };
}

/**
 * The town's animals (cidades vivas §10) at home: every one idle, except `focus` which takes `gait`
 * (a moving gait crosses 3 m east of home, mid-leg at the shot's clock).
 */
let faunaRev = 0;
function faunaLegs(focus?: string, gait: TownFaunaGait = 'idle'): TownFaunaLeg[] {
  // A new rev every shot: the runtime keeps the newest leg per animal.
  faunaRev++;
  return (def?.fauna ?? []).map((a) => {
    const g: TownFaunaGait = a.id === focus ? gait : 'idle';
    const base = { animalId: a.id, species: a.species, rev: faunaRev, sound: null, followId: null };
    const p0 = a.perches?.[0];
    // Macaws sit on their first perch (a tree crown) or fly from it to the second; a monkey climbing is halfway up its first column.
    if (p0 && a.species === 'macaw') {
      const p1 = a.perches![1] ?? p0;
      return g === 'fly'
        ? { ...base, from: { ...p0 }, to: { ...p1 }, startAt: clock - 4000, endAt: clock + 4000, gait: g }
        : { ...base, from: { ...p0 }, to: { ...p0 }, startAt: clock - 1000, endAt: clock + 60_000, gait: g };
    }
    if (p0 && g === 'climb') {
      return { ...base, from: { x: p0.x, z: p0.z + 0.97 }, to: { x: p0.x, z: p0.z + 0.95, y: p0.y }, startAt: clock - 2000, endAt: clock + 2000, gait: g };
    }
    const moving = g !== 'idle' && g !== 'lie' && g !== 'hidden';
    const from = { x: a.home.x - (moving ? 1.5 : 0), z: a.home.z };
    const to = { x: a.home.x + (moving ? 1.5 : 0), z: a.home.z };
    return { ...base, from, to, startAt: clock - 1000, endAt: clock + 1000 + (moving ? 0 : 60_000), gait: g };
  });
}

/** The deck (Caelum's wall top) over (x, z): a self shot there stands on it. */
function deckOver(x: number, z: number) {
  return def?.decks?.find((d) => d.rects.some((r) => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d)) ?? null;
}

(window as any).setup = async (opts: Setup) => {
  clock = opts.now;
  noFauna = !!opts.noFauna;
  const [scenes, maps, npcs, catalog, items] = await Promise.all(['town_scenes.json', 'maps.json', 'npc_catalog.json', 'appearance_catalog.json', 'items.json'].map((f) => fetch(`/data/${f}`).then((r) => r.json())));
  walkers = townStressEntries(opts.stress, clock, catalog as AppearanceCatalog, items.equipment ?? []);
  // Everyone holds two souls, the self included (selfAt).
  souls = opts.souls ? 2 : 0;
  if (souls) walkers = walkers.map((w) => ({ ...w, souls }));
  // Everyone in a whole set, with an essence in every piece.
  if (opts.essence) walkers = walkers.map((w, i) => {
    const kind = i % 2 ? 'magic' : 'phys', t = 2 + (i % 2);
    const equipment = { head: `equip_head_${kind}_t${t}`, body: `equip_body_${kind}_t${t}`, cape: `equip_cape_${kind}_t${t}`, shoes: 'equip_shoes_fire_t3', mainHand: i % 2 ? 'equip_staff_t3' : 'equip_greatsword_t2' };
    return { ...w, equipment, essence: Object.fromEntries(Object.keys(equipment).map((slot, n) => [slot, [items.essences[(i + n) % items.essences.length].essence.color]])) as TownRosterEntry['essence'] };
  });
  clan = !!opts.clan;
  def = (scenes.towns as TownSceneDef[]).find((t) => t.mapId === opts.mapId) ?? null;
  if (!def) throw new Error(`No town scene for ${opts.mapId}`);
  const npcNames: Record<string, string> = {};
  for (const npc of npcs.npcs ?? []) if (npc?.id) npcNames[npc.id] = npc.name ?? npc.id;
  const npcIds: string[] = (maps.maps ?? []).find((m: { id: string }) => m.id === opts.mapId)?.npcIds ?? [];
  runtime = await createTownRuntime(document.getElementById('host')!, {
    def, now: () => (liveSince === null ? clock : clock + performance.now() - liveSince), assetBase: '/assets/character/', catalogUrl: '/data/appearance_catalog.json', npcNames, npcIds, selfId: SELF_ID,
  });
  // Frames are driven by `shoot`, never by requestAnimationFrame: shots are reproducible.
  (runtime as any).stopLoop();
  // --cap=N: the draw cap of another device tier (60 = mobile).
  if (opts.cap) (runtime as any).drawCap = opts.cap;
  return { npcIds, drawCap: (runtime as any).drawCap };
};

/**
 * Shots: default (spawn, distance 40), max (spawn, distance 70), max_n/s/e/w (distance 70, target at that
 * screen corner of the square), close (close-up level 1 at the spawn),
 * self:<x>,<z> (self standing there, distance 40, camera on it),
 * close[N]@<x>,<z> (self standing there, close-up level N on it, default 1; 0 is the closest).
 */
(window as any).shoot = async (name: string) => {
  const rt = runtime!, d = def!;
  const cam = (rt as any).cam;
  const { w, h } = d.size;
  const corners: Record<string, [number, number]> = { max_n: [0, 0], max_s: [w, h], max_e: [w, 0], max_w: [0, h] };
  let self: [number, number] = [d.spawn.x, d.spawn.z];
  const m = /^(self:|close(\d?)@)(-?[\d.]+),(-?[\d.]+)$/.exec(name);
  if (m) self = [Number(m[3]), Number(m[4])];
  // fauna:<animalId>[:<gait>] — that animal (in that gait) under a close-up camera; every other shot shows them all idle at home.
  const f = /^fauna:([\w-]+)(?::(\w+))?$/.exec(name);
  const animal = f ? d.fauna?.find((a) => a.id === f[1]) : undefined;
  if (f && !animal) throw new Error(`No animal ${f[1]} in ${d.mapId}`);
  (rt as any).setFauna(noFauna ? [] : faunaLegs(f?.[1], (f?.[2] as TownFaunaGait) ?? 'idle'));
  await (rt as any).faunaLoaded();
  if (clan) {
    const perRow = Math.ceil(Math.sqrt(walkers.length * 2)), rows = Math.ceil(walkers.length / perRow);
    walkers = walkers.map((w, i) => {
      const row = Math.floor(i / perRow), x = self[0] + ((i % perRow) - (perRow - 1) / 2) * 1.3, z = self[1] + (row - rows / 2) * 1.5 - 1;
      return { ...w, move: { fromX: x, fromZ: z, toX: x, toZ: z, at: clock + 3_600_000, fromLevel: null, toLevel: null } };
    });
  }
  const roster = [selfAt(self[0], self[1]), ...walkers];
  // Same ids every shot: entries update in place (no spawn aura after the first roster).
  rt.setCharacters(roster, SELF_ID);
  await rt.settled();
  // Clothes load after the bodies.
  await Promise.all([...(rt as any).characters.values()].map((c: any) => c.gearReady()));
  // Camera: top-down at a distance, or the close-up level 1.
  cam._level = null;
  if (animal) {
    // Up high (a crown, a column): a wider view of where it is now; on the ground, the close-up.
    const seen = (rt as any).faunaInspect(animal.id);
    const high = seen && seen.position.y > 1;
    cam.centerOn(high ? seen.position.x : animal.home.x, high ? seen.position.z : animal.home.z);
    if (high) cam.goalDistance = seen.position.y > 9 ? 24 : 20; else cam._level = 0;
  } else if (name === 'close' || m?.[1].startsWith('close')) {
    cam.centerOn(self[0], self[1]);
    cam._level = m?.[2] ? Number(m[2]) : 1;
  } else {
    cam.goalDistance = name in corners || name === 'max' ? 70 : 40;
    const [tx, tz] = corners[name] ?? self;
    // On a deck, centre the character itself, not the ground under it.
    const back = corners[name] ? 0 : (deckOver(tx, tz)?.y ?? 0) / TOWN_TO_CAMERA.y;
    cam.centerOn(tx - TOWN_TO_CAMERA.x * back, tz - TOWN_TO_CAMERA.z * back);
  }
  cam.step(Infinity);
  // A few frames: mixers settle, fades ease (dt 50 ms × 30 = 1.5 s of easing).
  for (let i = 0; i < 30; i++) (rt as any).tick(50);
  const info = (rt as any).renderer.info.render;
  const p = cam.camera.position;
  return { calls: info.calls, triangles: info.triangles, camera: [p.x, p.y, p.z].map((v: number) => +v.toFixed(1)), target: [+cam.target.x.toFixed(1), +cam.target.z.toFixed(1)], distance: +cam.viewDistance.toFixed(1) };
};

/**
 * Live measurement of the shot just set up: the clock runs in real time, the
 * runtime's own requestAnimationFrame loop draws for `warmMs` (discarded), then
 * `measureMs` is averaged (town-perf's meter). The fixed clock is restored after.
 */
/** Shows or hides every essence aura, to compare the same scene with and without them. */
(window as any).auras = (on: boolean) => { auraMaterial().visible = on; };
(window as any).perf = async (warmMs = 2000, measureMs = 5000) => {
  const rt = runtime as any;
  const meter = new TownPerfMeter();
  rt.perf = meter;
  // Split of the tick: time inside renderer.render (draw submission, shadow pass included), and the
  // shadow pass's own calls / triangles (renderer.info resets after it: its numbers are the main pass only).
  const info = rt.renderer.info.render;
  const shadowMap = rt.renderer.shadowMap;
  const render = rt.renderNow, shadowRender = shadowMap.render;
  let renderMs = 0, renders = 0, shadowCalls = 0, shadowTriangles = 0;
  rt.renderNow = () => {
    const t = performance.now();
    render.call(rt);
    renderMs += performance.now() - t;
    renders++;
  };
  shadowMap.render = (...args: unknown[]) => {
    const calls = info.calls, triangles = info.triangles;
    shadowRender.apply(shadowMap, args);
    shadowCalls = info.calls - calls;
    shadowTriangles = info.triangles - triangles;
  };
  liveSince = performance.now();
  rt.startLoop();
  await new Promise((r) => setTimeout(r, warmMs));
  meter.reset();
  renderMs = 0; renders = 0;
  await new Promise((r) => setTimeout(r, measureMs));
  const sample = meter.sample();
  rt.stopLoop();
  rt.perf = null;
  rt.renderNow = render;
  shadowMap.render = shadowRender;
  liveSince = null;
  return {
    fps: +sample.fps.toFixed(1), cpuMs: +sample.cpuMs.toFixed(2), renderMs: +(renderMs / Math.max(1, renders)).toFixed(2),
    calls: sample.calls, triangles: sample.triangles, shadowCalls, shadowTriangles,
    drawn: sample.drawn, total: sample.total, frames: sample.frames,
  };
};
