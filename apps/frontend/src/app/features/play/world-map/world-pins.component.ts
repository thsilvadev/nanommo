import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { WorldMapPlayers } from '@nanommo/shared';
import { LocaleService } from '../../../core/locale.service';
import { PartyFaceService } from '../arena/party-face.service';
import { TILE } from './world-zoom';
import type { MapCamera, MapSpot } from './world-players.component';

/** Under the middle of the map, at zoom 1: clear of the big markers there (the player's own, the destination, the saved town). They shrink with the map, not grow. */
const UNDER_MARKER = 27;
/** Below this zoom three faces and a number are wider than a map. */
const THREE_FACES_ZOOM = 0.7;

/** From the first step in: on each map with people a pin with up to three faces and how many more there are. A click goes closer. */
@Component({
  selector: 'app-world-pins', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (pin of pins(); track pin.mapId) {
      <button type="button" class="pin" [attr.data-pin]="pin.mapId" [style.transform]="pin.at" [attr.aria-label]="pin.label" [title]="pin.label" (click)="approach.emit(pin.mapId)">
        @for (player of pin.faces; track player.characterId) {
          <span class="face">@if (faces.face($any(player.look)); as url) { <img [src]="url" alt=""> } @else { {{ player.name.slice(0, 1).toUpperCase() }} }</span>
        } @empty { <span class="dots" aria-hidden="true"><i></i><i></i><i></i></span> }
        @if (pin.more) { <b>{{ pin.faces.length ? '+' : '' }}{{ pin.more }}</b> }
      </button>
    }`,
  styles: [`
    :host { position: absolute; inset: 0; overflow: clip; pointer-events: none; }
    .pin { position: absolute; left: 0; top: 0; display: flex; align-items: center; height: 30px; box-sizing: border-box; padding: 1px 3px; border: 1px solid #d8b364; border-radius: 15px; background: #17110dee; box-shadow: 0 2px 7px #000c; color: #ffe7ae; font: 700 13px/1 system-ui, sans-serif; cursor: pointer; pointer-events: auto; }
    .pin:hover { border-color: #fff0c4; background: #35250f; }
    .pin:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
    .face { display: grid; place-items: center; box-sizing: border-box; width: 26px; height: 26px; border: 1px solid #8a6a3e; border-radius: 50%; background: #3a2a1a; overflow: hidden; }
    .face + .face { margin-left: -9px; }
    .face img { width: 100%; height: 100%; object-fit: cover; }
    b { padding: 0 6px 0 4px; }
    .dots { display: flex; gap: 3px; padding-left: 6px; }
    .dots i { width: 6px; height: 6px; border-radius: 50%; background: #a99c86; }
    .dots + b { color: #cbbd9f; }
  `],
})
export class WorldPinsComponent {
  readonly maps = input.required<readonly WorldMapPlayers[]>();
  readonly spots = input.required<ReadonlyMap<string, MapSpot>>();
  readonly camera = input.required<MapCamera>();
  readonly approach = output<string>();
  private readonly locale = inject(LocaleService);
  protected readonly faces = inject(PartyFaceService);

  protected readonly pins = computed(() => {
    const { x, y, zoom } = this.camera(), most = zoom < THREE_FACES_ZOOM ? 2 : 3;
    return this.maps().filter((map) => this.spots().has(map.mapId)).map((map) => {
      const spot = this.spots().get(map.mapId)!, faces = map.online.slice(0, most);
      const left = Math.round(((spot.col + 0.5) * TILE - x) * zoom), top = Math.round(((spot.row + 0.5) * TILE - y) * zoom + UNDER_MARKER * Math.min(1, zoom));
      return {
        mapId: map.mapId, faces, more: map.total - faces.length, at: `translate(${left}px, ${top}px) translateX(-50%)`,
        label: this.locale.t(map.total === 1 ? '{map}: 1 player. See them up close' : '{map}: {count} players. See them up close').replace('{map}', spot.name).replace('{count}', String(map.total)),
      };
    });
  });
}
