import { fromSoloEntry } from '../arena/arena-battle';
import type { ArenaBattle, ArenaEvent } from '../arena/arena.types';
import { SOLO_V2_ENTRY } from '../arena/fixtures/solo-v2.fixture';
import { vfxAt } from '../arena/vfx/vfx-projection';
import { TOURNAMENT_DELAY_MS, sceneEndsAtMs, steadyOffset, withoutSpoilers } from './tournament-playback';

describe('tournament playback', () => {
  const deadline = '2026-12-12T12:00:00.000Z', end = Date.parse(deadline);
  const shown = { balance: 10, balanceVersion: 1, bracket: [{ ordinal: 0 }], match: { id: 'm', phase: 'playing', deadline, actors: [1], bets: [] } };
  const next = { balance: 90, balanceVersion: 2, bracket: [{ ordinal: 0, winner: 'a' }], match: { id: 'm', phase: 'result', winner: 'a', wager: { payout: 80 }, bets: [5], deadline: '2026-12-12T12:00:10.000Z' } };

  it('the result waits for the last blow to be seen', () => {
    const held = withoutSpoilers(next, shown, end + 500);
    expect(held.match).toEqual({ ...shown.match, bets: [5] });
    expect(held.match.winner).toBeUndefined();
    expect(held.bracket).toEqual(shown.bracket);
    expect(held.balance).toBe(10);
    // Held again from what is on screen, then let go.
    expect(withoutSpoilers(next, held, end + 1400).match.phase).toBe('playing');
    expect(withoutSpoilers(next, held, sceneEndsAtMs(shown.match))).toBe(next);
  });

  it('nothing is held for another match, a cancelled one, or without a scene', () => {
    expect(withoutSpoilers({ ...next, match: { ...next.match, id: 'other' } }, shown, end).match.id).toBe('other');
    expect(withoutSpoilers({ ...next, match: { ...next.match, phase: 'cancelled' } }, shown, end).match.phase).toBe('cancelled');
    expect(withoutSpoilers(next, undefined, end)).toBe(next);
    expect(withoutSpoilers({ enabled: true }, shown, end)).toEqual({ enabled: true });
  });

  it('the clock ignores network noise and follows a real change', () => {
    expect(steadyOffset(null, 900)).toBe(900);
    expect(steadyOffset(900, 1010)).toBe(900);
    expect(steadyOffset(900, 2000)).toBe(2000);
  });

  it('revealed poll by poll, the fight looks exactly as if it were known from the start', () => {
    const solo = fromSoloEntry(SOLO_V2_ENTRY, { id: 'char-self', look: null, attackStyle: 'bow' })!;
    // A caster on top of the recorded fight: the meteor is the slowest thing that flies.
    const cast = [4, 30, 61].flatMap((tick) => [
      { tick, actorId: 'char-self', action: 'cast_start', targetIds: ['monster:mon_mutantbee:0'], payload: { type: 'cast', skillId: 'fire_blast', resolvesAtTick: tick + 7 } },
      { tick: tick + 7, actorId: 'char-self', action: 'use_skill', targetIds: ['monster:mon_mutantbee:0'], payload: { type: 'action', skillId: 'fire_blast', damage: 5, hit: true } },
    ]) as ArenaEvent[];
    const fixed = { ...solo, actors: solo.actors, events: [...solo.events.filter((e) => e.action !== 'move').map((e) => ({ ...e, actorStates: undefined })), ...cast].sort((a, b) => a.tick - b.tick) } as ArenaBattle;
    const last = fixed.events[fixed.events.length - 1].tick * fixed.tickMs;
    const POLL = 850, LATENCY = 200;
    let seen = 0, revealed = fixed, polled = -1;
    for (let server = 0; server < last + TOURNAMENT_DELAY_MS + 1000; server += 40) {
      // What the last answered poll knew.
      const poll = Math.floor((server - LATENCY) / POLL) * POLL;
      if (poll !== polled) { polled = poll; revealed = { ...fixed, events: fixed.events.filter((e) => e.tick * fixed.tickMs <= poll) }; }
      const at = fixed.startAtMs + server - TOURNAMENT_DELAY_MS;
      const plain = (b: ArenaBattle) => vfxAt(b, at).map((c) => `${c.type}:${c.startMs}:${c.endMs}:${c.to.actorId}`).sort();
      const want = plain(fixed);
      expect(plain(revealed)).withContext(`${server} ms`).toEqual(want);
      seen += want.length;
    }
    expect(seen).toBeGreaterThan(100);
  });
});
