import type { TownRosterEntry, TownSceneDef } from '@nanommo/shared';
import { TOWN_LEG_MS, TownNav, mulberry32Seed, positionAt } from '@nanommo/shared';
import { isWebglAvailable } from '../../../shared/character-viewer/character-viewer.component';
import * as THREE from 'three';
import { createTownRuntime, type TownRuntime } from './town-runtime';
import type { TownCharacter } from './town-character';
import { WELL_PINWHEEL_HEIGHT_M, buildTownWorld } from './town-world';
import { CHURCH_BELL_PIVOT } from './town-buildings';
import type { TownSceneRuntimeInit } from './town-scene.types';

const appearance = { v: 1, hair: 1, hairColor: 2, skin: 3, face: 0, nose: 0, mouth: 0, mouthDetails: 0, chest: 0, facialHair: 0, piercing: 0, tattoo: 0 } as const;
const entry = (characterId: string, extra: Partial<TownRosterEntry> = {}): TownRosterEntry => ({
  characterId, name: characterId, level: 7, appearance: { ...appearance }, sex: 'female', heightCm: 170, seed: 99, online: true,
  sleeping: null, wakeFrom: null, lastSeenAt: '2026-11-18T00:00:00.000Z', ...extra,
});

describe('TownRuntime (real WebGL)', () => {
  let def: TownSceneDef;
  let host: HTMLElement;
  let runtime: TownRuntime | null = null;
  const NOW = Date.UTC(2026, 10, 18, 12);

  beforeEach(async () => {
    const all = await fetch('/data/town_scenes.json').then(r => r.json());
    def = all.towns.find((t: TownSceneDef) => t.mapId === 'map_town');
  });

  beforeEach(() => {
    host = document.createElement('div');
    host.style.cssText = 'width:640px;height:480px;position:fixed;left:0;top:0';
    document.body.appendChild(host);
  });

  afterEach(() => {
    runtime?.dispose();
    runtime = null;
    host.remove();
  });

  async function start(entries: TownRosterEntry[], selfId: string | null, extra: Partial<TownSceneRuntimeInit> = {}) {
    if (!isWebglAvailable()) pending('WebGL is not available in this browser');
    runtime = await createTownRuntime(host, {
      def, now: () => NOW, assetBase: '/assets/character/', catalogUrl: '/data/appearance_catalog.json',
      npcNames: { blacksmith_loren: 'Loren' }, selfId, ...extra,
    });
    runtime.setCharacters(entries, selfId);
    await runtime.settled();
    runtime.renderNow();
    return runtime;
  }

  it('builds the town with one renderer, every NPC and every character', async () => {
    const rt = await start([entry('hero'), entry('ana', { sex: 'male' }), entry('zzz', { online: false, sleeping: { at: NOW - 1000 } })], 'hero');
    expect(host.querySelectorAll('canvas').length).toBe(1);
    expect(rt.npcCount()).toBe(Object.keys(def.npcSpots).length);
    expect(rt.activeCount()).toBe(3);
    expect(rt.animationOf('zzz')).toBe('Dead');
  });

  it('a chat line shows a speech bubble over the speaker only', async () => {
    const rt = await start([entry('hero'), entry('ana')], 'hero');
    rt.say('ana', 'Olá, Sierra!');
    rt.say('nobody', 'lost');
    await new Promise((r) => setTimeout(r, 0));
    await (await import('./town-speech-bubble')).loadBubbleFont();
    expect(rt.speechOf('ana')).toBe('Olá, Sierra!');
    expect(rt.speechOf('hero')).toBeNull();
    rt.say('ana', 'de novo');
    await (await import('./town-speech-bubble')).loadBubbleFont();
    expect(rt.speechOf('ana')).toBe('de novo');
  });

  it('runtime pick returns the shop before the character under it', async () => {
    const rt = await start([entry('hero'), entry('ana', { shop: { title: 'Poções da Ana', until: NOW + 3_600_000 } })], 'hero');
    (rt as any).tick(0);
    rt.renderNow();
    expect(rt.shopShownOf('ana')).toBeTrue();
    const at = rt.shopScreenPositionOf('ana')!;
    expect(at).not.toBeNull();
    expect(rt.pick(at[0], at[1])).toEqual({ kind: 'shop', id: 'ana' });
    // Both share a seed (same spot): the body under the sign still picks a character.
    const anaAt = rt.screenPositionOf('character', 'ana')!;
    expect(rt.pick(anaAt[0], anaAt[1])?.kind).toBe('character');
  });

  it('the shop bubble hides at until without a roster push, and an entry without shop has none', async () => {
    const rt = await start([entry('hero'), entry('ana', { shop: { title: 'Velha', until: NOW } }), entry('old')], 'hero');
    (rt as any).tick(0);
    expect(rt.shopShownOf('ana')).toBeFalse();
    expect(rt.shopShownOf('old')).toBeFalse();
    expect(rt.shopScreenPositionOf('old')).toBeNull();
  });

  it('the shop bubble hides while a chat bubble is up', async () => {
    const rt = await start([entry('hero'), entry('ana', { shop: { title: 'Poções', until: NOW + 60_000 } })], 'hero');
    (rt as any).tick(0);
    expect(rt.shopShownOf('ana')).toBeTrue();
    rt.say('ana', 'oi');
    await (await import('./town-speech-bubble')).loadBubbleFont();
    (rt as any).tick(0);
    expect(rt.shopShownOf('ana')).toBeFalse();
  });

  it('a speech bubble keeps its size on screen when the camera zooms out', async () => {
    const rt = await start([entry('hero'), entry('ana')], 'hero');
    rt.say('ana', 'Olá, Sierra!');
    await (await import('./town-speech-bubble')).loadBubbleFont();
    await new Promise((r) => setTimeout(r, 250)); // past the pop-in
    const settleFrames = () => { (rt as any).tick(Infinity); (rt as any).tick(0); };
    settleFrames();
    const near = rt.speechScreenHeightOf('ana')!;
    rt.zoom(100); // as far out as the camera goes
    settleFrames();
    const far = rt.speechScreenHeightOf('ana')!;
    expect(near).toBeGreaterThan(5);
    expect(far / near).withContext(`near ${near.toFixed(1)} px, far ${far.toFixed(1)} px`).toBeGreaterThan(0.85);
  });

  it('places characters where positionAt says', async () => {
    const hero = entry('hero');
    const rt = await start([hero], 'hero');
    const pose = positionAt(def, new TownNav(def), hero, NOW);
    const [x, z] = rt.worldPositionOf('character', 'hero')!;
    expect(Math.hypot(x - pose.x, z - pose.z)).toBeLessThan(1e-6);
  });

  it('picks an NPC and a character by their screen position, and nothing on empty ground', async () => {
    const rt = await start([entry('ana')], null);
    const npcAt = rt.screenPositionOf('npc', 'blacksmith_loren')!;
    expect(rt.pick(npcAt[0], npcAt[1])).toEqual({ kind: 'npc', id: 'blacksmith_loren' });
    const anaAt = rt.screenPositionOf('character', 'ana')!;
    expect(rt.pick(anaAt[0], anaAt[1])?.id).toBe('ana');
    expect(rt.pick(2, 2)).toBeNull();
  });

  it('draws the town animals from their legs, with the real models; the chicken is not clickable', async () => {
    const rt = await start([], null);
    const at = { x: def.spawn.x + 2, z: def.spawn.z };
    rt.setFauna([{ animalId: 'hen', species: 'chicken', rev: 1, from: at, to: at, startAt: NOW - 1000, endAt: NOW + 5000, gait: 'idle', sound: null }]);
    await rt.faunaLoaded();
    rt.renderNow();
    const seen = rt.faunaInspect('hen')!;
    expect(seen.visible).toBeTrue();
    expect(seen.position.x).toBeCloseTo(at.x, 5);
    expect(seen.clip).toBeTruthy();
    const [sx, sy] = rt.faunaScreenPosition('hen')!;
    expect(rt.pick(sx, sy)).toBeNull();
    rt.setFauna([]);
    expect(rt.faunaInspect('hen')).toBeNull();
  });

  it('the monkey is clickable (kind fauna); the cat is not', async () => {
    const rt = await start([], null);
    const monkeyAt = { x: def.spawn.x + 2, z: def.spawn.z };
    const catAt = { x: def.spawn.x - 2, z: def.spawn.z };
    rt.setFauna([
      { animalId: 'mico', species: 'monkey', rev: 1, from: monkeyAt, to: monkeyAt, startAt: NOW - 1000, endAt: NOW + 5000, gait: 'idle', sound: null },
      { animalId: 'tom', species: 'cat', rev: 1, from: catAt, to: catAt, startAt: NOW - 1000, endAt: NOW + 5000, gait: 'idle', sound: null },
    ]);
    await rt.faunaLoaded();
    rt.renderNow();
    const [mx, my] = rt.faunaScreenPosition('mico')!;
    expect(rt.pick(mx, my)).toEqual({ kind: 'fauna', id: 'mico' });
    const [cx, cy] = rt.faunaScreenPosition('tom')!;
    expect(rt.pick(cx, cy)).toBeNull();
  });

  it('an NPC inside a closed building is not pickable until the building opens; others are unaffected', async () => {
    const spot = def.npcSpots['blacksmith_loren'];
    // Another NPC standing outside (Sierra's Cecília is inside the closed bar, never pickable here).
    const other = Object.keys(def.npcSpots).find((id) => id !== 'blacksmith_loren' && id !== 'william' && !def.npcSpots[id].interior && Math.hypot(def.npcSpots[id].x - spot.x, def.npcSpots[id].z - spot.z) > 12)!;
    def = {
      ...def,
      obstacles: [...def.obstacles, { kind: 'building', id: 'smithy', shape: 'round', style: 'tower', x: spot.x, z: spot.z, r: 3, wallHeight: 6, door: { angleDeg: 45, width: 2 } }],
      npcSpots: { ...def.npcSpots, blacksmith_loren: { ...spot, interior: 'smithy' } },
    };
    const rt = await start([], null);
    const lorenAt = rt.screenPositionOf('npc', 'blacksmith_loren')!;
    const otherAt = rt.screenPositionOf('npc', other)!;
    expect(rt.pick(lorenAt[0], lorenAt[1])).withContext('closed').toBeNull();
    expect(rt.pick(otherAt[0], otherAt[1])).toEqual({ kind: 'npc', id: other });
    rt.forceOpenBuilding('smithy');
    expect(rt.pick(lorenAt[0], lorenAt[1])).withContext('open').toEqual({ kind: 'npc', id: 'blacksmith_loren' });
    rt.forceOpenBuilding(null);
    expect(rt.pick(lorenAt[0], lorenAt[1])).withContext('closed again').toBeNull();
  });

  it('a hidden or see-through closed building does not stop clicks on what is behind it', async () => {
    const other = Object.keys(def.npcSpots).find((id) => id !== 'william' && id !== 'blacksmith_loren')!;
    const o = def.npcSpots[other];
    // A closed building standing right on a non-interior NPC: its shell is in the ray, in front of the NPC.
    def = { ...def, obstacles: [...def.obstacles, { kind: 'building', id: 'wall', shape: 'round', style: 'tower', x: o.x, z: o.z, r: 3, wallHeight: 6, door: { angleDeg: 45, width: 2 } }] };
    const rt = await start([], null);
    const at = rt.screenPositionOf('npc', other)!;
    expect(rt.pick(at[0], at[1])).withContext('shell closed').toBeNull();
    const building = (rt as any).world.group.children.find((c: THREE.Object3D) => c.userData['buildingId'] === 'wall') as THREE.Object3D;
    building.visible = false;
    expect(rt.pick(at[0], at[1])).withContext('shell hidden').toEqual({ kind: 'npc', id: other });
    building.visible = true;
    expect(rt.pick(at[0], at[1])).withContext('shell shown again').toBeNull();
    // Faded by the occlusion fader (it hides your character): drawn see-through, so clicks pass.
    spyOn((rt as any).fader, 'fadeOf').and.returnValue(0.25);
    expect(rt.pick(at[0], at[1])).withContext('shell see-through').toEqual({ kind: 'npc', id: other });
  });

  describe('the Outpost tower', () => {
    beforeEach(async () => {
      const all = await fetch('/data/town_scenes.json').then(r => r.json());
      def = all.towns.find((t: TownSceneDef) => t.mapId === 'map_outpost');
    });
    /** The self standing still at (x, z): a click-to-move that only starts in an hour. */
    const standing = (x: number, z: number) => entry('hero', { move: { fromX: x, fromZ: z, toX: x, toZ: z, at: NOW + 3_600_000 } } as Partial<TownRosterEntry>);
    const backUniforms = (rt: TownRuntime) => {
      const mats = new Set<THREE.Material>();
      (rt as any).world.group.traverse((c: THREE.Object3D) => {
        if ((c as THREE.Mesh).isMesh && c.userData['buildingId'] === 'outpost_tower' && c.userData['part'] === 'wall-back') mats.add((c as THREE.Mesh).material as THREE.Material);
      });
      return [...mats].map((m) => (m.userData['townFade'] as { uniform: { value: number } }).uniform.value);
    };

    it('you behind the tower: its back wall dissolves and a click on you passes through it', async () => {
      const rt = await start([standing(28.4, 36)], 'hero');
      rt.centerOn(28.4, 36);
      for (let i = 0; i < 30; i++) (rt as any).tick(50);
      const [sx, sz] = rt.selfPosition()!;
      expect(sx).toBeCloseTo(28.4, 1);
      expect(sz).toBeCloseTo(36, 1);
      for (const v of backUniforms(rt)) expect(v).toBeLessThan(1);
      const at = rt.screenPositionOf('character', 'hero')!;
      expect(rt.pick(at[0], at[1])?.id).toBe('hero');
    });

    it('close-up from inside: the tower, its floor and its furniture stay drawn, the back wall opaque', async () => {
      const rt = await start([standing(36, 36)], 'hero');
      const cam = (rt as any).cam;
      const tower = (rt as any).world.group.children.find((c: THREE.Object3D) => c.userData['buildingId'] === 'outpost_tower') as THREE.Object3D;
      const box = new THREE.Box3().setFromObject(tower);
      const shown = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };
      let inside = 0;
      for (const level of [0, 1, 2]) {
        rt.centerOn(36, 36);
        cam._level = level;
        cam.step(Infinity);
        for (let i = 0; i < 30; i++) (rt as any).tick(50);
        // At the closest levels the camera stands inside the tower's 13 × 90 × 13 box: the case that used to hide all of it.
        if (box.containsPoint(cam.camera.position)) inside++;
        expect(tower.visible).withContext(`level ${level}`).toBeTrue();
        for (const name of ['stair-step', 'brazier-coals']) expect(shown(tower.getObjectByName(name)!)).withContext(`level ${level} ${name}`).toBeTrue();
        tower.traverse((c) => { if (c.userData['part'] === 'floor') expect(shown(c)).withContext(`level ${level} floor`).toBeTrue(); });
        for (const v of backUniforms(rt)) expect(v).withContext(`level ${level} back wall`).toBe(1);
      }
      expect(inside).withContext('levels with the camera inside the tower box').toBeGreaterThan(0);
    });
  });

  it('close-up on Sierra: the well and the low props between the camera and you stay drawn, tall ones still clear the view', async () => {
    const rt = await start([entry('hero', { move: { fromX: 33.6, fromZ: 33.6, toX: 33.6, toZ: 33.6, at: NOW + 3_600_000 } } as Partial<TownRosterEntry>)], 'hero');
    const cam = (rt as any).cam;
    rt.centerOn(33.6, 33.6);
    cam._level = 1;
    cam.step(Infinity);
    for (let i = 0; i < 30; i++) (rt as any).tick(50);
    const children = (rt as any).world.group.children as THREE.Object3D[];
    for (const kind of ['well', 'garden_bed', 'bench', 'table_set', 'lamp']) {
      for (const o of children.filter(c => c.name === `obstacle:${kind}`)) expect(o.visible).withContext(kind).toBeTrue();
    }
    // The low-prop rule must not keep the houses: zoomed in on a back-row house from behind another, the near one still hides.
    const hidden = children.filter(c => !c.visible && c.name.startsWith('obstacle:'));
    for (const o of hidden) expect(['obstacle:house', 'obstacle:tree', 'obstacle:building', 'obstacle:shed', 'obstacle:hut', 'obstacle:christmas_tree']).toContain(o.name);
  });

  it('sleeper of 60 s is lying on the first frame', async () => {
    const rt = await start([entry('zzz', { online: false, sleeping: { at: NOW - 60_000 } })], null);
    expect(rt.animationOf('zzz')).toBe('Dead');
    expect(rt.deadProgressOf('zzz')).toBe(1);
  });

  it('fresh sleeper is still falling', async () => {
    const rt = await start([entry('nap', { sleeping: { at: NOW - 200 } })], null);
    const progress = rt.deadProgressOf('nap')!;
    expect(progress).toBeGreaterThan(0);
    expect(progress).toBeLessThan(1);
  });

  it('/dance dances and an old /sit is already seated on a stool', async () => {
    const rt = await start([
      entry('dancer', { emote: { kind: 'dance', at: NOW - 5000 } }),
      entry('sitter', { emote: { kind: 'sit', at: NOW - 60_000 } }),
      entry('fresh', { emote: { kind: 'sit', at: NOW - 100 } }),
    ], null);
    rt.renderNow();
    expect(rt.animationOf('dancer')).toBe('Dance');
    expect(rt.animationOf('sitter')).toBe('Sit');
    expect(rt.stoolShownFor('sitter')).toBeTrue();
    expect(rt.stoolShownFor('dancer')).toBeFalse();
  });

  it('the shop bubble hides while its owner walks by click, and comes back once they wander again', async () => {
    const shop = { title: 'Poções da Ana', until: NOW + 3_600_000 };
    const walking = { fromX: 40, fromZ: 46, toX: 46, toZ: 46, at: NOW - 1_000 };
    const resumed = { ...walking, at: NOW - 10 * 60_000 };
    const rt = await start([entry('hero'), entry('ana', { shop, move: walking }), entry('bia', { shop, move: resumed })], 'hero');
    rt.renderNow();
    expect(rt.shopShownOf('ana')).withContext('walking by click').toBeFalse();
    expect(rt.shopShownOf('bia')).withContext('wandering again').toBeTrue();
  });

  /** Yellow-ish pixels the move marker adds around screen point (sx, sy), with the camera on (cx, cz). */
  async function markerPixels(cx: number, cz: number, sx: number, sy: number): Promise<{ marked: number; onSquare: boolean }> {
    const rt = await start([], null);
    rt.centerOn(cx, cz);
    const canvas = host.querySelector('canvas')!;
    const grab = () => {
      rt.renderNow();
      const copy = document.createElement('canvas');
      copy.width = canvas.width; copy.height = canvas.height;
      const ctx = copy.getContext('2d')!;
      ctx.drawImage(canvas, 0, 0);
      const k = canvas.width / 640;
      return ctx.getImageData((sx - 40) * k, (sy - 40) * k, 80 * k, 80 * k).data;
    };
    const before = grab();
    const { x, z } = rt.walkPoint(sx, sy)!;
    rt.markDestination(x, z);
    const after = grab();
    let marked = 0;
    for (let i = 0; i < after.length; i += 4) {
      const brighter = after[i] - before[i] + after[i + 1] - before[i + 1];
      if (brighter > 80 && after[i] > 190 && after[i + 1] > 170) marked++;
    }
    const sq = def.ground.square!;
    const half = sq.side / 2, a = (-sq.rot * Math.PI) / 180;
    const lx = (x - sq.cx) * Math.cos(a) - (z - sq.cz) * Math.sin(a), lz = (x - sq.cx) * Math.sin(a) + (z - sq.cz) * Math.cos(a);
    return { marked, onSquare: Math.abs(lx) < half && Math.abs(lz) < half };
  }

  it("the move marker shows on Sierra's paved square, not hidden under the paving", async () => {
    // Between the café tables, clear of the well in the middle of the square.
    const { marked, onSquare } = await markerPixels(def.ground.square!.cx, def.ground.square!.cz, 300, 345);
    expect(onSquare).withContext('the click lands on the square').toBeTrue();
    expect(marked).toBeGreaterThan(40);
  });

  it('the move marker shows on the grass (control)', async () => {
    const { marked, onSquare } = await markerPixels(10, 60, 320, 240);
    expect(onSquare).toBeFalse();
    expect(marked).toBeGreaterThan(40);
  });

  it('the ground point under the screen centre is the camera target', async () => {
    const rt = await start([], null);
    rt.centerOn(30, 25);
    const { x, z, level } = rt.walkPoint(320, 240)!;
    expect(level).toBeNull();
    expect(Math.hypot(x - 30, z - 25)).toBeLessThan(0.5);
    rt.markDestination(x, z);
    expect(rt.effectCount()).toBe(1);
  });

  it('no aura for who is already there; an aura for who arrives and who leaves', async () => {
    const rt = await start([entry('hero'), entry('ana')], 'hero');
    expect(rt.effectCount()).toBe(0);
    rt.setCharacters([entry('hero'), entry('ana'), entry('bob')], 'hero');
    expect(rt.effectCount()).toBe(1);
    rt.setCharacters([entry('hero'), entry('bob')], 'hero');
    expect(rt.effectCount()).toBe(3); // bob's aura still playing, ana's aura and her delayed removal
    expect(rt.activeCount()).toBe(2);
  });

  it('someone who just joined gets the aura even on the first roster', async () => {
    // Checked right when the roster arrives: model loads (and shader warm-up) can outlast the 0.5 s aura.
    const rt = await start([], 'hero');
    rt.setCharacters([entry('hero', { joinedAt: NOW - 200 }), entry('ana', { joinedAt: NOW - 60_000 })], 'hero');
    expect(rt.effectCount()).toBe(1);
  });

  it('over the draw cap, no aura for who joins or leaves while hidden (the self is always drawn)', async () => {
    const rt = await start([entry('hero'), entry('a'), entry('b')], 'hero');
    (rt as any).drawCap = 1;
    rt.setCharacters([entry('hero'), entry('a'), entry('b'), entry('c', { joinedAt: NOW - 100 })], 'hero');
    expect(rt.effectCount()).toBe(0); // c is beyond the cap: hidden, so no aura
    await rt.settled(); // a frame hides c
    const before = rt.effectCount();
    rt.setCharacters([entry('hero'), entry('a'), entry('b')], 'hero');
    expect(rt.effectCount()).toBe(before + 1); // only the delayed removal, no aura (with it: +2)
  });

  it('draws the outline and sparks of everyone on screen, however many they are', async () => {
    const gear = { equipment: { body: 'equip_body_phys_t3' }, refinement: { body: 12 } };
    const rt = await start([entry('hero', gear), ...Array.from({ length: 59 }, (_, i) => entry(`p${i}`, gear)), entry('plain')], 'hero');
    const all = [...(rt as any).characters.values()] as TownCharacter[];
    await Promise.all(all.map((c) => c.gearReady()));
    const lit = () => all.filter((c) => (c as any).glow.aura?.visible && (c as any).glow.sparks?.visible).length;
    const lod = spyOn<any>((rt as any).frustum, 'intersectsSphere').and.returnValue(true);
    (rt as any).tick(16);
    expect(all.filter((c) => c.hasGearGlow()).length).toBe(60);
    expect(lit()).toBe(60);
    lod.and.returnValue(false);
    (rt as any).tick(16);
    expect(lit()).toBe(0); // out of view
  });

  it('one skull per soul circles its owner, and nothing at all is there without any', async () => {
    const rt = await start([entry('hero'), entry('ana', { souls: 2 } as any), entry('bia', { souls: 1 } as any)], 'hero');
    const of = (id: string) => ((rt as any).characters.get(id) as TownCharacter).object3d.children.filter((c) => c.name === 'souls') as THREE.Mesh[];
    expect(of('hero')).toEqual([]);
    expect(of('ana').map((m) => m.userData['souls'])).toEqual([2]);
    expect(of('bia').map((m) => m.userData['souls'])).toEqual([1]);
    expect(of('bia')[0].material).withContext('one material for everyone').toBe(of('ana')[0].material);
    const ana = (rt as any).characters.get('ana') as TownCharacter, disposed = spyOn(of('ana')[0].geometry, 'dispose');
    ana.setEntry({ ...ana.entry, souls: 1 });
    expect(of('ana')[0].geometry).withContext('one shape per count').toBe(of('bia')[0].geometry);
    ana.setEntry({ ...ana.entry, souls: 0 });
    expect(of('ana')).toEqual([]);
    ana.dispose();
    expect(disposed).not.toHaveBeenCalled();
  });

  it('awake character has no dead progress', async () => {
    const rt = await start([entry('hero')], 'hero');
    expect(rt.deadProgressOf('hero')).toBeNull();
  });

  it('builds all five towns', async () => {
    const all: TownSceneDef[] = (await fetch('/data/town_scenes.json').then(r => r.json())).towns;
    expect(all.map(t => t.mapId).sort()).toEqual(['map_aramaia_city', 'map_emperial_capital_caelum', 'map_kwaioua_taba', 'map_outpost', 'map_town']);
    for (const town of all) {
      def = town;
      const rt = await start([entry('hero')], 'hero');
      expect(rt.npcCount()).withContext(town.mapId).toBe(Object.keys(town.npcSpots).length);
      rt.dispose();
      runtime = null;
    }
  }, 30_000);

  describe('William walks (wanderer NPC)', () => {
    const williamSeed = (mapId: string) => mulberry32Seed(`npc:william:${mapId}`);
    const wanderPose = (at: number) => positionAt(def, new TownNav(def), { seed: williamSeed(def.mapId), sleeping: null, wakeFrom: null }, at);
    const sierraNpcIds = ['william', 'blacksmith_loren', 'storage', 'mailbox', 'father_marcelus'];

    it('is drawn where positionAt puts his seed, and moves after a leg', async () => {
      let clock = NOW;
      const rt = await start([], null, { now: () => clock, npcIds: sierraNpcIds, npcNames: { william: 'William' } });
      (rt as any).tick(0);
      const before = rt.worldPositionOf('npc', 'william')!;
      expect(before).not.toBeNull();
      const pose = wanderPose(NOW);
      expect(Math.hypot(before[0] - pose.x, before[1] - pose.z)).toBeLessThan(1e-6);
      clock = NOW + TOWN_LEG_MS;
      (rt as any).tick(16);
      const after = rt.worldPositionOf('npc', 'william')!;
      expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeGreaterThan(0.5);
    });

    it('two runtimes with the same town and clock put him in the same place', async () => {
      const rt = await start([], null, { now: () => NOW + 7_777, npcIds: sierraNpcIds });
      (rt as any).tick(0);
      const first = rt.worldPositionOf('npc', 'william')!;
      rt.dispose();
      runtime = null;
      const again = await start([], null, { now: () => NOW + 7_777, npcIds: sierraNpcIds });
      (again as any).tick(0);
      expect(again.worldPositionOf('npc', 'william')).toEqual(first);
    });

    it('is picked as the NPC william where he stands now, wears his costume and has no ground props', async () => {
      let clock = NOW;
      const rt = await start([], null, { now: () => clock, npcIds: sierraNpcIds });
      // Four legs in he stands on the square (three legs in, he visits Cecília inside the closed bar: not pickable).
      clock = NOW + 4 * TOWN_LEG_MS + 5_000;
      (rt as any).tick(16);
      const [x, z] = rt.worldPositionOf('npc', 'william')!;
      rt.centerOn(x, z);
      (rt as any).tick(0);
      const at = rt.screenPositionOf('npc', 'william')!;
      expect(rt.pick(at[0], at[1])).toEqual({ kind: 'npc', id: 'william' });
      expect(rt.npcDressed('william')).toBeTrue();
      expect(rt.npcSpreadOf('william')!).toBeLessThan(1.5); // the giant backpack stays on him
      // Props are only placed for NPCs that stand on a spot.
      expect((rt as any).npcProps.length).toBe(Object.keys(def.npcSpots).length);
    });

    it('is absent from a town whose map does not list him', async () => {
      const rt = await start([], null, { npcIds: ['blacksmith_loren'] });
      expect(rt.worldPositionOf('npc', 'william')).toBeNull();
      expect(rt.npcCount()).toBe(Object.keys(def.npcSpots).length);
    });
  });

  it('elevated NPC is pickable', async () => {
    // Caelum's balconies are retired (S9); the kind is still supported: put the Oracle back on one here.
    def = JSON.parse(JSON.stringify((await fetch('/data/town_scenes.json').then(r => r.json())).towns.find((t: TownSceneDef) => t.mapId === 'map_emperial_capital_caelum')));
    def.obstacles.push({ kind: 'balcony', x: 59, z: 47, w: 7, d: 6, height: 3.2, stairs: 'w' });
    def.npcSpots['oracle'] = { x: 59, z: 47, facing: -116, y: 3.2 };
    const rt = await start([], null);
    const spot = def.npcSpots['oracle'];
    expect(spot.y).toBeGreaterThan(0);
    rt.centerOn(spot.x, spot.z);
    rt.renderNow();
    const at = rt.screenPositionOf('npc', 'oracle')!;
    expect(rt.pick(at[0], at[1])).toEqual({ kind: 'npc', id: 'oracle' });
    expect(rt.worldPositionOf('npc', 'oracle')).toEqual([59, 47]);
    expect(rt.hitBoxOf('npc', 'oracle')!.minY).toBeGreaterThanOrEqual(3.2 - 1e-6);
  });

  it('setActive(false) stops the render loop; setActive(true) resumes it', async () => {
    const rt = await start([entry('a')], null);
    expect(rt.isActive()).toBeTrue();
    rt.setActive(false);
    expect(rt.isActive()).toBeFalse();
    rt.setActive(true);
    expect(rt.isActive()).toBeTrue();
  });

  it('embers of a big campfire freeze while the scene is inactive and move again once active', async () => {
    const all = await fetch('/data/town_scenes.json').then(r => r.json());
    const taba: TownSceneDef = JSON.parse(JSON.stringify(all.towns.find((t: TownSceneDef) => t.mapId === 'map_kwaioua_taba')));
    taba.obstacles.find(o => o.kind === 'campfire')!.r = 4.8;
    let clock = NOW;
    const rt = await start([entry('a')], null, { def: taba, now: () => clock });
    const embers = (rt as any).world.group.getObjectByName('town-embers') as THREE.Points;
    expect(embers).withContext('ember emitter').toBeTruthy();
    const snapshot = () => Array.from(embers.geometry.getAttribute('position').array as Float32Array);
    const frames = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    rt.setActive(false);
    const frozen = snapshot();
    clock += 700;
    await frames();
    expect(snapshot()).toEqual(frozen);
    rt.setActive(true);
    await frames();
    expect(snapshot()).not.toEqual(frozen);
  });

  it('warmTownAssets fills the shared cache without throwing', async () => {
    const { warmTownAssets } = await import('./town-runtime');
    await expectAsync(warmTownAssets('/assets/character/', '/data/appearance_catalog.json')).toBeResolved();
  });

  it('talks face to face: the NPC in the middle of the picture, whoever stands between hidden, and everything back after', async () => {
    const rt = await start([entry('hero')], 'hero');
    const tick = (ms: number) => { for (let t = 0; t < ms; t += 16) (rt as any).tick(16); };
    const before = rt.screenPositionOf('npc', 'uncle_phillip')!, spot = def.npcSpots['uncle_phillip'], facing = spot.facing * Math.PI / 180;
    const hero = (rt as any).characters.get('hero');
    hero.entry = { ...hero.entry, move: null }; spyOn(rt as any, 'inTheWay').and.callThrough();
    rt.talkTo('uncle_phillip'); expect(rt.talking()).toBeTrue(); tick(2500);
    const [x, y] = rt.screenPositionOf('npc', 'uncle_phillip')!;
    expect(Math.abs(x - 320)).toBeLessThan(40); expect(y).toBeGreaterThan(80); expect(y).toBeLessThan(400);
    expect((rt as any).inTheWay(spot.x + Math.sin(facing) * 1.6, spot.z + Math.cos(facing) * 1.6)).withContext('right in front, where one walks up to').toBeTrue();
    expect((rt as any).inTheWay(spot.x - Math.sin(facing) * 2, spot.z - Math.cos(facing) * 2)).withContext('behind').toBeFalse();
    expect((rt as any).inTheWay(spot.x, spot.z)).toBeFalse();
    rt.talkTo(null); tick(2500);
    expect(rt.talking()).toBeFalse(); expect(rt.screenPositionOf('npc', 'uncle_phillip')![0]).toBeCloseTo(before[0], 0);
    expect((rt as any).inTheWay(spot.x + Math.sin(facing) * 1.6, spot.z + Math.cos(facing) * 1.6)).toBeFalse();
    rt.talkTo('nobody'); expect(rt.talking()).toBeFalse();
  });

  it('one blue selection ring at a time, for a player or an NPC', async () => {
    const rt = await start([entry('a'), entry('b')], null);
    const npcId = Object.keys(def.npcSpots)[0];
    rt.setSelection({ kind: 'character', id: 'a' });
    expect(rt.selectedOf('character', 'a')).toBeTrue();
    expect(rt.selectedOf('character', 'b')).toBeFalse();
    rt.setSelection({ kind: 'npc', id: npcId });
    expect(rt.selectedOf('character', 'a')).toBeFalse();
    expect(rt.selectedOf('npc', npcId)).toBeTrue();
    rt.setSelection(null);
    expect(rt.selectedOf('npc', npcId)).toBeFalse();
  });

  it('removes characters that leave and drops its canvas on dispose', async () => {
    const rt = await start([entry('a'), entry('b')], null);
    rt.setCharacters([entry('a')], null);
    await rt.settled();
    expect(rt.activeCount()).toBe(1);
    rt.dispose();
    runtime = null;
    expect(host.querySelector('canvas')).toBeNull();
  });

  describe('Smashing Spree vases', () => {
    it('releases the geometry of a 500-vase event after breaks and event end', async () => {
      const rt = await start([entry('hero'), entry('ana')], 'hero');
      rt.setActive(false);
      const renderer = (rt as any).renderer as THREE.WebGLRenderer;
      const before = { ...renderer.info.memory };
      const placed = Array.from({ length: 500 }, (_, i) => ({
        id: `probe${i}`, x: def.spawn.x + (i % 20) * 1.5, z: def.spawn.z + Math.floor(i / 20) * 1.5,
        rot: i * 0.3, variant: i % 3,
      }));
      rt.setVases(placed); rt.renderNow();
      const during = { ...renderer.info.memory };
      // The render batches must stay constant with 500 vases, rather than allocate a model per vase.
      expect(during.geometries - before.geometries).toBe(3);
      for (let i = 0; i < 20; i++) rt.breakVase(placed[i].id, i % 2 ? 'hero' : 'ana', i % 3 === 0);
      // Render the shards first: this exercises actual GPU allocation, then disposal.
      const originalNow = performance.now.bind(performance);
      let now = originalNow();
      spyOn(performance, 'now').and.callFake(() => now);
      now += 300; (rt as any).tick(0);
      now += 1500; (rt as any).tick(0);
      rt.setVases(null);
      now += 500; (rt as any).tick(0);
      const after = { ...renderer.info.memory };
      // One shared impact-ring geometry may remain cached for future effects.
      expect(after.geometries).toBeLessThanOrEqual(before.geometries + 1);
      expect((rt as any).effects.length).toBe(0);
      expect(rt.activeCount()).toBe(2);
      console.info('[town-event-probe]', JSON.stringify({ before, during, after }));
    });

    const vases = [
      { id: 'v000', x: 0, z: 0, rot: 0, variant: 0 },
      { id: 'v001', x: 0, z: 0, rot: 1, variant: 1 },
    ];
    it('picks a vase, breaks it with a short effect, and returns where it stood', async () => {
      const rt = await start([entry('hero')], 'hero');
      // Away from the hero (the camera centres on it).
      const spot = rt.walkPoint(140, 300)!;
      const placed = vases.map((v, i) => ({ ...v, x: spot.x + i * 6, z: spot.z }));
      rt.setVases(placed);
      rt.renderNow();
      expect(rt.pick(140, 294)).toEqual({ kind: 'vase', id: 'v000' });
      await rt.settled(); // a frame hides c
    const before = rt.effectCount();
      expect(rt.breakVase('v000', 'hero', true)).toEqual([placed[0].x, placed[0].z]);
      expect(rt.effectCount()).toBe(before + 1);
      expect(rt.animationOf('hero')).toBe('Punch');
      expect(rt.pick(140, 294)?.kind).not.toBe('vase');
      expect(rt.breakVase('v000', 'hero', false)).toBeNull();
      const started = performance.now();
      while (rt.effectCount() > before && performance.now() - started < 3000) {
        await new Promise(r => setTimeout(r, 50));
        (rt as any).updateEffects();
      }
      expect(rt.effectCount()).toBe(before);
    });

    it('selfPosition() is the self pose from positionAt', async () => {
      const hero = entry('hero');
      const rt = await start([hero], 'hero');
      const pose = positionAt(def, new TownNav(def), hero, NOW);
      expect(rt.selfPosition()).toEqual([pose.x, pose.z]);
    });

    it('the occlusion fader follows only your own character (others never fade a house)', async () => {
      const hero = entry('hero');
      const rt = await start([hero, entry('ana', { seed: 7 })], 'hero');
      const update = spyOn((rt as any).fader, 'update').and.callThrough();
      (rt as any).tick(16);
      const pose = positionAt(def, new TownNav(def), hero, NOW);
      expect(update).toHaveBeenCalledTimes(1);
      expect(update.calls.mostRecent().args[1]).toEqual({ x: pose.x, z: pose.z, y: 0 });
      // Without a self (spectating), nothing fades.
      rt.setCharacters([hero, entry('ana', { seed: 7 })], null);
      (rt as any).tick(16);
      expect(update.calls.mostRecent().args[1]).toBeNull();
    });
  });
});

