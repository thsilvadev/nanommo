import { CENTRAL_DEPLOYMENT_ROWS } from '@nanommo/shared';
import { CLIP_SECONDS } from '../../../shared/character-animation/animation-state';
import { fromSharedBattle, fromSoloEntry } from './arena-battle';
import { projectArenaBattle } from './arena-actions';
import { ARENA_GATHER_MS, ARENA_INTRO_MS, ARENA_OUTRO_MS, ARENA_PARTY_RUN_IN_MS, ARENA_RUN_IN_FROM_COLUMN, arenaBattleOffset, arenaScene, arenaWalkColumn, walkFormation, walkingEffects, ARENA_STATUS_SETTLE_MS, type ArenaTimelineInput } from './arena-phase';
import type { ArenaBattle } from './arena.types';
import { SOLO_V2_ENTRY } from './fixtures/solo-v2.fixture';
import { PARTY_V2_VIEW } from './fixtures/party-v2.fixture';

const solo = (): ArenaBattle => fromSoloEntry(SOLO_V2_ENTRY, { id: 'char-self', look: null, attackStyle: 'bow' })!;
/** The same battle moved in time. */
const shift = (b: ArenaBattle, startAtMs: number): ArenaBattle => ({ ...b, id: `${b.id}@${startAtMs}`, startAtMs, endAtMs: startAtMs + (b.endAtMs - b.startAtMs) });
const SELF = [{ id: 'char-self', look: null }];
const input = (over: Partial<ArenaTimelineInput>): ArenaTimelineInput => ({
  nowMs: 0, current: null, previous: null, next: null, nextStartAtMs: null, party: SELF, selfId: 'char-self', gatherAtMs: null, ...over,
});

/** The solo battle with the viewer advancing to column 8 at tick 1 (a melee fighter ends far from its start). */
function advanced(): ArenaBattle {
  const b = solo();
  const move = { tick: 1, actorId: 'char-self', targetIds: [], action: 'move', payload: { type: 'move', from: { row: 5, column: 0 }, to: { row: 5, column: 8 }, reason: 'blinkstrike' } };
  return { ...b, events: [...b.events.slice(0, 2), move, ...b.events.slice(2)] };
}

/** Team a walkers (Walk/Sprint) never move on screen against the way they face. */
function expectNoMoonwalk(frameAt: (t: number) => ReturnType<typeof arenaScene>, from: number, to: number): void {
  let last = new Map<string, number>();
  let lastPhase = '';
  for (let t = from; t <= to; t += 20) {
    const scene = frameAt(t);
    // Compare within one phase (a 20 ms sample across a phase boundary spans two motions).
    if (scene.phase !== lastPhase) last = new Map();
    lastPhase = scene.phase;
    const now = new Map<string, number>();
    for (const a of scene.frame.actors) {
      if (a.id !== 'char-self') continue;
      now.set(a.id, a.column);
      const before = last.get(a.id);
      const walking = a.anim.base === 'Walk' || a.anim.base === 'Sprint';
      if (before !== undefined && walking && Math.abs(a.column - before) > 1e-3) {
        expect(Math.sign(a.column - before)).withContext(`${scene.phase} t=${t} facing ${a.facing}`).toBe(a.facing);
      }
    }
    last = now;
  }
}

describe('walkFormation', () => {
  it('stands the party in the central deployment rows at the walk column', () => {
    expect(walkFormation(1)).toEqual([{ row: 5, column: 0 }]);
    expect(walkFormation(2, 7).map((c) => c.column)).toEqual([7, 7]);
    expect(walkFormation(3).map((c) => c.row)).toEqual(CENTRAL_DEPLOYMENT_ROWS[3]);
    expect(walkFormation(5).every((c) => c.column === 0)).toBeTrue();
  });
});

