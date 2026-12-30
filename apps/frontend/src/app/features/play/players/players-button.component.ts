import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LocaleService } from '../../../core/locale.service';
import { MapPlayersStore } from '../../../core/map-players.store';
import { ButtonTipDirective } from '../windows/button-tip.directive';

/** How many are on this map, me included; with company it opens the list (PlayersPanelComponent). */
@Component({
  selector: 'app-players-button', standalone: true, imports: [ButtonTipDirective], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" [class.company]="company()" [disabled]="!company()" [attr.aria-expanded]="company() ? list.open() : null" [attr.aria-label]="label()" [appButtonTip]="label()"
      (pointerdown)="$event.stopPropagation()" (click)="$event.stopPropagation(); list.toggle()">
      <img src="/assets/ui/players.svg" alt="" width="26" height="26" draggable="false"><span>{{ total() }}</span>
    </button>`,
  styles: [`
    :host { pointer-events: auto; }
    button { display: flex; align-items: center; gap: 7px; height: 36px; padding: 0 14px 0 9px; border: 0; border-radius: 18px; cursor: pointer;
      background: radial-gradient(circle at 50% 20%, #53415f 0%, #33283d 62%, #211a2a 100%);
      box-shadow: 0 0 0 2px #d9a441, inset 0 1px 0 rgba(255, 236, 190, .35), 0 3px 8px rgba(0, 0, 0, .55); transition: transform 120ms, box-shadow 120ms; }
    button.company:hover, button[aria-expanded=true] { box-shadow: 0 0 0 2px #ffd36a, inset 0 1px 0 rgba(255, 236, 190, .45), 0 5px 11px rgba(0, 0, 0, .6); }
    button.company:hover { transform: translateY(-1px); }
    button:focus-visible { outline: 2px solid #ffd36a; outline-offset: 3px; }
    /* Alone: there is nobody to see. */
    button:disabled { cursor: default; background: #211b26d9; box-shadow: 0 0 0 1px #6d5836, 0 2px 5px rgba(0, 0, 0, .45); }
    button:disabled img { filter: grayscale(1); opacity: .5; }
    button:disabled span { color: #a4977f; }
    span { min-width: 10px; color: #ffdf9e; font: 600 17px system-ui, sans-serif; font-variant-numeric: tabular-nums; }
    img { pointer-events: none; user-select: none; }
  `],
})
export class PlayersButtonComponent {
  /** As the server counts them; before it says, there is at least me. */
  readonly count = input.required<number>();
  protected readonly list = inject(MapPlayersStore);
  private readonly locale = inject(LocaleService);
  protected readonly total = computed(() => Math.max(1, this.count()));
  protected readonly company = computed(() => this.total() > 1);
  protected readonly label = computed(() => this.company()
    ? this.locale.t('{n} players on this map, counting you').replace('{n}', `${this.total()}`) : this.locale.t('Only you on this map'));
}
