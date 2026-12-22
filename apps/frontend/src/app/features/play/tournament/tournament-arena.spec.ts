import { defaultAppearance } from '@nanommo/shared';
import { burningBombs, dueBombBlasts, mergeOwnDecisions, tournamentAfterMatch, tournamentArena, tournamentFrame, type TournamentArenaMatch } from './tournament-arena';

describe('tournament arena', () => {
  const now = 10_000;
  const actor = (id: string, team: 'a' | 'b', damageType: string) => ({
    id, team, name: id.toUpperCase(), position: { row: 1, column: team === 'a' ? 1 : 4 },
    hp: 100, maxHp: 100, sp: 20, maxSp: 20, moveSpeed: 135, basicAttackDamageType: damageType,
  });
  const event = (tick: number, actorId: string, target: string, action: string, payload: Record<string, unknown>) => ({
    tick, actorId, targetIds: [target], action, payload,
  });
  const match: TournamentArenaMatch = {
    id: 'pvp', startedAt: new Date(now).toISOString(), deadline: new Date(now + 10_000).toISOString(), tickDurationMs: 500,
    actors: [actor('knight', 'a', 'melee'), actor('mage', 'a', 'magic'), actor('archer', 'b', 'ranged')],
    events: [],
  };
  const events = [
    event(1, 'mage', 'archer', 'cast_start', { skillId: 'fire_ball', resolvesAtTick: 5 }),
    event(4, 'archer', 'knight', 'attack', { damage: 21, crit: true }),
    event(4, 'knight', 'archer', 'attack', { hit: false }),
    event(5, 'mage', 'archer', 'use_skill', { damage: 100, skillId: 'fire_ball' }),
    { ...event(5, 'mage', 'archer', 'death', {}), actorStates: { archer: { hp: 0, sp: 20 } } },
    event(6, 'knight', 'knight', 'use_item', { itemId: 'pot_hp_large', healAmount: 14 }),
  ];
  const bow = {
    id: 'archer', gear: [{ slot: 'offHand', itemId: 'bow', instanceData: { refinementLevel: 4 } }],
    look: { sex: 'male' as const, heightCm: 178, appearance: defaultAppearance(), dominantHand: 'left' as const },
  };
  const build = () => tournamentArena(match, [bow], () => ({ weaponType: 'bow' }));

  it('the frame carries the battle on screen (the gambit cards follow it)', () => {
    const arena = build();
    const frame = tournamentFrame(arena, events, now + 1000);
    expect(frame.battle).toBe(arena.battle);
    expect(frame.battle!.events).toBe(events);
  });

  it('own decisions land on the viewer\'s own events by tick and action, never on anyone else\'s', () => {
    const own = new Map([['1|cast_start', 'L1'], ['5|use_skill', 'L1'], ['4|attack', 'L9']]);
    const merged = mergeOwnDecisions(events, 'mage', own);
    expect(merged).not.toBe(events);
    expect(merged[0].payload['gambitLineId']).toBe('L1');
    expect(merged[3].payload['gambitLineId']).toBe('L1');
    // Same tick and action, other actors: untouched.
    expect(merged[1]).toBe(events[1]);
    expect(merged[2]).toBe(events[2]);
    expect('gambitLineId' in events[0].payload).toBeFalse();
    // Nothing to add: the same array (no new battle for the scene).
    expect(mergeOwnDecisions(merged, 'mage', own)).toBe(merged);
    expect(mergeOwnDecisions(events, 'mage', new Map())).toBe(events);
  });

  it('hands the stands both team colours and the cheer of each side, the same for every spectator', () => {
    const arena = tournamentArena({ ...match, sideA: 'red', sideB: 'blue', endsAt: new Date(now + 300_000).toISOString() }, [bow], () => ({ weaponType: 'bow' }));
    const crowd = tournamentFrame(arena, events, now + 1000).crowd!;
    expect(crowd.teams).toEqual(['#c16859', '#79a8ca']);
    const first = arena.swells[0];
    expect(first.atMs).toBeGreaterThanOrEqual(8_000);
    const cheering = tournamentFrame(arena, events, now + first.atMs + 2_000).crowd!;
    expect(first.side === 'a' ? cheering.swellA : cheering.swellB).toBe(1);
    expect(first.side === 'a' ? cheering.swellB : cheering.swellA).toBe(0);
    expect(tournamentArena({ ...match, sideA: 'red', sideB: 'blue', endsAt: new Date(now + 300_000).toISOString() }, [bow], () => ({ weaponType: 'bow' })).swells).toEqual(arena.swells);
  });

  it('after the match everyone standing rests in Idle, the fallen stay down and the winners\' fans keep cheering', () => {
    const teamed = { ...match, sideA: 'red', sideB: 'blue', deadline: new Date(now + 3_500).toISOString() };
    const arena = tournamentArena(teamed, [bow], () => ({ weaponType: 'bow' }));
    const end = arena.battle.endAtMs;
    const atEnd = tournamentFrame(arena, events, end + 10_000);
    const after = tournamentAfterMatch(atEnd, arena, 'a');
    const pose = (id: string) => after.scene.frame.actors.find(a => a.id === id)!;
    expect(pose('knight').anim).toEqual({ base: 'Idle' });
    expect(pose('mage').anim).toEqual({ base: 'Idle' });
    expect(pose('mage').cast).toBeNull();
    expect(pose('archer').anim.oneShot?.clip).toBe('Dead');
    expect(after.battleElapsedMs).toBe(end - arena.battle.startAtMs);
    expect(after.crowd!.swellA).toBe(1);
    expect(after.crowd!.swellB).toBe(0);
  });

  it('leaves the stands neutral when the match does not name its teams', () => {
    expect(tournamentFrame(build(), events, now + 1000).crowd).toBeUndefined();
  });

  it('draws a team B bow and caster from the authoritative timeline without a participant identity', () => {
    const arena = build();
    expect(arena.visuals.get('archer')?.look?.offHandType).toBe('bow');
    expect(arena.visuals.get('archer')?.look?.refinement?.offHand).toBe(4);
    expect(arena.battle.actors.find(a => a.id === 'archer')?.moveSpeed).toBe(135);
    const frame = tournamentFrame(arena, events, now + 1900).scene.frame;
    expect(frame.actors.find(a => a.id === 'archer')?.anim.oneShot?.clip).toBe('Attack');
    expect(frame.vfx.some(cue => cue.type === 'travel' && cue.from.actorId === 'archer' && cue.to.actorId === 'knight')).toBeTrue();
    expect(frame.actors.find(a => a.id === 'mage')?.cast?.skillId).toBe('fire_ball');
  });

  it('keeps skill, item and status effects on the same projection as the actor poses', () => {
    const arena = build();
    const status = {
      ...event(5, 'mage', 'knight', 'status_apply', { statusId: 'burn' }),
      actorStates: { knight: { hp: 79, sp: 20, statusEffects: [{ type: 'burn', expiresAtTick: 12 }] } },
    };
    const log = [...events.slice(0, 5), status, events[5]];
    const cast = tournamentFrame(arena, log, now + 2400).scene.frame;
    expect(cast.vfx.some(cue => cue.from.actorId === 'mage' && cue.to.actorId === 'archer')).toBeTrue();
    const item = tournamentFrame(arena, log, now + 3020).scene.frame;
    expect(item.vfx.some(cue => cue.from.actorId === 'knight' && cue.to.actorId === 'knight')).toBeTrue();
    expect(item.actors.find(actor => actor.id === 'knight')?.effects?.some(effect => effect.id === 'burn')).toBeTrue();
  });

  it('uses the restored formation when sudden death resets the fighters', () => {
    const log = [
      event(1, 'knight', 'archer', 'move', { from: { row: 1, column: 1 }, to: { row: 1, column: 2 } }),
      event(2, 'knight', 'archer', 'cast_start', { skillId: 'fire_ball', resolvesAtTick: 10 }),
      { ...event(8, 'knight', 'archer', 'tournament_restart', {}),
        actorStates: { knight: { hp: 100, sp: 20, position: { row: 1, column: 1 } } } },
    ];
    const frame = tournamentFrame(build(), log, now + 4100).scene.frame;
    expect(frame.actors.find(a => a.id === 'knight')?.column).toBe(1);
    expect(frame.actors.find(a => a.id === 'knight')?.cast).toBeNull();
  });

  it('keeps targets, critical, miss, heal and death feedback in the PvP projection', () => {
    const frame = tournamentFrame(build(), events, now + 3000).scene.frame;
    expect(frame.feedback.map(f => [f.targetId, f.style, f.text])).toEqual([
      ['knight', 'critical', '21'], ['archer', 'miss', 'Miss'],
      ['archer', 'monster-damage', '100'], ['knight', 'heal', '+14'],
    ]);
    expect(frame.actors.find(a => a.id === 'archer')?.anim.oneShot?.clip).toBe('Dead');
    expect(frame.actors.find(a => a.id === 'knight')?.anim.oneShot?.clip).toBe('Attack');
  });

  describe('bomb blasts for the sound and the crowd', () => {
    const cell = { row: 2, column: 2 };
    const land = (tick: number, bombId: number) => ({ tick, actorId: 'stadium', targetIds: [], action: 'tournament_bomb_land', payload: { type: 'action', bombId, cell, explodesAtTick: tick + 6 } });
    const withEvents = (list: any[]) => ({ ...build().battle, events: list });
    const at = (tick: number) => now + tick * 500;

    it('one blast per bomb at its time, even when it hits nobody', () => {
      const battle = withEvents([land(2, 0), land(3, 1),
        { tick: 9, actorId: 'knight', targetIds: ['knight'], action: 'tournament_bomb_explode', payload: { type: 'action', bombId: 1, cell, damage: 350 } },
        { tick: 9, actorId: 'mage', targetIds: ['mage'], action: 'tournament_bomb_explode', payload: { type: 'action', bombId: 1, cell, damage: 350 } }]);
      expect(dueBombBlasts(battle, at(8) - 1, at(8)).map((e) => [e.action, e.actorId, e.payload['bombId']])).toEqual([['tournament_bomb_blast', 'stadium', 0]]);
      expect(dueBombBlasts(battle, at(8), at(9)).map((e) => e.payload['bombId'])).withContext('once, however many it hits').toEqual([1]);
      expect(dueBombBlasts(battle, at(8), at(8) + 400)).toEqual([]);
    });

    it('no blast for a bomb timed after the end of the match', () => {
      const battle = withEvents([land(2, 0), { tick: 5, actorId: 'mage', targetIds: ['archer'], action: 'ko', payload: {}, actorStates: { archer: { hp: 0, sp: 0 } } }]);
      expect(dueBombBlasts(battle, at(7), at(9))).toEqual([]);
    });

    it('counts the fuses burning: from landing to the blast, overlapping bombs each, none after the match', () => {
      const battle = withEvents([land(2, 0), land(4, 1)]);
      expect(burningBombs(battle, at(2) - 1)).toBe(0);
      expect(burningBombs(battle, at(2))).toBe(1);
      expect(burningBombs(battle, at(5))).toBe(2);
      expect(burningBombs(battle, at(8))).withContext('bomb 0 blew at tick 8').toBe(1);
      expect(burningBombs(battle, at(10))).toBe(0);
      expect(burningBombs({ ...battle, endAtMs: at(5) }, at(5))).withContext('the match is over').toBe(0);
    });

    it('a fuse the end of the match defused stops with the match', () => {
      const battle = withEvents([land(2, 0), { tick: 5, actorId: 'mage', targetIds: ['archer'], action: 'ko', payload: {}, actorStates: { archer: { hp: 0, sp: 0 } } }]);
      expect(burningBombs(battle, at(4))).toBe(1);
      expect(burningBombs(battle, at(5))).toBe(0);
    });
  });
});