describe('arenaScene', () => {
  const previous = solo();
  const E = previous.endAtMs;

  it('3 s gap: outro 900 ms, walk 900 ms, intro 1200 ms', () => {
    const next = shift(solo(), E + 3000);
    const phase = (dt: number) => arenaScene(input({ nowMs: E + dt, previous, next, nextStartAtMs: next.startAtMs })).phase;
    expect(phase(100)).toBe('outro');
    expect(phase(ARENA_OUTRO_MS + 1)).toBe('walk');
    expect(phase(3000 - ARENA_INTRO_MS + 1)).toBe('intro');
    expect(phase(3000)).toBe('walk'); // no current battle passed: the caller hands the battle in as `current` from startAt
  });

  it('scroll: still in battle, ramps up in the outro, full while walking, ramps down in the intro', () => {
    const next = shift(solo(), E + 3000);
    const scroll = (dt: number) => arenaScene(input({ nowMs: E + dt, previous, next, nextStartAtMs: next.startAtMs })).scroll;
    expect(scroll(0)).toBeCloseTo(0, 6);
    expect(scroll(ARENA_OUTRO_MS / 2)).toBeCloseTo(0.5, 2);
    expect(scroll(1500)).toBe(1);
    expect(scroll(3000 - ARENA_INTRO_MS / 2)).toBeCloseTo(0.5, 2);
    expect(arenaScene(input({ nowMs: next.startAtMs + 10, current: next })).scroll).toBe(0);
  });

  it('compresses into a 1.5 s gap and still starts on time', () => {
    const next = shift(solo(), E + 1500);
    const k = 1500 / (ARENA_OUTRO_MS + ARENA_INTRO_MS);
    const phase = (dt: number) => arenaScene(input({ nowMs: E + dt, previous, next, nextStartAtMs: next.startAtMs })).phase;
    expect(phase(ARENA_OUTRO_MS * k - 5)).toBe('outro');
    expect(phase(ARENA_OUTRO_MS * k + 5)).toBe('intro');
    const atStart = arenaScene(input({ nowMs: next.startAtMs, previous, next, current: next, nextStartAtMs: next.startAtMs }));
    expect(atStart.phase).toBe('battle');
    for (const def of next.actors) {
      const a = atStart.frame.actors.find((x) => x.id === def.id)!;
      expect([a.row, a.column]).withContext(def.id).toEqual([def.start.row, def.start.column]);
    }
  });

  it('foes enter from the right and land exactly at startAt', () => {
    const next = shift(solo(), E + 3000);
    const foe = next.actors.find((a) => a.team === 'b')!;
    const self = next.actors.find((a) => a.team === 'a')!;
    const at = (dt: number) => arenaScene(input({ nowMs: next.startAtMs + dt, previous, next, nextStartAtMs: next.startAtMs })).frame.actors;
    const early = at(-ARENA_INTRO_MS + 10).find((a) => a.id === foe.id)!;
    expect(early.column).toBeGreaterThan(9);
    const last = at(-1);
    expect(last.find((a) => a.id === foe.id)!.column).toBeCloseTo(foe.start.column, 1);
    expect(last.find((a) => a.id === self.id)!.column).toBeCloseTo(self.start.column, 1);
    // The ground has stopped: the ranged fighter stands on its cell.
    expect(last.find((a) => a.id === self.id)!.anim.base).toBe('Idle');
  });

  it('walking: the party walks in formation, no HUD', () => {
    const scene = arenaScene(input({ nowMs: 5_000_000 }));
    expect(scene.phase).toBe('walk');
    expect(scene.hud).toBeFalse();
    expect(scene.frame.actors.map((a) => [a.id, a.column, a.row, a.anim.base])).toEqual([['char-self', 0, 5, 'Walk']]);
  });

  it('gather kneels and pauses the scroll', () => {
    const scene = arenaScene(input({ nowMs: 5_000_000, gatherAtMs: 5_000_000 - 500 }));
    expect(scene.frame.actors[0].anim.oneShot?.clip).toBe('Gather');
    expect(scene.scroll).toBe(0);
    expect(arenaScene(input({ nowMs: 5_000_000, gatherAtMs: 5_000_000 - ARENA_GATHER_MS - 1 })).scroll).toBe(1);
  });

  it('teleport: every walker kneels in the light column and the ground stops', () => {
    const party = [{ id: 'char-self', look: null }, { id: 'char-ally', look: null }];
    const scene = arenaScene(input({ nowMs: 5_000_000, party, teleportAtMs: 5_000_000 - 2000 }));
    expect(scene.scroll).toBe(0);
    for (const a of scene.frame.actors) {
      expect(a.anim.oneShot?.clip).toBe('Kneel');
      expect(a.teleport).toEqual({ startedAtMs: 5_000_000 - 2000 });
      expect(a.moving).toBeNull();
    }
    const walking = arenaScene(input({ nowMs: 5_000_000, teleportAtMs: null }));
    expect(walking.scroll).toBe(1);
    expect(walking.frame.actors[0].teleport).toBeUndefined();
  });

  it('a late party battle: foes run in, then match the projection', () => {
    const view = fromSharedBattle(PARTY_V2_VIEW, 'char-self');
    const battle = { ...view, receivedAtMs: view.startAtMs + 800 };
    const party = [{ id: 'char-self', look: null }, { id: 'char-ally', look: null }];
    const scene = (now: number) => arenaScene(input({ nowMs: now, current: battle, party }));
    const foe = 'monster:mon_direwolf:0';
    const truth = (now: number) => projectArenaBattle(battle, now).actors.find((a) => a.id === foe)!.column;
    const mid = scene(battle.receivedAtMs + ARENA_PARTY_RUN_IN_MS / 2).frame.actors.find((a) => a.id === foe)!.column;
    expect(mid).toBeLessThan(ARENA_RUN_IN_FROM_COLUMN);
    expect(mid).toBeGreaterThan(truth(battle.receivedAtMs + ARENA_PARTY_RUN_IN_MS / 2));
    const now = battle.receivedAtMs + ARENA_PARTY_RUN_IN_MS;
    expect(scene(now).frame.actors.find((a) => a.id === foe)!.column).toBeCloseTo(truth(now), 6);
    expect(scene(now).hud).toBeTrue();
  });

  it('a wipe fades to black after the last fall', () => {
    const b = solo();
    const self = b.actors.find((a) => a.team === 'a')!.id;
    const deathTick = 10;
    const wiped: ArenaBattle = { ...b, events: [...b.events.filter((e) => e.tick < deathTick), { tick: deathTick, actorId: 'x', targetIds: [self], action: 'attack', payload: { damage: 999 }, actorStates: { [self]: { hp: 0, sp: 0 } } }] };
    const death = b.startAtMs + deathTick * b.tickMs;
    const fadeStart = death + CLIP_SECONDS.Dead * 1000;
    const at = (now: number) => arenaScene(input({ nowMs: now, current: wiped }));
    expect(at(fadeStart - 10).phase).toBe('battle');
    expect(at(fadeStart + 500).phase).toBe('wipe');
    expect(at(fadeStart + 500).fade).toBeCloseTo(0.5, 2);
    expect(at(fadeStart + 2000).fade).toBe(1);
  });
});

