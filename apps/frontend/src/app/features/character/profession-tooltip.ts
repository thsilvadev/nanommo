import { calculateGatheringBaseDurationSeconds } from '@nanommo/shared';

export type ProfessionId = 'gathering' | 'cooking' | 'blacksmith' | 'alchemy';
export interface RecipeChip { itemId: string; icon: string; name: string; requiredLevel: number; unlocked: boolean }
export type ProfessionTooltip =
  | { kind: 'recipes'; title: 'You can cook:' | 'You can forge:' | 'You can brew:'; recipes: RecipeChip[] }
  | { kind: 'gathering'; perResource: string /* mm:ss */ };

/** Map size used by the gathering estimate (an empty map, one player). */
export const GATHERING_ESTIMATE_MAP_LENGTH = 25;

const RECIPE_TITLES = { cooking: 'You can cook:', blacksmith: 'You can forge:', alchemy: 'You can brew:' } as const;

export function formatMmSs(seconds: number): string {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const pad = (n: number) => String(n).padStart(2, '0');
  return pad(Math.floor(total / 60)) + ':' + pad(total % 60);
}

/**
 * Tooltip model for a profession row. Recipe professions list every recipe (by `order`) as its output
 * item; a recipe is unlocked when `requiredLevel <= level`. A missing/zero level unlocks nothing.
 * Gathering shows only the time estimate for an empty 25-sized map, never a speed number.
 */
export function professionTooltip(id: ProfessionId, level: number, recipes: any[], icon: (id: string) => string, name: (id: string) => string): ProfessionTooltip {
  const current = Number.isFinite(Number(level)) && level !== null ? Number(level) : 0;
  if (id === 'gathering') {
    return { kind: 'gathering', perResource: formatMmSs(calculateGatheringBaseDurationSeconds(GATHERING_ESTIMATE_MAP_LENGTH, 1, Math.max(1, current))) };
  }
  const list: any[] = Array.isArray(recipes) ? recipes : Array.isArray((recipes as any)?.recipes) ? (recipes as any).recipes : [];
  const chips = list
    .filter(recipe => recipe && typeof recipe.outputItemId === 'string')
    .map((recipe, index) => ({ recipe, index }))
    .sort((a, b) => (Number(a.recipe.order) || 0) - (Number(b.recipe.order) || 0) || a.index - b.index)
    .map(({ recipe }): RecipeChip => {
      const requiredLevel = Number(recipe.requiredLevel) || 1;
      return { itemId: recipe.outputItemId, icon: icon(recipe.outputItemId), name: name(recipe.outputItemId), requiredLevel, unlocked: current >= 1 && requiredLevel <= current };
    });
  return { kind: 'recipes', title: RECIPE_TITLES[id], recipes: chips };
}
