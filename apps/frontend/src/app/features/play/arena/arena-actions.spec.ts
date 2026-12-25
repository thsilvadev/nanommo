import { ARROW_FLIGHT_SECONDS, CLIP_SECONDS, DOUBLE_STRIKE_DELAY_MS } from '../../../shared/character-animation/animation-state';
import { MONSTER_ATTACK_LEAD_MS } from '../../../shared/monster-viewer/monster-animation-state';
import { flashColor } from '../../../shared/battle-hit-feedback';
import { fromSoloEntry } from './arena-battle';
import { castBarFill, ARENA_FEEDBACK_MS, projectArenaBattle, spinTurns } from './arena-actions';
import type { ArenaBattle, ArenaEvent } from './arena.types';
import { SOLO_V2_ENTRY } from './fixtures/solo-v2.fixture';

const solo = (): ArenaBattle => fromSoloEntry(SOLO_V2_ENTRY, { id: 'char-self', look: null, attackStyle: 'bow' })!;
const BEE = 'monster:mon_mutantbee:0';
const at = (b: ArenaBattle, tick: number) => b.startAtMs + tick * b.tickMs;
const actor = (b: ArenaBattle, id: string, now: number) => projectArenaBattle(b, now).actors.find((a) => a.id === id)!;

type Ev = Partial<ArenaEvent> & { tick: number; actorId: string; action: string };
/** a (team a, melee character) vs b (team b, melee monster) side by side, with hand-written events. */
function tiny(events: Ev[], opts: { aStyle?: 'melee' | 'bow'; ally?: boolean } = {}): ArenaBattle {
  const unit = (id: string, team: 'a' | 'b', kind: 'character' | 'monster', column: number, row = 5) => ({
    id, team, kind, name: id, start: { row, column }, maxHp: 100, maxSp: 10, hp: 100, sp: 10,
    monsterId: kind === 'monster' ? 'mon_slime' : null, look: null, attackStyle: id === 'a' ? opts.aStyle ?? 'melee' : 'melee' as const, moveSpeed: 100,
  });
  return {
    id: 't', startAtMs: 100_000, endAtMs: 130_000, tickMs: 500, flee: null, outcome: null, selfId: 'a', mapId: 'map_green_grounds_0',
    actors: [unit('a', 'a', 'character', 4), unit('b', 'b', 'monster', 5), ...(opts.ally ? [unit('c', 'a', 'character', 4, 4)] : [])],
    events: events.map((e) => ({ targetIds: [], payload: {}, ...e })) as ArenaEvent[],
  };
}
const hp = (id: string, value: number) => ({ [id]: { hp: value, sp: 10 } });

