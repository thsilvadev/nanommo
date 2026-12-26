import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { GameWindowDef, GameWindowsStore } from '../../../core/game-windows.store';
import { ProgressionStore } from '../../../core/progression.store';
import { LocaleService } from '../../../core/locale.service';
import { ButtonTipDirective } from './button-tip.directive';

/** A small round button beside the map button: opens and closes one window. */
@Component({
  selector: 'app-window-button', standalone: true, imports: [ButtonTipDirective], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" [attr.aria-label]="label()" [appButtonTip]="name()" [attr.aria-pressed]="windows.isOpen(window().id)"
      (pointerdown)="$event.stopPropagation()" (click)="$event.stopPropagation(); windows.toggle(window().id)">
      <img [src]="window().icon" alt="" draggable="false" />
      @if (notice()) { <img class="dot" src="/assets/ui/notification_dot.png" alt="" draggable="false" /> }
    </button>`,
  styles: [`
    :host { display: inline-flex; }
    /* The map button's look (town-view-toggle), at half its size. */
    button { position: relative; width: 40px; height: 40px; padding: 0; display: grid; place-items: center; border: 0; border-radius: 50%; cursor: pointer;
      background: radial-gradient(circle at 50% 38%, #53415f 0%, #33283d 62%, #211a2a 100%);
      box-shadow: 0 0 0 2px #d9a441, inset 0 1px 0 rgba(255, 236, 190, 0.35), 0 3px 8px rgba(0, 0, 0, 0.55);
      transition: transform 120ms, box-shadow 120ms; }
    button:hover { transform: translateY(-1px); box-shadow: 0 0 0 2px #e8b955, inset 0 1px 0 rgba(255, 236, 190, 0.45), 0 5px 11px rgba(0, 0, 0, 0.6); }
    button:active { transform: translateY(0); }
    button:focus-visible { outline: 2px solid #ffd36a; outline-offset: 3px; }
    img { width: 28px; height: 28px; display: block; pointer-events: none; user-select: none; }
    /* The sprite is mostly glow and margin: 38 px of it show a 16 px dot. */
    .dot { position: absolute; top: -13px; right: -14px; width: 38px; height: 38px; max-width: none; }
  `],
})
export class WindowButtonComponent {
  readonly window = input.required<GameWindowDef>();
  protected readonly windows = inject(GameWindowsStore);
  private readonly locale = inject(LocaleService);
  private readonly progression = inject(ProgressionStore);
  protected readonly notice = computed(() => !!this.progression.notices()[this.window().id]);
  protected readonly name = computed(() => `${this.locale.t(this.window().button ?? this.window().title)} (${this.window().key.toUpperCase()})`);
  protected readonly label = computed(() => `${this.name()}${this.notice() ? '. ' + this.locale.t('You have points to spend') : ''}`);
}
