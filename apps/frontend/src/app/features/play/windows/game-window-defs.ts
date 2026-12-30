import type { GameWindowDef, WindowPoint } from '../../../core/game-windows.store';

/** The column of round buttons at the right edge of the canvas (map-board.css). */
const BUTTONS_WIDTH = 110;

/** In the free part of the canvas, each a step lower than the one before: opened together, every title bar shows. */
const cascade = (step: number) => (canvas: DOMRect, width: number): WindowPoint => ({
  x: canvas.left + Math.max(8, Math.min(24 * step + (canvas.width - 700) / 4, canvas.width - BUTTONS_WIDTH - width)),
  y: canvas.top + 56 + 34 * step,
});
const always = () => true;

/** Every window of the game shell, in the order of its buttons. Nothing else needs to know a window by name to draw, open or place it. */
export const GAME_WINDOW_DEFS: readonly GameWindowDef[] = [
  {
    id: 'inventory', title: 'Inventory', button: 'Backpack', key: 'b', icon: '/assets/ui/bag.svg', width: 260, openByDefault: true, keepMounted: true,
    // Market still embeds its own grid, and two of them (one fixed drop-list id) would break drops.
    availableOn: (path) => path.startsWith('/play/') && path !== '/play/market',
    // Left of the buttons, under "Players in map" and the first-trip hint.
    defaultPosition: (canvas, width) => ({ x: canvas.right - width - BUTTONS_WIDTH, y: canvas.top + 116 }),
    load: () => import('./inventory-window.component').then((m) => m.InventoryWindowComponent),
  },
  {
    id: 'character', title: 'Attributes', button: 'Character', key: 'c', icon: '/assets/ui/window-character.svg', width: 530, openByDefault: false, keepMounted: false,
    availableOn: always, defaultPosition: cascade(0),
    load: () => import('../../character/attributes-window.component').then((m) => m.AttributesWindowComponent),
  },
  {
    id: 'mastery', title: 'Mastery', key: 's', icon: '/assets/ui/window-mastery.svg', width: 540, fillsPhone: true, openByDefault: false, keepMounted: false,
    availableOn: always, defaultPosition: cascade(2),
    load: () => import('../../character/mastery-window.component').then((m) => m.MasteryWindowComponent),
  },
  {
    id: 'professions', title: 'Professions', key: 'p', icon: '/assets/ui/window-professions.svg', width: 360, openByDefault: false, keepMounted: false,
    availableOn: always, defaultPosition: cascade(3),
    load: () => import('../../character/professions-window.component').then((m) => m.ProfessionsWindowComponent),
  },
  {
    id: 'quests', title: 'Quests', key: 'q', icon: '/assets/ui/window-quests.svg', width: 420, openByDefault: false, keepMounted: false,
    availableOn: always, defaultPosition: cascade(4),
    load: () => import('../../character/quests-window.component').then((m) => m.QuestsWindowComponent),
  },
  {
    id: 'emblems', title: 'Emblems', key: 'e', icon: '/assets/ui/window-emblems.svg', width: 300, openByDefault: false, keepMounted: false,
    availableOn: always, defaultPosition: cascade(5),
    load: () => import('../../character/emblems-window.component').then((m) => m.EmblemsWindowComponent),
  },
  {
    id: 'friends', title: 'Friends', key: 'f', icon: '/assets/ui/window-friends.svg', width: 340, openByDefault: false, keepMounted: false,
    availableOn: always, defaultPosition: cascade(6),
    load: () => import('../../social/friends-window.component').then((m) => m.FriendsWindowComponent),
  },
];
