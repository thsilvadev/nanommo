import type { Character } from '../../database/entities/character.entity';
import { normalizeDietState } from '../inventory/inventory.service';

type SharedFoodAfter = {
  foodBuffs?: Array<{ itemId: string; remainingTicks: number }>;
  dietLevelByFood?: Record<string, number>;
  foodDigestRemainingTicksByItem?: Record<string, number>;
};
type DietState = Pick<Character, 'diet' | 'dietLevels'>;

/**
 * The Diet a party member keeps after a shared battle that ended at `at`.
 * Like a solo battle, a food that finished digesting stays listed (no longer digesting): Auto Feed
 * only re-eats foods in the Diet, so dropping it left a member with food in the bag hungry at the
 * next party boundary and sent them to Town (2026-12-18).
 */
export function dietAfterSharedBattle(character: DietState, after: SharedFoodAfter, at: number, tickMs = 500): DietState {
  const atIso = new Date(at).toISOString();
  const digesting = new Map((after.foodBuffs ?? []).filter(food => food.remainingTicks > 0).map(food => [food.itemId, food.remainingTicks]));
  const level = (itemId: string, fallback: number) => Number(after.dietLevelByFood?.[itemId] ?? fallback);
  const previous = normalizeDietState(character.diet, character.dietLevels).diet;
  const diet = previous.map(entry => {
    const remaining = digesting.get(entry.itemId);
    const digestUntil = remaining
      ? new Date(at + remaining * tickMs).toISOString()
      : new Date(Math.min(Date.parse(entry.digestUntil) || at, at)).toISOString();
    return { ...entry, digestUntil, dietLevel: level(entry.itemId, entry.dietLevel) };
  });
  // A food first eaten during this battle joins the Diet now.
  for (const [itemId, remaining] of digesting) {
    if (!diet.some(entry => entry.itemId === itemId)) diet.push({ itemId, consumedAt: atIso, digestUntil: new Date(at + remaining * tickMs).toISOString(), dietLevel: level(itemId, 0) });
  }
  const dietLevels = { ...character.dietLevels, ...Object.fromEntries(Object.entries(after.dietLevelByFood ?? {}).map(([id, value]) => [id, { level: Number(value), lastDigestUntil: new Date(at + Number(after.foodDigestRemainingTicksByItem?.[id] ?? 0) * tickMs).toISOString() }])) };
  return normalizeDietState(diet, dietLevels);
}
