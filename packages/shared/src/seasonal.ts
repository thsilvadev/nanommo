/**
 * Seasonal content (Christmas 2026). The dates live in the catalogues, never in code:
 *  - an NPC (npc_catalog.json) or a quest (quests.json) may carry `availableUntil`;
 *  - an equipment item (items.json) may carry `dropChanceBonus: { multiplier, until }`.
 * Every date is an ISO instant with an offset, and the content is over from that instant on.
 */
export interface DropChanceBonus { multiplier: number; until: string }

/** False once `availableUntil` has passed; an entry without the date is always available. */
export function isSeasonallyAvailable(entry: { availableUntil?: string | null } | null | undefined, nowMs: number): boolean {
  const until = entry?.availableUntil;
  return !until || nowMs < Date.parse(until);
}

/** The best drop-chance multiplier among the equipped items for a battle ending at `atMs` (1 = no bonus; bonuses never stack). */
export function equippedDropMultiplier(definitions: Array<{ dropChanceBonus?: DropChanceBonus } | null | undefined>, atMs: number): number {
  let best = 1;
  for (const definition of definitions) {
    const bonus = definition?.dropChanceBonus;
    if (bonus && atMs < Date.parse(bonus.until)) best = Math.max(best, Number(bonus.multiplier) || 1);
  }
  return best;
}

/** False when `npcId` is a seasonal NPC whose season is over. */
export function isNpcInSeason(npcs: Array<{ id?: string; availableUntil?: string | null }> | null | undefined, npcId: string, nowMs: number): boolean {
  return isSeasonallyAvailable((npcs ?? []).find(npc => npc?.id === npcId), nowMs);
}
