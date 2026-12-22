import { clampWindow } from './window-geometry';

describe('clampWindow', () => {
  const view = { w: 1000, h: 700 };

  it('leaves a window that is in reach alone', () => {
    expect(clampWindow({ x: 100, y: 100 }, 260, view)).toEqual({ x: 100, y: 100 });
  });

  it('keeps 80 px of the width and 40 px of the height on screen', () => {
    expect(clampWindow({ x: 5000, y: 5000 }, 260, view)).toEqual({ x: 920, y: 660 });
    expect(clampWindow({ x: -900, y: -50 }, 260, view)).toEqual({ x: -180, y: 0 });
  });
});
