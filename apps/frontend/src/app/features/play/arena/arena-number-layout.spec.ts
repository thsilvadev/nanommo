import { NUMBER_HOLD_MS, placeNumber, stackHud, type PlacedNumber } from './arena-number-layout';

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

describe('stackHud', () => {
  const overlaps = (a: { x: number; y: number; height: number }, b: { x: number; y: number; height: number }) =>
    Math.abs(a.x - b.x) < 76 && a.y < b.y + b.height && b.y < a.y + a.height;

  it('lifts a name and bars that would cover the ones of a neighbour', () => {
    const placed: Array<{ x: number; y: number; height: number }> = [];
    for (const [x, y] of [[600, 353], [593, 371], [598, 360]]) placed.push({ x, y: stackHud(placed, x, y, 32), height: 32 });
    expect(placed[0].y).toBe(353);
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) expect(overlaps(placed[i], placed[j])).withContext(`${i} and ${j}`).toBeFalse();
  });

  it('leaves fighters that are apart where they are', () => {
    expect(stackHud([{ x: 100, y: 100, height: 32 }], 200, 100, 32)).toBe(100);
    expect(stackHud([{ x: 100, y: 100, height: 32 }], 100, 140, 32)).toBe(140);
  });
});
