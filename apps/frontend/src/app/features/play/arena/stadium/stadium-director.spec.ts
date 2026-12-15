import { StadiumDirector, type DirectorShot } from './stadium-director';

type A = { id: string; row: number; column: number; deadAtMs: number | null; cast: { skillId: string; startedAtMs: number } | null };
const fighters = (over: Partial<Record<string, Partial<A>>> = {}): A[] =>
  ['a0', 'a1', 'b0', 'b1'].map((id, i) => ({ id, row: 2 + i, column: i < 2 ? 1 : 8, deadAtMs: null, cast: null, ...over[id] }));
const crit = (key: string, targetId: string, atMs: number) => ({ key, targetId, atMs, style: 'critical' });

/** Runs the director over 100 ms steps, calling `at(t)` for inputs; returns the shot at every step. */
function play(director: StadiumDirector, untilMs: number, at: (t: number) => { actors?: A[]; feedback?: ReturnType<typeof crit>[] } = () => ({})): Array<DirectorShot | null> {
  const shots: Array<DirectorShot | null> = [];
  for (let t = 0; t <= untilMs; t += 100) {
    const input = at(t);
    director.observe(input.actors ?? fighters(), input.feedback ?? [], t);
    shots.push(director.shot(t));
  }
  return shots;
}
const shotAt = (shots: Array<DirectorShot | null>, ms: number) => shots[Math.round(ms / 100)];

describe('StadiumDirector', () => {
  it('opens wide', () => {
    const director = new StadiumDirector('battle-1');
    director.observe(fighters(), [], 0);
    expect(director.shot(0)?.kind).toBe('wide');
  });

  it('closes in on a critical hit, but not within 3 s of the last cut', () => {
    const feedback: ReturnType<typeof crit>[] = [];
    const director = new StadiumDirector('battle-1');
    const shots = play(director, 6000, (t) => {
      if (t === 200) feedback.push(crit('c1', 'b0', 200));
      return { feedback: [...feedback] };
    });
    // The opening wide shot started at 0: a crit at 0.2 s is too soon to cut.
    expect(shotAt(shots, 300)?.kind).toBe('wide');
    const director2 = new StadiumDirector('battle-1');
    const later: ReturnType<typeof crit>[] = [];
    const shots2 = play(director2, 6000, (t) => { if (t === 3200) later.push(crit('c2', 'b0', 3200)); return { feedback: [...later] }; });
    expect(shotAt(shots2, 3300)).toEqual(jasmine.objectContaining({ kind: 'close', focusId: 'b0', cut: false }));
    expect(shotAt(shots2, 3300)!.zoom).toBeCloseTo(0.85);
  });

  it('takes at most one close-up every 6 s', () => {
    const feedback: ReturnType<typeof crit>[] = [];
    const director = new StadiumDirector('battle-1');
    const shots = play(director, 12000, (t) => {
      if (t === 3200) feedback.push(crit('c1', 'b0', 3200));
      if (t === 7300) feedback.push(crit('c2', 'b1', 7300));
      return { feedback: [...feedback] };
    });
    expect(shotAt(shots, 3300)?.focusId).toBe('b0');
    expect(shotAt(shots, 7400)?.focusId ?? null).not.toBe('b1');
  });

  it('cuts to a kill at once, ignoring the hold and the close-up rate, and keeps the dead fighter in frame', () => {
    const director = new StadiumDirector('battle-1');
    const feedback = [crit('c1', 'b0', 3200)];
    const shots = play(director, 6000, (t) => ({
      feedback: t >= 3200 ? feedback : [],
      actors: fighters(t >= 3500 ? { b1: { deadAtMs: 3500, row: 7, column: 6 } } : {}),
    }));
    expect(shotAt(shots, 3500)).toEqual(jasmine.objectContaining({ kind: 'close', focusId: 'b1', cut: true }));
    expect(director.focusCell('b1')).toEqual({ row: 7, column: 6 });
  });

  it('frames a big area spell from low, on its caster', () => {
    const director = new StadiumDirector('battle-1');
    const shots = play(director, 5000, (t) => ({ actors: fighters(t >= 3300 ? { a1: { cast: { skillId: 'fire_blast', startedAtMs: 3300 } } } : {}) }));
    expect(shotAt(shots, 3300)).toEqual(jasmine.objectContaining({ kind: 'low', focusId: 'a1' }));
    expect(shotAt(shots, 3300)!.pitchDeg).toBeLessThan(8);
  });

  it('pauses for 10 s when the viewer moves the camera', () => {
    const director = new StadiumDirector('battle-1');
    director.observe(fighters(), [], 0);
    director.pause(1000);
    expect(director.shot(1500)).toBeNull();
    expect(director.shot(10_900)).toBeNull();
    director.observe(fighters(), [], 11_100);
    expect(director.shot(11_100)).not.toBeNull();
  });

  it('is the same for every spectator of a battle', () => {
    const run = () => play(new StadiumDirector('battle-7'), 30_000).map((s) => s && [s.kind, s.focusId, s.yawDeg, s.startMs]);
    expect(run()).toEqual(run());
    expect(run().some((s) => s?.[0] === 'orbit')).toBeTrue();
  });

  it('never sweeps for viewers who asked for less motion', () => {
    const shots = play(new StadiumDirector('battle-7', { calm: true }), 30_000);
    expect(shots.some((s) => s?.kind === 'orbit')).toBeFalse();
  });
});
