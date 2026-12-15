import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { LocaleService } from '../../../core/locale.service';

export type TournamentTab = 'live' | 'setup' | 'rankings';

/** The tournament page's tabs: Live tournament, Battle Setup (a dot while your preparation is open), Rankings. */
@Component({
  selector: 'app-tournament-tabs',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'tablist', '[attr.aria-label]': "locale.t('Tournament')" },
  template: `
    <button type="button" role="tab" [attr.aria-selected]="tab === 'live'" (click)="tabChange.emit('live')">{{locale.t('Live tournament')}}</button>
    <button type="button" role="tab" [attr.aria-selected]="tab === 'setup'" (click)="tabChange.emit('setup')">{{locale.t('Battle Setup')}}
      @if (pending) { <span class="pending-dot" [attr.aria-label]="locale.t('Preparation open')"></span> }
    </button>
    <button type="button" role="tab" [attr.aria-selected]="tab === 'rankings'" (click)="tabChange.emit('rankings')">{{locale.t('Rankings')}}</button>
  `,
  styles: [`
:host { display:flex; gap:4px; }
button { position:relative; padding:5px 12px; background:#211a13; border:1px solid #6d5638; color:#d8c59f; font:inherit; cursor:pointer; }
button[aria-selected=true] { background:#4e3820; border-color:#e0b66b; color:#ffe7b5; }
.pending-dot { position:absolute; top:3px; right:3px; width:7px; height:7px; border-radius:50%; background:#f0b54a; box-shadow:0 0 6px #f0b54a; }
  `],
})
export class TournamentTabsComponent {
  protected readonly locale = inject(LocaleService);
  @Input({ required: true }) tab: TournamentTab = 'live';
  @Input() pending = false;
  @Output() readonly tabChange = new EventEmitter<TournamentTab>();
}
