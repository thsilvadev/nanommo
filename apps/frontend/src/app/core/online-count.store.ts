import { Injectable, computed, signal } from '@angular/core';

const KEY = 'nanommo.onlineCount';

/**
 * Players online beside the global chat. The server only pushes the number when someone connects or
 * leaves, and the chat is rebuilt each time the player comes back to the grind screen, so the number
 * lives here (and in localStorage for the next visit) instead of starting at zero in the component.
 * Never below 1: whoever reads it is online.
 */
@Injectable({ providedIn: 'root' })
export class OnlineCountStore {
  private readonly last = signal(read());
  readonly count = computed(() => Math.max(1, this.last()));

  set(value: number): void {
    const n = Math.floor(Number(value));
    if (!Number.isFinite(n) || n < 0) return;
    this.last.set(n);
    try { localStorage.setItem(KEY, String(n)); } catch { /* private mode: memory is enough */ }
  }
}

function read(): number {
  try { const n = Math.floor(Number(localStorage.getItem(KEY))); return Number.isFinite(n) && n > 0 ? n : 0; }
  catch { return 0; }
}
