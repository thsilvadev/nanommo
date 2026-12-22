import { DestroyRef, effect, inject } from '@angular/core';
import { CharacterStore } from '../../core/game.store';

/** Runs `reload` a moment after the character changes on the server (a battle, a craft, an NPC): once per burst. */
export function reloadOnCharacterChange(reload: () => void): void {
  const character = inject(CharacterStore);
  let seen = character.character()?.stateVersion, timer: ReturnType<typeof setTimeout> | undefined;
  effect(() => {
    const version = character.character()?.stateVersion;
    if (version === seen) return;
    seen = version;
    clearTimeout(timer);
    timer = setTimeout(reload, 1000);
  });
  inject(DestroyRef).onDestroy(() => clearTimeout(timer));
}
