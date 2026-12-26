/** Shared interpretation of persisted item-instance rolls, refinement and essences. */
import type { EssenceSlot } from './essences';

const REFINABLE_DIRECT_STATS = new Set(['atk', 'matk', 'def', 'mdef']);

export function refinementDirectStatGain(item: any, stat: string): number {
  if (stat === 'mdef') return 4;
  return item?.slot === 'mainHand' && !!item?.weaponType && (stat === 'atk' || stat === 'matk') ? 5 : 3;
}

export function refinementLevel(instanceData: any): number {
  return Math.max(0, Math.min(12, Math.floor(Number(instanceData?.refinementLevel ?? 0) || 0)));
}

/** Return an item definition with the stored refinement's direct stats included once. */
export function effectiveItemDefinition(item: any, instanceData: any): any {
  if (!item) return item;
  const level = refinementLevel(instanceData);
  if (!level) return item;
  const fixedStats = { ...(item.fixedStats ?? {}) };
  for (const stat of REFINABLE_DIRECT_STATS) {
    const base = fixedStats[stat];
    if (base !== undefined && base !== null && Number.isFinite(Number(base)) && Number(base) !== 0) {
      fixedStats[stat] = Number(base) + refinementDirectStatGain(item, stat) * level;
    }
  }
  return { ...item, fixedStats };
}

export function rolledStatValue(instanceData: any, stat: string): number {
  return String(instanceData?.rolledStat ?? '') === stat
    ? Math.max(0, Number(instanceData?.rolledStatValue ?? 0) || 0)
    : 0;
}

/** Refinement failure rules are pure and shared by API enforcement and rule tests. */
export function resolveRefinementFailure(currentLevelValue: number, useDivineShard: boolean): { destroyed: boolean; nextLevel: number } {
  const level = Math.max(0, Math.min(11, Math.floor(Number(currentLevelValue) || 0)));
  if (level >= 9 && !useDivineShard) return { destroyed: true, nextLevel: level };
  if (level >= 9 && useDivineShard) return { destroyed: false, nextLevel: level - 1 };
  if (level >= 6 && level <= 8 && !useDivineShard) return { destroyed: false, nextLevel: level - 1 };
  return { destroyed: false, nextLevel: level };
}

/** Ids of the essences in a piece, in the order they went in. */
export function essenceIds(instanceData: any): string[] {
  return Array.isArray(instanceData?.essences) ? instanceData.essences.filter((id: any) => typeof id === 'string') : [];
}

/** The kind of essence a piece takes, whatever its tier; null for capes, accessories and anything that is not equipment. */
function essenceSlotOf(item: any): EssenceSlot | null {
  if (item?.type !== 'equipment') return null;
  if (item.slot === 'mainHand') return 'weapon';
  const kind = item.slot === 'offHand' ? item.weaponType : item.slot;
  return ['shield', 'rune', 'head', 'body', 'shoes'].includes(kind) ? kind : null;
}

/** How many essences a piece can hold: none on tier 1, two on a two-handed weapon. */
export function essenceCapacity(item: any): 0 | 1 | 2 {
  if (!essenceSlotOf(item) || !(Number(item.tier) >= 2)) return 0;
  return item.twoHanded === true ? 2 : 1;
}

/** Why this essence cannot go into this piece, or null when it can. Both are item definitions. */
export function essenceSocketError(essence: any, item: any, instanceData: any): 'tier' | 'slot' | 'full' | 'duplicate' | null {
  if (!essence?.essence || essence.essence.slot !== essenceSlotOf(item)) return 'slot';
  const capacity = essenceCapacity(item), held = essenceIds(instanceData);
  if (!capacity) return 'tier';
  if (held.length >= capacity) return 'full';
  return held.includes(essence.id) ? 'duplicate' : null;
}
