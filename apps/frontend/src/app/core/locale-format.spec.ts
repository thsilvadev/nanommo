import { TestBed } from '@angular/core/testing';
import { LocaleService } from './locale.service';

describe('LocaleService number formatting', () => {
  let locale: LocaleService;
  beforeEach(() => { locale = TestBed.inject(LocaleService); });

  it('says in Portuguese that a numbered raider joined', () => {
    locale.locale.set('pt-BR');
    expect(locale.journalText('Dire Wolf 2 joins the fight!')).toBe('Dire Wolf 2 entrou na luta!');
    expect(locale.journalText('A Bandit joins the Bandit!')).toBe('Bandit entrou na luta ao lado de Bandit!');
    locale.locale.set('en-US');
    expect(locale.journalText('Dire Wolf 2 joins the fight!')).toBe('Dire Wolf 2 joins the fight!');
  });

  it('leaves a word nobody translated as it is, even one JavaScript knows', () => {
    for (const language of ['pt-BR', 'en-US'] as const) { locale.locale.set(language); expect(locale.t('constructor')).toBe('constructor'); }
  });

  it('says a theft and the foe-only refusals in Portuguese', () => {
    locale.locale.set('pt-BR');
    expect(locale.journalText('You stole Herbs.')).toBe('Você roubou Herbs.');
    expect(locale.t('This item can only be used on a foe, through a Gambit')).toBe('Este item só pode ser usado em um inimigo, pelo Gambit.');
    expect(locale.t('This item can only be used on a foe')).toBe('Este item só pode ser usado em um inimigo.');
    locale.locale.set('en-US');
    expect(locale.journalText('You stole Herbs.')).toBe('You stole Herbs.');
  });

  it('says in Portuguese that roots stop a flee, and that a blow did nothing', () => {
    const own = 'You are held by roots: there is no way to flee until they let go.', ally = 'Ana is held by roots: the party cannot flee until they let go.';
    locale.locale.set('pt-BR');
    expect(locale.journalText(own)).toBe('As raízes estão te prendendo: não dá para fugir até elas soltarem.');
    expect(locale.journalText(ally)).toBe('As raízes estão prendendo Ana: o grupo não consegue fugir até elas soltarem.');
    expect(locale.t('Immune')).toBe('Imune');
    expect(locale.t('Parry!')).toBe('Aparou!');
    expect(locale.t('Too healthy!')).toBe('Vida demais!');
    locale.locale.set('en-US');
    expect([locale.journalText(own), locale.journalText(ally)]).toEqual([own, ally]);
  });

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
