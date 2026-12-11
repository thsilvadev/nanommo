import { Component, inject, input } from '@angular/core';
import { LocaleService } from '../core/locale.service';

@Component({
  selector: 'app-emblem-icon', standalone: true,
  template: `@if (emblem() === 'pre_alpha') { <img src="/assets/ui/emblems/pre-alpha.svg" [attr.alt]="locale.t('Pre-Alpha Troop')" [attr.title]="locale.t('Idle Lords Pre-Alpha')" /> }`,
  styles: [`:host{display:inline-flex;vertical-align:middle;align-items:center;justify-content:center}img{display:block;width:1.15em;height:1.15em;object-fit:contain}`],
})
export class EmblemIconComponent {
  readonly emblem = input<string | null | undefined>(null);
  readonly locale = inject(LocaleService);
}
