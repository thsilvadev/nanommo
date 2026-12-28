import { itemLines } from './item-tooltip-lines';
import { CatalogService } from './catalog.service';
import { LocaleService } from './locale.service';

describe('equipment requirements in the craft tooltip', () => {
  const armor = { type: 'equipment', slot: 'body', levelReq: 18, strReq: 30, tier: 2 };
  const row = (lines: ReturnType<typeof itemLines>, label: string) => lines.find(line => line.label === label);

  it('says how rare a monster part is, in both languages', () => {
    const type = (rarity: string | undefined, portuguese: boolean) => itemLines({ type: 'monster_part', rarity }, { portuguese }).find(line => line.meta)!.value;
    expect([type('common', false), type('rare', false)]).toEqual(['Monster part: common', 'Monster part: rare']);
    expect([type('common', true), type('rare', true)]).toEqual(['Parte de monstro: comum', 'Parte de monstro: rara']);
    expect(type(undefined, false)).toBe('Monster part');
  });

  it('shows the required STR and marks only what the wearer is missing', () => {
    const lines = itemLines(armor, { wearer: { level: 18, str: 29 } });
    expect(row(lines, 'Required STR')).toEqual(jasmine.objectContaining({ value: '30', short: 'STR 30', meta: true, requirement: true, warning: true }));
    expect(row(lines, 'Required level')!.warning).toBeFalsy();
    const low = itemLines(armor, { wearer: { level: 17, str: 30 }, portuguese: true });
    expect(row(low, 'Nível necessário')!.warning).toBeTrue();
    expect(row(low, 'FOR necessária')!.warning).toBeFalsy();
  });

  it('has no STR row for gear without a requirement', () => {
    expect(row(itemLines({ type: 'equipment', slot: 'head', levelReq: 1 }), 'Required STR')).toBeUndefined();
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
    expect(rows(itemLines(potion, { wearer: { level: 12, str: 5 } }))).toEqual([['Required level', '13', true]]);
    expect(rows(itemLines(potion, { wearer: { level: 13, str: 5 } }))).toEqual([['Required level', '13', false]]);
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

describe('what the item card says', () => {
  const text = (item: any, context = {}) => itemLines(item, context).filter(line => !line.meta).map(line => [line.label, line.value].filter(Boolean).join(': '));
  const meta = (item: any, context = {}) => itemLines(item, context).filter(line => line.meta).map(line => line.short);
  const pt = { portuguese: true };

  it('says nothing of a ring besides its kind and its numbers: the description stays out', () => {
    const ring = { type: 'equipment', slot: 'accessory', tier: 1, levelReq: 1, description: 'An entry-level accessory for adventurers.' };
    expect(meta(ring, pt)).toEqual(['Acessório', 'T1', 'Nível 1']);
    expect(text(ring, pt)).toEqual([]);
    expect(text(ring, { ...pt, note: 'Só até janeiro.' })).toEqual(['Só até janeiro.']);
  });
  it('writes potions, food and tonics one fact a line, in the language of the game', () => {
    expect(text({ type: 'consumable', cooldownInSeconds: 10, effect: { type: 'heal_hp', amount: 70 } }, pt)).toEqual(['Recupera 70 de HP', 'Recarga: 10 segundos, vale para todas as Poções']);
    expect(text({ type: 'food', effect: { type: 'food_buff', durationSeconds: 3600, hpRegenPerTenTicks: 4, spRegenPerTenTicks: 1 } }, pt)).toEqual(['HP: +4 a cada 10 segundos', 'SP: +1 a cada 10 segundos', 'Digestão: 60 minutos']);
    expect(text({ type: 'consumable', effect: { type: 'apply_status', attackSpeedMultiplier: 2, durationSeconds: 30 } })).toEqual(['Doubles Attack Speed', 'Duration: 30 seconds']);
  });
  it('tells that the Fairy brings you back without SP, as the engine does', () => {
    expect(text({ type: 'consumable', effect: { type: 'revive_full_cleanse' } }, pt)[0]).toContain('HP cheio e 0 de SP');
  });
  it('tells which professions ask for a material, once each, and never the vague uses', () => {
    expect(text({ type: 'material', usableFor: ['alchemy', 'market_trade', 'future_crafting'] }, { ...pt, professions: ['cooking', 'alchemy'] })).toEqual(['Usado em: Culinária, Alquimia']);
    expect(text({ type: 'monster_part', usableFor: ['market_trade'] }, pt)).toEqual([]);
  });
  it('gives an essence one line per effect, telling the good from the bad, or its skill and level alone', () => {
    const skill = () => ({ id: 'essence_enraged_strike', name: 'Enraged Strike', maxRank: 3 });
    const slime = itemLines({ type: 'essence', essence: { monsterId: 'mon_slime', slot: 'head', damageTaken: { magic: 0.92, melee: 1.05 } } }, pt).filter(line => !line.meta);
    expect(slime.map(line => [line.value, !!line.good, !!line.bad])).toEqual([['-8% de dano mágico recebido', true, false], ['+5% de dano corpo a corpo recebido', false, true]]);
    const wolf = { type: 'essence', essence: { monsterId: 'mon_direwolf', slot: 'weapon', skill: { id: 'essence_enraged_strike', level: 1 } } };
    expect(meta(wolf, pt)).toEqual(['Essência', 'Arma T2+']);
    expect(text(wolf, { ...pt, skill })).toEqual(['Enraged Strike: Nv. 1']);
    expect(text(wolf, { ...pt, skill: () => undefined })).withContext('unknown skill').toEqual([]);
  });
});
