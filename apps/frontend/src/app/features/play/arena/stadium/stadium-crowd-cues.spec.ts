import { StadiumCrowdCues, crowdSwells, swellLevel } from './stadium-crowd-cues';

const crit = { action: 'attack', actorId: 'a1', payload: { type: 'action', hit: true, crit: true, damage: 90 } };
const ko = { action: 'ko', actorId: 'b2', payload: { type: 'lifecycle', reason: 'damage' } };
const blastCast = { action: 'cast_start', actorId: 'a3', payload: { type: 'cast', skillId: 'fire_blast' } };

describe('StadiumCrowdCues', () => {
  it('cheers a critical hit, roars at a kill, gasps at an area attack', () => {
    expect(new StadiumCrowdCues().onEvents([crit], 1000)).toBe('crit');
    expect(new StadiumCrowdCues().onEvents([ko], 1000)).toBe('ko');
    expect(new StadiumCrowdCues().onEvents([blastCast], 1000)).toBe('aoe');
    expect(new StadiumCrowdCues().onEvents([{ action: 'use_skill', actorId: 'a', payload: { type: 'action', skillId: 'heavy_swing', hit: true } }], 1000)).toBe('aoe');
    const storm = (action: string) => new StadiumCrowdCues().onEvents([{ action, actorId: 'a', payload: { type: 'action', skillId: 'blizzard', hit: true } }], 1000);
    expect([storm('cast_start'), storm('use_skill'), storm('splash')]).withContext('once, as the storm breaks').toEqual([null, 'aoe', null]);
    expect(new StadiumCrowdCues().onEvents([{ action: 'attack', actorId: 'a', payload: { type: 'action', hit: true, damage: 10 } }], 1000)).toBeNull();
  });

  it('reacts at most once every 1.2 s, except to a kill', () => {
    const cues = new StadiumCrowdCues();
    expect(cues.onEvents([crit], 1000)).toBe('crit');
    expect(cues.onEvents([crit], 1500)).toBeNull();
    expect(cues.onEvents([ko], 1300)).toBe('ko');
    expect(cues.onEvents([crit], 2600)).toBe('crit');
  });

  it('gasps when a bomb from the stands blows up (hitting someone or not), at most once every 1.2 s', () => {
    const blast = (bombId: number) => ({ action: 'tournament_bomb_blast', actorId: 'stadium', payload: { type: 'action', bombId, cell: { row: 5, column: 5 } } });
    const cues = new StadiumCrowdCues();
    expect(cues.onEvents([blast(0), blast(1)], 1000)).toBe('aoe');
    expect(cues.onEvents([blast(2)], 1800)).toBeNull();
    expect(cues.onEvents([blast(3)], 2200)).toBe('aoe');
    const quiet = [
      { action: 'tournament_bomb_land', actorId: 'stadium', payload: { type: 'action', bombId: 0, cell: { row: 5, column: 5 }, explodesAtTick: 488 } },
      { action: 'tournament_bomb_explode', actorId: 'a1', payload: { type: 'action', bombId: 0, cell: { row: 5, column: 5 }, damage: 350, damageType: 'pure' } },
    ];
    expect(new StadiumCrowdCues().onEvents(quiet, 1000)).withContext('the per-fighter damage is not a second gasp').toBeNull();
  });

  it('prefers the kill when several moments land together', () => {
    expect(new StadiumCrowdCues().onEvents([crit, ko, blastCast], 1000)).toBe('ko');
  });
});

describe('crowdSwells', () => {
  it('cheers a team every 15–30 s from 8 s, the same for every spectator', () => {
    const swells = crowdSwells('battle-9', 180_000);
    expect(swells.length).toBeGreaterThan(4);
    expect(swells[0].atMs).toBeGreaterThanOrEqual(8_000);
    for (let i = 1; i < swells.length; i++) {
      const gap = swells[i].atMs - swells[i - 1].atMs;
      expect(gap).toBeGreaterThanOrEqual(15_000);
      expect(gap).toBeLessThanOrEqual(30_000);
    }
    expect(new Set(swells.map((s) => s.side)).size).toBe(2);
    expect(crowdSwells('battle-9', 180_000)).toEqual(swells);
    expect(swells.every((s) => s.atMs < 180_000)).toBeTrue();
  });

  it('has nothing for a battle over before the first cheer', () => {
    expect(crowdSwells('short', 7_000)).toEqual([]);
  });
});

describe('swellLevel', () => {
  const swells = [{ atMs: 10_000, side: 'a' as const }, { atMs: 30_000, side: 'b' as const }];
  it('rises over 0.4 s, holds 5 s and falls over 1 s, for that side only', () => {
    expect(swellLevel(swells, 9_999, 'a')).toBe(0);
    expect(swellLevel(swells, 10_200, 'a')).toBeCloseTo(0.5);
    expect(swellLevel(swells, 12_000, 'a')).toBe(1);
    expect(swellLevel(swells, 12_000, 'b')).toBe(0);
    expect(swellLevel(swells, 15_900, 'a')).toBeCloseTo(0.5);
    expect(swellLevel(swells, 16_500, 'a')).toBe(0);
    expect(swellLevel(swells, 31_000, 'b')).toBe(1);
  });
});
