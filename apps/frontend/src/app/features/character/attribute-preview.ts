import { BattleEngine } from '@nanommo/shared';
import type { Character } from '../../core/game.models';

const ATTRIBUTES = ['str', 'agi', 'dex', 'vit', 'int', 'luk'] as const;

export const PREVIEW_STATS = [
  ['maxHp', 'maxHp', 'HP'],
  ['maxSp', 'maxSp', 'SP'],
  ['attack', 'atk', 'Attack'],
  ['magicAttack', 'matk', 'Magic ATK'],
  ['defense', 'def', 'Defense'],
  ['mdefPercent', 'mdefPercent', 'MDEF'],
  ['attackSpeed', 'attackSpeed', 'Attack Speed'],
  ['castTimeReduction', 'castTimeReduction', 'Cast Time Reduction'],
  ['moveSpeed', null, 'Move Speed'],
  ['evasion', 'evasion', 'Evasion'],
  ['accuracy', 'accuracy', 'Accuracy'],
  ['hpRegenPerTenTicks', 'hpRegenPerTenTicks', 'HP Regen'],
  ['spRegenPerTenTicks', 'spRegenPerTenTicks', 'SP Regen'],
  ['criticalChance', 'critChance', 'Critical'],
] as const;

export function attributePreview(character: Character, pending: Record<string, number>) {
  const effective = Object.fromEntries(ATTRIBUTES.map(key => [
    key, (character[key] ?? 5) + (character.attributeBonuses?.[key.toUpperCase()] ?? 0),
  ]));
  const draft = Object.fromEntries(ATTRIBUTES.map(key => [key, effective[key] + (pending[key] ?? 0)]));
  // Flat equipment modifiers cancel in the difference. Accuracy applies the equipment multiplier before rounding.
  const accuracy = character.attributeAccuracyModifiers;
  const before = BattleEngine.calculateDerivedStats(character.level, effective, accuracy ?? {});
  const after = BattleEngine.calculateDerivedStats(character.level, draft, accuracy ?? {});
  return PREVIEW_STATS.flatMap(([key, formula]) => {
    const value = character[key];
    if (!formula || (key === 'accuracy' && !accuracy) || value === undefined) return [];
    const delta = Number((after[formula] - before[formula]).toFixed(6));
    return delta ? [{ key, before: value, after: Number((value + delta).toFixed(6)), delta }] : [];
  });
}
