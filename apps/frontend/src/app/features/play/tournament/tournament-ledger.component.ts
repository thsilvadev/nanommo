import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import { LocaleService } from '../../../core/locale.service';

export interface TournamentLedgerRow { name: string; team: string; amount: number; net: number; house: boolean }

/** After a match: every wager with its gain or loss, the house's stake included, for everyone to see. */
@Component({
  selector: 'app-tournament-ledger',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <table class="ledger" [attr.aria-label]="locale.t('Wager results')">
      <thead><tr><th>{{locale.t('Bettor')}}</th><th>{{locale.t('Bet')}}</th><th>{{locale.t('Result')}}</th></tr></thead>
      <tbody>
        @for (row of rows; track $index) {
          <tr [attr.data-team]="row.team" [class.house]="row.house">
            <td>{{row.name}}</td><td>{{row.amount}}</td>
            <td [class.gain]="row.net > 0" [class.loss]="row.net < 0">{{row.net > 0 ? '+' : ''}}{{row.net}}</td>
          </tr>
        }
      </tbody>
    </table>
  `,
  styles: [`
:host { display:block; }
.ledger { width:100%; border-collapse:collapse; font-variant-numeric:tabular-nums; }
.ledger th { text-align:left; color:#cdb68b; font-weight:600; border-bottom:1px solid #5a4730; padding:2px 4px; }
.ledger td { padding:2px 4px; border-inline-start:3px solid transparent; }
.ledger td:first-child { border-inline-start-color:var(--team); }
.ledger tr.house td:first-child { font-style:italic; color:#c9b78f; }
.ledger .gain { color:#9fe08e; }
.ledger .loss { color:#ff9f8f; }
  `],
})
export class TournamentLedgerComponent {
  protected readonly locale = inject(LocaleService);
  @Input({ required: true }) rows: TournamentLedgerRow[] = [];
}
