import type { ArenaActorDef, ArenaBattle, ArenaEvent } from '../arena.types';
import { PARRY_VFX, RIPOSTE_VFX, SKILL_VFX, TOURNAMENT_BOMB_BLAST, TOURNAMENT_BOMB_THROW, VFX_METEOR_MS, VFX_TRAVEL_MS, VFX_WARN_MS } from './vfx-recipes';
import { areaCells, bombBlink, tournamentBombs, vfxAt, vfxSeed, type VfxCue } from './vfx-projection';

type Ev = Partial<ArenaEvent> & { tick: number; actorId: string; action: string };
const START = 100_000, at = (tick: number) => START + tick * 500;
function battle(events: Ev[], over: { a?: Partial<ArenaActorDef>; b?: Partial<ArenaActorDef>; flee?: ArenaBattle['flee'] } = {}): ArenaBattle {
  const unit = (id: string, team: 'a' | 'b', column: number, more: Partial<ArenaActorDef> = {}): ArenaActorDef => ({ id, team, kind: team === 'a' ? 'character' : 'monster', name: id, start: { row: 5, column }, maxHp: 100, maxSp: 10, hp: 100, sp: 10, monsterId: team === 'b' ? 'mon_slime' : null, look: null, attackStyle: 'melee', moveSpeed: 100, ...more });
  return { id: 't', startAtMs: START, endAtMs: START + 60_000, tickMs: 500, flee: over.flee ?? null, outcome: null, selfId: 'a', mapId: 'map_green_grounds_0', actors: [unit('a', 'a', 1, over.a), unit('b', 'b', 5, over.b), unit('c', 'a', 1)], events: events.map((e) => ({ targetIds: [], payload: {}, ...e })) as ArenaEvent[] };
}
const cast = (skillId: string, from: number, to: number, hit = true): Ev[] => [
  { tick: from, actorId: 'a', action: 'cast_start', targetIds: ['b'], payload: { type: 'cast', skillId, resolvesAtTick: to } },
  { tick: to, actorId: 'a', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId, damage: 9, hit } },
];
const of = <T extends VfxCue['type']>(b: ArenaBattle, now: number, type: T) => vfxAt(b, now).filter((c): c is Extract<VfxCue, { type: T }> => c.type === type);
const casting = (b: ArenaBattle, now: number) => of(b, now, 'piece').filter((c) => c.casting).length;