describe('projectArenaBattle', () => {
  it('a soul kept is no blow: the cast under way goes on, and no swing is played', () => {
    const events: Ev[] = [
      { tick: 2, actorId: 'a', action: 'cast_start', targetIds: ['b'], payload: { type: 'cast', skillId: 'fire_ball', resolvesAtTick: 10 } },
      { tick: 10, actorId: 'a', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId: 'fire_ball', damage: 9, hit: true } },
    ];
    const soul: Ev = { tick: 5, actorId: 'a', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId: 'necromastery', damage: 0, hit: true, reaction: true } };
    const plain = tiny(events), kept = tiny([events[0], soul, events[1]]);
    for (const tick of [4, 5.2, 8]) expect(actor(kept, 'a', at(kept, tick)).cast).toEqual(actor(plain, 'a', at(plain, tick)).cast!);
    expect(actor(tiny([soul]), 'a', at(kept, 5) + 50).anim.oneShot).toBeUndefined();
  });

  it('a bomb from the stands: the stadium (no fighter) throws it, the fighter it hits flinches and shows 350', () => {
    const cell = { row: 5, column: 5 };
    const b = tiny([
      { tick: 4, actorId: 'stadium', action: 'tournament_bomb_land', payload: { type: 'action', bombId: 0, cell, explodesAtTick: 10 } },
      { tick: 10, actorId: 'b', action: 'tournament_bomb_explode', targetIds: ['b'], payload: { type: 'action', bombId: 0, cell, damage: 350, damageType: 'pure' }, actorStates: hp('b', 50) },
    ]);
    b.tournament = true;
    expect(() => projectArenaBattle(b, at(b, 6))).not.toThrow();
    expect(projectArenaBattle(b, at(b, 6)).actors.map((a) => a.id)).toEqual(['a', 'b']);
    const frame = projectArenaBattle(b, at(b, 10) + 50);
    expect(frame.feedback.filter((f) => f.targetId === 'b').map((f) => f.text)).toEqual(['350']);
    expect(frame.feedback.some((f) => f.targetId === 'stadium')).toBeFalse();
    expect(actor(b, 'b', at(b, 10) + 50).anim.hit).withContext('flinches').toEqual(jasmine.objectContaining({ startedAtMs: at(b, 10) }));
    expect(actor(b, 'a', at(b, 10) + 50).anim.hit).toBeUndefined();
  });

  it('Guardian Link: each one shows its own part of the blow, and the guard flinches', () => {
    const b = tiny([
      { tick: 4, actorId: 'b', action: 'attack', targetIds: ['c'], payload: { type: 'action', damage: 50, shared: 20, hit: true }, actorStates: { ...hp('c', 70), ...hp('a', 80) } },
      { tick: 4, actorId: 'c', action: 'damage_shared', targetIds: ['a'], payload: { type: 'action', skillId: 'guardian_link', damage: 20, damageType: 'pure', hit: true } },
    ], { ally: true });
    const frame = projectArenaBattle(b, at(b, 4) + 50);
    expect(frame.feedback.map((f) => [f.targetId, f.text])).toEqual([['c', '30'], ['a', '20']]);
    expect(actor(b, 'a', at(b, 4) + 50).anim.hit).toBeDefined();
    expect(actor(b, 'c', at(b, 4) + 50).anim.oneShot).withContext('whoever is guarded strikes nobody').toBeUndefined();
  });

  it('Shield Throw empties the hand until the shield is back', () => {
    const b = tiny([
      { tick: 2, actorId: 'a', action: 'cast_start', targetIds: ['b'], payload: { type: 'cast', skillId: 'shield_throw', resolvesAtTick: 4 } },
      { tick: 4, actorId: 'a', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId: 'shield_throw', damage: 20, hit: true } },
    ]);
    expect([-600, -200, 200, 900].map((ms) => !!actor(b, 'a', at(b, 4) + ms).shieldAway)).toEqual([false, true, true, false]);
    expect(actor(b, 'b', at(b, 4) + 200).shieldAway).toBeUndefined();
  });

  it('a melee swing starts on its hit tick', () => {
    const b = tiny([{ tick: 4, actorId: 'a', action: 'attack', targetIds: ['b'], payload: { type: 'action', damage: 12, hit: true } }]);
    const a = actor(b, 'a', at(b, 4) + 300);
    expect(a.anim.oneShot?.clip).toBe('Attack');
    expect(a.anim.oneShot?.startedAtMs).toBe(at(b, 4));
  });

  describe('Double Attack', () => {
    const twoHits = { type: 'action', damage: 20, hit: true, damageComponents: [{ damage: 10 }, { damage: 10 }] };
    const double = (payload: Record<string, unknown> = twoHits, hands?: { main: string | null; off: string | null }, aStyle?: 'melee' | 'bow') => {
      const b = tiny([
        { tick: 4, actorId: 'a', action: 'attack', targetIds: ['b'], payload },
        { tick: 6, actorId: 'a', action: 'attack', targetIds: ['b'], payload: { type: 'action', damage: 5, hit: true } },
      ], { aStyle });
      if (hands) b.actors[0].look = { mainHandType: hands.main, offHandType: hands.off, dominantHand: 'right' } as any;
      return b;
    };

    it('a basic attack with two damage components strikes again with the off hand, 250 ms later (at the swing speed), ending with the swing', () => {
      const b = double(twoHits, { main: 'dagger', off: 'dagger' });
      const a = actor(b, 'a', at(b, 4) + 300);
      const swing = a.anim.oneShot!;
      expect(swing.clip).toBe('Attack');
      expect(swing.speed).toBeGreaterThan(1);
      const swingEnd = swing.startedAtMs + (CLIP_SECONDS.Attack * 1000) / swing.speed;
      expect(swingEnd).toBeCloseTo(at(b, 6), 6);
      const off = a.anim.offHandStrike!;
      expect(off.startedAtMs).toBeCloseTo(swing.startedAtMs + DOUBLE_STRIKE_DELAY_MS / swing.speed, 6);
      expect(off.speed).toBeCloseTo((CLIP_SECONDS.Attack * 1000) / (swingEnd - off.startedAtMs), 6);
      expect(off.startedAtMs + (CLIP_SECONDS.Attack * 1000) / off.speed).withContext('off-hand strike ends with the swing').toBeCloseTo(swingEnd, 6);
      expect(actor(b, 'a', at(b, 4) + 100).anim.offHandStrike).withContext('not before its start').toBeUndefined();
      expect(actor(b, 'a', at(b, 6) + 10).anim.offHandStrike).withContext('not past the attack window').toBeUndefined();
    });

    it('works without a known look (party battles) and with a shield in the off hand', () => {
      expect(actor(double(), 'a', at(double(), 4) + 300).anim.offHandStrike).toBeDefined();
      const b = double(twoHits, { main: 'dagger', off: 'shield' });
      expect(actor(b, 'a', at(b, 4) + 300).anim.offHandStrike).toBeDefined();
    });

    it('a single damage component is one strike', () => {
      const b = double({ type: 'action', damage: 20, hit: true, damageComponents: [{ damage: 20 }] }, { main: 'dagger', off: 'dagger' });
      expect(actor(b, 'a', at(b, 4) + 300).anim.offHandStrike).toBeUndefined();
    });

    it('bows and greatswords keep their own attack', () => {
      const bow = double(twoHits, { main: 'bow', off: null }, 'bow');
      expect(actor(bow, 'a', at(bow, 4) + 100).anim.offHandStrike).toBeUndefined();
      const greatsword = double(twoHits, { main: 'greatsword', off: null });
      expect(actor(greatsword, 'a', at(greatsword, 4) + 300).anim.offHandStrike).toBeUndefined();
    });
  });

  it('a bow arrow lands on the hit', () => {
    const b = solo();
    const shot = b.events.filter((e) => e.actorId === 'char-self' && e.action === 'attack')[3];
    const hitAt = at(b, shot.tick);
    const arrow = (now: number) => projectArenaBattle(b, now).vfx.find((c) => c.type === 'travel' && c.from.actorId === 'char-self');
    expect(arrow(hitAt - 100)).toEqual(jasmine.objectContaining({ startMs: hitAt - ARROW_FLIGHT_SECONDS * 1000, hitMs: hitAt, to: { actorId: BEE, cell: null } }));
    expect(arrow(hitAt + 200)).toBeUndefined();
  });

  it('a monster swing leads its hit', () => {
    const b = solo();
    const bite = b.events.find((e) => e.actorId === BEE && e.action === 'attack')!;
    const bee = actor(b, BEE, at(b, bite.tick) - 100);
    expect(bee.anim.oneShot?.clip).toBe('Attack');
    expect(bee.anim.oneShot!.startedAtMs).toBe(at(b, bite.tick) - MONSTER_ATTACK_LEAD_MS);
  });

  it('a cast bar spans the cast start to its resolve', () => {
    const b = tiny([
      { tick: 2, actorId: 'a', action: 'cast_start', targetIds: ['b'], payload: { type: 'cast', skillId: 'fire_ball', resolvesAtTick: 6 } },
      { tick: 6, actorId: 'a', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId: 'fire_ball', damage: 30, hit: true } },
    ]);
    const a = actor(b, 'a', at(b, 4));
    expect(a.cast).toEqual({ startedAtMs: at(b, 2), endsAtMs: at(b, 6), skillId: 'fire_ball' });
    expect(a.anim.cast).toEqual({ startedAtMs: at(b, 2), endsAtMs: at(b, 6) });
    expect(actor(b, 'a', at(b, 6) + 1).cast).toBeNull();
  });

  it('an interrupted cast ends its cast bar at the interruption and says Interrupted!', () => {
    const b = tiny([
      { tick: 2, actorId: 'a', action: 'cast_start', targetIds: ['b'], payload: { type: 'cast', skillId: 'fire_blast', resolvesAtTick: 18 } },
      { tick: 5, actorId: 'a', action: 'cast_interrupted', targetIds: ['a'], payload: { type: 'cast_interrupted', skillId: 'fire_blast', cause: 'stun' } },
    ]);
    expect(actor(b, 'a', at(b, 4)).cast).toEqual(jasmine.objectContaining({ startedAtMs: at(b, 2), skillId: 'fire_blast' }));
    expect(actor(b, 'a', at(b, 5) + 1).cast).toBeNull();
    expect(actor(b, 'a', at(b, 5) + 1).anim.cast).toBeUndefined();
    const fb = projectArenaBattle(b, at(b, 5) + 10).feedback;
    expect(fb.map((f) => [f.targetId, f.text, f.style])).toEqual([['a', 'Interrupted!', 'miss']]);
  });

  const held = (from: number, to: number | null, cause = 'done'): Array<Partial<ArenaEvent> & { tick: number; actorId: string; action: string }> => [
    { tick: from, actorId: 'a', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId: 'blizzard', damage: 0, hit: true } },
    { tick: from, actorId: 'a', action: 'channel_start', targetIds: ['b'], payload: { type: 'channel', skillId: 'blizzard', groundId: 0, endsAtTick: from + 20 } },
    ...(to === null ? [] : [{ tick: to, actorId: 'a', action: 'channel_end', targetIds: ['a'], payload: { type: 'channel', skillId: 'blizzard', groundId: 0, cause } }]),
  ];
  it('a held skill empties its bar, with the casting pose, whenever the arena is opened', () => {
    for (const b of [tiny(held(2, 22)), tiny(held(2, null))]) {
      const fill = (tick: number) => castBarFill(actor(b, 'a', at(b, tick)).cast!, at(b, tick));
      expect(fill(2)).toBe(1);
      expect(fill(7)).toBeCloseTo(0.75, 5);
      expect(fill(21)).toBeCloseTo(0.05, 5);
      expect(actor(b, 'a', at(b, 12)).anim.cast).toEqual({ startedAtMs: at(b, 2), endsAtMs: at(b, 22) });
      expect(actor(b, 'a', at(b, 22) + 1).cast).toBeNull();
    }
    expect(castBarFill({ startedAtMs: 0, endsAtMs: 100, skillId: 'fire_ball' }, 25)).withContext('a cast fills it').toBe(0.25);
  });

  it('a held skill says Interrupted! only when someone else ended it', () => {
    const said = (cause: string) => { const b = tiny(held(2, 9, cause)); expect(actor(b, 'a', at(b, 9) + 1).cast).toBeNull(); return projectArenaBattle(b, at(b, 9) + 10).feedback.map((f) => f.text); };
    for (const cause of ['stun', 'silence', 'displaced']) expect(said(cause)).withContext(cause).toEqual(['Interrupted!']);
    for (const cause of ['death', 'done']) expect(said(cause)).withContext(cause).toEqual([]);
  });

  const spinning = (to: number | null, cause = 'done') => tiny([
    { tick: 2, actorId: 'a', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId: 'whirlwind', damage: 0, hit: true } },
    { tick: 2, actorId: 'a', action: 'channel_start', targetIds: ['b'], payload: { type: 'channel', skillId: 'whirlwind', groundId: 0, endsAtTick: 14 } },
    ...(to === null ? [] : [{ tick: to, actorId: 'a', action: 'channel_end', targetIds: ['a'], payload: { type: 'channel', skillId: 'whirlwind', groundId: 0, cause } }]),
  ]);
  it('Whirlwind turns three times, facing the foe again as each blow lands, with the blade held out', () => {
    for (const b of [spinning(14), spinning(null)]) {
      const rest = actor(b, 'a', at(b, 2) - 1).headingRad ?? Math.PI / 2;
      const turned = (now: number) => ((actor(b, 'a', now).headingRad ?? rest) - rest) / (2 * Math.PI);
      let before = 0;
      for (let ms = 50; ms < 6000; ms += 50) { const now = turned(at(b, 2) + ms); expect(now).withContext(`${ms}`).toBeGreaterThan(before); before = now; }
      for (const [tick, turns] of [[6, 1], [10, 2]]) expect(turned(at(b, tick))).toBeCloseTo(turns, 5);
      expect(turned(at(b, 14) - 1)).toBeCloseTo(3, 1);
      const held = (tick: number) => { const shot = actor(b, 'a', at(b, tick)).anim.oneShot!; expect(shot.clip).toBe('Attack'); return at(b, tick) - shot.startedAtMs; };
      expect(held(8)).toBeCloseTo(held(4), 5);
      expect(held(12)).toBeCloseTo(held(4), 5);
      expect(castBarFill(actor(b, 'a', at(b, 8)).cast!, at(b, 8))).toBeCloseTo(0.5, 5);
    }
    expect(spinTurns(0, 2000)).toBe(0);
  });
  it('Whirlwind cut short stops turning, and says so', () => {
    const b = spinning(9, 'stun'), rest = actor(b, 'a', at(b, 2) - 1).headingRad;
    expect(actor(b, 'a', at(b, 9) + 1).headingRad).toEqual(rest);
    expect(actor(b, 'a', at(b, 9) + 1).cast).toBeNull();
    expect(projectArenaBattle(b, at(b, 9) + 10).feedback.map((f) => f.text)).toEqual(['Interrupted!']);
  });

  it('inside Frost Heart the body stands still and every blow reads Immune', () => {
    const iced = { a: { hp: 100, sp: 10, statusEffects: [{ type: 'frost_heart', expiresAtTick: 12 }] } } as ArenaEvent['actorStates'];
    const b = tiny([
      { tick: 4, actorId: 'a', action: 'status_apply', targetIds: ['a'], payload: { type: 'status', statusId: 'frost_heart' }, actorStates: iced },
      { tick: 4, actorId: 'a', action: 'use_skill', targetIds: ['a'], payload: { type: 'action', skillId: 'frost_heart', damage: 0, hit: true }, actorStates: iced },
      { tick: 6, actorId: 'b', action: 'attack', targetIds: ['a'], payload: { type: 'action', damage: 0, hit: true, immune: true }, actorStates: iced },
    ]);
    expect(projectArenaBattle(b, at(b, 6) + 10).feedback.map((f) => [f.targetId, f.text, f.flash])).toEqual([['a', 'Immune', null]]);
    for (const now of [at(b, 4) + 100, at(b, 6) + 100]) expect(actor(b, 'a', now).anim).toEqual({ base: 'CombatIdle', freezeAtMs: at(b, 4) });
    expect(actor(b, 'a', at(b, 12) + 10).anim.freezeAtMs).withContext('the ice is gone').toBeUndefined();
  });

  it('a blow whose effects a boss does not suffer shows its damage and one Immune', () => {
    const b = tiny([
      { tick: 4, actorId: 'a', action: 'immune', targetIds: ['b'], payload: { type: 'immune', effect: 'stun', sourceSkillId: 'blow' } },
      { tick: 4, actorId: 'a', action: 'immune', targetIds: ['b'], payload: { type: 'immune', effect: 'push', sourceSkillId: 'blow' } },
      { tick: 4, actorId: 'a', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId: 'blow', damage: 30, hit: true } },
    ]);
    expect(projectArenaBattle(b, at(b, 4) + 10).feedback.map((f) => [f.targetId, f.text])).toEqual([['b', 'Immune'], ['b', '30']]);
  });

  it('a blocked Blink Strike is a Miss with no dash', () => {
    const b = tiny([
      { tick: 4, actorId: 'a', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId: 'blinkstrike', damage: 0, hit: false, reason: 'blink_blocked' } },
    ]);
    const now = at(b, 4) + 10;
    expect(projectArenaBattle(b, now).feedback.map((f) => [f.targetId, f.text])).toEqual([['b', 'Miss']]);
    const a = actor(b, 'a', now);
    expect([a.row, a.column, a.moving]).toEqual([5, 4, null]);
  });

  it('a parried blow and a wasted Execute say so, not Miss', () => {
    const b = tiny([
      { tick: 4, actorId: 'b', action: 'attack', targetIds: ['a'], payload: { type: 'action', damage: 0, hit: false, parried: true } },
      { tick: 4, actorId: 'a', action: 'reflect', targetIds: ['b'], payload: { type: 'action', skillId: 'riposte', damage: 12, damageType: 'physical', hit: true } },
      { tick: 8, actorId: 'a', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId: 'execute', damage: 0, hit: false, reason: 'too_healthy' } },
    ]);
    const said = (tick: number) => projectArenaBattle(b, at(b, tick) + 10).feedback.map((f) => [f.targetId, f.text]);
    expect(said(4)).toEqual([['a', 'Parry!'], ['b', '12']]);
    expect(said(8)).toContain(['b', 'Too healthy!']);
  });

  it('floating numbers: own side flashes white, the foe red, a crit is critical, a miss says Miss, a heal is green text', () => {
    const b = tiny([
      { tick: 2, actorId: 'b', action: 'attack', targetIds: ['a'], payload: { type: 'action', damage: 7, hit: true }, actorStates: hp('a', 93) },
      { tick: 3, actorId: 'a', action: 'attack', targetIds: ['b'], payload: { type: 'action', damage: 21, hit: true, crit: true }, actorStates: hp('b', 79) },
      { tick: 3, actorId: 'b', action: 'attack', targetIds: ['a'], payload: { type: 'action', damage: 0, hit: false } },
      { tick: 4, actorId: 'a', action: 'use_item', targetIds: ['a'], payload: { type: 'action', healAmount: 40 } },
    ]);
    const fb = projectArenaBattle(b, at(b, 4) + 10).feedback;
    expect(fb.map((f) => [f.targetId, f.text, f.style, f.flash])).toEqual([
      ['a', '7', 'character-damage', 'white'],
      ['b', '21', 'critical', 'red'],
      ['a', 'Miss', 'miss', null],
      ['a', '+40', 'heal', null],
    ]);
  });

  it('damage over time flashes by status: poison green, burn orange, bleed dark red', () => {
    const tick = (t: number, statusId: string, target: string) => ({ tick: t, actorId: target, action: 'status_tick', targetIds: [target], payload: { type: 'status', statusId, damage: 3 } });
    const b = tiny([tick(2, 'poison', 'b'), tick(2, 'burn', 'a'), tick(2, 'bleed', 'b')]);
    const fb = projectArenaBattle(b, at(b, 2) + 10).feedback;
    expect(fb.map((f) => [f.targetId, f.style, f.flash])).toEqual([['b', 'poison', 'green'], ['a', 'dot', 'orange'], ['b', 'bleed', 'darkred']]);
  });

  it('feedback expires after 1100 ms', () => {
    const b = tiny([{ tick: 2, actorId: 'a', action: 'attack', targetIds: ['b'], payload: { type: 'action', damage: 5, hit: true } }]);
    expect(projectArenaBattle(b, at(b, 2) + ARENA_FEEDBACK_MS - 1).feedback.length).toBe(1);
    expect(projectArenaBattle(b, at(b, 2) + ARENA_FEEDBACK_MS).feedback.length).toBe(0);
  });

  it('a hit taken plays a flinch', () => {
    const b = tiny([{ tick: 2, actorId: 'b', action: 'attack', targetIds: ['a'], payload: { type: 'action', damage: 5, hit: true } }]);
    expect(actor(b, 'a', at(b, 2) + 100).anim.hit?.startedAtMs).toBe(at(b, 2));
    expect(actor(b, 'a', at(b, 2) + CLIP_SECONDS.Damage2 * 1000 + 1).anim.hit).toBeUndefined();
  });

  it('a stunned actor holds the Stun pose frozen at the stun start', () => {
    const b = tiny([{ tick: 2, actorId: 'a', action: 'status_apply', targetIds: ['b'], payload: { type: 'status', statusId: 'stun' }, actorStates: { b: { hp: 100, sp: 10, statusEffects: [{ type: 'stun' }] } } }]);
    const foe = actor(b, 'b', at(b, 5));
    expect(foe.anim.oneShot).toEqual({ clip: 'Stun', startedAtMs: at(b, 2), speed: 1 });
    expect(foe.anim.freezeAtMs).toBe(at(b, 2));
  });

  it('Freeze only slows: the body keeps moving', () => {
    const b = tiny([{ tick: 3, actorId: 'a', action: 'status_apply', targetIds: ['b'], payload: { type: 'status', statusId: 'freeze' }, actorStates: { b: { hp: 100, sp: 10, statusEffects: [{ type: 'freeze' }] } } }]);
    expect(actor(b, 'b', at(b, 6)).anim.freezeAtMs).toBeUndefined();
    expect(actor(b, 'b', at(b, 6)).effects).toEqual([{ id: 'freeze', stacks: 1, sinceMs: at(b, 3), expiresAtMs: null }]);
  });

  it('Lifesteal: the green number is over whoever struck, not over the foe it came from', () => {
    const b = tiny([{ tick: 4, actorId: 'a', action: 'lifesteal', targetIds: ['b'], payload: { type: 'action', skillId: 'essence_lifesteal', healAmount: 7 } }]);
    expect(projectArenaBattle(b, at(b, 4) + 10).feedback.map((f) => [f.targetId, f.text, f.style])).toEqual([['a', '+7', 'heal']]);
  });

  it('an item that restores both shows the HP, then the SP', () => {
    const b = tiny([{ tick: 4, actorId: 'a', action: 'use_item', targetIds: ['a'], payload: { type: 'action', itemId: 'x', healAmount: 40, spGain: 12 } }]);
    expect(projectArenaBattle(b, at(b, 4) + 10).feedback.map((f) => f.text)).toEqual(['+40']);
    expect(projectArenaBattle(b, at(b, 4) + 400).feedback.map((f) => [f.text, f.style])).toEqual([['+40', 'heal'], ['+12 SP', 'sp']]);
  });

  it('the dead play Dead from their death and the battle reports a wipe when all of team a is down', () => {
    const b = tiny([
      { tick: 2, actorId: 'b', action: 'attack', targetIds: ['a'], payload: { type: 'action', damage: 100, hit: true }, actorStates: { ...hp('a', 0), ...hp('c', 50) } },
      { tick: 4, actorId: 'b', action: 'attack', targetIds: ['c'], payload: { type: 'action', damage: 50, hit: true }, actorStates: { ...hp('a', 0), ...hp('c', 0) } },
    ], { ally: true });
    expect(actor(b, 'a', at(b, 3)).anim.oneShot).toEqual({ clip: 'Dead', startedAtMs: at(b, 2), speed: 1 });
    expect(projectArenaBattle(b, at(b, 3)).wiped).toBeFalse();
    expect(projectArenaBattle(b, at(b, 4)).wiped).toBeTrue();
  });

  it('walking and fleeing pick the base loop', () => {
    const b = solo();
    const step = b.events.filter((e) => e.actorId === BEE && e.action === 'move')[2];
    expect(actor(b, BEE, at(b, step.tick) - 200).anim.base).toBe('Walk');
    const fled = { ...b, flee: { atMs: b.startAtMs + 2000 } };
    expect(actor(fled, 'char-self', fled.flee.atMs + 300).anim.base).toBe('Sprint');
    expect(projectArenaBattle(fled, fled.flee.atMs + 1).ended).toBeTrue();
    expect(projectArenaBattle(b, b.endAtMs - 1).ended).toBeFalse();
  });
});

