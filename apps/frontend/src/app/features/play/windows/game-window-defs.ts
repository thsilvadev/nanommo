import type { GameWindowDef } from '../../../core/game-windows.store';

/** Every window of the game shell. Nothing else needs to know a window by name to draw, open or place it. */
export const GAME_WINDOW_DEFS: readonly GameWindowDef[] = [
  {
    id: 'inventory', title: 'Inventory', key: 'b', icon: '/assets/ui/bag.svg', width: 260, openByDefault: true, keepMounted: true,
    // Market and Character still embed their own grid, and two of them (one fixed drop-list id) would break drops.
    availableOn: (path) => path === '/play/grind',
    // Under the buttons, the activity gauge and "Players in map".
    defaultPosition: (canvas, width) => ({ x: canvas.right - width - 16, y: canvas.top + 170 }),
    load: () => import('./inventory-window.component').then((m) => m.InventoryWindowComponent),
  },
];
