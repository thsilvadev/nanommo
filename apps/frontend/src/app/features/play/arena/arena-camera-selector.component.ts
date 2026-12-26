import { ChangeDetectionStrategy, Component, HostListener, computed, inject } from '@angular/core';
import { LocaleService } from '../../../core/locale.service';
import { ArenaCameraPreference } from './arena-camera-preference.service';

/** Camera toggle: the icon and name of the camera in use; a click changes to the other (automatic, follow a character). */
@Component({
  selector: 'app-arena-camera-selector', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" [attr.aria-label]="label()" [title]="label() + '\n' + locale.t('Number keys or a click on a fighter follow that fighter.')" (click)="toggle()">
      <img [src]="'/assets/ui/camera-' + prefs.mode() + '.png'" alt="" draggable="false"><span class="name">{{ name() }}</span>
    </button>`,
  styles: [`
    :host { display:inline-block; }
    :host(.inline) { display:block; }
    button { display:flex; align-items:center; gap:8px; padding:0; border:0; border-radius:10px; background:none; color:#f3e6c8; cursor:pointer; }
    /* A dark plate: the icons are light and must read over any scenery. */
    img { display:block; box-sizing:border-box; width:52px; height:52px; padding:3px; border-radius:10px; background:#1b1426d9; box-shadow:0 0 0 1px #8f86c4, 0 3px 8px #0000008c; transition:transform .12s; }
    .name { font:bold 12px Arial; white-space:nowrap; text-shadow:0 0 2px #000, 0 0 2px #000, 0 1px 3px #000, 0 0 5px #000; }
    :host(.inline) .name { display:none; }
    button:hover img { transform:scale(1.06); }
    button:focus-visible { outline:2px solid #fff; outline-offset:2px; }`],
})
export class ArenaCameraSelectorComponent {
  protected readonly prefs = inject(ArenaCameraPreference);
  protected readonly locale = inject(LocaleService);
  protected readonly name = computed(() => this.locale.t(this.prefs.mode() === 'auto' ? 'Automatic camera' : 'Follow character'));
  protected readonly label = computed(() => `${this.locale.t('Camera')}: ${this.name()}`);

  protected toggle(): void { this.prefs.set(this.prefs.mode() === 'auto' ? 'follow' : 'auto'); }

  /** The map viewport behind the arena drags and clicks on its own: keep the toggle's presses to itself. */
  @HostListener('pointerdown', ['$event'])
  @HostListener('click', ['$event'])
  @HostListener('wheel', ['$event'])
  protected keep(event: Event): void { event.stopPropagation(); }
}
