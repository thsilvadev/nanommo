import { craftItemTooltipLines } from './craft-item-tooltip';
import { LocaleService } from './locale.service';

describe('equipment requirements in the craft tooltip', () => {
  const armor = { type: 'equipment', slot: 'body', levelReq: 18, strReq: 30, tier: 2 };
  const row = (lines: ReturnType<typeof craftItemTooltipLines>, label: string) => lines.find(line => line.label === label);

  it('shows the required STR and marks only what the wearer is missing', () => {
    const lines = craftItemTooltipLines(armor, { wearer: { level: 18, str: 29 } });
    expect(row(lines, 'Required STR')).toEqual({ label: 'Required STR', value: '30', warning: true });
    expect(row(lines, 'Required level')!.warning).toBeFalsy();
    const low = craftItemTooltipLines(armor, { wearer: { level: 17, str: 30 }, portuguese: true });
    expect(row(low, 'Nível necessário')!.warning).toBeTrue();
    expect(row(low, 'STR necessário')!.warning).toBeFalsy();
  });

  it('has no STR row for gear without a requirement', () => {
    expect(row(craftItemTooltipLines({ type: 'equipment', slot: 'head', levelReq: 1 }), 'Required STR')).toBeUndefined();
  });

  it('translates the server sentences that carry a number', () => {
    const locale: LocaleService = Object.create(LocaleService.prototype);
    (locale as any).locale = () => 'pt-BR';
    expect(locale.t('You need 30 STR to wear this.')).toBe('Você precisa de 30 de STR para usar isto.');
    expect(locale.t('Free 1 more bag slot first. Heavy gear goes to your bag when attributes reset.'))
      .toBe('Libere mais 1 espaço na mochila. O equipamento pesado vai para lá quando os atributos são resetados.');
    expect(locale.t('Free 3 more bag slots first. Heavy gear goes to your bag when attributes reset.'))
      .toBe('Libere mais 3 espaços na mochila. O equipamento pesado vai para lá quando os atributos são resetados.');
    (locale as any).locale = () => 'en-US';
    expect(locale.t('You need 30 STR to wear this.')).toBe('You need 30 STR to wear this.');
  });
});
