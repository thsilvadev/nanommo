/**
 * What an item asks of the character putting it on. Checked when equipping only: gear already worn stays worn.
 * `str` is the base attribute, without item bonuses, so one piece never unlocks another.
 */
export function unmetEquipmentRequirement(item: { levelReq?: number; strReq?: number }, who: { level: number; str: number }): 'level' | 'str' | null {
  if (who.level < Number(item.levelReq ?? 1)) return 'level';
  return who.str < Number(item.strReq ?? 0) ? 'str' : null;
}

/**
 * What a character of this level can drink in a battle: the engine never sees a locked consumable, so a Gambit line
 * naming one is skipped and nothing of it is spent. The bag itself is untouched, and gear is not this rule's business.
 */
export function usableInventory(map: Record<string, number>, items: Record<string, { type?: string; levelReq?: number } | undefined>, level: number): Record<string, number> {
  return Object.fromEntries(Object.entries(map).filter(([id]) => items[id]?.type !== 'consumable' || level >= Number(items[id]?.levelReq ?? 1)));
}
