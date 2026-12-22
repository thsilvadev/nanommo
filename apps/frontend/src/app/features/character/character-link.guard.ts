import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { GameWindowId, GameWindowsStore } from '../../core/game-windows.store';

const WINDOWS: readonly GameWindowId[] = ['character', 'mastery', 'professions', 'quests', 'emblems'];

/** Links to the old Character page: each tab is a window over Play now, and what is left of the page is Gambits. */
export const characterLinkGuard: CanActivateFn = (route) => {
  const router = inject(Router), tab = route.queryParamMap.get('tab'), id = WINDOWS.find((window) => window === tab);
  if (!id) return router.parseUrl('/play/gambits');
  inject(GameWindowsStore).open(id);
  return router.parseUrl('/play/grind');
};
