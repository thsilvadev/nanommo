import type { ArenaActorFrame } from '../arena-actions';
import type { VfxCue } from './vfx-projection';
import { ATLAS_ROWS, ATLAS_TILE_PX, drawAtlas, tileIndex } from './vfx-atlas';
import { ARROW_SCALE, ARROW_TIP, VFX_MAX_AURAS, VFX_MAX_QUADS, emitVfx, shownEffects, type VfxWorld } from './vfx-quads';
import { SKILL_VFX, STATUS_VFX, VFX_PALETTE, VFX_TILES } from './vfx-recipes';

const SPOTS: Record<string, number> = { a: 0, b: 10 };
const world: VfxWorld = {
  body: (id) => (id in SPOTS ? { hands: true, x: SPOTS[id], z: 0, facing: id === 'a' ? 1 : -1, feet: 0, head: 2, aim: 1 } : null),
  cell: (c) => ({ x: c.column * 2.4, z: c.row * 2.4 }),
};
const effect = (id: string, stacks = 1, sinceMs = 0) => ({ id, stacks, sinceMs, expiresAtMs: null });
const actor = (id: string, effects: ReturnType<typeof effect>[]) => ({ id, effects, deadAtMs: null, moving: null }) as unknown as ArenaActorFrame;
const travel = (over: object): VfxCue => ({ type: 'travel', key: 'k', travel: SKILL_VFX['fire_ball'].travel!, color: 'fire', startMs: 0, hitMs: 400, endMs: 400, from: { actorId: 'a', cell: null }, to: { actorId: 'b', cell: null }, seed: 1, miss: false, power: 0, ...over }) as VfxCue;
const emit = (nowMs: number, cues: VfxCue[], actors: ArenaActorFrame[] = []) => emitVfx({ cues, actors, world, nowMs });

