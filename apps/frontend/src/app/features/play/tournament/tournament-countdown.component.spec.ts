import { TestBed } from '@angular/core/testing';
import { countdownLabel, TournamentCountdownComponent } from './tournament-countdown.component';

describe('tournament countdown', () => {
  it('rounds up, stops at zero and turns urgent in the last ten seconds', () => {
    expect(countdownLabel(90_000, 0)).toEqual({ text: '1:30', urgent: false });
    expect(countdownLabel(10_001, 0)).toEqual({ text: '0:11', urgent: false });
    expect(countdownLabel(10_000, 0)).toEqual({ text: '0:10', urgent: true });
    expect(countdownLabel(0, 5_000)).toEqual({ text: '0:00', urgent: true });
  });

  it('follows the clock it is given', () => {
    jasmine.clock().install();
    try {
      let now = 0;
      const fixture = TestBed.createComponent(TournamentCountdownComponent);
      fixture.componentRef.setInput('label', 'Preparation');
      fixture.componentRef.setInput('deadline', new Date(12_000).toISOString());
      fixture.componentRef.setInput('clock', () => now);
      fixture.detectChanges();
      const time = () => fixture.nativeElement.querySelector('.time').textContent;
      jasmine.clock().tick(250);
      expect(time()).toBe('0:12');
      now = 5_000; jasmine.clock().tick(250);
      expect(time()).toBe('0:07');
      expect(fixture.nativeElement.querySelector('.countdown').classList).toContain('urgent');
      fixture.destroy();
    } finally { jasmine.clock().uninstall(); }
  });
});
