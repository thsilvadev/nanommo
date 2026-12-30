import { PASS_EVERY_MS, passingRun, slotAt } from './passer-schedule';

describe('Who runs by behind the fight', () => {
  const alone = (id: string) => ({ characterId: id, partyId: null });
  const crowd = [...'abcdefgh'].map(alone);
  const slots = Array.from({ length: 200 }, (_, i) => slotAt(1_800_000_000_000) + i);

  it('is the same for everybody on the map, whatever the order of the list, and even without me on mine', () => {
    let same = 0;
    for (const slot of slots) {
      const run = passingRun('m', crowd, slot, 3)!;
      expect(passingRun('m', [...crowd].reverse(), slot, 3)).toEqual(run);
      if (passingRun('m', crowd.filter((p) => p.characterId !== 'a'), slot, 3)!.ids[0] === run.ids[0]) same++;
      else expect(run.ids).toEqual(['a']);
    }
    expect(same).toBeGreaterThan(150);
  });

  it('comes every 20 to 40 s, from both sides, and lets everybody have a turn', () => {
    const runs = slots.map((slot) => passingRun('m', crowd, slot, 3)!);
    for (let i = 1; i < runs.length; i++) {
      const wait = runs[i].startMs - runs[i - 1].startMs;
      expect(wait).toBeGreaterThanOrEqual(20_000); expect(wait).toBeLessThanOrEqual(40_000);
      expect(slotAt(runs[i].startMs)).toBe(runs[i].slot);
    }
    expect(new Set(runs.map((run) => run.direction)).size).toBe(2);
    expect(new Set(runs.flatMap((run) => run.ids)).size).toBe(crowd.length);
    expect(Math.max(...runs.map((run) => run.depth))).toBeLessThanOrEqual(1);
    expect(runs.map((run) => run.ids[0])).not.toEqual(slots.map((slot) => passingRun('other', crowd, slot, 3)!.ids[0]));
    expect(PASS_EVERY_MS).toBe(30_000);
  });

  it('keeps a group together, never more than fit, and copes with nobody', () => {
    const group = ['x', 'y', 'z', 'w'].map((characterId) => ({ characterId, partyId: 'p' }));
    for (const slot of slots) {
      const { ids } = passingRun('m', [...group, alone('solo')], slot, 3)!;
      expect(ids.length === 3 ? ids : ['solo']).toEqual(ids.length === 3 ? ['w', 'x', 'y'] : ids);
      expect(passingRun('m', group, slot, 1)!.ids).toEqual(['w']);
    }
    expect(passingRun('m', [], 1, 3)).toBeNull();
    expect(passingRun('m', crowd, 1, 0)).toBeNull();
  });
});
