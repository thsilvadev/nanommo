import { TournamentPlayback } from './tournament-playback';

describe('TournamentPlayback', () => {
  const start = 100_000;
  const attack = (tick: number, actorId = 'a') => ({ tick, actorId, targetIds: ['b'], action: 'attack', payload: { damage: 12 } });

  it('holds back the picture for projectiles and keeps ordered, distinct same-tick events across overlapping polls', () => {
    const playback = new TournamentPlayback(start, start + 30_000, 500);
    const events = [attack(2), attack(4), attack(4, 'c')];
    playback.receive(6, events, start + 3000, 2000, 2000);
    expect(playback.now(2000)).toBeLessThan(start + 1000);
    expect(playback.feedback(playback.now(2000))).toEqual([]);
    playback.receive(11, [...events, attack(9)], start + 5500, 4500, 4500);
    expect(playback.events).toEqual([...events, attack(9)]);
    expect(playback.feedback(start + 1200)).toEqual([events[0]]);
    expect(playback.feedback(start + 2000)).toEqual([events[1], events[2]]);
    expect(playback.feedback(start + 2100)).toEqual([]);
    playback.receive(7, [attack(7)], start + 3500, 4600, 4800);
    expect(playback.events).toHaveSize(4);
  });

  it('uses history for poses but suppresses feedback on mid-battle load and visibility restore', () => {
    const playback = new TournamentPlayback(start, start + 30_000, 500);
    playback.receive(19, [attack(2), attack(11), attack(13), attack(16)], start + 9700, 9000, 9100);
    const joinedAt = playback.now(9100);
    expect(joinedAt).toBeGreaterThan(start + 6000);
    expect(playback.feedback(joinedAt)).toEqual([]);
    expect(playback.feedback(start + 8000)).toEqual([attack(16)]);
    playback.suppressOnNextFrame();
    playback.receive(22, [attack(20)], start + 11_000, 10_300, 10_400);
    expect(playback.feedback(start + 10_000)).toEqual([]);
    expect(playback.events).toHaveSize(5);
  });

  it('stops advancing past its buffer on a delayed poll and plays the settled tail through the end', () => {
    const playback = new TournamentPlayback(start, start + 5000, 500);
    playback.receive(5, [attack(5)], start + 2600, 2500, 2600);
    const held = playback.now(8000);
    expect(held).toBeLessThan(start + 3000);
    expect(playback.now(8800)).toBe(held);
    playback.receive(10, [attack(10)], start + 6000, 8800, 9000);
    expect(playback.now(9000)).toBeGreaterThan(held);
    expect(playback.finished(20_000)).toBeTrue();
  });
  it('keeps the scene clock running after the last fall, while the match clock stays on the end', () => {
    const playback = new TournamentPlayback(start, start + 5000, 500);
    playback.receive(10, [attack(10)], start + 6000, 8800, 9000);
    expect(playback.finished(20_000)).toBeTrue();
    const end = playback.now(20_000);
    expect(playback.sceneNow(20_000)).toBe(end);
    expect(playback.now(23_000)).toBe(end);
    expect(playback.sceneNow(23_000)).toBe(end + 3_000);
  });

  it('appends a stream slice that continues the log, and refuses one that would leave a hole', () => {
    const playback = new TournamentPlayback(0, 100_000, 500);
    const at = (tick: number) => ({ tick, actorId: 'a', targetIds: ['b'], action: 'attack', payload: {} });
    expect(playback.append(-1, 10, [at(3), at(10)])).toBeTrue();
    expect(playback.append(8, 20, [at(10), at(15)])).toBeTrue();
    expect(playback.events.map(event => event.tick)).toEqual([3, 10, 15]);
    expect(playback.append(5, 18, [at(16)])).toBeTrue();
    expect(playback.throughTick).toBe(20);
    expect(playback.append(25, 30, [at(28)])).toBeFalse();
    expect(playback.throughTick).toBe(20);
    expect(playback.events.map(event => event.tick)).toEqual([3, 10, 15]);
  });
});
