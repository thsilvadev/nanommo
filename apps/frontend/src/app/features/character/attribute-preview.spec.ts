import { attributePreview } from './attribute-preview';
import type { Character } from '../../core/game.models';

describe('attribute allocation preview', () => {
  it('accounts for existing bonuses and the bow accuracy rounding', () => {
    const character = {
      level: 1, str: 5, dex: 5, vit: 19, luk: 5,
      attributeBonuses: { DEX: 2 }, attack: 21, accuracy: 40, maxHp: 392,
      hpRegenPerTenTicks: 1, criticalChance: 2.5,
      attributeAccuracyModifiers: { accuracyModifier: 0, accuracyMultiplier: 0.5 },
    } as unknown as Character;
    const rows = attributePreview(character, { str: 2, dex: 5, vit: 1, luk: 1 });
    expect(rows).toContain(jasmine.objectContaining({ key: 'attack', before: 21, after: 25, delta: 4 }));
    expect(rows).toContain(jasmine.objectContaining({ key: 'accuracy', before: 40, after: 41, delta: 1 }));
    expect(rows).toContain(jasmine.objectContaining({ key: 'hpRegenPerTenTicks', before: 1, after: 2, delta: 1 }));
    expect(rows).toContain(jasmine.objectContaining({ key: 'criticalChance', before: 2.5, after: 2.8, delta: 0.3 }));
  });

  it('suppresses unchanged stats', () => {
    expect(attributePreview({ level: 1, dex: 3, accuracy: 80 } as Character, { dex: 1 }).some(row => row.key === 'accuracy')).toBeFalse();
  });
});
