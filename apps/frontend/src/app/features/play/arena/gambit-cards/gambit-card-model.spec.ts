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
  it('uses the stable id, or a display-only idx id', () => {
    const cards = buildGambitCards([line(1, 'foe_nearest', { id: 'attack' }, { id: 'abc' }), line(2, 'foe_nearest', { id: 'attack' })], ctx);
    expect(cards.map(c => c.id)).toEqual(['abc', 'idx:1']);
  });
});

describe('gambitLineWarning', () => {
  const base = {
    skills: [{ id: 'fire_bolt', name: 'Fire Bolt', category: 'staff', kind: 'active' }],
    items: [{ id: 'potion', name: 'Potion' }],
    mastery: [{ weaponType: 'staff', skillRanks: { fire_bolt: 2 } }],
    equippedWeaponTypes: ['staff']
  };
  const skillLine = (rank?: number) => line(1, 'foe_nearest', { id: 'use_skill', params: { skillId: 'fire_bolt', ...(rank ? { skillRank: rank } : {}) } });
  it('is empty when the line can run', () => expect(gambitLineWarning(skillLine(2), base)).toBe(''));
  it('warns about an unlearned rank', () =>
    expect(gambitLineWarning(skillLine(3), base)).toBe('O nível selecionado desta skill não foi aprendido. O Gambit será ignorado até que ele esteja disponível.'));
  it('warns about a missing weapon', () =>
    expect(gambitLineWarning(skillLine(2), { ...base, equippedWeaponTypes: [] })).toBe('Este gambit não será executado porque a arma necessária não está equipada.'));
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
