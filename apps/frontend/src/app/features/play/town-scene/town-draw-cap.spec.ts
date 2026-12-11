import type { TownRosterEntry } from '@nanommo/shared';
import { TOWN_DRAW_CAP, drawnCharacterIds, townDeviceTier } from './town-draw-cap';

const entry = (characterId: string): TownRosterEntry => ({
  characterId, name: characterId, level: 1, appearance: null, sex: 'female', heightCm: 170, seed: 1, online: true,
  sleeping: null, wakeFrom: null, lastSeenAt: '2026-12-11T00:00:00.000Z',
});

/** Ten characters on a line: c0 at x = 0 … c9 at x = 9 (z = 0). */
const line = () => {
  const entries = Array.from({ length: 10 }, (_, i) => entry(`c${i}`));
  const positions = new Map(entries.map((e, i) => [e.characterId, { x: i, z: 0 }]));
  return { entries, positions };
};

/** A fake window for the device tier. */
const fakeWindow = (o: { coarse: boolean; screen: [number, number]; cores?: number; memory?: number }) => ({
  matchMedia: (q: string) => ({ matches: q.includes('coarse') ? o.coarse : false }),
  screen: { width: o.screen[0], height: o.screen[1] },
  navigator: { hardwareConcurrency: o.cores, deviceMemory: o.memory },
}) as unknown as Window;

describe('drawnCharacterIds', () => {
  it('always keeps the self, even when it is the farthest from the camera target', () => {
    const { entries, positions } = line();
    const drawn = drawnCharacterIds(entries, 'c9', positions, { x: 0, z: 0 }, 3);
    expect(drawn.has('c9')).toBeTrue();
    expect(drawn.size).toBe(3);
  });

  it('with a cap of 3 and 10 entries: the self plus the 2 nearest to the camera target', () => {
    const { entries, positions } = line();
    const drawn = drawnCharacterIds(entries, 'c9', positions, { x: 4.2, z: 0 }, 3);
    expect([...drawn].sort()).toEqual(['c4', 'c5', 'c9']);
  });

  it('puts the party before strangers nearer to the camera', () => {
    const { entries, positions } = line();
    const drawn = drawnCharacterIds(entries, 'c0', positions, { x: 0, z: 0 }, 3, new Set(['c8']));
    expect([...drawn].sort()).toEqual(['c0', 'c1', 'c8']);
  });

  it('breaks camera-distance ties by the distance to the self', () => {
    const entries = ['self', 'a', 'b'].map(entry);
    // a and b are both 5 m from the target; b is nearer to the self.
    const positions = new Map([['self', { x: 10, z: 0 }], ['a', { x: -5, z: 0 }], ['b', { x: 5, z: 0 }]]);
    expect([...drawnCharacterIds(entries, 'self', positions, { x: 0, z: 0 }, 2)].sort()).toEqual(['b', 'self']);
  });

  it('is deterministic: same inputs (in any order) give the same set', () => {
    const { entries, positions } = line();
    const a = drawnCharacterIds(entries, 'c3', positions, { x: 6, z: 1 }, 5);
    const b = drawnCharacterIds([...entries].reverse(), 'c3', positions, { x: 6, z: 1 }, 5);
    expect([...a].sort()).toEqual([...b].sort());
    expect([...drawnCharacterIds(entries, 'c3', positions, { x: 6, z: 1 }, 5)].sort()).toEqual([...a].sort());
  });

  it('draws everyone under the cap, and nobody missing from the roster', () => {
    const { entries, positions } = line();
    expect(drawnCharacterIds(entries, null, positions, { x: 0, z: 0 }, 200).size).toBe(10);
    expect(drawnCharacterIds(entries, 'gone', positions, { x: 0, z: 0 }, 2).has('gone')).toBeFalse();
  });
});

describe('townDeviceTier', () => {
  it('caps: 200 on desktop, 60 on mobile', () => {
    expect(TOWN_DRAW_CAP).toEqual({ desktop: 200, mobile: 60 });
  });

  it('a coarse pointer on a small screen is mobile; a large touch screen is not', () => {
    expect(townDeviceTier(fakeWindow({ coarse: true, screen: [390, 844], cores: 8, memory: 8 }))).toBe('mobile');
    expect(townDeviceTier(fakeWindow({ coarse: true, screen: [1920, 1080], cores: 8, memory: 8 }))).toBe('desktop');
  });

  it('few cores and little memory is mobile; unknown memory is not', () => {
    expect(townDeviceTier(fakeWindow({ coarse: false, screen: [1920, 1080], cores: 4, memory: 4 }))).toBe('mobile');
    expect(townDeviceTier(fakeWindow({ coarse: false, screen: [1920, 1080], cores: 4 }))).toBe('desktop');
    expect(townDeviceTier(fakeWindow({ coarse: false, screen: [1920, 1080], cores: 8, memory: 4 }))).toBe('desktop');
  });
});
