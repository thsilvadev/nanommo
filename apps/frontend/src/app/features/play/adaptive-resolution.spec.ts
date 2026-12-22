import { AdaptiveResolution } from './adaptive-resolution';

/** Feeds `seconds` of frames `ms` apart; returns every ratio it asked for. */
function run(a: AdaptiveResolution, ms: number | ((ratio: number) => number), seconds: number, from: { at: number }): number[] {
  const asked: number[] = [];
  const end = from.at + seconds * 1000;
  while (from.at < end) {
    from.at += typeof ms === 'number' ? ms : ms(a.ratio);
    const next = a.frame(from.at);
    if (next !== null) asked.push(next);
  }
  return asked;
}

describe('AdaptiveResolution', () => {
  it('leaves a scene that keeps up at full resolution', () => {
    const a = new AdaptiveResolution(1);
    expect(run(a, 16.7, 30, { at: 0 })).toEqual([]);
    expect(a.ratio).toBe(1);
  });

  it('lowers the resolution, never under the floor, when frames stay slow', () => {
    const a = new AdaptiveResolution(1.5);
    const asked = run(a, (ratio) => 15 + 20 * ratio, 60, { at: 0 });
    expect(asked[0]).toBeCloseTo(1.125, 3);
    expect(a.ratio).toBe(0.75);
    expect(Math.min(...asked)).toBe(0.75);
  });

  it('stops as soon as the scene keeps up again', () => {
    const a = new AdaptiveResolution(1.5);
    expect(run(a, (ratio) => (ratio > 1.2 ? 24 : 16.7), 60, { at: 0 })).toEqual([1.125]);
  });

  it('goes back to sharp when fewer pixels do not help (a 30 Hz screen, a busy processor)', () => {
    const a = new AdaptiveResolution(1);
    expect(run(a, 33.3, 60, { at: 0 })).toEqual([0.75, 1]);
  });

  it('keeps a step that helped when a heavier fight comes later', () => {
    const a = new AdaptiveResolution(1);
    const t = { at: 0 };
    expect(run(a, (ratio) => (ratio > 0.8 ? 22 : 16.7), 60, t)).toEqual([0.75]);
    expect(run(a, 24, 60, t)).toEqual([]);
    // The step helped a little and the frames stayed slow: a later, heavier load is no reason to undo it either.
    const b = new AdaptiveResolution(1);
    const u = { at: 0 };
    expect(run(b, (ratio) => (ratio > 0.8 ? 40 : 30), 30, u)).toEqual([0.75]);
    expect(run(b, 45, 60, u)).toEqual([]);
  });

  it('ignores a short stall and a hidden tab', () => {
    const a = new AdaptiveResolution(1);
    const t = { at: 0 };
    run(a, 16.7, 3, t); run(a, 40, 1.5, t); run(a, 16.7, 3, t);
    t.at += 60_000;
    expect(run(a, 16.7, 5, t)).toEqual([]);
    expect(a.ratio).toBe(1);
  });

  it('a scene built again in the same page starts from what the last one learned', () => {
    run(new AdaptiveResolution(1, 'spec-weak'), (ratio) => (ratio > 0.8 ? 24 : 16.7), 20, { at: 0 });
    expect(new AdaptiveResolution(1, 'spec-weak').ratio).toBe(0.75);
    run(new AdaptiveResolution(1, 'spec-30hz'), 33.3, 60, { at: 0 });
    expect(run(new AdaptiveResolution(1, 'spec-30hz'), 33.3, 30, { at: 0 })).toEqual([]);
    expect(new AdaptiveResolution(1, 'spec-other').ratio).toBe(1);
  });
});