describe('flashColor', () => {
  it('maps team and status to a colour', () => {
    expect(flashColor({ action: 'attack' }, true)).toBe('white');
    expect(flashColor({ action: 'attack' }, false)).toBe('red');
    expect(flashColor({ action: 'status_tick', status: 'poison' }, true)).toBe('green');
    expect(flashColor({ action: 'status_tick', status: 'burn' }, false)).toBe('orange');
    expect(flashColor({ action: 'status_tick', status: 'bleed' }, false)).toBe('darkred');
  });

  it('a splash hit shows its number and a flinch on the foe it reached', () => {
    const b = tiny([
      { tick: 4, actorId: 'a', targetIds: ['b'], action: 'use_skill', payload: { type: 'action', skillId: 'heavy_swing', damage: 30, hit: true } },
      { tick: 4, actorId: 'a', targetIds: ['c'], action: 'splash', payload: { type: 'action', skillId: 'heavy_swing', damage: 28, hit: true } },
    ], { ally: true });
    // A second monster next to the swordsman (the helper's third actor, made a foe).
    Object.assign(b.actors[2], { team: 'b', kind: 'monster', monsterId: 'mon_slime', start: { row: 4, column: 5 } });
    const frame = projectArenaBattle(b, b.startAtMs + 4 * 500 + 10);
    expect(frame.feedback.map((f) => [f.targetId, f.text])).toEqual([['b', '30'], ['c', '28']]);
    expect(frame.actors.find((x) => x.id === 'c')!.anim.hit).toBeTruthy();
  });

  it('a monster preparing to escape shows the cast bar without a casting pose, then runs off the far side', () => {
    const b = tiny([
      { tick: 4, actorId: 'b', action: 'flee_start', targetIds: ['b'], payload: { type: 'flee', resolvesAtTick: 20 } },
      { tick: 20, actorId: 'b', action: 'flee_success', targetIds: ['b'], payload: { type: 'flee', chancePercent: 35 } },
    ]);
    const preparing = actor(b, 'b', at(b, 10));
    expect(preparing.cast).toEqual({ startedAtMs: at(b, 4), endsAtMs: at(b, 20), skillId: 'flee' });
    expect(preparing.anim.cast).toBeUndefined();
    expect(preparing.fleeing).toBeNull();
    const gone = actor(b, 'b', at(b, 22));
    expect(gone.cast).toBeNull();
    expect(gone.fleeing).toEqual({ sinceMs: at(b, 20) });
    expect(gone.anim.base).toBe('Sprint');
    expect(gone.column).toBeGreaterThan(9);
    expect(gone.deadAtMs).toBeNull();
  });
});

