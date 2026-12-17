import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { SoulTokenPillComponent } from './soul-token-pill.component';
import { LocaleService } from '../../core/locale.service';

describe('SoulTokenPillComponent', () => {
  let navigate: jasmine.Spy;
  function mount(balance: number, lang: 'pt-BR' | 'en-US') {
    navigate = jasmine.createSpy('navigateByUrl').and.resolveTo(true);
    TestBed.configureTestingModule({ imports: [SoulTokenPillComponent], providers: [{ provide: Router, useValue: { navigateByUrl: navigate } }] });
    TestBed.inject(LocaleService).locale.set(lang);
    const f = TestBed.createComponent(SoulTokenPillComponent); f.componentRef.setInput('balance', balance); f.detectChanges(); return f;
  }
  afterEach(() => TestBed.inject(LocaleService).locale.set('en-US'));

  it('shows the balance in locale format and a Get ST button', () => {
    const el: HTMLElement = mount(1250000, 'pt-BR').nativeElement;
    expect(el.querySelector('.balance')!.textContent!.trim()).toBe('1.250.000');
    const get = el.querySelector<HTMLButtonElement>('.get')!;
    expect(get.textContent!.trim()).toBe('Obter ST');
    expect(get.getAttribute('aria-label')).toBe('Obter ST');
    expect(el.textContent).not.toContain('STs');
    expect(el.textContent).not.toContain('+');
  });

  it('goes to the Soul Shop from the button or the balance', () => {
    const el: HTMLElement = mount(10, 'en-US').nativeElement;
    el.querySelector<HTMLButtonElement>('.get')!.click();
    expect(navigate).toHaveBeenCalledWith('/play/soul-shop');
    el.querySelector<HTMLButtonElement>('.pill')!.click();
    expect(navigate).toHaveBeenCalledTimes(2);
  });
});
