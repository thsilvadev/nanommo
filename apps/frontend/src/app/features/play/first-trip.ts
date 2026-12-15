import { Injectable, signal } from '@angular/core';

export const FIRST_HUNT_MAP = 'map_green_grounds_0';

export function firstTripHint(context: {
  eligible: boolean;
  ready: boolean;
  busy: boolean;
  choice: 'town' | 'map' | 'arena';
  waited: boolean;
}): 'map-button' | 'destination' | null {
  if (!context.eligible || !context.ready || context.busy) return null;
  if (context.choice === 'map') return 'destination';
  return context.choice === 'town' && context.waited ? 'map-button' : null;
}

export function confirmedDeparture(state: {
  currentMapId?: string;
  travelIntent?: { destinationMapId?: string } | null;
  pendingMapTransition?: { destinationMapId?: string } | null;
}, origin: string) {
  return [state.currentMapId, state.travelIntent?.destinationMapId, state.pendingMapTransition?.destinationMapId]
    .some(destination => !!destination && destination !== origin);
}

@Injectable({ providedIn: 'root' })
export class FirstTrip {
  private readonly finished = signal(new Set<string>());
  private readonly replaying = signal<string | null>(null);
  private key(id: string) { return 'nanommo:first-trip:' + id; }

  wantsReplay(id: string) { return this.replaying() === id; }

  eligible(id: string, unexplored: boolean) {
    if (this.wantsReplay(id)) return true;
    if (!unexplored || this.finished().has(id)) return false;
    try { return localStorage.getItem(this.key(id)) !== 'done'; } catch { return true; }
  }

  replay(id: string) { this.replaying.set(id); }

  finish(id: string) {
    this.finished.update(previous => new Set(previous).add(id));
    if (this.wantsReplay(id)) this.replaying.set(null);
    try { localStorage.setItem(this.key(id), 'done'); } catch { /* In-memory preference still applies. */ }
  }
}