describe('TownWorld campfire', () => {
  it('campfire light flickers deterministically', async () => {
    const all = await fetch('/data/town_scenes.json').then(r => r.json());
    const taba: TownSceneDef = all.towns.find((t: TownSceneDef) => t.mapId === 'map_kwaioua_taba');
    const world = buildTownWorld(taba);
    const fire = world.group.getObjectByName('campfire-light') as THREE.PointLight;
    expect(fire).toBeTruthy();
    const T = Date.UTC(2026, 10, 18, 12);
    world.update(T);
    const first = fire.intensity;
    world.update(T);
    expect(fire.intensity).toBe(first);
    world.update(T + 120);
    expect(fire.intensity).not.toBe(first);
    world.dispose();
  });
});

describe('Sierra well pinwheel and church bell', () => {
  const sierra = async () => {
    const all = await fetch('/data/town_scenes.json').then(r => r.json());
    return { def: all.towns.find((t: TownSceneDef) => t.mapId === 'map_town') as TownSceneDef, world: buildTownWorld(all.towns.find((t: TownSceneDef) => t.mapId === 'map_town')) };
  };

  it('the well carries a spinning four-colour pinwheel above its roof, no bell; the bunting only runs along the north and south sides', async () => {
    const { def, world } = await sierra();
    expect(world.group.getObjectByName('well-bell')).toBeUndefined();
    const wheel = world.group.getObjectByName('well-pinwheel')!;
    wheel.updateWorldMatrix(true, false);
    const at = new THREE.Vector3().setFromMatrixPosition(wheel.matrixWorld);
    expect(at.y).toBeCloseTo(WELL_PINWHEEL_HEIGHT_M, 1);
    expect(Math.hypot(at.x - 36, at.z - 36)).toBeLessThan(0.2);
    const colours = new Set(wheel.children.map(c => ((c as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHexString()));
    expect(colours.size).toBeGreaterThanOrEqual(4);
    const turns: number[] = [];
    for (let t = 0; t <= 10_000; t += 500) { world.update(Date.UTC(2026, 10, 21, 3, 20) + t); turns.push(wheel.rotation.z); }
    expect(Math.abs(turns.at(-1)! - turns[0])).toBeGreaterThan(Math.PI * 2);
    const bunting = (def.decor?.props ?? []).filter(p => p.kind === 'bunting');
    expect(bunting.length).toBe(2);
    for (const p of bunting) expect(Math.hypot((p.x + p.to![0]) / 2 - 36, (p.z + p.to![1]) / 2 - 36)).toBeGreaterThan(8);
    world.dispose();
  });

  it('the church bell swings on the hour and hangs still at half past', async () => {
    const { world } = await sierra();
    expect(world.hasChurchBell).toBeTrue();
    const bell = world.group.getObjectByName(CHURCH_BELL_PIVOT)!;
    const halfPast = Date.UTC(2026, 10, 21, 13, 30);
    world.update(halfPast); expect(bell.rotation.x).toBe(0);
    const angles: number[] = [];
    for (let t = 0; t < 5000; t += 50) { world.update(Date.UTC(2026, 10, 21, 13) + t); angles.push(bell.rotation.x); }
    expect(Math.max(...angles)).toBeGreaterThan(0.4);
    world.dispose();
  });
});

describe('TownWorld animated pieces', () => {
  const T = Date.UTC(2026, 10, 18, 12);
  const pieces: Array<[string, string]> = [
    ['map_emperial_capital_caelum', 'fountain-water'],
    ['map_emperial_capital_caelum', 'fountain-ripple'],
    ['map_emperial_capital_caelum', 'fountain-curtain'],
    ['map_emperial_capital_caelum', 'banner-cloth'],
    ['map_kwaioua_taba', 'flame'],
    ['map_aramaia_city', 'altar-pebble'],
    ['map_town', 'well-pinwheel'],
    ['map_town', CHURCH_BELL_PIVOT],
  ];
  const state = (o: THREE.Object3D) => {
    const mesh = o as THREE.Mesh;
    const map = (mesh.material as THREE.MeshStandardMaterial | undefined)?.map;
    return JSON.stringify([o.position.toArray(), o.rotation.toArray(), o.scale.toArray(), map ? map.offset.toArray() : null]);
  };

  for (const [mapId, name] of pieces) {
    it(`${name} (${mapId}) moves with the clock, deterministically`, async () => {
      const all = await fetch('/data/town_scenes.json').then(r => r.json());
      const world = buildTownWorld(all.towns.find((t: TownSceneDef) => t.mapId === mapId));
      const piece = world.group.getObjectByName(name);
      expect(piece).withContext(name).toBeTruthy();
      world.update(T);
      const first = state(piece!);
      world.update(T);
      expect(state(piece!)).toBe(first);
      world.update(T + 120);
      expect(state(piece!)).not.toBe(first);
      world.dispose();
    });
  }
});

describe('TownWorld houses and ground', () => {
  const towns = () => fetch('/data/town_scenes.json').then(r => r.json()).then(c => c.towns as TownSceneDef[]);

  it('every roof is a rectangle that covers its walls (never a skewed rhombus), with small variations', async () => {
    const looks = new Set<string>();
    for (const def of await towns()) {
      const world = buildTownWorld(def);
      const houses = world.group.children.filter(c => c.name === 'obstacle:house');
      expect(houses.length).withContext(def.mapId).toBe(def.obstacles.filter(o => o.kind === 'house').length);
      for (const house of houses) {
        const roof = house.getObjectByName('roof') as THREE.Mesh;
        const walls = house.children[0] as THREE.Mesh;
        roof.geometry.computeBoundingBox();
        walls.geometry.computeBoundingBox();
        const r = roof.geometry.boundingBox!, w = walls.geometry.boundingBox!;
        // The eave corners are exactly the bounding box corners: a rectangle, not a rhombus.
        const pos = roof.geometry.getAttribute('position');
        const corners = new Set<string>();
        for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getY(i)) < 1e-6) corners.add(`${pos.getX(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`);
        expect([...corners].sort()).withContext(def.mapId).toEqual([
          `${r.min.x.toFixed(3)},${r.min.z.toFixed(3)}`, `${r.min.x.toFixed(3)},${r.max.z.toFixed(3)}`,
          `${r.max.x.toFixed(3)},${r.min.z.toFixed(3)}`, `${r.max.x.toFixed(3)},${r.max.z.toFixed(3)}`,
        ].sort());
        expect(r.min.x).toBeLessThan(w.min.x - 0.35);
        expect(r.max.x).toBeGreaterThan(w.max.x + 0.35);
        expect(r.min.z).toBeLessThan(w.min.z - 0.35);
        expect(r.max.z).toBeGreaterThan(w.max.z + 0.35);
        expect(roof.position.y).toBeLessThanOrEqual(w.max.y + walls.position.y);
        looks.add(`${(roof.material as THREE.MeshStandardMaterial).color.getHexString()}:${r.max.y.toFixed(2)}`);
      }
      world.dispose();
    }
    expect(looks.size).toBeGreaterThan(10);
  });

  it('Sierra lays a paved square and dirt paths over its meadow; other towns do not', async () => {
    for (const def of await towns()) {
      const world = buildTownWorld(def);
      const sierra = def.mapId === 'map_town';
      expect(!!world.group.getObjectByName('town-square')).withContext(def.mapId).toBe(sierra);
      expect(!!world.group.getObjectByName('town-paths')).withContext(def.mapId).toBe(sierra);
      if (sierra) expect(((world.group.getObjectByName('ground') as THREE.Mesh).material as THREE.Material).customProgramCacheKey()).toContain('meadow');
      world.dispose();
    }
  });
});

