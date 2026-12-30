import { PASS_AGAIN_SLOTS, PASS_EVERY_MS, passerMove, passingRun, slotAt } from './passer-schedule';

describe('Who runs by behind the fight', () => {
  const alone = (id: string) => ({ characterId: id, partyId: null });
  const crowd = [...'abcdefgh'].map(alone);
  const slots = Array.from({ length: 200 }, (_, i) => slotAt(1_800_000_000_000) + i);

  it('is the same for everybody on the map, whatever the order of the list, and even without me on mine', () => {
    let same = 0;
    for (const slot of slots) {
      const run = passingRun('m', crowd, slot, 3);
      expect(passingRun('m', [...crowd].reverse(), slot, 3)).toEqual(run);
      if (!run) continue;
      if (passingRun('m', crowd.filter((p) => p.characterId !== 'a'), slot, 3)?.ids[0] === run.ids[0]) same++;
      else expect(run.ids).toEqual(['a']);
    }
    expect(same).toBeGreaterThan(80);
  });

  it('never comes twice within 20 s, from both sides, and lets everybody have a turn', () => {
    const runs = slots.map((slot) => passingRun('m', crowd, slot, 3)!).filter(Boolean);
    for (let i = 1; i < runs.length; i++) {
      const wait = runs[i].startMs - runs[i - 1].startMs;
      expect(wait).toBeGreaterThanOrEqual(20_000);
      expect(slotAt(runs[i].startMs)).toBe(runs[i].slot);
    }
    expect(new Set(runs.map((run) => run.direction)).size).toBe(2);
    expect(new Set(runs.flatMap((run) => run.ids)).size).toBe(crowd.length);
    expect(Math.max(...runs.map((run) => run.depth))).toBeLessThanOrEqual(1);
    expect(runs.map((run) => run.ids[0])).not.toEqual(slots.map((slot) => passingRun('other', crowd, slot, 3)?.ids[0] as string));
    expect(PASS_EVERY_MS).toBe(30_000);
  });

  it('keeps a group together, never more than fit, and copes with nobody', () => {
    const group = ['x', 'y', 'z', 'w'].map((characterId) => ({ characterId, partyId: 'p' }));
    for (const slot of slots) {
      const ids = passingRun('m', [...group, alone('solo')], slot, 3)?.ids ?? ['solo'];
      expect(ids.length === 3 ? ids : ['solo']).toEqual(ids.length === 3 ? ['w', 'x', 'y'] : ids);
      expect(passingRun('m', group, slot, 1)?.ids ?? ['w']).toEqual(['w']);
    }
    expect(passingRun('m', [], 1, 3)).toBeNull();
    expect(passingRun('m', crowd, 1, 0)).toBeNull();
  });

  it('the same face only comes back after many minutes, however few or many are on the map', () => {
    expect(PASS_AGAIN_SLOTS * PASS_EVERY_MS).toBeGreaterThanOrEqual(6 * 60_000);
    for (const people of [[alone('only')], crowd, Array.from({ length: 90 }, (_, i) => alone(`n${i}`))]) {
      const last = new Map<string, number>();
      let runs = 0;
      for (const slot of slots) for (const id of passingRun('m', people, slot, 3)?.ids ?? []) {
        if (last.has(id)) expect(slot - last.get(id)!).toBeGreaterThanOrEqual(PASS_AGAIN_SLOTS);
        last.set(id, slot); runs++;
      }
      expect(runs).toBeGreaterThan(10);
    }
    const busy = Array.from({ length: 90 }, (_, i) => alone(`n${i}`));
    expect(slots.filter((slot) => passingRun('m', busy, slot, 3)).length).withContext('a full map is never empty').toBeGreaterThan(190);
  });

  it('some stop on the way to gather or to sit, for a while; most just run by', () => {
    const busy = Array.from({ length: 90 }, (_, i) => alone(`n${i}`)), runs = slots.map((slot) => passingRun('m', busy, slot, 3)!).filter(Boolean);
    const stops = runs.flatMap((run) => (run.stop ? [run.stop] : [])), kinds = stops.flatMap((stop) => stop.kinds);
    expect(stops.length / runs.length).toBeGreaterThan(0.3); expect(stops.length / runs.length).toBeLessThan(0.6);
    expect(kinds.filter((kind) => kind === 'gather').length).toBeGreaterThan(kinds.filter((kind) => kind === 'sit').length);
    expect(kinds).toContain('sit');
    for (const stop of stops) {
      expect(stop.at).toBeGreaterThanOrEqual(0.25); expect(stop.at).toBeLessThanOrEqual(0.75);
      expect(stop.ms).toBeGreaterThanOrEqual(10_000); expect(stop.ms).toBeLessThanOrEqual(22_000);
    }
  });

  it('runs up to the place, walks the last steps, stays, and runs on, without a jump', () => {
    const phases: string[] = []; let before = 0;
    for (let ms = 0; ms <= 30_000; ms += 16) {
      const { m, phase, stayedMs } = passerMove(ms, 20, 10_000);
      if (phases.at(-1) !== phase) phases.push(phase);
      expect(m).toBeGreaterThanOrEqual(before - 1e-9); expect(m - before).toBeLessThan(0.12); before = m;
      if (phase === 'stay') { expect(m).toBeCloseTo(20, 6); expect(stayedMs).toBeGreaterThanOrEqual(0); expect(stayedMs).toBeLessThanOrEqual(10_000); }
    }
    expect(phases).toEqual(['run', 'walk', 'stay', 'run']);
    expect(passerMove(1_000, null, 0)).toEqual({ m: 5.5, phase: 'run', stayedMs: 0 });
  });
});
