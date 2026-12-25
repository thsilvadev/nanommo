import { craftItemTooltipLines } from './craft-item-tooltip';
import { CatalogService } from './catalog.service';
import { LocaleService } from './locale.service';

describe('equipment requirements in the craft tooltip', () => {
  const armor = { type: 'equipment', slot: 'body', levelReq: 18, strReq: 30, tier: 2 };
  const row = (lines: ReturnType<typeof craftItemTooltipLines>, label: string) => lines.find(line => line.label === label);

  it('shows the required STR and marks only what the wearer is missing', () => {
    const lines = craftItemTooltipLines(armor, { wearer: { level: 18, str: 29 } });
    expect(row(lines, 'Required STR')).toEqual({ label: 'Required STR', value: '30', requirement: true, warning: true });
    expect(row(lines, 'Required level')!.warning).toBeFalsy();
    const low = craftItemTooltipLines(armor, { wearer: { level: 17, str: 30 }, portuguese: true });
    expect(row(low, 'Nível necessário')!.warning).toBeTrue();
    expect(row(low, 'FOR necessária')!.warning).toBeFalsy();
  });

  it('has no STR row for gear without a requirement', () => {
    expect(row(craftItemTooltipLines({ type: 'equipment', slot: 'head', levelReq: 1 }), 'Required STR')).toBeUndefined();
  });

  it('translates the server sentences that carry a number', () => {
    const locale: LocaleService = Object.create(LocaleService.prototype);
    (locale as any).locale = () => 'pt-BR';
    expect(locale.t('You need 30 STR to wear this.')).toBe('Você precisa de 30 de FOR para usar isto.');
    expect(locale.t('Free 1 more bag slot first. Heavy gear goes to your bag when attributes reset.'))
      .toBe('Libere mais 1 espaço na mochila. O equipamento pesado vai para lá quando os atributos são resetados.');
    expect(locale.t('Free 3 more bag slots first. Heavy gear goes to your bag when attributes reset.'))
      .toBe('Libere mais 3 espaços na mochila. O equipamento pesado vai para lá quando os atributos são resetados.');
    (locale as any).locale = () => 'en-US';
    expect(locale.t('You need 30 STR to wear this.')).toBe('You need 30 STR to wear this.');
  });
});

describe('requirements in the craft, bag and Market tooltips', () => {
  const potion = { id: 'pot_hp_medium', name: 'Medium HP Potion', type: 'consumable', effect: { type: 'heal_hp', amount: 180 }, levelReq: 13 };
  const armor = { id: 'armor', name: 'Armor', type: 'equipment', slot: 'body', levelReq: 18, strReq: 30, tier: 2 };
  const catalog = (who: { level: number; str: number } | null) => {
    const locale = { t: (text: string) => text, locale: () => 'en-US', localized: (_record: unknown, _field: string, fallback?: string) => fallback ?? '' };
    const service = new CatalogService(locale as unknown as LocaleService);
    service.items.set([potion, armor] as any);
    service.bindWearer(() => who);
    return service;
  };
  const rows = (lines: any[]) => lines.filter(line => line.requirement).map(line => [line.label, line.value, !!line.warning]);

  it('shows the level of a potion while crafting it, red when the character is below it', () => {
    expect(rows(craftItemTooltipLines(potion, { wearer: { level: 12, str: 5 } }))).toEqual([['Required level', '13', true]]);
    expect(rows(craftItemTooltipLines(potion, { wearer: { level: 13, str: 5 } }))).toEqual([['Required level', '13', false]]);
  });

  it('shows the requirements in the bag and Market tooltips, without repeating the raw field', () => {
    const lines = catalog({ level: 12, str: 29 }).itemTooltipLines('pot_hp_medium');
    expect(rows(lines)).toEqual([['Required level', '13', true]]);
    expect(lines.filter(line => line.value === '13').length).toBe(1);
    expect(rows(catalog({ level: 18, str: 29 }).itemTooltipLines('armor'))).toEqual([['Required level', '18', false], ['Required STR', '30', true]]);
  });

  it('never marks gear that is already worn', () => {
    expect(rows(catalog({ level: 1, str: 1 }).itemTooltipLines('armor', undefined, 'body'))).toEqual([['Required level', '18', false], ['Required STR', '30', false]]);
  });

  it('warns that a worn piece it no longer qualifies for cannot go back on', () => {
    const line = 'If you take this off, you can\'t wear it again yet.';
    const warned = (who: { level: number; str: number }, slot?: string, own = true) => catalog(who).itemTooltipLines('armor', undefined, slot, own).filter(row => row.value === line && row.warning).length;
    // Gear worn by somebody else (a tournament fighter) says nothing about the viewer's character.
    expect(warned({ level: 1, str: 1 }, 'body', false)).toBe(0);
    const shared = catalog({ level: 1, str: 1 });
    expect(shared.itemTooltipLines('armor', undefined, 'body', true).some(row => row.value === line)).toBeTrue();
    expect(shared.itemTooltipLines('armor', undefined, 'body').some(row => row.value === line)).withContext('memo keeps the two apart').toBeFalse();
    expect(warned({ level: 18, str: 29 }, 'body')).toBe(1);
    expect(warned({ level: 17, str: 30 }, 'body')).toBe(1);
    expect(warned({ level: 18, str: 30 }, 'body')).toBe(0);
    expect(warned({ level: 1, str: 1 })).withContext('not worn').toBe(0);
    const locale: LocaleService = Object.create(LocaleService.prototype);
    (locale as any).locale = () => 'pt-BR';
    expect(locale.t(line)).toBe('Se você tirar esta peça, ainda não vai poder vestir de novo.');
  });

  it('follows the character as it levels up', () => {
    const who = { level: 12, str: 5 };
    const service = catalog(who);
    expect(service.itemTooltipLines('pot_hp_medium').some(line => line.warning)).toBeTrue();
    who.level = 13;
    expect(service.itemTooltipLines('pot_hp_medium').some(line => line.warning)).toBeFalse();
  });

  it('translates the refusal to drink', () => {
    const locale: LocaleService = Object.create(LocaleService.prototype);
    (locale as any).locale = () => 'pt-BR';
    expect(locale.t('You can drink this from level 13.')).toBe('Você só pode beber isto a partir do nível 13.');
    expect(locale.t('Character level 17 is below requirement 18')).toBe('Você só pode usar isto a partir do nível 18.');
  });
});
