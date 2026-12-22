import type { WindowPoint } from '../../../core/game-windows.store';

/** How much of a window always stays on screen, so its title bar can be grabbed back. */
const REACH_X = 80, REACH_Y = 40;

export function clampWindow(at: WindowPoint, width: number, view: { w: number; h: number }): WindowPoint {
  return {
    x: Math.max(REACH_X - width, Math.min(at.x, view.w - REACH_X)),
    y: Math.max(0, Math.min(at.y, view.h - REACH_Y)),
  };
}
