import { ChangeDetectionStrategy, Component, EventEmitter, Output, computed, inject, input } from '@angular/core';
import { LocaleService } from '../../../core/locale.service';
import { ButtonTipDirective } from '../windows/button-tip.directive';

export type MapViewMode = 'map' | 'town';

/**
 * Which view the map area shows. In a town the town scene (house) is the
 * default; the player's choice sticks only while staying in that town.
 */
export function mapViewMode(inTown: boolean, mapId: string | null | undefined, choice: { mapId: string; mode: MapViewMode } | null): MapViewMode {
  if (!inTown) return 'map';
  return choice && choice.mapId === mapId ? choice.mode : 'town';
}

/**
 * One round illustrated button at the bottom right. It shows the *other* view:
 * in the town it shows the map (and goes to the map); on the map it shows
 * the house (and goes back to the town).
 */
@Component({
  selector: 'app-town-view-toggle',
  standalone: true,
  imports: [ButtonTipDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="town-view-button" [class.map-highlight]="highlight()" [attr.aria-describedby]="highlight() ? 'first-trip-hint' : null" [attr.aria-label]="label()" [appButtonTip]="label()"
      (pointerdown)="$event.stopPropagation()" (click)="$event.stopPropagation(); go()">
      <img [src]="target() === 'map' ? '/assets/ui/town-view-map.svg' : '/assets/ui/town-view-house.svg'" alt="" draggable="false" />
      <span>{{locale.t(target() === 'map' ? 'Map' : 'Town')}}</span>
      @if (news()) { <img class="news" src="/assets/ui/notification_dot.png" [alt]="locale.t('A quest is waiting for you')" draggable="false" /> }
    </button>`,
  styles: [`
    :host { display: inline-flex; }
    .town-view-button { position: relative; width: 80px; height: 80px; padding: 4px; display: grid; place-content: center; justify-items: center; border: 0; border-radius: 50%; cursor: pointer;
      background: radial-gradient(circle at 50% 38%, #53415f 0%, #33283d 62%, #211a2a 100%);
      box-shadow: 0 0 0 2px #d9a441, inset 0 1px 0 rgba(255, 236, 190, 0.35), 0 3px 8px rgba(0, 0, 0, 0.55);
      transition: transform 120ms, box-shadow 120ms; }
    .town-view-button:hover { transform: translateY(-1px); box-shadow: 0 0 0 2px #e8b955, inset 0 1px 0 rgba(255, 236, 190, 0.45), 0 5px 11px rgba(0, 0, 0, 0.6); }
    .town-view-button:active { transform: translateY(0); }
    .town-view-button:focus-visible { outline: 2px solid #ffd36a; outline-offset: 3px; }
    .town-view-button span { color: #ffdf9e; font: 600 .75rem system-ui, sans-serif; }
    .town-view-button.map-highlight { outline: 2px solid #ffdd92; outline-offset: 4px; }
    img { width: 48px; height: 48px; display: block; pointer-events: none; user-select: none; }
    img.news { position: absolute; right: 2px; top: 2px; width: 18px; height: 18px; border-radius: 0; }
  `],
})
export class TownViewToggleComponent {
  readonly mode = input.required<MapViewMode>();
  readonly highlight = input(false);
  /** A coloured dot: something on the map is worth a look. */
  readonly news = input(false);
  @Output() readonly modeChange = new EventEmitter<MapViewMode>();
  readonly locale = inject(LocaleService);
  readonly target = computed<MapViewMode>(() => (this.mode() === 'town' ? 'map' : 'town'));

  /** With the key that does the same (MapBoardComponent). */
  protected readonly label = computed(() => `${this.locale.t(this.target() === 'map' ? 'Map' : 'Town')} (M)`);

  go(): void {
    this.modeChange.emit(this.target());
  }
}
