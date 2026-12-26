import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LocaleService } from '../../core/locale.service';
import { QuestGuideStore } from '../../core/quest-guide.store';
import { QuestTrackerComponent } from './quest-tracker.component';

describe('Quest panel on the map', () => {
  beforeEach(() => localStorage.removeItem('nanommo:quest-tracker:folded'));
  afterEach(() => localStorage.removeItem('nanommo:quest-tracker:folded'));

  it('is flat: a background only while open, bold title, bordered fold button', () => {
    TestBed.configureTestingModule({ imports: [QuestTrackerComponent], providers: [
      { provide: QuestGuideStore, useValue: { active: signal([]), firstWeapon: signal({ gold: 1, price: 10, partsWorth: 0 }) } },
    ] });
    TestBed.inject(LocaleService).setLocale('pt-BR');
    const fixture = TestBed.createComponent(QuestTrackerComponent), host: HTMLElement = fixture.nativeElement;
    document.body.append(host); fixture.detectChanges();
    try {
      const section = host.querySelector('section')!, head = host.querySelector<HTMLElement>('.head')!, plate = () => getComputedStyle(section).backgroundColor;
      const look = getComputedStyle(section);
      expect([look.borderTopWidth, look.borderTopLeftRadius, look.boxShadow]).toEqual(['0px', '0px', 'none']);
      expect(plate()).not.toBe('rgba(0, 0, 0, 0)');
      expect(getComputedStyle(head).fontWeight).toBe('700');
      expect(getComputedStyle(host.querySelector('.head b')!).borderTopWidth).toBe('1px');
      head.click(); fixture.detectChanges();
      expect(plate()).toBe('rgba(0, 0, 0, 0)');
      head.click(); fixture.detectChanges();
      expect(plate()).not.toBe('rgba(0, 0, 0, 0)');
    } finally { host.remove(); }
  });
});
