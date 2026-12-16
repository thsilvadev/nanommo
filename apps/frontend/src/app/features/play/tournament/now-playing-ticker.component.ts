import { AfterViewChecked, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, ViewChild, inject } from '@angular/core';
import { NowPlayingService } from './now-playing.service';

const SEPARATOR = '   ♫   ';
const SCROLL_PX_PER_SECOND = 40;

/** The radio's current song in a fixed-width box; scrolls right-to-left when it does not fit (not with reduced motion). */
@Component({
  selector: 'app-now-playing-ticker',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (nowPlaying.track(); as track) {
      <div class="ticker" #box [class.scrolling]="scrolling" [class.static]="reduced" [attr.title]="'♫ ' + track"
        [style.--ticker-duration.s]="duration" role="status">
        <span class="run" #run>{{ scrolling ? ('♫ ' + track + sep + '♫ ' + track) : '♫ ' + track }}</span>
      </div>
    }
  `,
  styles: [`
    :host { display: inline-block; min-width: 0; }
    .ticker { width: 22ch; max-width: 30vw; overflow: hidden; white-space: nowrap; font-size: .8rem; color: #e1bd82; cursor: default; }
    .ticker.static .run { display: block; overflow: hidden; text-overflow: ellipsis; }
    .run { display: inline-block; }
    .ticker.scrolling .run { animation: ticker-scroll var(--ticker-duration, 20s) linear infinite; }
    @keyframes ticker-scroll { from { transform: translateX(0); } to { transform: translateX(-50%); } }
    @media (prefers-reduced-motion: reduce) { .ticker.scrolling .run { animation: none; } }
  `],
})
export class NowPlayingTickerComponent implements AfterViewChecked {
  protected readonly nowPlaying = inject(NowPlayingService);
  private readonly cdr = inject(ChangeDetectorRef);
  protected readonly sep = SEPARATOR;
  protected readonly reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  protected scrolling = false;
  protected duration = 0;
  private measured: string | null = null;
  @ViewChild('box') private box?: ElementRef<HTMLElement>;
  @ViewChild('run') private run?: ElementRef<HTMLElement>;

  ngAfterViewChecked(): void {
    const track = this.nowPlaying.track();
    if (track === this.measured) return;
    this.measured = track;
    if (this.reduced || !track || !this.box || !this.run) { this.scrolling = false; return; }
    // Measure the plain text (not yet doubled) against the box.
    const textWidth = this.run.nativeElement.scrollWidth;
    const fits = textWidth <= this.box.nativeElement.clientWidth;
    if (fits) { this.scrolling = false; return; }
    this.scrolling = true;
    // Half of the doubled run is one text + separator; ~40 px/s.
    this.duration = Math.max(4, (textWidth + SEPARATOR.length * 6) / SCROLL_PX_PER_SECOND);
    queueMicrotask(() => this.cdr.markForCheck());
  }
}
