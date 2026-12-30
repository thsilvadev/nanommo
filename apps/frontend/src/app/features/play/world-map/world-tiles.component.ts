import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { mapTileUrl } from '../map-art';
import type { MapCamera } from './world-players.component';
import { TILE, zoomBand } from './world-zoom';

const COLS = 15, ROWS = 13;

/** The map's sharp squares, over the whole picture: only up close, only what is on the screen and already found. */
@Component({
  selector: 'app-world-tiles', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (tile of tiles(); track tile.key) { <img [class.ready]="ready().has(tile.key)" [src]="tile.url" [style.left.px]="tile.col * side" [style.top.px]="tile.row * side" alt="" draggable="false" decoding="async" (load)="mark(ready, tile.key)" (error)="mark(failed, tile.key)"> }`,
  styles: [`
    :host { position: absolute; inset: 0; pointer-events: none; }
    img { position: absolute; width: ${TILE}px; height: ${TILE}px; max-width: none; opacity: 0; transition: opacity .2s; user-select: none; }
    img.ready { opacity: 1; }
    @media (prefers-reduced-motion: reduce) { img { transition: none; } }
  `],
})
export class WorldTilesComponent {
  readonly camera = input.required<MapCamera>();
  /** The squares already found, as "x,y"; null: all of them. */
  readonly revealed = input.required<ReadonlySet<string> | null>();
  protected readonly side = TILE;
  protected readonly ready = signal<ReadonlySet<string>>(new Set());
  protected readonly failed = signal<ReadonlySet<string>>(new Set());
  protected readonly tiles = computed(() => {
    const { x, y, zoom, width, height } = this.camera(), found = this.revealed(), failed = this.failed();
    if (!width || zoomBand(zoom, width, height) !== 'near') return [];
    const span = (from: number, size: number, count: number) => [Math.max(0, Math.floor(from / TILE)), Math.min(count, Math.ceil((from + size / zoom) / TILE))];
    const [left, right] = span(x, width, COLS), [top, bottom] = span(y, height, ROWS), tiles: Array<{ key: string; col: number; row: number; url: string }> = [];
    for (let row = top; row < bottom; row++) for (let col = left; col < right; col++) {
      const key = `${col}-${row}`;
      if (!failed.has(key) && (!found || found.has(`${col - 7},${6 - row}`))) tiles.push({ key, col, row, url: mapTileUrl(col, row) });
    }
    return tiles;
  });

  protected mark(set: typeof this.ready, key: string): void { set.update((keys) => new Set(keys).add(key)); }
}
