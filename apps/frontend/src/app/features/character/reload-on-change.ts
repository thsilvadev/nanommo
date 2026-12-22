import { DestroyRef, effect, inject } from '@angular/core';

/** Runs `reload` a moment after any value `watch` returns has changed: once per burst, never after the window closed. */
export function reloadOnChange(watch: () => readonly unknown[], reload: () => void): void {
  let seen = watch(), timer: ReturnType<typeof setTimeout> | undefined;
  effect(() => {
    const now = watch();
    if (now.every((value, i) => value === seen[i])) return;
    seen = now;
    clearTimeout(timer);
    timer = setTimeout(reload, 1000);
  });
  inject(DestroyRef).onDestroy(() => clearTimeout(timer));
}
