import { GAME_WINDOW_DEFS } from './game-window-defs';
import { TEN_ROWS_HEIGHT, inventoryColumns, inventoryWidth } from './inventory-shape';
import { clampWindow } from './window-geometry';

describe('The windows of the game', () => {
  const pages = ['/play/grind', '/play/gambits', '/play/battle-logs', '/play/soul-shop', '/play/guide', '/play/patch-notes', '/play/bestiary', '/play/market'];

  it('have the keys of the design, in the order of the buttons', () => {
    expect(GAME_WINDOW_DEFS.map((def) => [def.id, def.key])).toEqual([['inventory', 'b'], ['character', 'c'], ['mastery', 's'], ['professions', 'p'], ['quests', 'q'], ['emblems', 'e'], ['friends', 'f']]);
  });

  it('grow the bag sideways with 60, 70 and 80 slots, and downwards with 55, 65 and 75', () => {
    expect([50, 55, 60, 65, 70, 75, 80].map(inventoryColumns)).toEqual([5, 5, 6, 5, 7, 5, 8]);
    expect(inventoryWidth(80)).toBeGreaterThan(inventoryWidth(50) + 3 * 49);
  });

  it('fit ten rows of the bag in an HD screen where they first open', () => {
    const bag = GAME_WINDOW_DEFS[0];
    for (const height of [720, 768, 950]) expect(bag.defaultPosition(new DOMRect(322, 84, 662, height - 90), 273, height).y + TEN_ROWS_HEIGHT).withContext(String(height)).toBeLessThanOrEqual(height);
  });

  it('show only on the game screen', () => {
    for (const def of GAME_WINDOW_DEFS) for (const page of pages) expect(def.availableOn(page)).withContext(def.id + ' ' + page).toBe(page === '/play/grind');
  });

  it('first open inside the canvas, left of the buttons, and never exactly on one another', () => {
    for (const [canvas, view] of [[new DOMRect(322, 84, 662, 665), { w: 1366, h: 768 }], [new DOMRect(368, 84, 1108, 974), { w: 1920, h: 1080 }]] as const) {
      const at = GAME_WINDOW_DEFS.map((def) => ({ def, ...def.defaultPosition(canvas, def.width, view.h) }));
      for (const { def, x, y } of at) {
        expect(x).withContext(def.id).toBeGreaterThanOrEqual(canvas.left);
        expect(x + def.width).withContext(def.id).toBeLessThanOrEqual(canvas.right - 100);
        expect(clampWindow({ x, y }, def.width, view)).toEqual({ x, y });
      }
      expect(new Set(at.map(({ y }) => y)).size).toBe(at.length);
    }
  });
});
