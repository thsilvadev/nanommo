import { ChangeDetectionStrategy, Component, HostListener, inject, signal } from '@angular/core';
import { LocaleService } from '../../../core/locale.service';
import { ArenaCameraPreference } from './arena-camera-preference.service';
import type { ArenaCameraMode } from './arena-runtime';

/** Camera mode picker: a small triangle that opens the two choices (automatic camera, follow a character). */
@Component({
  selector: 'app-arena-camera-selector', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="camera-toggle" [attr.aria-expanded]="open()" aria-haspopup="listbox"
      [attr.aria-label]="locale.t('Camera') + ': ' + locale.t(label(prefs.mode()))" (click)="open.set(!open())">
      {{ locale.t(label(prefs.mode())) }} <span aria-hidden="true">{{ open() ? '▴' : '▾' }}</span>
    </button>
    @if (open()) {
      <div class="camera-options" role="listbox" [attr.aria-label]="locale.t('Camera')">
        @for (mode of modes; track mode) {
          <button type="button" role="option" [attr.aria-selected]="prefs.mode() === mode" [attr.data-camera]="mode" (click)="choose(mode)">
            {{ locale.t(label(mode)) }}
          </button>
        }
        <small>{{ locale.t('Number keys or a click on a fighter follow that fighter.') }}</small>
      </div>
    }`,
  styles: [`
    :host { position:relative; display:inline-block; font:13px/1.3 Arial,sans-serif; color:#eee3cb; }
    button { font:inherit; color:inherit; cursor:pointer; }
    .camera-toggle { border:1px solid #9b7a48; border-inline-start:3px solid #e0b66b; background:#201b17f2; padding:5px 8px; font-weight:600; white-space:nowrap; }
    .camera-toggle span { color:#e0b66b; margin-left:4px; }
    .camera-options { position:absolute; z-index:20; top:calc(100% + 4px); left:0; min-width:100%; display:grid; gap:3px; padding:6px;
      background:rgb(27 21 17 / 96%); border:1px solid #635039; box-shadow:0 3px 16px #0006; }
    :host(.drop-up) .camera-options { top:auto; bottom:calc(100% + 4px); }
    :host(.align-end) .camera-options { left:auto; right:0; }
    :host(.inline) { display:block; }
    :host(.inline) .camera-options { position:static; margin-top:4px; box-shadow:none; }
    .camera-options button { text-align:left; border:1px solid #5d4a33; background:#2a2118; padding:4px 8px; white-space:nowrap; }
    .camera-options button[aria-selected=true] { border-color:#e0b66b; background:#4e3820; color:#ffe7b5; }
    .camera-options small { color:#b7a88a; max-width:220px; }`],
})
export class ArenaCameraSelectorComponent {
  protected readonly prefs = inject(ArenaCameraPreference);
  protected readonly locale = inject(LocaleService);
  protected readonly open = signal(false);
  protected readonly modes: ArenaCameraMode[] = ['auto', 'follow'];

  protected label(mode: ArenaCameraMode): string { return mode === 'auto' ? 'Automatic camera' : 'Follow character'; }

  protected choose(mode: ArenaCameraMode): void {
    this.prefs.set(mode);
    this.open.set(false);
  }

  /** The map viewport behind the arena drags and clicks on its own: keep the picker's presses to itself. */
  @HostListener('pointerdown', ['$event'])
  @HostListener('click', ['$event'])
  @HostListener('wheel', ['$event'])
  protected keep(event: Event): void { event.stopPropagation(); }

  @HostListener('document:keydown.escape')
  protected close(): void { this.open.set(false); }
}
