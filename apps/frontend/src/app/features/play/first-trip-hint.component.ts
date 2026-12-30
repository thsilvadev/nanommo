import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { LocaleService } from '../../core/locale.service';

@Component({
  selector: 'app-first-trip-hint',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside id="first-trip-hint">
      <span role="status">{{locale.t(step() === 'map-button' ? 'Open the map to leave town.' : 'Choose Green Grounds 0 for your first hunt.')}}</span>
      <button type="button" (click)="skip.emit()">{{locale.t('Skip')}}</button>
    </aside>
  `,
  styles: [`
    :host {
      position: absolute;
      right: 112px;
      top: 70px; /* beside the map button, under the players button; the bag opens right below */
      z-index: 8;
      width: min(17rem, calc(100% - 9rem));
    }
    :host(.by-tile) { width: min(14rem, calc(100% - 7rem)); right: auto; left: .75rem; top: auto; bottom: calc(var(--canvas-bottom, 0px) + .75rem + var(--map-corner-room, 0px)); }
    aside {
      display: grid;
      gap: .35rem;
      padding: .55rem .7rem;
      border: 1px solid #b99653;
      border-radius: .35rem;
      background: #221912;
      color: #f7e4be;
      box-shadow: 0 3px 13px #0009;
      font: .82rem/1.35 system-ui, sans-serif;
    }
    button { justify-self: start; background: transparent; border: 0; padding: 0 .15rem; color: #dfbc86; text-decoration: underline; cursor: pointer; }
  `],
})
export class FirstTripHintComponent {
  readonly step = input.required<'map-button' | 'destination'>();
  readonly skip = output<void>();
  protected readonly locale = inject(LocaleService);
}
