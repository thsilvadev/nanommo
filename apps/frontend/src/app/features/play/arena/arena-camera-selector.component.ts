import { ChangeDetectionStrategy, Component, HostListener, computed, inject } from '@angular/core';
import { LocaleService } from '../../../core/locale.service';
import { ArenaCameraPreference } from './arena-camera-preference.service';

/** Camera toggle: one small icon, of the camera in use; a click changes to the other (automatic, follow a character). */
@Component({
  selector: 'app-arena-camera-selector', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" [attr.aria-label]="label()" [title]="label() + '\n' + locale.t('Number keys or a click on a fighter follow that fighter.')" (click)="toggle()">
      <img [src]="'/assets/ui/camera-' + prefs.mode() + '.png'" alt="" draggable="false">
    </button>`,
  styles: [`
    :host { display:inline-block; }
    :host(.inline) { display:block; }
    button { display:block; width:32px; height:32px; padding:0; border:0; border-radius:6px; background:none; cursor:pointer; }
    img { display:block; width:100%; height:100%; filter:drop-shadow(0 1px 2px #000); transition:transform .12s; }
    button:hover img { transform:scale(1.12); }
    button:focus-visible { outline:2px solid #fff; outline-offset:2px; }`],
})
export class ArenaCameraSelectorComponent {
  protected readonly prefs = inject(ArenaCameraPreference);
  protected readonly locale = inject(LocaleService);
  protected readonly label = computed(() => `${this.locale.t('Camera')}: ${this.locale.t(this.prefs.mode() === 'auto' ? 'Automatic camera' : 'Follow character')}`);

  protected toggle(): void { this.prefs.set(this.prefs.mode() === 'auto' ? 'follow' : 'auto'); }

  /** The map viewport behind the arena drags and clicks on its own: keep the toggle's presses to itself. */
  @HostListener('pointerdown', ['$event'])
  @HostListener('click', ['$event'])
  @HostListener('wheel', ['$event'])
  protected keep(event: Event): void { event.stopPropagation(); }
}