describe('an invisible fighter', () => {
  const on = [{ type: 'invisible', expiresAtTick: 20 }];
  const state = (statusEffects: any[]) => ({ b: { hp: 90, sp: 10, statusEffects }, a: { hp: 90, sp: 10, statusEffects } });
  const events = [
    { tick: 4, actorId: 'b', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId: 'shadow_step', hit: true }, actorStates: state(on) },
    { tick: 8, actorId: 'b', action: 'status_tick', targetIds: ['b'], payload: { type: 'status', statusId: 'poison', damage: 7 }, actorStates: state(on) },
    { tick: 20, actorId: 'b', action: 'status_expire', targetIds: ['b'], payload: { type: 'status', statusId: 'invisible' }, actorStates: state([]) },
  ] as unknown as Ev[];
  const frameAt = (selfId: string, tick: number, ms = 60) => { const b = { ...tiny(events), selfId }; return projectArenaBattle(b, at(b, tick) + ms); };
  const see = (selfId: string, tick: number) => frameAt(selfId, tick).actors.map((a) => a.veil?.hidden);

  it('is see-through for its own side and gone for the other', () => {
    expect(see('a', 3)).toEqual([undefined, undefined]);
    expect(see('a', 5)).toEqual([false, true]);
    expect(see('b', 5)).toEqual([true, false]);
    expect(see('', 5)).withContext('a spectator takes no side').toEqual([false, false]);
    expect(see('a', 21)).toEqual([undefined, undefined]);
  });

  it('gives nothing away: no number, no aura, no effect on it; the puff it vanished in still shows', () => {
    const onB = (selfId: string, tick: number) => { const f = frameAt(selfId, tick); return { numbers: f.feedback.filter((x) => x.targetId === 'b').length, cues: f.vfx.filter((c) => c.to.actorId === 'b').length, auras: f.actors[1].effects?.length ?? 0 }; };
    expect(onB('b', 8).numbers).toBe(1);
    expect(onB('b', 8).auras).toBe(1);
    expect(onB('a', 4).cues).toBeGreaterThan(0);
    expect(onB('a', 8)).toEqual({ numbers: 0, cues: 0, auras: 0 });
    expect(onB('a', 20).cues).withContext('it comes back in smoke').toBeGreaterThan(0);
  });
});
