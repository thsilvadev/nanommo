import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { ApiService } from '../../../core/api.service';
import { LocaleService } from '../../../core/locale.service';

interface RankedFighter { id: string; name: string; kind: 'player' | 'bot' }
interface TeamRank { key: string; fighters: RankedFighter[]; wonAt: string; defenses: number }
interface PlayerRank { id: string; name: string; defenses: number; titles: number }
interface Rankings { teams: { season: TeamRank[]; allTime: TeamRank[] }; players: { season: PlayerRank[]; allTime: PlayerRank[] } }

/** Hall of Fame: champion teams by consecutive defences and players by the defences of the teams they were in. */
@Component({
  standalone: true, selector: 'app-tournament-rankings', imports: [CommonModule],
  template: `
  <section class="rankings">
    <div class="sub-tabs" role="tablist">
      <button type="button" role="tab" [attr.aria-selected]="view === 'teams'" (click)="view = 'teams'">{{locale.t('Teams')}}</button>
      <button type="button" role="tab" [attr.aria-selected]="view === 'players'" (click)="view = 'players'">{{locale.t('Players')}}</button>
    </div>
    <p class="error" *ngIf="error" role="alert">{{locale.t(error)}}</p>
    @if (data; as rankings) {
      <div class="boards">
        @for (board of boards; track board.key) {
          <section class="board">
            <h3>{{locale.t(board.title)}}</h3>
            @if (view === 'teams') {
              <ol>
                @for (team of rankings.teams[board.key]; track team.key; let index = $index) {
                  <li>
                    <span class="place">{{index + 1}}</span>
                    <span class="who">
                      @for (fighter of team.fighters; track fighter.id; let last = $last) {
                        <span [class.bot]="fighter.kind === 'bot'">{{fighter.name}}</span>{{last ? '' : ', '}}
                      }
                      <small>{{locale.t('Champions since')}} {{team.wonAt | date:'shortDate'}}</small>
                    </span>
                    <strong>{{team.defenses}}</strong>
                  </li>
                } @empty { <li class="empty">{{locale.t('No champions yet.')}}</li> }
              </ol>
            } @else {
              <ol>
                @for (player of rankings.players[board.key]; track player.id; let index = $index) {
                  <li>
                    <span class="place">{{index + 1}}</span>
                    <span class="who">{{player.name}} <small>{{player.titles}} {{locale.t(player.titles === 1 ? 'title' : 'titles')}}</small></span>
                    <strong>{{player.defenses}}</strong>
                  </li>
                } @empty { <li class="empty">{{locale.t('No champions yet.')}}</li> }
              </ol>
            }
          </section>
        }
      </div>
      <p class="hint">{{locale.t('Ranked by title defenses. The season is the calendar month (UTC).')}}</p>
    }
  </section>`,
  styles: [`
    :host { display:block; }
    .rankings { padding:12px; border:1px solid #53412b; background:#1c1610; display:grid; gap:10px; }
    .sub-tabs { display:flex; gap:6px; }
    .sub-tabs button { border:1px solid #917345; background:#2e2216; color:inherit; padding:5px 12px; font:inherit; cursor:pointer; }
    .sub-tabs button[aria-selected=true] { background:#5a3f22; border-color:#e0b66b; color:#ffe7b5; }
    .boards { display:grid; grid-template-columns:repeat(auto-fit, minmax(min(320px, 100%), 1fr)); gap:12px; }
    .board { border:1px solid #5a4a35; background:#211a13; padding:10px; }
    h3 { margin:0 0 8px; color:#efd6a4; font-size:1rem; }
    ol { list-style:none; margin:0; padding:0; display:grid; gap:4px; }
    li { display:grid; grid-template-columns:28px minmax(0, 1fr) auto; align-items:center; gap:8px; padding:5px 6px; background:#2a2118; }
    li:first-child:not(.empty) { background:#3b2b17; outline:1px solid #b98f4b; }
    li:nth-child(2) { background:#2f3135; outline:1px solid #a3abb5; }
    li:nth-child(3) { background:#38211a; outline:1px solid #a4603c; }
    .place { color:#e9c77d; font-weight:700; text-align:center; }
    li:nth-child(2) :is(.place, strong) { color:#d5dce4; }
    li:nth-child(3) :is(.place, strong) { color:#e39a70; }
    .who { min-width:0; overflow-wrap:anywhere; }
    .who small { display:block; color:#b7a88a; }
    .bot { color:#9c968c; }
    strong { color:#ffe2a0; font-variant-numeric:tabular-nums; }
    .empty { grid-template-columns:1fr; color:#a69a84; }
    .hint { margin:0; color:#a69a84; font-size:.9em; }
    .error { color:#ffac9c; }`],
})
export class TournamentRankingsComponent implements OnInit {
  private readonly api = inject(ApiService);
  protected readonly locale = inject(LocaleService);
  protected data: Rankings | null = null;
  protected error = '';
  protected view: 'teams' | 'players' = 'teams';
  protected readonly boards = [
    { key: 'season' as const, title: 'Top 8 of the season' },
    { key: 'allTime' as const, title: 'Top 8 of all time' },
  ];

  async ngOnInit() {
    try { this.data = await firstValueFrom(this.api.get<Rankings>('/tournament/rankings').pipe(timeout(8000))); }
    catch { this.error = this.locale.t('The tournament request failed.'); }
  }
}
