import * as THREE from 'three';
import { defaultAppearance } from '@nanommo/shared';
import type { ArenaRegionId } from '../arena-region';
import { ARENA_RELIEF } from '../arena-scenery';
import { arenaShore, terrainHeight } from '../arena-terrain';
import type { AnimationState } from '../../../../shared/character-animation/animation-state';
import { PasserLayer, type PasserBody, type PasserPlayer } from './passer-layer';
import { PASSER_GAP_M, passingRun, slotAt } from './passer-schedule';

describe('Other players running by behind the fight', () => {
  const START = 1_800_000_000_000;
  const player = (id: string, partyId: string | null = null): PasserPlayer => ({
    characterId: id, name: id, level: 5, online: true, partyId, partyLeaderId: null,
    look: { sex: 'male', heightCm: 180, appearance: defaultAppearance(), dominantHand: 'right', equipment: {}, refinement: null, mainHandType: null, offHandType: null },
  });
  const group = ['a', 'b', 'c', 'd'].map((id) => player(id, 'p'));

  class Body implements PasserBody {
    readonly object3d = new THREE.Group(); elevation = 0; disposed = false; shadow = true; driven: Array<{ base: string; clip?: string; clipMs?: number; x: number; z: number; yaw: number }> = [];
    done!: () => void;
    readonly ready = new Promise<void>((resolve) => { this.done = resolve; });
    gearReady() { return Promise.resolve(); }
    drive(state: AnimationState, now: number, x: number, z: number, yaw: number) { this.driven.push({ base: state.base, clip: state.oneShot?.clip, clipMs: state.oneShot && now - state.oneShot.startedAtMs, x, z, yaw }); this.object3d.position.set(x, this.elevation, z); }
    setShadowCast(on: boolean) { this.shadow = on; }
    dispose() { this.disposed = true; }
  }

  let bodies: Body[], layer: PasserLayer, camera: THREE.PerspectiveCamera, now: number, at: number, walked: number, region: ArenaRegionId;
  let autoReady = true;
  const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
  const frame = (ms = 16) => { now += ms; at += ms; layer.update(now, at, region, walked, camera); };
  /** The clock moves on without the frames in between. */
  const jump = (to: number) => { now = to; at += 16; layer.update(now, at, region, walked, camera); };
  const seen = (x: number, z: number) => Math.abs(new THREE.Vector3(x, 1, z).project(camera).x) <= 1;
  type Stops = 'gather' | 'sit' | 'none' | 'any';
  /** The next pass that stops like this (nobody by default). */
  const next = (players = group, stops: Stops = 'none') => {
    for (let slot = slotAt(now) + 1; ; slot++) {
      const run = passingRun('m', players, slot, 3);
      if (run && run.startMs >= now + 9_000 && (stops === 'any' || (stops === 'none' ? !run.stop : run.stop?.kinds.includes(stops)))) return run;
    }
  };
  /** Up to the first frame of the next pass. */
  async function untilRunning(players = group, stops: Stops = 'none') {
    const run = next(players, stops); jump(run.startMs - 7_100); jump(run.startMs - 7_000); await settle();
    jump(run.startMs);
    return run;
  }

  beforeEach(() => {
    bodies = []; autoReady = true; now = START; at = 0; walked = 0; region = 'green_grounds';
    camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.5, 400); camera.position.set(4, 6, 22); camera.lookAt(4, 0.9, 0); camera.updateMatrixWorld();
    layer = new PasserLayer(() => { const body = new Body(); bodies.push(body); if (autoReady) body.done(); return body; });
    layer.setPlayers('m', group);
  });

  it('a group enters from outside the picture, sprints across on the ground and leaves by the other side', async () => {
    const run = await untilRunning();
    expect(bodies.length).toBe(3);
    expect(bodies.every((body) => !body.shadow && body.object3d.visible)).toBeTrue();
    for (const body of bodies) expect(seen(body.driven[0].x, body.driven[0].z)).withContext('appears out of the picture').toBeFalse();
    const first = bodies[0].driven[0];
    expect(Math.abs(bodies[1].driven[0].x - first.x)).toBeCloseTo(PASSER_GAP_M, 5);
    expect(first.z).toBeLessThanOrEqual(-17); expect(first.z).toBeGreaterThanOrEqual(-20);
    let ever = false;
    for (let i = 0; i < 1500 && !bodies[0].disposed; i++) { frame(); ever ||= seen(bodies[0].object3d.position.x, first.z); }
    expect(ever).toBeTrue();
    for (const body of bodies) {
      const last = body.driven.at(-1)!;
      expect(body.disposed).toBeTrue();
      expect(seen(last.x, last.z)).withContext('gone only out of the picture').toBeFalse();
      expect(Math.sign(last.x - body.driven[0].x)).toBe(run.direction);
      expect(last.base).toBe('Sprint');
    }
    expect(layer.group.children.length).toBe(0);
  });

  for (const kind of ['gather', 'sit'] as const) it(`some stop inside the picture to ${kind}, on the ground that slides by, and then run on and leave`, async () => {
    const run = await untilRunning(group, kind), who = run.stop!.kinds.indexOf(kind), body = bodies.slice(-3)[who];
    let still: Array<Body['driven'][number]> = [];
    for (let i = 0; i < 4000 && !body.disposed; i++) { frame(); }
    expect(body.disposed).toBeTrue();
    const clip = kind === 'gather' ? 'Gather' : 'SitDown';
    still = body.driven.filter((d) => d.clip === clip || d.base === 'Sit');
    expect(still.length * 16).toBeGreaterThan(8_000);
    expect(Math.max(...still.map((d) => d.x)) - Math.min(...still.map((d) => d.x))).toBeLessThan(0.01);
    expect(seen(still[0].x, still[0].z)).withContext('where it can be seen').toBeTrue();
    // The clip never jumps: down once, a while there, up once.
    const times = still.filter((d) => d.clip === clip).map((d) => d.clipMs!);
    const jumps = still.map((d, i) => (i && d.clip === clip && still[i - 1].clip === clip ? Math.abs(d.clipMs! - still[i - 1].clipMs!) : 0));
    expect(Math.max(...jumps)).toBeLessThan(40);
    expect(times[0]).toBeLessThan(40);
    if (kind === 'sit') expect(still.some((d) => d.base === 'Sit' && !d.clip)).toBeTrue();
    const turns = body.driven.map((d, i) => (i ? Math.abs(d.yaw - body.driven[i - 1].yaw) : 0));
    expect(Math.max(...turns)).withContext('turns, never flips').toBeLessThan(0.15);
    expect(body.driven.at(-1)!.base).toBe('Sprint');
    expect(seen(body.driven.at(-1)!.x, still[0].z)).toBeFalse();
  });

  /** Ten minutes of passes on a full map; says how many ran and which bodies came or went inside the picture. */
  async function watch(yaw: number, aspect: number) {
    const angle = yaw * Math.PI / 180, inPicture = (x: number, z: number) => { const v = new THREE.Vector3(x, 1, z).project(camera); return v.z < 1 && Math.abs(v.x) <= 0.98; };
    camera.aspect = aspect; camera.updateProjectionMatrix();
    camera.position.set(4 + Math.sin(angle) * 22, 6, Math.cos(angle) * 22); camera.lookAt(4, 0.9, 0); camera.updateMatrixWorld();
    let popped = 0, shown = 0;
    const watched = new Set<Body>(), gone = new Set<Body>(), until = now + 600_000;
    layer.setPlayers('m', [...group, ...Array.from({ length: 40 }, (_, i) => player(`n${i}`))]);
    while (now < until) {
      frame(33); if (bodies.length > watched.size + gone.size) await settle();
      for (const body of bodies) {
        if (gone.has(body) || !body.driven.length) { if (body.disposed) gone.add(body); continue; }
        const last = body.driven.at(-1)!;
        if (!watched.has(body)) { watched.add(body); if (inPicture(last.x, last.z)) popped++; }
        if (!body.disposed) { if (inPicture(last.x, last.z)) shown++; continue; }
        gone.add(body); watched.delete(body); if (inPicture(last.x, last.z)) popped++;
      }
    }
    return { popped, shown };
  }

  for (const [yaw, aspect] of [[0, 16 / 9], [30, 16 / 9], [-30, 16 / 9], [38, 16 / 9], [25, 1.4], [30, 0.6], [45, 0.6]] as const) {
    it(`with the camera turned ${yaw}° (${aspect.toFixed(1)} wide) they cross the picture, and nobody comes or goes inside it`, async () => {
      const { popped, shown } = await watch(yaw, aspect);
      expect(popped).toBe(0); expect(shown).toBeGreaterThan(0);
    });
  }

  it('looking along the strip there is no edge to come from: nobody runs, rather than appearing in the distance', async () => {
    const { popped, shown } = await watch(70, 16 / 9);
    expect(popped).toBe(0); expect(shown).toBe(0);
  });

  it('whoever I block is gone at once, and the others keep their places', async () => {
    await untilRunning();
    for (let i = 0; i < 100; i++) frame();
    const [first, second] = [bodies[0].object3d.position.x, bodies[1].object3d.position.x];
    layer.setPlayers('m', group.slice(1), (id) => id === 'a'); frame(0);
    expect(bodies[0].disposed).toBeTrue(); expect(bodies[1].disposed).toBeFalse();
    expect(bodies[1].object3d.position.x).toBeCloseTo(second, 5); expect(first).not.toBeCloseTo(second, 1);
    layer.setPlayers('m', [], () => true);
    expect(bodies.every((body) => body.disposed)).toBeTrue(); expect(layer.group.children.length).toBe(0);
  });

  it('a screen that shows 30 frames a second is not a slow fight', async () => {
    for (let i = 0; i < 300; i++) frame(i % 2 ? 34 : 33.5);
    await untilRunning();
    expect(bodies.length).toBeGreaterThanOrEqual(3); expect(layer.running).toBeTrue();
  });

  it('stands on the ground, which slides back while the party walks', async () => {
    region = 'menace_hills'; frame();
    await untilRunning();
    const first = bodies.at(-3)!;
    walked += 3; const before = first.object3d.position.x; frame(0);
    expect(first.object3d.position.x).toBeCloseTo(before - 3, 5);
    const { x, y, z } = first.object3d.position;
    expect(y).toBeCloseTo(terrainHeight(x + walked, z, ARENA_RELIEF[region], arenaShore(region)), 5);
    region = 'gods_bridge'; frame();
    expect(first.disposed).withContext('another region').toBeTrue();
    await untilRunning();
    expect(bodies.at(-1)!.object3d.position.z).toBeCloseTo(-13.8);
  });

  it('whoever leaves the map meanwhile finishes the run; another map or turning it off ends it', async () => {
    await untilRunning();
    layer.setPlayers('m', []); frame();
    expect(bodies[0].disposed).toBeFalse();
    layer.setPlayers('other', group);
    expect(bodies[0].disposed).toBeTrue();
    layer.setPlayers('m', group); await untilRunning();
    layer.setPlayers(null, []);
    expect(bodies.every((body) => body.disposed)).toBeTrue();
  });

  it('a hidden tab never brings anybody back in the middle of the picture', async () => {
    await untilRunning();
    for (let i = 0; i < 200; i++) frame();
    const count = bodies.length;
    frame(5_000);
    expect(bodies.every((body) => body.disposed)).toBeTrue();
    for (let i = 0; i < 60; i++) frame();
    expect(bodies.length).toBe(count);
  });

  it('a body that is not ready waits out of sight and then misses its turn; disposing while it loads leaves nothing', async () => {
    autoReady = false;
    await untilRunning();
    expect(bodies[0].object3d.visible).toBeFalse();
    for (let i = 0; i < 500; i++) frame();
    expect(bodies.every((body) => body.disposed && !body.driven.length)).toBeTrue();
    jump(next().startMs - 7_000);
    layer.dispose();
    bodies.forEach((body) => body.done()); await settle();
    expect(bodies.every((body) => body.disposed)).toBeTrue();
    expect(layer.group.children.length).toBe(0);
  });

  it('shows one at a time on a weak machine, and nobody new for a minute when the fight runs below 30 frames a second', async () => {
    layer.reduced = true;
    await untilRunning();
    expect(bodies.length).toBe(1);
    layer.setPlayers('x', []); layer.setPlayers('m', Array.from({ length: 60 }, (_, i) => player(`n${i}`)));
    for (let i = 0; i < 80; i++) frame(40);
    const count = bodies.length, from = now;
    while (now < from + 58_000) { frame(20); }
    expect(bodies.length).toBe(count);
    while (now < from + 110_000) { frame(20); }
    expect(bodies.length).toBeGreaterThan(count);
  });

  it('says where their heads and feet are', async () => {
    await untilRunning();
    for (let i = 0; i < 400; i++) frame();
    const [anchor] = layer.anchors(camera, 1600, 900);
    expect(anchor.player.characterId).toBe('a');
    expect(anchor.visible).toBeTrue();
    expect(anchor.feetY).toBeGreaterThan(anchor.y + 20);
  });
});
