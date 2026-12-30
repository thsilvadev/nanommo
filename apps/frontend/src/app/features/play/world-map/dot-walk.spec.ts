import { dotPosition, groupPosition, groupRanks } from './dot-walk';

describe('dot walk', () => {
  const at = Date.UTC(2026, 11, 29, 12);
  it('is the same for everybody at the same moment, inside the map, and never jumps', () => {
    expect(dotPosition('ana', at)).toEqual(dotPosition('ana', at));
    expect(dotPosition('ana', at)).not.toEqual(dotPosition('bia', at));
    let travelled = 0;
    for (const seed of ['ana', 'bia', 'map_town:0', 'map_town:1', 'b2c1', '']) {
      let last = dotPosition(seed, at);
      for (let second = 1; second <= 600; second++) {
        const next = dotPosition(seed, at + second * 1000), step = Math.hypot(next.x - last.x, next.y - last.y);
        if (step > 0.02 || Math.min(next.x, next.y) < 0.08 || Math.max(next.x, next.y) > 0.92) fail(`${seed} at ${second}: ${step} ${next.x} ${next.y}`);
        travelled += step; last = next;
      }
    }
    expect(travelled / 6).withContext('they do walk').toBeGreaterThan(1);
  });

  it('spreads a crowd over the map', () => {
    const quarters = new Set<string>();
    for (let i = 0; i < 40; i++) { const p = dotPosition(`m:${i}`, at); quarters.add(`${p.x > 0.5}${p.y > 0.5}`); }
    expect(quarters.size).toBe(4);
  });

  it('keeps a group together, apart enough to tell them, and inside the map', () => {
    for (let minute = 0; minute < 60; minute++) {
      const spots = [0, 1, 2, 3, 4].map((rank) => groupPosition('party', rank, at + minute * 60_000));
      for (const spot of spots.slice(1)) expect(Math.hypot(spot.x - spots[0].x, spot.y - spots[0].y)).toBeLessThan(0.06);
      expect(Math.hypot(spots[1].x - spots[2].x, spots[1].y - spots[2].y)).toBeGreaterThan(0.05);
      for (const spot of spots) expect(Math.min(spot.x, spot.y) >= 0.08 && Math.max(spot.x, spot.y) <= 0.92).toBeTrue();
    }
    const player = (characterId: string, partyId: string | null) => ({ characterId, partyId, name: '', level: 1, look: null });
    expect([...groupRanks([player('b', 'p'), player('a', 'p'), player('c', 'q'), player('d', null)])]).toEqual([['b', 1], ['a', 0], ['c', null], ['d', null]]);
  });
});
