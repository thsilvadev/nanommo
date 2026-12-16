import { ChangeDetectionStrategy, Component, ElementRef, Input, NgZone, OnDestroy, OnInit, inject } from '@angular/core';
import { TOURNAMENT_SUDDEN_DEATH_SECONDS } from '@nanommo/shared';
import { LocaleService } from '../../../core/locale.service';

/** Normal time counts down (rounded up); at zero it turns into sudden death and counts the extra time up. */
export function matchClockLabel(elapsedMs: number, suddenDeathMs: number): { text: string; sudden: boolean } {
  const mmss = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const elapsed = Math.max(0, elapsedMs);
  if (elapsed >= suddenDeathMs) return { text: `+${mmss(elapsed - suddenDeathMs)}`, sudden: true };
  return { text: mmss(Math.ceil((suddenDeathMs - elapsed) / 1000) * 1000), sudden: false };
}

@Component({
  selector: 'app-tournament-match-clock',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="clock" [class.sudden]="sudden"><span class="label">{{label}}</span><strong class="time">{{text}}</strong></div>`,
  styles: [`
    :host { pointer-events: none; position: absolute; top: .6rem; left: 50%; transform: translateX(-50%); z-index: 6; }
    .clock { display: grid; justify-items: center; padding: .15rem .9rem; border: 1px solid #574939; border-radius: .4rem;
      background: rgba(10, 8, 6, .6); color: #f0e4cc; font: bold 1.3rem/1.1 Georgia, serif; text-shadow: 0 1px 3px #000; }
    .label { font-size: .7rem; letter-spacing: .08em; text-transform: uppercase; color: #ff6a5a; }
    .label:empty { display: none; }
    .clock.sudden { border-color: #a32a22; color: #ff5a4a; }
  `],
})
export class TournamentMatchClockComponent implements OnInit, OnDestroy {
  /** Server-time start of the battle (ms). */
  @Input({ required: true }) startAtMs!: number;
  /** The battle's clock on screen (server-time ms): the playback's, so sudden death shows when the light and bombs do. */
  @Input({ required: true }) clock!: () => number;
  /** Sudden death arrives at 240 s in v2 matches (the battle data does not expose the rules version here). */
  @Input() suddenDeathMs = TOURNAMENT_SUDDEN_DEATH_SECONDS[2] * 1000;

  private readonly zone = inject(NgZone);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly locale = inject(LocaleService);
  private timer: ReturnType<typeof setInterval> | null = null;
  protected text = '';
  protected sudden = false;
  protected label = '';

  ngOnInit(): void {
    this.tick();
    this.zone.runOutsideAngular(() => { this.timer = setInterval(() => this.paint(), 250); });
  }

  ngOnDestroy(): void { if (this.timer) clearInterval(this.timer); }

  private tick(): void {
    const next = matchClockLabel(this.clock() - this.startAtMs, this.suddenDeathMs);
    this.text = next.text; this.sudden = next.sudden;
    this.label = next.sudden ? this.locale.t('Sudden death') : '';
  }

  /** Writes the DOM directly, outside the zone, like the arena HUD. */
  private paint(): void {
    this.tick();
    const root: HTMLElement = this.host.nativeElement;
    root.querySelector('.clock')?.classList.toggle('sudden', this.sudden);
    const label = root.querySelector('.label'), time = root.querySelector('.time');
    if (label && label.textContent !== this.label) label.textContent = this.label;
    if (time && time.textContent !== this.text) time.textContent = this.text;
  }
}
