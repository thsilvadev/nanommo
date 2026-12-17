import { TestBed } from '@angular/core/testing';
import { LocaleService } from './locale.service';

describe('LocaleService number formatting', () => {
  let locale: LocaleService;
  beforeEach(() => { locale = TestBed.inject(LocaleService); });

  it('formats numbers for pt-BR and en-US', () => {
    locale.locale.set('pt-BR');
    expect(locale.formatNumber(61500)).toBe('61.500');
    locale.locale.set('en-US');
    expect(locale.formatNumber(61500)).toBe('61,500');
  });

  it('formats BRL cents', () => {
    locale.locale.set('pt-BR');
    expect(locale.formatMoneyBRL(1000).replace(/\s/g, ' ')).toBe('R$ 10,00');
  });

  it('says ST, never STs', () => {
    locale.locale.set('pt-BR');
    expect(locale.t('Donate and redeem ST')).toBe('Doe e resgate ST');
    expect(locale.t('Get ST')).toBe('Obter ST');
  });
});
