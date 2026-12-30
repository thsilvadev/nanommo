import { Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'nanommo.arenaPassers';

/** Other players running by behind my fights: on unless turned off in this browser. */
@Injectable({ providedIn: 'root' })
export class PasserPreference {
  readonly on = signal(this.read());

  toggle(): void {
    this.on.update((on) => !on);
    try { localStorage.setItem(STORAGE_KEY, this.on() ? 'on' : 'off'); } catch { /* Storage may be disabled by browser policy. */ }
  }

  private read(): boolean {
    try { return localStorage.getItem(STORAGE_KEY) !== 'off'; } catch { return true; }
  }
}
