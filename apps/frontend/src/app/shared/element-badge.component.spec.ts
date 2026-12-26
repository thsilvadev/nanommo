import { TestBed } from '@angular/core/testing';
import { ELEMENT_NAMES } from '../core/element-names';
import { LocaleService } from '../core/locale.service';
import { ElementBadgeComponent } from './element-badge.component';

describe('Element badge', () => {
  const show = (element: string | undefined) => {
    const fixture = TestBed.createComponent(ElementBadgeComponent);
    fixture.componentRef.setInput('element', element); fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('has an icon file and a name for every element', async () => {
    TestBed.inject(LocaleService).setLocale('pt-BR');
    try {
      expect(show('fire').querySelector('.disc')!.getAttribute('aria-label')).toBe('Elemento: Fogo');
      for (const element of Object.keys(ELEMENT_NAMES)) expect(show(element).querySelector('img')!.getAttribute('src')).toBe(`/assets/ui/elements/${element}.svg`);
    } finally { TestBed.inject(LocaleService).setLocale('en-US'); }
  });

  it('draws nothing without a known element', () => {
    for (const element of [undefined, 'plasma', 'constructor']) expect(show(element).querySelector('.disc')).toBeNull();
  });
});
