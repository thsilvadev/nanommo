import { StadiumCrowdCues, crowdSwells } from './stadium-crowd-cues';

const crit = { action: 'attack', actorId: 'a1', payload: { type: 'action', hit: true, crit: true, damage: 90 } };
const ko = { action: 'ko', actorId: 'b2', payload: { type: 'lifecycle', reason: 'damage' } };
const blastCast = { action: 'cast_start', actorId: 'a3', payload: { type: 'cast', skillId: 'fire_blast' } };

describe('StadiumCrowdCues', () => {
  it('cheers a critical hit, roars at a kill, gasps at an area attack', () => {
    expect(new StadiumCrowdCues().onEvents([crit], 1000)).toBe('crit');
    expect(new StadiumCrowdCues().onEvents([ko], 1000)).toBe('ko');
    expect(new StadiumCrowdCues().onEvents([blastCast], 1000)).toBe('aoe');
    expect(new StadiumCrowdCues().onEvents([{ action: 'use_skill', actorId: 'a', payload: { type: 'action', skillId: 'heavy_swing', hit: true } }], 1000)).toBe('aoe');
    expect(new StadiumCrowdCues().onEvents([{ action: 'attack', actorId: 'a', payload: { type: 'action', hit: true, damage: 10 } }], 1000)).toBeNull();
  });

  it('reacts at most once every 1.2 s, except to a kill', () => {
    const cues = new StadiumCrowdCues();
    expect(cues.onEvents([crit], 1000)).toBe('crit');
    expect(cues.onEvents([crit], 1500)).toBeNull();
    expect(cues.onEvents([ko], 1300)).toBe('ko');
    expect(cues.onEvents([crit], 2600)).toBe('crit');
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
