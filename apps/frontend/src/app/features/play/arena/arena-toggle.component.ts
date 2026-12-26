import { ChangeDetectionStrategy, Component, EventEmitter, Output, computed, inject, input } from '@angular/core';
import { LocaleService } from '../../../core/locale.service';
import type { ArenaChoice } from './arena-view-mode';
import { CharacterFaceService } from './character-face.service';
import { ButtonTipDirective } from '../windows/button-tip.directive';

/**
 * Round button at the bottom right of a non-town map. It shows the
 * other view: on the map a head (go to the arena), in
 * the arena the map. Hidden when the arena cannot run (no WebGL).
 */
@Component({
  selector: 'app-arena-toggle',
  standalone: true,
  imports: [ButtonTipDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (available()) {
      <button type="button" class="arena-view-button" [attr.aria-label]="label()" [appButtonTip]="label()"
        (pointerdown)="$event.stopPropagation()" (click)="$event.stopPropagation(); go()">
        @if (target() === 'arena' && face.url(); as picture) {
          <img class="face" [src]="picture" alt="" draggable="false" />
        } @else {
          <img [src]="target() === 'map' ? '/assets/ui/town-view-map.svg' : '/assets/ui/arena-view-head.svg'" alt="" draggable="false" />
        }
        @if (news()) { <img class="news" src="/assets/ui/notification_dot.png" [alt]="locale.t('A quest is waiting for you')" draggable="false" /> }
      </button>
    }`,
  styles: [`
    :host { display: inline-flex; }
    .arena-view-button { position: relative; width: 80px; height: 80px; padding: 0; display: grid; place-items: center; border: 0; border-radius: 50%; cursor: pointer;
      background: radial-gradient(circle at 50% 38%, #53415f 0%, #33283d 62%, #211a2a 100%);
      box-shadow: 0 0 0 2px #d9a441, inset 0 1px 0 rgba(255, 236, 190, 0.35), 0 3px 8px rgba(0, 0, 0, 0.55);
      transition: transform 120ms, box-shadow 120ms; }
    .arena-view-button:hover { transform: translateY(-1px); box-shadow: 0 0 0 2px #e8b955, inset 0 1px 0 rgba(255, 236, 190, 0.45), 0 5px 11px rgba(0, 0, 0, 0.6); }
    .arena-view-button:active { transform: translateY(0); }
    .arena-view-button:focus-visible { outline: 2px solid #ffd36a; outline-offset: 3px; }
    img { width: 60px; height: 60px; display: block; pointer-events: none; user-select: none; }
    img.face { width: 68px; height: 68px; border-radius: 50%; object-fit: cover; }
    img.news { position: absolute; right: 2px; top: 2px; width: 18px; height: 18px; border-radius: 0; }
  `],
})
export class ArenaToggleComponent {
  readonly mode = input.required<ArenaChoice>();
  readonly available = input(true);
  /** A coloured dot: something on the map is worth a look. */
  readonly news = input(false);
  @Output() readonly modeChange = new EventEmitter<ArenaChoice>();
  readonly locale = inject(LocaleService);
  /** The player's own face (rendered on the loading screen), shown instead of the head icon once known. */
  readonly face = inject(CharacterFaceService);
  readonly target = computed<ArenaChoice>(() => (this.mode() === 'arena' ? 'map' : 'arena'));

  /** With the key that does the same (MapBoardComponent). */
  protected readonly label = computed(() => `${this.locale.t(this.target() === 'map' ? 'Map' : 'Close map')} (M)`);

  go(): void {
    this.modeChange.emit(this.target());
  }
}
