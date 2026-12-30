import { ChangeDetectionStrategy, Component, Input, OnChanges, SimpleChanges, inject } from '@angular/core';
import { LocaleService } from '../../../core/locale.service';

@Component({
  selector: 'app-tournament-battle-intro',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (delay !== null) {
      <div class="curtain" [style.animation-delay.ms]="delay" aria-hidden="true"></div>
      <strong [style.animation-delay.ms]="2400 + delay" (animationend)="finish()">{{ locale.t('Battle!') }}</strong>
    }
  `,
  styles: [`
    :host { pointer-events: none; position: absolute; inset: 0; z-index: 8; overflow: hidden; }
    .curtain { position: absolute; inset: 0; background: black; animation: curtain 2.4s ease-in-out both; }
    strong { position: absolute; inset: 0; display: grid; place-items: center;
      color: #ffdf37; font: bold clamp(3rem, 10vw, 8rem)/1 Georgia, serif;
      text-shadow: 0 0 .35em #482600, 0 3px 8px #000; animation: title 1.5s linear both; }
    /* Opaque from its first frame (the bracket already faded to black), then black → arena. */
    @keyframes curtain { 0%, 40% { opacity: 1; } 100% { opacity: 0; } }
    @keyframes title { 0% { opacity: 0; } 1%, 75% { opacity: 1; } 100% { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .curtain { animation-duration: .01s; animation-delay: 0s !important; } }
  `],
})
export class TournamentBattleIntroComponent implements OnChanges {
  protected readonly locale = inject(LocaleService);
  @Input({ required: true }) startedAt!: string;
  @Input({ required: true }) serverNow!: string;
  protected delay: number | null = null;

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['startedAt']) return;
    const elapsed = Math.max(0, Date.parse(this.serverNow) - Date.parse(this.startedAt));
    this.delay = elapsed < 4500 ? -elapsed : null;
  }

  protected finish(): void {
    this.delay = null;
  }
}