describe('emitVfx', () => {
  it('an infused weapon shines in the colour of its element', () => {
    const colours = (element: string) => new Set(emit(250, [], [actor('a', [{ ...effect('infused'), element } as ReturnType<typeof effect>])]).quads.map((q) => q.color));
    for (const element of ['fire', 'water', 'earth', 'wind'] as const) for (const colour of colours(element)) expect(VFX_PALETTE[element] as readonly string[]).withContext(element).toContain(colour);
  });

  it('a projectile goes from the hand to the body', () => {
    const x = (now: number) => Math.max(...emit(now, [travel({})]).quads.map((q) => q.x));
    expect(x(0)).toBeCloseTo(0.5, 1);
    expect(x(200)).toBeGreaterThan(4);
    expect(x(399)).toBeGreaterThan(9.8);
  });

  it('an arrow is a mesh; a miss carries on past the target', () => {
    const arrow = SKILL_VFX['violent_shot'].travel!;
    const { quads, arrows } = emit(200, [travel({ travel: { tile: 'arrow', size: 1, path: 'straight' } })]);
    expect(arrow.tile).toBe('arrow');
    expect(quads.length).toBe(0);
    expect(arrows.length).toBe(1);
    expect(arrows[0].ahead.x).toBeGreaterThan(arrows[0].at.x);
    expect(emit(550, [travel({ travel: { tile: 'arrow', size: 1, path: 'straight' }, miss: true, endMs: 580 })]).arrows[0].at.x).toBeGreaterThan(11);
  });

  it('Fearless Focus is a small white point on the tip: the arrow stays in sight', () => {
    const shot = (power: number) => emit(200, [travel({ travel: { tile: 'arrow', size: 1, path: 'straight' }, power })]);
    expect(shot(0).quads.length).toBe(0);
    const { quads, arrows } = shot(1);
    expect(arrows.length).toBe(1);
    expect(quads.length).toBe(1);
    expect(quads[0].color).toBe('#ffffff');
    expect(quads[0].w).toBeLessThan(0.3);
    expect(Math.hypot(quads[0].x - arrows[0].at.x, quads[0].y - arrows[0].at.y, quads[0].z - arrows[0].at.z)).toBeCloseTo(ARROW_SCALE * ARROW_TIP, 3);
    expect(quads[0].x).toBeGreaterThan(arrows[0].at.x);
  });

  it('a flight is even and level from cell to cell, its point where the engine says it is', () => {
    const cell = (column: number) => ({ actorId: null, cell: { row: 0, column } });
    const step = (column: number, startMs: number) => travel({ travel: SKILL_VFX['piercing_shot'].flight!, startMs, hitMs: startMs + 500, endMs: startMs + 500, from: cell(column), to: cell(column + 1) });
    const point = (now: number, cue: VfxCue) => { const [arrow] = emit(now, [cue]).arrows; return arrow.ahead; };
    expect(point(0, step(1, 0)).x).toBeCloseTo(2.4, 3);
    expect(point(250, step(1, 0)).x).toBeCloseTo(3.6, 3);
    expect(point(500, step(2, 500)).x).withContext('the next step goes on from there').toBeCloseTo(4.8, 3);
    expect(point(499, step(1, 0)).x).toBeCloseTo(4.8, 1);
    expect(point(499, step(1, 0)).y).toBeCloseTo(point(500, step(2, 500)).y, 5);
    const [arrow] = emit(250, [step(1, 0)]).arrows;
    expect(arrow.at.x).toBeLessThan(arrow.ahead.x);
  });

  it('a standing fire stays on its cell, as tall as a person, and dies down where it stood', () => {
    const cell = { row: 5, column: 3 }, spot = world.cell(cell), anchor = { actorId: null, cell };
    const fire = { type: 'piece', key: 'g', piece: SKILL_VFX['fire_wall'].ground![0], socket: 'body', color: 'fire', casting: true, startMs: 0, endMs: 8000, from: anchor, to: anchor, seed: 5 } as VfxCue;
    const flames = (now: number) => emit(now, [fire]).quads.filter((q) => q.tile === 'flame');
    const top = (now: number) => Math.max(...flames(now).map((q) => q.y + q.h / 2));
    for (const now of [1000, 3333, 7000]) {
      expect(flames(now).every((q) => Math.abs(q.x - spot.x) < 1.2 && Math.abs(q.z - spot.z) < 1.2)).toBeTrue();
      expect(top(now)).toBeGreaterThan(1.6);
    }
    expect(top(7950)).toBeLessThan(top(7000) / 2);
  });

  it('roots climb around the feet and stay for as long as the status does', () => {
    const vines = (now: number) => emit(now, [], [actor('a', [effect('root', 1, 1000)])]).quads.filter((q) => q.tile === 'vine');
    const top = (now: number) => Math.max(0, ...vines(now).map((q) => q.y + q.h / 2));
    expect(top(1000)).toBe(0);
    expect(top(1150)).toBeGreaterThan(0);
    expect(top(1150)).toBeLessThan(top(2000));
    for (const now of [2000, 9000, 60000]) {
      expect(vines(now).length).toBe(5);
      expect(top(now)).withContext('below the waist').toBeLessThan(1);
      expect(vines(now).every((q) => Math.abs(q.y - q.h / 2) < 0.01)).withContext('out of the ground').toBeTrue();
    }
  });

  it('a storm covers its cell in snow, and the ice breaks out once a second', () => {
    const cell = { row: 5, column: 3 }, spot = world.cell(cell), anchor = { actorId: null, cell };
    const snow = { type: 'piece', key: 'g', piece: SKILL_VFX['blizzard'].ground![0], socket: 'body', color: 'water', casting: true, startMs: 0, endMs: 10_000, from: anchor, to: anchor, seed: 5 } as VfxCue;
    const quads = (now: number, tile: string) => emit(now, [snow]).quads.filter((q) => q.tile === tile);
    for (const now of [700, 4321, 9000]) {
      expect(quads(now, 'spark').length).toBeGreaterThan(2);
      expect(quads(now, 'spark').every((q) => Math.abs(q.x - spot.x) < 2.4 && Math.abs(q.z - spot.z) < 1.3 && q.y > 0 && q.y < 3)).toBeTrue();
    }
    expect(quads(150, 'shard').length).withContext('no blast in the first second').toBe(0);
    for (const second of [1000, 5000, 9000]) { expect(quads(second + 150, 'shard').length).toBe(3); expect(quads(second + 600, 'shard').length).toBe(0); }
    // Nine cells of it leave room for everything else on screen.
    expect(emit(5150, [snow]).quads.length * 9).toBeLessThan(VFX_MAX_QUADS / 2);
  });

  it('a target that is gone is skipped', () => {
    expect(emit(100, [travel({ to: { actorId: 'nobody', cell: null } })]).quads).toEqual([]);
  });

  it('two auras per body at most: control, then damage over time, then buffs; Rage, Freeze and Stun never count', () => {
    const ids = (list: ReturnType<typeof effect>[]) => shownEffects(list).map((e) => e.id);
    const all = Object.keys(STATUS_VFX).map((id) => effect(id));
    const counted = shownEffects(all).filter((e) => STATUS_VFX[e.id].group !== 'free');
    expect(counted.length).toBe(VFX_MAX_AURAS);
    expect(ids([effect('haste_shot'), effect('bleed'), effect('slow')])).toEqual(['slow', 'bleed']);
    expect(ids([effect('not_made_yet')])).toEqual([]);
  });

  it('stacks show: more drops with more Bleed', () => {
    const drops = (n: number) => emit(5000, [], [actor('a', [effect('bleed', n)])]).quads.length;
    expect(drops(5)).toBeGreaterThan(drops(1));
  });

  it('a crowd stays under the limit and everything stays a number', () => {
    const cues = Array.from({ length: 80 }, () => travel({}));
    const { quads } = emit(250, cues, Array.from({ length: 15 }, () => actor('a', Object.keys(STATUS_VFX).map((id) => effect(id, 5)))));
    expect(quads.length).toBe(VFX_MAX_QUADS);
    for (const q of quads) expect([q.x, q.y, q.z, q.w, q.h, q.alpha, q.rot].every(Number.isFinite)).toBeTrue();
  });

  it('the same instant draws the same thing', () => {
    const run = () => emit(1234, [travel({ startMs: 1000, hitMs: 1400, endMs: 1400 })], [actor('a', [effect('burn'), effect('poison')])]);
    expect(run()).toEqual(run());
  });
});

describe('the atlas', () => {
  it('has a picture in every tile', () => {
    const canvas = drawAtlas(), g = canvas.getContext('2d')!;
    expect(canvas.height).toBe(ATLAS_ROWS * ATLAS_TILE_PX);
    for (const tile of VFX_TILES) {
      const i = tileIndex[tile], data = g.getImageData((i % 8) * 32, Math.floor(i / 8) * 32, 32, 32).data;
      let solid = 0;
      for (let p = 3; p < data.length; p += 4) if (data[p] > 40) solid++;
      expect(solid).withContext(tile).toBeGreaterThan(40);
    }
  });
});