describe('vfxAt', () => {
  it('a spell: prepared in the hand, launched early, landing exactly on the damage', () => {
    const b = battle(cast('fire_ball', 2, 6));
    expect(casting(b, at(2) - 1)).toBe(0);
    expect(casting(b, at(4))).toBeGreaterThan(0);
    const launch = at(6) - VFX_TRAVEL_MS;
    expect(of(b, launch - 1, 'travel').length).toBe(0);
    expect(of(b, launch, 'travel')[0]).toEqual(jasmine.objectContaining({ startMs: launch, hitMs: at(6), endMs: at(6), from: { actorId: 'a', cell: null }, to: { actorId: 'b', cell: null } }));
    expect(casting(b, launch + 1)).withContext('the hand is empty once the ball has left').toBe(0);
    expect(of(b, at(6) - 1, 'piece').length).withContext('no impact before the hit').toBe(0);
    expect(of(b, at(6), 'piece').some((c) => c.to.actorId === 'b')).toBeTrue();
    expect(of(b, at(6), 'travel').length).toBe(0);
  });

  it('a soul comes to its keeper from who fell, and leaves the cast in the hand', () => {
    const [start, end] = cast('fire_ball', 2, 8);
    const b = battle([start, { tick: 4, actorId: 'a', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId: 'necromastery', damage: 0, hit: true, reaction: true } }, end]);
    expect(of(b, at(4) - 1, 'travel').length).withContext('nothing is thrown').toBe(0);
    expect(of(b, at(4) + 100, 'travel')[0]).toEqual(jasmine.objectContaining({ from: { actorId: 'b', cell: null }, to: { actorId: 'a', cell: null } }));
    expect(casting(b, at(4) + 100)).toBe(casting(battle([start, end]), at(4) + 100));
  });

  it('a charge raises dust on each cell as it runs over it', () => {
    const b = battle([
      { tick: 6, actorId: 'a', action: 'move', targetIds: ['b'], payload: { type: 'move', from: { row: 5, column: 1 }, to: { row: 5, column: 4 }, reason: 'charge', sourceSkillId: 'shield_charge' } },
      { tick: 6, actorId: 'a', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId: 'shield_charge', damage: 9, hit: true } },
    ]);
    const dust = (now: number) => of(b, now, 'piece').filter((c) => c.to.cell).map((c) => c.to.cell!.column);
    expect(dust(at(6) - 230)).toEqual([]);
    expect(dust(at(6) - 200)).toEqual([1]);
    expect(dust(at(6) - 1)).toEqual([1, 2, 3]);
    expect(of(b, at(6), 'piece').filter((c) => c.to.actorId === 'b').length).toBe(SKILL_VFX['shield_charge'].impact!.length);
  });

  it('Provoke on someone no skill touches is a small puff on them, not the whole shout again', () => {
    const b = battle([{ tick: 6, actorId: 'a', action: 'splash', targetIds: ['b'], payload: { type: 'action', skillId: 'provoke', damage: 0, hit: true, immune: true, reason: 'no_effect' } }]);
    expect(of(b, at(6), 'piece').filter((c) => c.to.actorId === 'b').map((c) => c.piece)).toEqual([...(SKILL_VFX['provoke'].splash ?? [])]);
    expect((SKILL_VFX['provoke'].splash ?? []).some((piece) => piece.kind === 'ring')).toBeFalse();
  });

  it('Guardian Link: a line from whoever was hit to the guard', () => {
    const b = battle([{ tick: 6, actorId: 'c', action: 'damage_shared', targetIds: ['a'], payload: { type: 'action', skillId: 'guardian_link', damage: 9, damageType: 'pure', hit: true } }]);
    const line = of(b, at(6), 'piece').find((c) => c.piece.kind === 'bolt')!;
    expect([line.from!.actorId, line.to.actorId]).toEqual(['c', 'a']);
  });

  it('a projectile never leaves before the cast started', () => {
    const b = battle(cast('fire_ball', 6, 6.4));
    expect(of(b, at(6) - 1, 'travel').length).toBe(0);
    expect(of(b, at(6) + 100, 'travel').length).toBe(1);
  });

  it('Moonhush shows the silence only when it lands', () => {
    const silence = (events: Ev[]) => of(battle(events), at(6) + 300, 'piece').filter((c) => (c.piece as { tile?: string }).tile === 'silence').length;
    const moonhush = cast('monster_skill_moonhush', 2, 6);
    expect(silence(moonhush)).toBe(0);
    expect(silence([...moonhush, { tick: 6, actorId: 'a', action: 'status_apply', targetIds: ['b'], payload: { type: 'status', statusId: 'silence', sourceSkillId: 'monster_skill_moonhush' } }])).toBe(1);
  });

  it('a parried blow sparks on whoever parried, and comes back on whoever struck', () => {
    const kinds = (events: Ev[], who: string) => of(battle(events), at(6), 'piece').filter((c) => c.to.actorId === who).map((c) => c.piece);
    const blow = (payload: object): Ev => ({ tick: 6, actorId: 'b', action: 'attack', targetIds: ['a'], payload: { type: 'action', damage: 0, hit: false, ...payload } });
    const back: Ev = { tick: 6, actorId: 'a', action: 'reflect', targetIds: ['b'], payload: { type: 'action', skillId: 'riposte', damage: 9, damageType: 'physical', hit: true } };
    expect(kinds([blow({ parried: true }), back], 'a')).toEqual([...PARRY_VFX]);
    expect(kinds([blow({ parried: true }), back], 'b')).toEqual([...RIPOSTE_VFX]);
    // Taking the stance is the stance alone: nothing is given back yet.
    const taken: Ev[] = [{ tick: 6, actorId: 'a', action: 'use_skill', targetIds: ['a'], payload: { type: 'action', skillId: 'riposte', hit: true, damage: 0 } },
      { tick: 6, actorId: 'a', action: 'status_apply', targetIds: ['a'], payload: { type: 'status', statusId: 'riposte', sourceSkillId: 'riposte' } }];
    expect(kinds(taken, 'a')).toEqual([...SKILL_VFX['riposte'].impact!]);
    expect(kinds([blow({})], 'a').map((piece) => piece.kind)).withContext('a miss is the swing alone').toEqual(['slash']);
  });

  it('an Execute on someone too healthy is a cut and nothing else', () => {
    const [start, end] = cast('execute', 0, 6, false);
    const seen = (reason?: string) => of(battle([start, { ...end, payload: { ...end.payload, hit: !reason, ...(reason ? { reason } : {}) } }]), at(6), 'piece').map((c) => c.piece.kind);
    expect(new Set(seen('too_healthy'))).toEqual(new Set(['slash']));
    expect(new Set(seen()).size).toBeGreaterThan(2);
  });

  describe('what crosses the grid cell by cell', () => {
    const cells = [2, 3, 4, 5].map((column) => ({ row: 5, column }));
    const shot = (end: number | null): Ev[] => [
      { tick: 6, actorId: 'a', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId: 'piercing_shot', damage: 0, hit: true } },
      { tick: 6, actorId: 'a', action: 'projectile_start', payload: { type: 'projectile', projectileId: 0, skillId: 'piercing_shot', from: { row: 5, column: 1 }, cells, nextCellTick: 7 } },
      ...(end === null ? [] : [{ tick: end, actorId: 'a', action: 'projectile_end', payload: { type: 'projectile', projectileId: 0, skillId: 'piercing_shot' } }]),
    ];
    const flying = (b: ArenaBattle, now: number) => of(b, now, 'travel');

    it('one step a tick, on each cell at the tick the server puts it there, whenever the arena is opened', () => {
      expect(flying(battle(shot(10)), at(6) - 1)).toEqual([]);
      cells.forEach((cell, i) => {
        const now = flying(battle(shot(10)), at(6 + i) + 250);
        expect(now.map((c) => [c.startMs, c.hitMs, c.to])).withContext(`step ${i}`).toEqual([[at(6 + i), at(7 + i), { actorId: null, cell }]]);
        expect(now[0].from).toEqual(i ? { actorId: null, cell: cells[i - 1] } : { actorId: 'a', cell: { row: 5, column: 1 } });
      });
      expect(flying(battle(shot(10)), at(10))).toEqual([]);
    });

    it('a fight that ends takes it out of the air; one the log has not ended yet flies on, never past the battle', () => {
      expect(flying(battle(shot(8)), at(8))).toEqual([]);
      expect(flying(battle(shot(null)), at(9) + 100).length).toBe(1);
      expect(flying({ ...battle(shot(null)), endAtMs: at(8) }, at(8))).toEqual([]);
    });

    it('nobody is hit as it leaves: the blow shows on each foe it goes through', () => {
      const hit: Ev = { tick: 9, actorId: 'a', action: 'splash', targetIds: ['b'], payload: { type: 'action', skillId: 'piercing_shot', projectileId: 0, damage: 9, hit: true } };
      const onFoe = (tick: number) => of(battle([...shot(10), hit]), at(tick), 'piece').filter((c) => c.to.actorId === 'b').length;
      expect(onFoe(6)).toBe(0);
      expect(onFoe(9)).toBeGreaterThan(0);
    });
  });

  it('Arrow Rain comes down on all nine cells, landing on the hit', () => {
    const b = battle(cast('arrow_rain', 0, 6)), falling = of(b, at(6) - 50, 'travel');
    expect(falling.map((c) => c.to.cell)).toEqual(areaCells({ row: 5, column: 5 }, 1));
    expect(falling.every((c) => c.hitMs === at(6))).toBeTrue();
    expect(of(b, at(6), 'travel')).toEqual([]);
  });

  describe('what a skill leaves on the ground', () => {
    const cells = [4, 5, 6].map((row) => ({ row, column: 2 }));
    const wall = (tick: number, expiresAtTick: number, groundId = 0): Ev => ({ tick, actorId: 'a', action: 'ground_start', payload: { type: 'ground', groundId, skillId: 'fire_wall', cells, expiresAtTick } });
    const gone = (tick: number, groundId = 0): Ev => ({ tick, actorId: 'a', action: 'ground_end', payload: { type: 'ground', groundId, skillId: 'fire_wall' } });
    const fires = (b: ArenaBattle, now: number) => of(b, now, 'piece').filter((c) => c.piece.kind === 'blaze').map((c) => c.to);

    it('the wall stands on its three cells from its first tick to its last, whenever the arena is opened', () => {
      const events = [wall(6, 22), gone(22)];
      expect(fires(battle(events), at(6) - 1)).toEqual([]);
      for (const now of [at(6), at(13) + 137, at(22) - 1]) expect(fires(battle(events), now)).withContext(`opened at ${now}`).toEqual(cells.map((cell) => ({ actorId: null, cell })));
      expect(fires(battle(events), at(22))).toEqual([]);
    });

    it('a storm: its nine cells and the busy hands of its caster, whenever the arena is opened, until it is let go', () => {
      const nine = areaCells({ row: 5, column: 5 }, 1);
      const storm = (end: number | null): Ev[] => [
        { tick: 6, actorId: 'a', action: 'ground_start', payload: { type: 'ground', groundId: 0, skillId: 'blizzard', cells: nine, expiresAtTick: 26 } },
        { tick: 6, actorId: 'a', action: 'channel_start', targetIds: ['b'], payload: { type: 'channel', skillId: 'blizzard', groundId: 0, endsAtTick: 26 } },
        ...(end === null ? [] : [{ tick: end, actorId: 'a', action: 'channel_end', targetIds: ['a'], payload: { type: 'channel', skillId: 'blizzard', groundId: 0, cause: 'stun' } }, { tick: end, actorId: 'a', action: 'ground_end', payload: { type: 'ground', groundId: 0, skillId: 'blizzard' } }]),
      ];
      const snow = (b: ArenaBattle, now: number) => of(b, now, 'piece').filter((c) => c.piece.kind === 'flurry').length;
      const hands = (b: ArenaBattle, now: number) => of(b, now, 'piece').filter((c) => c.piece.kind === 'gather' && c.to.actorId === 'a').length;
      for (const [end, last] of [[26, 26], [null, 26], [13, 13]] as Array<[number | null, number]>) {
        const b = battle(storm(end));
        for (const now of [at(6), at(10) + 137, at(last) - 1]) expect([snow(b, now), hands(b, now)]).withContext(`end ${end}, opened at ${now}`).toEqual([9, 1]);
        expect([snow(b, at(last)), hands(b, at(last))]).toEqual([0, 0]);
      }
    });

    it('a wall taken away early goes then; one the log has not ended yet stands until its time, never past the battle', () => {
      expect(fires(battle([wall(6, 22), gone(12)]), at(12))).toEqual([]);
      expect(fires(battle([wall(6, 22, 1), gone(12, 0)]), at(20)).length).withContext('the end of another one').toBe(3);
      const open = battle([wall(6, 22)]);
      expect(fires(open, at(22) - 1).length).toBe(3);
      expect(fires(open, at(22))).toEqual([]);
      expect(fires({ ...open, endAtMs: at(10) }, at(10))).toEqual([]);
    });
  });

  it('Blink leaves light where the caster stood and opens it where it lands', () => {
    const from = { row: 5, column: 1 }, to = { row: 0, column: 9 };
    const b = battle([
      { tick: 4, actorId: 'a', action: 'move', targetIds: ['a'], payload: { type: 'move', from, to, reason: 'blink' } },
      { tick: 4, actorId: 'a', action: 'use_skill', targetIds: ['a'], payload: { type: 'action', skillId: 'blink', damage: 0, hit: true } },
    ]);
    const cues = of(b, at(4) + 10, 'piece');
    expect(cues.some((c) => c.to.cell?.column === from.column)).withContext('where it stood').toBeTrue();
    expect(cues.some((c) => c.to.actorId === 'a' && c.to.cell === null)).withContext('on the caster itself').toBeTrue();
  });

  it('an arrow that misses flies past and marks nobody', () => {
    const shot = (hit: boolean) => battle([{ tick: 4, actorId: 'a', action: 'attack', targetIds: ['b'], payload: { type: 'action', hit, damage: hit ? 5 : 0 } }], { a: { attackStyle: 'bow' } });
    expect(of(shot(true), at(4) + 50, 'travel').length).toBe(0);
    expect(of(shot(true), at(4) + 50, 'piece').length).toBeGreaterThan(0);
    expect(of(shot(false), at(4) + 50, 'travel')[0].miss).toBeTrue();
    expect(of(shot(false), at(4) + 50, 'piece').length).toBe(0);
  });

  it('Fire Blast warns the 3x3 around the target for a second, clipped at the edge of the field', () => {
    const b = battle(cast('fire_blast', 1, 8));
    expect(of(b, at(8) - VFX_WARN_MS - 1, 'warn').length).toBe(0);
    expect(of(b, at(8) - 10, 'warn')[0].cells.length).toBe(9);
    expect(of(b, at(8) - 10, 'warn')[0].cells).toContain({ row: 5, column: 5 });
    expect(of(b, at(8) - 10, 'travel')[0].startMs).toBe(at(8) - VFX_METEOR_MS);
    expect(of(b, at(8), 'warn').length).toBe(0);
    expect(new Set(of(b, at(8) + 10, 'piece').filter((c) => c.to.cell).map((c) => JSON.stringify(c.to.cell))).size).toBe(9);
    const corner = battle(cast('fire_blast', 1, 8), { b: { start: { row: 0, column: 9 } } });
    expect(of(corner, at(8) - 10, 'warn')[0].cells.length).toBe(4);
    expect(areaCells({ row: 0, column: 9 }, 1).length).toBe(4);
  });

  it('Ground Slam is centred on the caster', () => {
    const b = battle(cast('monster_skill_stun', 1, 6));
    expect(of(b, at(6) - 10, 'warn')[0].cells).toContain({ row: 5, column: 0 });
    expect(of(b, at(6) - 10, 'warn')[0].cells).not.toContain({ row: 5, column: 5 });
  });

  it('a splash hits its own target', () => {
    const b = battle([{ tick: 3, actorId: 'a', action: 'splash', targetIds: ['c'], payload: { type: 'action', skillId: 'fire_blast', damage: 4, hit: true } }]);
    expect(of(b, at(3) + 10, 'piece').every((c) => c.to.actorId === 'c')).toBeTrue();
    expect(of(b, at(3) + 10, 'piece').length).toBeGreaterThan(0);
  });

  it('an interrupted cast ends in smoke, with no projectile and no area', () => {
    const b = battle([cast('fire_blast', 1, 8)[0], { tick: 5, actorId: 'a', action: 'cast_fizzle', targetIds: ['a'] }]);
    expect(casting(b, at(4))).toBeGreaterThan(0);
    expect(of(b, at(5) + 10, 'piece').some((c) => c.color === 'smoke')).toBeTrue();
    expect(vfxAt(b, at(8) - 100)).toEqual([]);
  });

  it('a cast still open (the tournament hides the future) keeps preparing and warning, and stops at its time', () => {
    const b = battle([cast('fire_blast', 1, 8)[0]]);
    expect(casting(b, at(6))).toBeGreaterThan(0);
    expect(casting(b, at(8) - VFX_METEOR_MS)).withContext('thrown, even if the hit is not known yet').toBe(0);
    expect(of(b, at(8) - 10, 'warn').length).toBe(1);
    expect(of(b, at(8) - 10, 'travel').length).toBe(0);
    expect(vfxAt(b, at(8))).toEqual([]);
  });

  it('items: drunk by oneself, thrown as a bottle to someone else', () => {
    const use = (target: string) => battle([{ tick: 5, actorId: 'a', action: 'use_item', targetIds: [target], payload: { type: 'action', itemId: 'pot_hp_small', healAmount: 9 } }]);
    expect(of(use('a'), at(5) - 100, 'travel').length).toBe(0);
    expect(of(use('a'), at(5) - 100, 'piece').some((c) => c.piece.kind === 'sprite' && c.piece.tile === 'bottle')).toBeTrue();
    expect(of(use('c'), at(5) - 100, 'travel')[0].to.actorId).toBe('c');
    expect(of(use('c'), at(5) + 10, 'piece').every((c) => c.to.actorId === 'c')).toBeTrue();
  });

  it('a pushed target is hit where it stood, not where it landed', () => {
    const b = battle([
      { tick: 4, actorId: 'a', action: 'move', targetIds: ['b'], payload: { type: 'move', reason: 'push', from: { row: 5, column: 5 }, to: { row: 5, column: 7 } }, actorStates: { b: { hp: 90, sp: 0, position: { row: 5, column: 7 } } } },
      { tick: 4, actorId: 'a', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId: 'violent_shot', damage: 10, hit: true } },
    ], { a: { attackStyle: 'bow' } });
    expect(of(b, at(4) - 50, 'travel')[0].to.cell).toEqual({ row: 5, column: 5 });
  });

  it('a pull draws the silk from the puller to whom it drags', () => {
    const b = battle([{ tick: 4, actorId: 'b', action: 'move', targetIds: ['a'], payload: { type: 'move', reason: 'pull', sourceSkillId: 'monster_skill_silk_snare', from: { row: 5, column: 1 }, to: { row: 5, column: 4 } } }]);
    const bolt = of(b, at(4) + 10, 'piece').find((c) => c.piece.kind === 'bolt')!;
    expect([bolt.from.actorId, bolt.to.actorId]).toEqual(['b', 'a']);
  });

  it('a passive that lands two statuses with one blow shows its moment once', () => {
    const status = (statusId: string, tick = 4): Ev => ({ tick, actorId: 'b', action: 'status_apply', targetIds: ['a'], payload: { type: 'status', statusId, sourceSkillId: 'monster_skill_flaming_pound' } });
    const count = (events: Ev[]) => of(battle(events), at(4) + 10, 'piece').filter((c) => c.piece.kind === 'flash').length;
    expect(count([status('burn'), status('heavy_slow')])).toBe(1);
    expect(count([status('burn')])).toBe(1);
  });

  it('Lifesteal: the drops fly from the wound back to whoever struck', () => {
    const b = battle([{ tick: 6, actorId: 'a', action: 'lifesteal', targetIds: ['b'], payload: { type: 'action', skillId: 'essence_lifesteal', healAmount: 5 } }]);
    const [drops] = of(b, at(6) + 100, 'travel');
    expect([drops.from.actorId, drops.to.actorId]).toEqual(['b', 'a']);
    expect(of(b, at(6) + 450, 'piece').every((c) => c.to.actorId === 'a')).toBeTrue();
  });

  it('Reaper: life comes back from the one it brought down, and only then', () => {
    const blow: Ev = { tick: 6, actorId: 'a', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId: 'reaper', damage: 9, hit: true } };
    const kill: Ev = { tick: 6, actorId: 'a', action: 'lifesteal', targetIds: ['b'], payload: { type: 'action', skillId: 'reaper', healAmount: 15 } };
    expect(of(battle([blow]), at(6) + 100, 'travel').length).toBe(0);
    const [life] = of(battle([blow, kill]), at(6) + 100, 'travel');
    expect([life.from.actorId, life.to.actorId]).toEqual(['b', 'a']);
    const onSelf = (events: Ev[]) => of(battle(events), at(6) + 450, 'piece').filter((c) => c.to.actorId === 'a').length;
    expect(onSelf([blow, kill])).toBeGreaterThan(onSelf([blow]));
  });

  it('Opening Spear shows on the blow it made special, and on no other', () => {
    const spears = (payload: object) => of(battle([{ tick: 6, actorId: 'a', action: 'attack', targetIds: ['b'], payload: { type: 'action', damage: 9, hit: true, ...payload } }]), at(6), 'piece').filter((c) => (c.piece as { tile?: string }).tile === 'shard').length;
    expect(spears({ procSkillId: 'essence_opening_spear' })).toBe(1);
    expect(spears({})).toBe(0);
  });

  it('Spines throws quills into the attacker; an ordinary reflection keeps its mirror flash', () => {
    const kinds = (payload: object) => of(battle([{ tick: 6, actorId: 'b', action: 'reflect', targetIds: ['a'], payload: { type: 'action', damage: 9, hit: true, ...payload } }]), at(6), 'piece').map((c) => (c.piece as { tile?: string }).tile ?? c.piece.kind);
    expect(kinds({ skillId: 'monster_skill_spines', damageType: 'pure' })).toContain('stinger');
    expect(kinds({ damageType: 'physical' })).toEqual(['bolt', 'spark']);
  });

  it('something unknown still shows: plain hit, nothing thrown, no error', () => {
    const b = battle([
      { tick: 4, actorId: 'a', action: 'use_skill', targetIds: ['b'], payload: { type: 'action', skillId: 'not_made_yet', damage: 10, hit: true } },
      { tick: 8, actorId: 'a', action: 'status_tick', targetIds: ['b'], payload: { statusId: 'not_made_yet', damage: 1 } },
      { tick: 9, actorId: 'zz', action: 'attack', targetIds: ['b'], payload: { hit: true } },
      { tick: 10, actorId: 'a', action: 'what', targetIds: [] },
    ]);
    expect(vfxAt(b, at(4) + 10).length).toBeGreaterThan(0);
    expect(vfxAt(b, at(10) + 10)).toEqual([]);
  });

  it('nothing starts after a flee, and the same moment always gives the same effects', () => {
    const b = battle(cast('fire_ball', 2, 6), { flee: { actorId: 'a', atMs: at(4) } as ArenaBattle['flee'] });
    expect(vfxAt(b, at(6) + 10)).toEqual([]);
    expect(vfxAt(battle(cast('fire_ball', 2, 6)), at(6) + 20)).toEqual(vfxAt(battle(cast('fire_ball', 2, 6)), at(6) + 20));
    expect(vfxSeed('a')).not.toBe(vfxSeed('b'));
  });

  describe('bombs from the stands (tournament sudden death)', () => {
    const land = (tick: number, cell: { row: number; column: number }, explodesAtTick: number, bombId = 0): Ev =>
      ({ tick, actorId: 'stadium', action: 'tournament_bomb_land', targetIds: [], payload: { type: 'action', bombId, cell, explodesAtTick } });
    const blow = (tick: number, who: string, cell: { row: number; column: number }, bombId = 0): Ev =>
      ({ tick, actorId: who, action: 'tournament_bomb_explode', targetIds: [who], payload: { type: 'action', bombId, cell, damage: 350, damageType: 'pure' } });
    const fuses = (b: ArenaBattle, now: number) => of(b, now, 'piece').filter((c) => c.piece.kind === 'bomb');

    it('is thrown in an arc from the nearest stand onto its cell, landing on the event', () => {
      const right = battle([land(10, { row: 2, column: 7 }, 16)]);
      const flying = of(right, at(10) - 100, 'travel');
      expect(flying.length).toBe(1);
      expect(flying[0]).toEqual(jasmine.objectContaining({ travel: TOURNAMENT_BOMB_THROW, hitMs: at(10), endMs: at(10), to: { actorId: null, cell: { row: 2, column: 7 } } }));
      expect(flying[0].startMs).toBe(at(10) - TOURNAMENT_BOMB_THROW.ms!);
      expect(flying[0].from.actorId).toBeNull();
      expect(flying[0].from.cell!.row).toBe(2);
      expect(flying[0].from.cell!.column).withContext('the right-hand stand').toBeGreaterThan(9);
      const left = of(battle([land(10, { row: 8, column: 2 }, 16)]), at(10) - 100, 'travel')[0];
      expect(left.from.cell!.column).withContext('the left-hand stand').toBeLessThan(0);
      expect(of(right, at(10), 'travel').length).toBe(0);
    });

    it('sits on its cell blinking, its 3x3 marked on the ground, until it blows', () => {
      const b = battle([land(10, { row: 2, column: 7 }, 16)]);
      expect(fuses(b, at(10) - 1).length).toBe(0);
      expect(fuses(b, at(13))).toEqual([jasmine.objectContaining({ startMs: at(10), endMs: at(16), to: { actorId: null, cell: { row: 2, column: 7 } } })]);
      const mark = of(b, at(13), 'warn');
      expect(mark.length).toBe(1);
      expect(mark[0]).toEqual(jasmine.objectContaining({ startMs: at(10), endMs: at(16) }));
      expect(mark[0].cells.length).toBe(9);
      expect(mark[0].cells).toContain({ row: 1, column: 8 });
      expect(fuses(b, at(16)).length).toBe(0);
      expect(of(b, at(16), 'warn').length).toBe(0);
      expect(of(battle([land(10, { row: 0, column: 0 }, 16)]), at(13), 'warn')[0].cells.length).withContext('clipped at the corner').toBe(4);
    });

    it('blows up once per bomb, however many fighters it hits', () => {
      const impact = TOURNAMENT_BOMB_BLAST.impact!.length, area = TOURNAMENT_BOMB_BLAST.area!.pieces.length;
      const blasts = (b: ArenaBattle) => of(b, at(16) + 10, 'piece');
      const one = battle([land(10, { row: 5, column: 4 }, 16), blow(16, 'a', { row: 5, column: 4 }), blow(16, 'b', { row: 5, column: 4 }), blow(16, 'c', { row: 5, column: 4 })]);
      expect(blasts(one).length).toBe(impact + 9 * area);
      expect(blasts(one).filter((c) => !c.to.actorId && c.to.cell!.row === 5 && c.to.cell!.column === 4).length).toBeGreaterThanOrEqual(impact);
      const two = battle([land(10, { row: 5, column: 4 }, 16), land(11, { row: 0, column: 0 }, 16, 1), blow(16, 'a', { row: 5, column: 4 }), blow(16, 'b', { row: 5, column: 4 }), blow(16, 'c', { row: 0, column: 0 }, 1)]);
      expect(blasts(two).length).toBe(2 * impact + (9 + 4) * area);
    });

    it('blows up at its time even when it hits nobody', () => {
      const impact = TOURNAMENT_BOMB_BLAST.impact!.length, area = TOURNAMENT_BOMB_BLAST.area!.pieces.length;
      const b = battle([land(10, { row: 8, column: 8 }, 16)]);
      expect(of(b, at(16) - 10, 'piece').filter((c) => c.piece.kind !== 'bomb').length).toBe(0);
      expect(of(b, at(16) + 10, 'piece').length).toBe(impact + 9 * area);
      expect(tournamentBombs(b)).toEqual([jasmine.objectContaining({ bombId: 0, explodesAtTick: 16, untilTick: 16, blasts: true })]);
    });

    it('a bomb timed after the end of the match never blows, and leaves with the end', () => {
      const ko: Ev = { tick: 12, actorId: 'a', action: 'ko', targetIds: ['b'], payload: {}, actorStates: { b: { hp: 0, sp: 0 } } };
      const b = battle([land(10, { row: 8, column: 8 }, 16), ko]);
      expect(fuses(b, at(12) - 10).length).toBe(1);
      expect(fuses(b, at(12)).length).withContext('the fuse ends with the match').toBe(0);
      expect(of(b, at(12), 'warn').length).toBe(0);
      expect(vfxAt(b, at(16) + 10)).toEqual([]);
      expect(tournamentBombs(b)[0]).toEqual(jasmine.objectContaining({ untilTick: 12, blasts: false }));
    });

    it('on the tick of the wipe, a bomb before the one that wiped a team still blows; one after it does not', () => {
      const wipe: Ev = { ...blow(16, 'b', { row: 5, column: 5 }, 1), actorStates: { b: { hp: 0, sp: 0 } } };
      const b = battle([land(10, { row: 0, column: 0 }, 16, 0), land(10, { row: 5, column: 5 }, 16, 1), land(10, { row: 9, column: 9 }, 16, 2), wipe]);
      expect(tournamentBombs(b).map((x) => x.blasts)).toEqual([true, true, false]);
      const byActions = battle([land(10, { row: 0, column: 0 }, 16, 0), { tick: 16, actorId: 'a', action: 'attack', targetIds: ['b'], payload: { type: 'action', damage: 100, hit: true }, actorStates: { b: { hp: 0, sp: 0 } } }]);
      expect(tournamentBombs(byActions)[0].blasts).withContext('the fighters act after the bombs').toBeTrue();
    });

    it('blinks faster and faster: 2 Hz three seconds before, 12 Hz at the end', () => {
      const peaks = (fromMs: number, toMs: number) => {
        let n = 0;
        for (let ms = fromMs - 1; ms > toMs + 1; ms--) if (bombBlink(ms) > bombBlink(ms + 1) && bombBlink(ms) >= bombBlink(ms - 1) && bombBlink(ms) > 0.9) n++;
        return n;
      };
      expect(peaks(3000, 2000)).toBeLessThan(peaks(1000, 0));
      expect(peaks(3000, 2000)).toBeGreaterThanOrEqual(2);
      expect(peaks(1000, 0)).toBeGreaterThanOrEqual(9);
      for (const ms of [5000, 3000, 1500, 400, 0, -10]) { expect(bombBlink(ms)).toBeGreaterThanOrEqual(0); expect(bombBlink(ms)).toBeLessThanOrEqual(1); }
    });
  });
});
