import { TestBed } from '@angular/core/testing';
import { LocaleService } from '../../../core/locale.service';
import { TournamentMatchClockComponent, matchClockLabel } from './tournament-match-clock.component';

describe('matchClockLabel', () => {
  it('counts normal time down, rounding up', () => {
    expect(matchClockLabel(0, 240000)).toEqual({ text: '4:00', sudden: false });
    expect(matchClockLabel(1, 240000)).toEqual({ text: '4:00', sudden: false });
    expect(matchClockLabel(239001, 240000)).toEqual({ text: '0:01', sudden: false });
  });
  it('counts the extra time up once sudden death starts', () => {
    expect(matchClockLabel(240000, 240000)).toEqual({ text: '+0:00', sudden: true });
    expect(matchClockLabel(252400, 240000)).toEqual({ text: '+0:12', sudden: true });
  });
});

describe('TournamentMatchClockComponent', () => {
  function create(elapsedMs: number) {
    TestBed.configureTestingModule({ imports: [TournamentMatchClockComponent] });
    const fixture = TestBed.createComponent(TournamentMatchClockComponent);
    fixture.componentRef.setInput('startAtMs', 1000);
    fixture.componentRef.setInput('clock', () => 1000 + elapsedMs);
    fixture.detectChanges();
    return fixture;
  }
  it('shows the time left in normal time', () => {
    const el: HTMLElement = create(10000).nativeElement;
    expect(el.querySelector('.sudden')).toBeNull();
    expect(el.textContent).toContain('3:50');
  });
  it('turns red and says Sudden death (localized) in the extra time', () => {
    const fixture = create(252400);
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.sudden')).not.toBeNull();
    expect(el.textContent).toContain('+0:12');
    expect(el.textContent).toContain('Sudden death');
    fixture.destroy();
  });
  it('says Morte súbita in Portuguese', () => {
    TestBed.configureTestingModule({ imports: [TournamentMatchClockComponent] });
    const locale = TestBed.inject(LocaleService);
    locale.setLocale('pt-BR');
    try {
      const fixture = TestBed.createComponent(TournamentMatchClockComponent);
      fixture.componentRef.setInput('startAtMs', 0);
      fixture.componentRef.setInput('clock', () => 250000);
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Morte súbita');
    } finally { locale.setLocale('en-US'); }
  });
});
