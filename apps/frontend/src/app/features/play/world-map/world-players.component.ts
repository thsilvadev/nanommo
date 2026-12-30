import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import type { WorldPlayer } from '@nanommo/shared';
import { PlayerPopoverComponent } from './player-popover.component';
import { WorldDotsComponent } from './world-dots.component';
import { WorldPinsComponent } from './world-pins.component';
import { WorldPlayersStore } from './world-players.store';
import { zoomBand } from './world-zoom';

/** What part of the world the canvas shows: its top left corner, in map pixels at zoom 1, and its size on the screen. */
export interface MapCamera { x: number; y: number; zoom: number; width: number; height: number }
export interface MapSpot { col: number; row: number; name: string }

/** The players on the world map. Exists only while the map is on the screen and not far away: that is when they are read. */
@Component({
  selector: 'app-world-players', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [WorldPinsComponent, WorldDotsComponent, PlayerPopoverComponent],
  template: `
    @if (near()) { <app-world-dots [maps]="store.maps()" [spots]="spots()" [camera]="camera()" (pick)="picked.set($event)" /> }
    @else { <app-world-pins [maps]="store.maps()" [spots]="spots()" [camera]="camera()" [marked]="marked()" (approach)="approach.emit($event)" /> }
    @if (picked(); as one) { <app-player-popover [player]="one.player" [anchor]="one.button" (closed)="picked.set(null)" /> }`,
  styles: [':host { position: absolute; inset: 0; z-index: 3; overflow: clip; pointer-events: none; }'],
})
export class WorldPlayersComponent {
  readonly characterId = input.required<string>();
  readonly spots = input.required<ReadonlyMap<string, MapSpot>>();
  readonly camera = input.required<MapCamera>();
  readonly marked = input<readonly (string | null | undefined)[]>([]);
  readonly approach = output<string>();
  protected readonly store = inject(WorldPlayersStore);
  protected readonly near = computed(() => zoomBand(this.camera().zoom, this.camera().width, this.camera().height) === 'near');
  protected readonly picked = signal<{ player: WorldPlayer; button: HTMLElement } | null>(null);

  constructor() {
    effect(() => { const id = this.characterId(); untracked(() => { this.picked.set(null); this.store.start(id); }); }, { allowSignalWrites: true });
    effect(() => { if (!this.near()) this.picked.set(null); }, { allowSignalWrites: true });
    inject(DestroyRef).onDestroy(() => this.store.stop());
  }
}
