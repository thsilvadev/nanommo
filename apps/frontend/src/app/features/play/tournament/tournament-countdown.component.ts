import { ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy, OnInit, inject, input } from '@angular/core';

/** From here down the countdown turns red and beats. */
export const COUNTDOWN_URGENT_SECONDS = 10;

export function countdownLabel(deadlineMs: number, nowMs: number): { text: string; urgent: boolean } {
  const left = Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000)) || 0;
  return { text: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, urgent: left <= COUNTDOWN_URGENT_SECONDS };
}

/** The big clock of a waiting phase: preparation, open bets. */
@Component({
  selector: 'app-tournament-countdown',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="countdown" role="timer"><span class="label">{{label()}}</span><strong class="time"></strong></div>`,
  styles: [`
    :host { display: block; width: max-content; }
    .countdown { display: grid; justify-items: center; gap: 2px; padding: .4rem 1.6rem .5rem; border: 1px solid #c9a15a; border-radius: .5rem;
      background: linear-gradient(180deg, #33261af2, #17110df2); box-shadow: 0 0 18px #e2a84338; }
    .label { color: #e9d3a4; font-size: .95rem; letter-spacing: .08em; text-transform: uppercase; }
    .time { color: #ffd36a; font: bold clamp(2.4rem, 4.5vw, 3.6rem)/1 Georgia, serif; font-variant-numeric: tabular-nums; text-shadow: 0 2px 6px #000; }
    .urgent { border-color: #d8402f; box-shadow: 0 0 22px #d8402f66; }
    .urgent .time { color: #ff6a5a; animation: beat 1s ease-in-out infinite; }
    @keyframes beat { 50% { transform: scale(1.08); } }
    @media (prefers-reduced-motion: reduce) { .urgent .time { animation: none; } }
    :host(.compact) .countdown { padding: .2rem .9rem .3rem; }
    :host(.compact) .label { font-size: .75rem; }
    :host(.compact) .time { font-size: 1.9rem; }
  `],
})
export class TournamentCountdownComponent implements OnInit, OnDestroy {
  readonly label = input.required<string>();
  readonly deadline = input.required<string>();
  /** Server time in ms (the deadline's clock). */
  readonly clock = input.required<() => number>();

  private readonly zone = inject(NgZone);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private timer?: ReturnType<typeof setInterval>;

  ngOnInit(): void {
    this.zone.runOutsideAngular(() => { this.timer = setInterval(() => this.paint(), 250); });
    this.paint();
  }

  ngOnDestroy(): void { clearInterval(this.timer); }

  /** Writes the DOM directly, outside the zone, like the match clock. */
  private paint(): void {
    const next = countdownLabel(Date.parse(this.deadline()), this.clock()());
    const box = this.host.nativeElement.querySelector('.countdown'), time = this.host.nativeElement.querySelector('.time');
    box?.classList.toggle('urgent', next.urgent);
    if (time && time.textContent !== next.text) time.textContent = next.text;
  }
}
