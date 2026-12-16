import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NowPlayingService } from './now-playing.service';
import { NowPlayingTickerComponent } from './now-playing-ticker.component';

describe('NowPlayingTickerComponent', () => {
  const track = signal<string | null>(null);
  function create() {
    TestBed.configureTestingModule({
      imports: [NowPlayingTickerComponent],
      providers: [{ provide: NowPlayingService, useValue: { track } }],
    });
    const fixture = TestBed.createComponent(NowPlayingTickerComponent);
    fixture.detectChanges();
    return fixture;
  }
  beforeEach(() => track.set(null));

  it('renders nothing without a track', () => {
    expect((create().nativeElement as HTMLElement).querySelector('.ticker')).toBeNull();
  });

  it('shows the note and the track, not scrolling when it fits', () => {
    track.set('A - B');
    const fixture = create();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.ticker')!.textContent).toContain('♫ A - B');
    expect(el.querySelector('.scrolling')).toBeNull();
  });

  it('scrolls right-to-left, text duplicated with a separator, when wider than the box', async () => {
    track.set('Super Mario 3D World - Sprawling Savannah and a very very long extra title');
    const fixture = create();
    await fixture.whenStable();
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const scrolling = el.querySelector('.ticker.scrolling') as HTMLElement;
    expect(scrolling).not.toBeNull();
    const text = scrolling.querySelector('.run')!.textContent!;
    expect(text.split('   ♫   ').length).toBe(2);
    expect(parseFloat(scrolling.style.getPropertyValue('--ticker-duration'))).toBeGreaterThan(0);
    expect(scrolling.getAttribute('title')).toContain('Sprawling Savannah');
  });

  it('never scrolls with reduced motion; ellipsis and full title instead', async () => {
    const real = window.matchMedia;
    spyOn(window, 'matchMedia').and.callFake((q: string) =>
      q.includes('reduce') ? ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList) : real.call(window, q));
    track.set('Super Mario 3D World - Sprawling Savannah and a very very long extra title');
    const fixture = create();
    await fixture.whenStable();
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.scrolling')).toBeNull();
    const ticker = el.querySelector('.ticker') as HTMLElement;
    expect(ticker.classList.contains('static')).toBeTrue();
    expect(ticker.getAttribute('title')).toContain('Sprawling Savannah');
  });
});