describe('TownRuntime: Caelum wall walk (decks)', () => {
  const NOW = Date.UTC(2026, 10, 18, 12);
  const DECK = {
    id: 'caelum_wall', y: 14,
    rects: [{ x: 0.8, z: 0.8, w: 4.4, d: 70.2 }, { x: 0.8, z: 0.8, w: 70.2, d: 4.4 }],
    stair: { door: { x: 6.8, z: 40 }, landing: { x: 3, z: 40 }, ms: 4000 },
  };
  let def: TownSceneDef;
  let host: HTMLElement;
  let runtime: TownRuntime | null = null;

  beforeEach(async () => {
    const all = await fetch('/data/town_scenes.json').then(r => r.json());
    const caelum = all.towns.find((t: TownSceneDef) => t.mapId === 'map_emperial_capital_caelum');
    def = { ...caelum, decks: caelum.decks?.length ? caelum.decks : [DECK] };
    host = document.createElement('div');
    host.style.cssText = 'width:640px;height:480px;position:fixed;left:0;top:0';
    document.body.appendChild(host);
  });
  afterEach(() => { runtime?.dispose(); runtime = null; host.remove(); });

  async function start(): Promise<TownRuntime> {
    if (!isWebglAvailable()) pending('WebGL is not available in this browser');
    runtime = await createTownRuntime(host, { def, now: () => NOW, assetBase: '/assets/character/', catalogUrl: '/data/appearance_catalog.json', npcNames: {}, selfId: null });
    runtime.setCharacters([], null);
    await runtime.settled();
    return runtime;
  }
  /** Pixel of a world point in the 640×480 scene element. */
  const pixelOf = (rt: TownRuntime, x: number, y: number, z: number): [number, number] => {
    const camera = (rt as any).cam.camera as THREE.Camera;
    camera.updateMatrixWorld(true);
    const p = new THREE.Vector3(x, y, z).project(camera);
    return [((p.x + 1) / 2) * 640, ((1 - p.y) / 2) * 480];
  };

  it('walkPoint: the wall top is the deck, the ground in front is the ground, a mid-height inner face is the ground in front', async () => {
    const rt = await start();
    rt.centerOn(10, 30);
    rt.renderNow();
    const top = rt.walkPoint(...pixelOf(rt, 3, 14, 30))!;
    expect(top.level).toBe('caelum_wall');
    expect(Math.hypot(top.x - 3, top.z - 30)).toBeLessThan(1);
    const ground = rt.walkPoint(...pixelOf(rt, 12, 0, 30))!;
    expect(ground.level).toBeNull();
    expect(Math.hypot(ground.x - 12, ground.z - 30)).toBeLessThan(0.5);
    const face = rt.walkPoint(...pixelOf(rt, 6, 7, 30))!;
    expect(face.level).toBeNull();
    expect(face.x).toBeGreaterThanOrEqual(6);
    expect(face.x).toBeLessThan(8);
    expect(Math.abs(face.z - 30)).toBeLessThan(1);
    // A merlon on the outer edge (one stands every 1.6 m): the deck, snapped onto the walkway.
    const merlon = rt.walkPoint(...pixelOf(rt, 0.7, 15.2, 30.4))!;
    expect(merlon.level).toBe('caelum_wall');
    expect(merlon.x).toBeGreaterThan(0.8);
    // Just below the top (within 1 m): still the deck.
    const lip = rt.walkPoint(...pixelOf(rt, 6, 13.4, 30))!;
    expect(lip.level).toBe('caelum_wall');
  });

  it('a character walking on the deck is drawn at y 14; one in the stair is hidden', async () => {
    const rt = await start();
    const move = { fromX: 3, fromZ: 20, toX: 3, toZ: 25, at: NOW - 100, lookAt: null, fromLevel: 'caelum_wall', toLevel: 'caelum_wall' };
    const stairs = { fromX: 20, fromZ: 40, toX: 3, toZ: 20, at: NOW - 100_000, lookAt: null, fromLevel: null, toLevel: 'caelum_wall' };
    const nav = new TownNav(def);
    // Put the second one inside the stair: rewind its start so `NOW` falls 2 s after it reached the door.
    const toDoor = nav.route({ x: 20, z: 40 }, { x: 6.8, z: 40 })[0];
    const doorMs = toDoor.kind === 'walk' ? toDoor.path.reduce((sum, p, i, arr) => i ? sum + Math.hypot(p[0] - arr[i - 1][0], p[1] - arr[i - 1][1]) : 0, 0) / 3 * 1000 : 0;
    stairs.at = NOW - doorMs - 2000;
    expect(positionAt(def, nav, { seed: 1, sleeping: null, wakeFrom: null, move: stairs }, NOW).state).toBe('stairs');
    rt.setCharacters([entry('up', { move }), entry('in', { move: stairs, seed: 2 })], null);
    await rt.settled();
    (rt as any).tick(16);
    const up = (rt as any).characters.get('up');
    const inside = (rt as any).characters.get('in');
    expect(up.object3d.position.y).toBe(14);
    expect(up.object3d.visible).toBeTrue();
    expect(inside.object3d.visible).toBeFalse();
  });
});
