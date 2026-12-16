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

  const LONG = 'Super Mario 3D World - Sprawling Savannah and a very very long extra title';
  async function settle(fixture: { whenStable(): Promise<unknown>; detectChanges(): void }) {
    await fixture.whenStable(); await Promise.resolve(); fixture.detectChanges();
    await fixture.whenStable(); fixture.detectChanges();
  }

  it('re-measures the single text when the track changes: long -> short stops scrolling, short -> long starts', async () => {
    track.set(LONG);
    const fixture = create();
    await settle(fixture);
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.ticker.scrolling')).not.toBeNull();
    track.set('A - B');
    fixture.detectChanges(); await settle(fixture);
    expect(el.querySelector('.ticker.scrolling')).toBeNull();
    track.set(LONG);
    fixture.detectChanges(); await settle(fixture);
    const t = el.querySelector('.ticker.scrolling') as HTMLElement;
    expect(t).not.toBeNull();
    expect(parseFloat(t.style.getPropertyValue('--ticker-duration'))).toBeGreaterThan(4);
  });

  it('re-measures on resize', async () => {
    track.set('Super Mario 3D World - Sprawling');
    const fixture = create();
    await settle(fixture);
    const el: HTMLElement = fixture.nativeElement;
    const box = el.querySelector('.ticker') as HTMLElement;
    el.style.display = 'block'; document.body.appendChild(el);
    box.style.width = '200px'; box.style.maxWidth = 'none';
    await new Promise(r => setTimeout(r, 100)); fixture.detectChanges();
    expect(el.querySelector('.ticker.scrolling')).toBeNull();
    box.style.width = '40px';
    await new Promise(r => setTimeout(r, 100)); await settle(fixture);
    expect(el.querySelector('.ticker.scrolling')).not.toBeNull();
    el.remove();
  });
});
