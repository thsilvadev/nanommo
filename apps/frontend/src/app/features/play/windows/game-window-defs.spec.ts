import { GAME_WINDOW_DEFS } from './game-window-defs';
import { clampWindow } from './window-geometry';

describe('The windows of the game', () => {
  const pages = ['/play/grind', '/play/gambits', '/play/battle-logs', '/play/soul-shop', '/play/guide', '/play/patch-notes', '/play/market'];

  it('have the keys of the design, in the order of the buttons', () => {
    expect(GAME_WINDOW_DEFS.map((def) => [def.id, def.key])).toEqual([['inventory', 'b'], ['character', 'c'], ['mastery', 's'], ['professions', 'p'], ['quests', 'q'], ['emblems', 'e'], ['friends', 'f']]);
  });

  it('open on every /play page, the bag not on Market, which has its own grid', () => {
    for (const def of GAME_WINDOW_DEFS) for (const page of pages) expect(def.availableOn(page)).withContext(def.id + ' ' + page).toBe(def.id !== 'inventory' || page !== '/play/market');
  });

  it('first open inside the canvas, left of the buttons, and never exactly on one another', () => {
    for (const [canvas, view] of [[new DOMRect(322, 84, 662, 665), { w: 1366, h: 768 }], [new DOMRect(368, 84, 1108, 974), { w: 1920, h: 1080 }]] as const) {
      const at = GAME_WINDOW_DEFS.map((def) => ({ def, ...def.defaultPosition(canvas, def.width) }));
      for (const { def, x, y } of at) {
        expect(x).withContext(def.id).toBeGreaterThanOrEqual(canvas.left);
        expect(x + def.width).withContext(def.id).toBeLessThanOrEqual(canvas.right - 100);
        expect(clampWindow({ x, y }, def.width, view)).toEqual({ x, y });
      }
      expect(new Set(at.map(({ y }) => y)).size).toBe(at.length);
    }
  });
});
