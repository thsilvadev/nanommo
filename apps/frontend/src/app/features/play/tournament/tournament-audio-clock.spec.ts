import { TournamentAudioClock } from './tournament-audio-clock';

describe('TournamentAudioClock', () => {
  const start = 100_000;
  const hit = (tick: number, actorId = 'a') => ({ tick, actorId, targetIds: ['b'], action: 'attack', payload: { damage: 9 } });
  const clock = () => {
    const c = new TournamentAudioClock();
    c.reset('m1', { startAtMs: start, tickMs: 500 });
    expect(c.due([hit(0)], start)).toEqual([]); // the first call of a battle only marks the time
    return c;
  };

  it('hands each event once, even when asked twice at the same time', () => {
    const c = clock();
    const events = [hit(2), hit(2, 'c')];
    expect(c.due(events, start + 1_100)).toEqual(events);
    expect(c.due(events, start + 1_100)).toEqual([]);
    expect(c.due(events, start + 1_300)).toEqual([]);
  });

  it('never plays an event from 5 s ago, but keeps up to 1.5 s of lateness (a hidden tab ticks ~1/s)', () => {
    const c = clock();
    const events = [hit(2), hit(10), hit(11)];
    expect(c.due(events, start + 6_600)).toEqual([hit(11)]);
    expect(c.due([hit(20)], start + 10_000 + 1_400)).toEqual([hit(20)]);
  });

  it('lets future events wait for their time', () => {
    const c = clock();
    const events = [hit(2), hit(6)];
    expect(c.due(events, start + 1_000)).toEqual([hit(2)]);
    expect(c.due(events, start + 2_900)).toEqual([]);
    expect(c.due(events, start + 3_000)).toEqual([hit(6)]);
  });

  it('starts over for another battle and keeps its place for the same one', () => {
    const c = clock();
    expect(c.due([hit(2)], start + 1_000)).toEqual([hit(2)]);
    c.reset('m1', { startAtMs: start, tickMs: 500 });
    expect(c.due([hit(2)], start + 1_000)).toEqual([]);
    c.reset('m2', { startAtMs: start, tickMs: 500 });
    expect(c.due([hit(2)], start + 1_000)).toEqual([]);
    expect(c.due([hit(2), hit(3)], start + 1_500)).toEqual([hit(3)]);
  });

  it('plays nothing old when joining mid-match (or coming back from the Grind), then each new event at its time', () => {
    const c = new TournamentAudioClock();
    c.reset('m1', { startAtMs: start, tickMs: 500 });
    const events = [hit(96), hit(98), hit(99), hit(102)];
    expect(c.due(events, start + 50_000)).toEqual([]);
    expect(c.due(events, start + 51_000)).toEqual([hit(102)]);
  });

  it('hands the extra events (bomb blasts) after the log, under the same rules', () => {
    const c = clock();
    const blast = { tick: 4, actorId: 'stadium', targetIds: [], action: 'tournament_bomb_blast', payload: {} };
    expect(c.due([hit(3), hit(9)], start + 2_100, [blast, { ...blast, tick: 9 }])).toEqual([hit(3), blast]);
    expect(c.due([hit(3)], start + 2_200, [blast])).toEqual([]);
  });
});