describe('no moonwalking', () => {
  it('the intro brings the party to its cells facing the way it walks', () => {
    const next = shift(solo(), 100_000);
    expectNoMoonwalk((t) => arenaScene(input({ nowMs: t, next, nextStartAtMs: next.startAtMs })), next.startAtMs - ARENA_INTRO_MS, next.startAtMs - 1);
  });

  it('after a battle, a fighter that advanced keeps facing forward', () => {
    const previous = advanced();
    const E = previous.endAtMs;
    const next = shift(solo(), E + 3000);
    expectNoMoonwalk((t) => arenaScene(input({ nowMs: t, previous, next, nextStartAtMs: next.startAtMs })), E, E + 3000 - 1);
  });
});

describe('between battles nobody walks back (arena v2)', () => {
  /** advanced() plus an ally that never moves from column 0 (a ranged fighter behind the melee one). */
  function withAlly(): ArenaBattle {
    const b = advanced();
    const self = b.actors.find((a) => a.id === 'char-self')!;
    return { ...b, actors: [...b.actors, { ...self, id: 'char-ally', name: 'Ally', start: { row: 3, column: 0 } }] };
  }
  const PARTY = [{ id: 'char-self', look: null }, { id: 'char-ally', look: null }];

  it('the walk resumes at the column of the most advanced fighter', () => {
    const previous = advanced();
    expect(arenaWalkColumn(previous, 0)).toBe(8);
    expect(arenaWalkColumn(previous, 3)).toBe(11);
    expect(arenaWalkColumn(null, 0)).toBe(0);
    const walk = arenaScene(input({ nowMs: previous.endAtMs + 1500, previous }));
    expect(walk.phase).toBe('walk');
    expect(walk.frame.actors.map((a) => a.column)).toEqual([8]);
    expect(walk.origin).toBe(8);
  });

  it('a fighter behind sprints forward to the leader; nobody moves left until the next battle starts', () => {
    const previous = withAlly();
    const E = previous.endAtMs;
    const next = shift(solo(), E + 6000);
    const W = arenaWalkColumn(previous, 0);
    const offsets = { previous: 0, next: arenaBattleOffset(W, next) };
    const at = (t: number) => arenaScene(input({ nowMs: t, previous, next, nextStartAtMs: next.startAtMs, party: PARTY, offsets }));
    const ally = (t: number) => at(t).frame.actors.find((a) => a.id === 'char-ally')!;
    expect(ally(E + 200).anim.base).toBe('Sprint');
    expect(ally(E + 200).column).toBeGreaterThan(0);
    let last = new Map<string, number>();
    for (let t = E; t < next.startAtMs; t += 20) {
      for (const a of at(t).frame.actors.filter((x) => x.id.startsWith('char-'))) {
        const before = last.get(a.id);
        if (before !== undefined) expect(a.column).withContext(`${a.id} t=${t - E}`).toBeGreaterThanOrEqual(before - 1e-9);
        last.set(a.id, a.column);
        expect(a.facing).toBe(1);
      }
    }
    expect(ally(E + 4700).column).toBeCloseTo(W, 6);
    expect(ally(E + 4700).anim.base).toBe('Walk');
  });

  it('the next battle is laid out from where the party stands: the rearmost start lands on the walk column', () => {
    const previous = advanced();
    const E = previous.endAtMs;
    const next = shift(solo(), E + 3000);
    const W = arenaWalkColumn(previous, 0);
    const O = arenaBattleOffset(W, next);
    expect(O).toBe(8); // the solo bow fighter deploys at column 0
    const offsets = { previous: 0, next: O, current: O };
    const before = arenaScene(input({ nowMs: next.startAtMs - 1, previous, next, nextStartAtMs: next.startAtMs, offsets }));
    expect(before.frame.actors.find((a) => a.id === 'char-self')!.column).toBeCloseTo(8, 6);
    expect(before.origin).toBe(O);
    const foe = next.actors.find((a) => a.team === 'b')!;
    expect(before.frame.actors.find((a) => a.id === foe.id)!.column).toBeCloseTo(foe.start.column + O, 1);
    const fight = arenaScene(input({ nowMs: next.startAtMs + 10, previous, next, current: next, nextStartAtMs: next.startAtMs, offsets }));
    expect(fight.phase).toBe('battle');
    expect(fight.origin).toBe(O);
    expect(fight.frame.actors.find((a) => a.id === 'char-self')!.column).toBeCloseTo(8, 6);
  });

  it('a melee fighter that deploys ahead of the ranged runs to its cell while the ranged stands', () => {
    const previous = withAlly();
    const E = previous.endAtMs;
    const base = shift(solo(), E + 8000);
    const self = base.actors.find((a) => a.id === 'char-self')!;
    // Next battle: the viewer deploys at column 4 (melee), the ally at 0 (ranged).
    const next: ArenaBattle = { ...base, actors: [...base.actors.map((a) => (a.id === 'char-self' ? { ...a, start: { row: 5, column: 4 } } : a)), { ...self, id: 'char-ally', name: 'Ally', start: { row: 3, column: 0 } }] };
    const W = arenaWalkColumn(previous, 0);
    const O = arenaBattleOffset(W, next);
    expect(O).toBe(W);
    const at = (t: number) => arenaScene(input({ nowMs: t, previous, next, nextStartAtMs: next.startAtMs, party: PARTY, offsets: { previous: 0, next: O } }));
    const mid = at(next.startAtMs - ARENA_INTRO_MS / 2).frame.actors;
    expect(mid.find((a) => a.id === 'char-ally')!.column).toBeCloseTo(W, 6);
    expect(mid.find((a) => a.id === 'char-self')!.anim.base).toBe('Sprint');
    const end = at(next.startAtMs - 1).frame.actors;
    expect(end.find((a) => a.id === 'char-self')!.column).toBeCloseTo(W + 4, 1);
    expect(end.find((a) => a.id === 'char-ally')!.column).toBeCloseTo(W, 6);
  });
});

