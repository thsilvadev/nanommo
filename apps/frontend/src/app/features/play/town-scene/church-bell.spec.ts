import {
  CHURCH_BELL_AMPLITUDE, CHURCH_BELL_STRIKE_MS, brasiliaHour, churchBellAngle, churchStrikeCount, churchStrikesBetween,
} from './church-bell';

describe('church bell (Brasília hours)', () => {
  // 2026-12-14 15:00 UTC = 12:00 in Brasília (UTC−3).
  const NOON_BRT = Date.UTC(2026, 11, 14, 15);

  it('reads the hour on Brasília time (UTC−3), whatever the browser zone', () => {
    expect(brasiliaHour(NOON_BRT)).toBe(12);
    expect(brasiliaHour(Date.UTC(2026, 11, 14, 3))).toBe(0);
    expect(brasiliaHour(Date.UTC(2026, 11, 14, 2, 59))).toBe(23);
    // No daylight saving since 2019: the same offset in January.
    expect(brasiliaHour(Date.UTC(2027, 0, 10, 18, 30))).toBe(15);
  });

  it('strikes once per hour of a 12-hour dial: 0 h and 12 h strike 12', () => {
    expect([0, 1, 5, 11, 12, 13, 23].map(churchStrikeCount)).toEqual([12, 1, 5, 11, 12, 1, 11]);
  });

  it('every strike of the hour is heard once across consecutive frames, none elsewhere in the hour', () => {
    const at3pm = Date.UTC(2026, 11, 14, 18); // 15:00 BRT → 3 strikes
    const heard: number[] = [];
    for (let t = at3pm - 5000; t < at3pm + 60_000; t += 16) heard.push(...churchStrikesBetween(t, t + 16).map(s => s.strike));
    expect(heard).toEqual([1, 2, 3]);
    expect(churchStrikesBetween(at3pm, at3pm + CHURCH_BELL_STRIKE_MS * 3).every(s => s.of === 3)).toBeTrue();
    expect(churchStrikesBetween(at3pm + 60_000, at3pm + 3_000_000)).toEqual([]);
  });

  it('noon rings 12 strikes; a strike more than a second late is skipped (tab coming back)', () => {
    // A 30 s gap ending half a second after the 12th strike: only that one is still fresh.
    const lastStrike = NOON_BRT + 11 * CHURCH_BELL_STRIKE_MS + CHURCH_BELL_STRIKE_MS / 4;
    expect(churchStrikesBetween(NOON_BRT - 1, lastStrike + 500)).toEqual([{ strike: 12, of: 12 }]);
    expect(churchStrikesBetween(NOON_BRT - 1, lastStrike + 1500)).toEqual([]);
    const heard: number[] = [];
    for (let t = NOON_BRT - 100; t < NOON_BRT + 40_000; t += 50) heard.push(...churchStrikesBetween(t, t + 50).map(s => s.strike));
    expect(heard).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('the bell swings only while it rings and is still the rest of the hour', () => {
    const at1pm = Date.UTC(2026, 11, 14, 16); // 13:00 BRT → 1 strike
    expect(churchBellAngle(at1pm - 1000)).toBe(0);
    expect(churchBellAngle(at1pm + CHURCH_BELL_STRIKE_MS / 4)).toBeCloseTo(CHURCH_BELL_AMPLITUDE, 5);
    expect(churchBellAngle(at1pm + 20_000)).toBe(0);
    expect(churchBellAngle(at1pm + 30 * 60_000)).toBe(0);
  });
});
