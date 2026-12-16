import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, AfterViewInit, AfterViewChecked, inject, signal, viewChild } from '@angular/core';
import { NowPlayingService } from './now-playing.service';

const SEPARATOR = '   ♫   ';
const SCROLL_PX_PER_SECOND = 40;

@Component({
  selector: 'app-now-playing-ticker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (nowPlaying.track(); as track) {
      <div class="ticker" #box [class.scrolling]="scrolling()" [class.static]="reduced()" [attr.title]="'♫ ' + track"
        [style.--ticker-duration.s]="duration()" role="status">
        <span class="run">{{ scrolling() ? ('♫ ' + track + sep + '♫ ' + track) : '♫ ' + track }}</span>
        <span class="measure" #plain aria-hidden="true">♫ {{track}}</span>
        <span class="measure" #period aria-hidden="true">♫ {{track}}{{sep}}</span>
      </div>
    }
  `,
  styles: [`
    :host { display: inline-block; min-width: 0; }
    .ticker { position: relative; width: 22ch; max-width: 30vw; overflow: hidden; white-space: pre; font-size: .8rem; color: #e1bd82; cursor: default; }
    .ticker.static .run { display: block; overflow: hidden; text-overflow: ellipsis; }
    .run { display: inline-block; }
    .measure { position: absolute; left: 0; top: 0; visibility: hidden; pointer-events: none; }
    .ticker.scrolling .run { animation: ticker-scroll var(--ticker-duration, 20s) linear infinite; }
    @keyframes ticker-scroll { from { transform: translateX(0); } to { transform: translateX(-50%); } }
    @media (prefers-reduced-motion: reduce) { .ticker.scrolling .run { animation: none; } }
  `],
})
export class NowPlayingTickerComponent implements AfterViewInit, AfterViewChecked, OnDestroy {
  protected readonly nowPlaying = inject(NowPlayingService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly sep = SEPARATOR;
  private readonly motion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  protected readonly reduced = signal(!!this.motion?.matches);
  protected readonly scrolling = signal(false);
  protected readonly duration = signal(0);
  private readonly box = viewChild<ElementRef<HTMLElement>>('box');
  private readonly plain = viewChild<ElementRef<HTMLElement>>('plain');
  private readonly period = viewChild<ElementRef<HTMLElement>>('period');
  private measured: string | null = null;
  private destroyed = false;
  private observer: ResizeObserver | null = null;
  private readonly onMotion = (e: MediaQueryListEvent) => { this.reduced.set(e.matches); this.schedule(); };

  ngAfterViewInit(): void {
    this.motion?.addEventListener?.('change', this.onMotion);
    if (typeof ResizeObserver === 'function') {
      this.observer = new ResizeObserver(() => this.schedule());
      this.observer.observe(this.host.nativeElement);
    }
  }

  ngAfterViewChecked(): void {
    const track = this.nowPlaying.track();
    if (track === this.measured) return;
    this.measured = track;
    this.schedule();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.observer?.disconnect();
    this.motion?.removeEventListener?.('change', this.onMotion);
  }

  /** Writes happen outside the change-detection pass. */
  private schedule(): void { queueMicrotask(() => { if (!this.destroyed) this.measure(); }); }

  /** Measures the single text in hidden spans, so it is right whatever the run is showing now. */
  private measure(): void {
    const box = this.box()?.nativeElement, plain = this.plain()?.nativeElement, period = this.period()?.nativeElement;
    if (box) this.observer?.observe(box);
    if (this.reduced() || !box || !plain || !period) { this.scrolling.set(false); return; }
    const fits = plain.offsetWidth <= box.clientWidth;
    this.scrolling.set(!fits);
    if (!fits) this.duration.set(Math.max(4, period.offsetWidth / SCROLL_PX_PER_SECOND));
  }
}
