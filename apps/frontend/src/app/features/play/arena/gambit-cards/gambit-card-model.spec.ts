import { TestBed } from '@angular/core/testing';
import { LocaleService } from '../../../../core/locale.service';
import { buildGambitCards } from './gambit-card-model';
import { gambitLineWarning } from '../../../gambit/gambit-line-warning';
import type { GambitLine } from '../../../../core/game.models';

const conditions = [
  { id: 'self_hp', scope: 'Self' }, { id: 'ally_lowest_hp', scope: 'Ally' }, { id: 'foe_nearest', scope: 'Foe' }
];
const ctx = { conditions, iconOf: () => null, warning: () => '' };
const line = (priority: number, cond: string, action: any, extra: Partial<GambitLine> = {}): GambitLine =>
  ({ priority, conditions: [{ id: cond, params: {} }], action, ...extra } as GambitLine);

describe('buildGambitCards', () => {
  it('maps scope to tone, with unknown and legacy conditions red', () => {
    const cards = buildGambitCards([
      line(1, 'self_hp', { id: 'attack' }), line(2, 'ally_lowest_hp', { id: 'attack' }),
      line(3, 'foe_nearest', { id: 'attack' }), line(4, 'always', { id: 'attack' })
    ], ctx);
    expect(cards.map(c => c.tone)).toEqual(['ally', 'ally', 'foe', 'foe']);
  });
  it('groups attack vs cast, keeps disabled lines, orders by priority', () => {
    const cards = buildGambitCards([
      line(3, 'foe_nearest', { id: 'use_item', params: { itemId: 'potion' } }),
      line(1, 'foe_nearest', { id: 'attack' }, { enabled: false }),
      line(2, 'foe_nearest', { id: 'use_skill', params: { skillId: 'fire_bolt' } })
    ], ctx);
    expect(cards.map(c => c.group)).toEqual(['attack', 'cast', 'cast']);
    expect(cards.map(c => c.index)).toEqual([0, 1, 2]);
    expect(cards[0].enabled).toBeFalse();
    expect(cards[1].skillId).toBe('fire_bolt');
    expect(cards[2].itemId).toBe('potion');
  });
  it('reads the action kind from `type` when a legacy line has no `id`', () => {
    const [card] = buildGambitCards([line(1, 'foe_nearest', { type: 'use_skill', skillId: 'fire_bolt' })], ctx);
    expect(card.action).toBe('use_skill');
    expect(card.group).toBe('cast');
    expect(card.skillId).toBe('fire_bolt');
  });
  it('uses the stable id, or a display-only idx id', () => {
    const cards = buildGambitCards([line(1, 'foe_nearest', { id: 'attack' }, { id: 'abc' }), line(2, 'foe_nearest', { id: 'attack' })], ctx);
    expect(cards.map(c => c.id)).toEqual(['abc', 'idx:1']);
  });
});

describe('gambitLineWarning', () => {
  it('says from which level a potion can be drunk', () => {
    const line: any = { conditions: [{ id: 'always' }], action: { id: 'use_item', params: { itemId: 'big' } } };
    const ctx = { skills: [], items: [{ id: 'big', name: 'Big', levelReq: 30 }], mastery: [], equippedWeaponTypes: [], stock: { big: 3 } };
    expect(gambitLineWarning(line, { ...ctx, level: 29 })).toBe('You can drink this from level 30.');
    expect(gambitLineWarning(line, { ...ctx, level: 30 })).toBe('');
    expect(gambitLineWarning(line, ctx)).withContext('unknown level').toBe('');
    expect(gambitLineWarning(line, { ...ctx, level: 1, tournament: { items: ['big'] } })).withContext('the tournament ignores levels').toBe('');
  });
  /** The real pt dictionary (the signal is set directly: nothing is written to localStorage). */
  const ptT = () => { const locale = TestBed.inject(LocaleService); locale.locale.set('pt-BR'); return (en: string) => locale.t(en); };
  const base = {
    skills: [{ id: 'fire_bolt', name: 'Fire Bolt', category: 'staff', kind: 'active' }],
    items: [{ id: 'potion', name: 'Potion' }],
    mastery: [{ weaponType: 'staff', skillRanks: { fire_bolt: 2 } }],
    equippedWeaponTypes: ['staff']
  };
  const skillLine = (rank?: number) => line(1, 'foe_nearest', { id: 'use_skill', params: { skillId: 'fire_bolt', ...(rank ? { skillRank: rank } : {}) } });
  it('is empty when the line can run', () => expect(gambitLineWarning(skillLine(2), base)).toBe(''));
  it('warns about an unlearned rank, in English by default and in the editor\'s exact Portuguese through t', () => {
    expect(gambitLineWarning(skillLine(3), base)).toBe('The selected rank of this skill has not been learned. The Gambit is skipped until it is available.');
    expect(gambitLineWarning(skillLine(3), { ...base, t: ptT() })).toBe('Você ainda não aprendeu este nível da skill. A linha será pulada até você aprender.');
  });
  it('warns about a missing weapon, in English by default and in the editor\'s exact Portuguese through t', () => {
    expect(gambitLineWarning(skillLine(2), { ...base, equippedWeaponTypes: [] })).toBe('This Gambit will not run because the required weapon is not equipped.');
    expect(gambitLineWarning(skillLine(2), { ...base, equippedWeaponTypes: [], t: ptT() })).toBe('Esta linha não funciona sem a arma necessária equipada.');
  });
  it('warns about tournament items not selected', () => {
    const l = line(1, 'foe_nearest', { id: 'use_item', params: { itemId: 'potion' } });
    expect(gambitLineWarning(l, { ...base, tournament: { items: [] } })).toBe('Selecione Potion nos consumíveis de cortesia ou altere esta ação.');
    expect(gambitLineWarning({ ...l, enabled: false }, { ...base, tournament: { items: [] } })).toBe('');
  });
  it('warns when the item is out of stock', () => {
    const l = line(1, 'foe_nearest', { id: 'use_item', params: { itemId: 'potion' } });
    expect(gambitLineWarning(l, { ...base, stock: { potion: 0 } })).toContain('out of stock');
    expect(gambitLineWarning(l, { ...base, stock: { potion: 0 }, t: s => 'pt:' + s })).toMatch(/^pt:/);
    expect(gambitLineWarning(l, { ...base, stock: { potion: 2 } })).toBe('');
  });
});
