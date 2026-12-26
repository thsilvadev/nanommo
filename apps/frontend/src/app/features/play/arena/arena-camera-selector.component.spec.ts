import { TestBed } from '@angular/core/testing';
import { LocaleService } from '../../../core/locale.service';
import { ArenaCameraPreference } from './arena-camera-preference.service';
import { ArenaCameraSelectorComponent } from './arena-camera-selector.component';

describe('Arena camera toggle', () => {
  beforeEach(() => localStorage.removeItem('nanommo.arenaCamera'));
  afterEach(() => localStorage.removeItem('nanommo.arenaCamera'));

  it('is one button, big enough to tell its icons apart, that swaps between the two cameras, with the icon of the one in use and its name only in the tooltip', () => {
    TestBed.inject(LocaleService).setLocale('en-US');
    const fixture = TestBed.createComponent(ArenaCameraSelectorComponent);
    const host = fixture.nativeElement as HTMLElement;
    document.body.append(host); fixture.detectChanges();
    try {
      const prefs = TestBed.inject(ArenaCameraPreference);
      expect(host.querySelectorAll('button').length).toBe(1);
      const button = host.querySelector('button')!;
      const shown = () => [host.querySelector('img')!.getAttribute('src'), button.getAttribute('aria-label')];
      expect(shown()).toEqual(['/assets/ui/camera-auto.png', 'Camera: Automatic camera']);
      const icon = host.querySelector('img')!.getBoundingClientRect();
      expect([icon.width, icon.height]).toEqual([52, 52]);
      expect(button.textContent!.trim()).toBe('');
      expect(button.title).toContain('Automatic camera');
      button.click(); fixture.detectChanges();
      expect(prefs.mode()).toBe('follow');
      expect(shown()).toEqual(['/assets/ui/camera-follow.png', 'Camera: Follow character']);
      expect(button.title).toContain('Number keys or a click on a fighter follow that fighter.');
      button.click(); fixture.detectChanges();
      expect(prefs.mode()).toBe('auto');
    } finally { host.remove(); }
  });

  it('keeps its presses from the map behind the arena', () => {
    const fixture = TestBed.createComponent(ArenaCameraSelectorComponent);
    const outside = document.createElement('div'), pressed = jasmine.createSpy('pressed');
    outside.append(fixture.nativeElement); document.body.append(outside); fixture.detectChanges();
    try {
      for (const type of ['pointerdown', 'click', 'wheel']) { outside.addEventListener(type, pressed); fixture.nativeElement.querySelector('button').dispatchEvent(new Event(type, { bubbles: true })); }
      expect(pressed).not.toHaveBeenCalled();
    } finally { outside.remove(); }
  });
});
