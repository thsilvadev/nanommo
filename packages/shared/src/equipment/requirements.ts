/**
 * What an item asks of the character putting it on. Checked when equipping only: gear already worn stays worn.
 * `str` is the base attribute, without item bonuses, so one piece never unlocks another.
 */
export function unmetEquipmentRequirement(item: { levelReq?: number; strReq?: number }, who: { level: number; str: number }): 'level' | 'str' | null {
  if (who.level < Number(item.levelReq ?? 1)) return 'level';
  return who.str < Number(item.strReq ?? 0) ? 'str' : null;
}