describe('statuses on the walk', () => {
  const HOUR = 3_600_000;
  /** The battle ends with these on the viewer (battle ticks of 500 ms). */
  const endingWith = (statusEffects: unknown[]): ArenaBattle => {
    const b = solo(), last = b.events[b.events.length - 1] as any;
    const state = { ...(last.actorStates?.['char-self'] ?? {}), hp: 50, sp: 5, statusEffects };
    return { ...b, events: [...b.events, { ...last, tick: last.tick - 1, action: 'status_apply', targetIds: [], payload: {}, actorStates: { 'char-self': state } }] };
  };
  const look = (statuses: unknown) => ({ statuses }) as any;

  it('go on as the battle left them, but for what ends with it and what cannot walk', () => {
    const b = endingWith([{ type: 'magic_barrier', expiresAtTick: 99999 }, { type: 'poison', expiresAtTick: 99999 }, { type: 'whirlwind', thisFight: true, expiresAtTick: 99999 }, { type: 'frost_heart', expiresAtTick: 99999 }, { type: 'invisible', expiresAtTick: 99999 }]);
    const ids = walkingEffects(b, 'char-self', look([]), b.endAtMs + 1000)?.map((e) => e.id);
    expect(ids).toEqual(['magic_barrier', 'poison']);
  });

  it('then the server says, each until its own end; nothing said, nothing assumed', () => {
    const b = endingWith([{ type: 'poison', expiresAtTick: 99999 }]), later = b.endAtMs + ARENA_STATUS_SETTLE_MS;
    const told = look([{ id: 'magic_barrier', stacks: 1, until: later + HOUR }]);
    expect(walkingEffects(b, 'char-self', told, later)?.map((e) => e.id)).toEqual(['magic_barrier']);
    expect(walkingEffects(null, 'char-self', told, later + HOUR)).toEqual([]);
    expect(walkingEffects(null, 'char-self', null, later)).toBeUndefined();
  });

  it('are on the walkers and on those running in to the next battle', () => {
    const effects = [{ id: 'magic_barrier', stacks: 1, sinceMs: 0, expiresAtMs: null }], b = solo(), next = shift(solo(), b.endAtMs + 3000);
    for (const dt of [1500, 2500]) {
      const scene = arenaScene(input({ nowMs: b.endAtMs + dt, previous: b, next, nextStartAtMs: next.startAtMs, party: [{ id: 'char-self', look: null, effects }] }));
      expect(scene.frame.actors.find((a) => a.id === 'char-self')!.effects).withContext(scene.phase).toEqual(effects);
      expect(scene.frame.actors.filter((a) => a.id !== 'char-self').every((a) => !a.effects)).toBeTrue();
    }
  });
});
