import { Injectable, signal } from '@angular/core';
import type { ArenaCameraMode } from './arena-runtime';

const STORAGE_KEY = 'nanommo.arenaCamera';

/** The player's camera choice (automatic or follow a character), kept in this browser for every next battle. */
@Injectable({ providedIn: 'root' })
export class ArenaCameraPreference {
  readonly mode = signal<ArenaCameraMode>(this.read());

  set(mode: ArenaCameraMode): void {
    this.mode.set(mode);
    try { localStorage.setItem(STORAGE_KEY, mode); } catch { /* Storage may be disabled by browser policy. */ }
  }

  private read(): ArenaCameraMode {
    try { return localStorage.getItem(STORAGE_KEY) === 'follow' ? 'follow' : 'auto'; }
    catch { return 'auto'; }
  }
}
