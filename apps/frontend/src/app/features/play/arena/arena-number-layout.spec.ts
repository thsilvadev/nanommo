import { NUMBER_HOLD_MS, placeNumber, type PlacedNumber } from './arena-number-layout';

describe('arena floating number layout', () => {
  const overlap = (a: PlacedNumber, b: PlacedNumber) => Math.abs(a.x - b.x) < 46 && Math.abs(a.y - b.y) < 30;

  it('starts the first number on its fighter', () => {
    expect(placeNumber([], 100, 200, 0)).toEqual({ dx: 0, dy: 0, mirror: false });
  });

  it('never starts a burst of hits on the same fighter on top of each other', () => {
    const placed: PlacedNumber[] = [];
    for (let i = 0; i < 12; i++) {
      const p = placeNumber(placed, 300, 300, i * 40);
      placed.push({ x: 300 + p.dx, y: 300 + p.dy, atMs: i * 40 });
    }
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
      expect(overlap(placed[i], placed[j])).withContext(`${i} and ${j}`).toBeFalse();
    }
  });

  it('keeps neighbours apart and alternates the arc', () => {
    const first = placeNumber([], 100, 100, 0);
    const second = placeNumber([{ x: 100, y: 100, atMs: 0 }], 120, 104, 10);
    expect(overlap({ x: 100, y: 100, atMs: 0 }, { x: 120 + second.dx, y: 104 + second.dy, atMs: 10 })).toBeFalse();
    expect(first.mirror).not.toBe(second.mirror);
  });

  it('frees a spot once the earlier number has flown away', () => {
    expect(placeNumber([{ x: 100, y: 100, atMs: 0 }], 100, 100, NUMBER_HOLD_MS + 1)).toEqual({ dx: 0, dy: 0, mirror: false });
  });
});
