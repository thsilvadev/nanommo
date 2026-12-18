/** How long a town's "top holder" of an item is reused before the next query. */
export const FAUNA_HOLDER_TTL_MS = 10_000;

/**
 * The online character carrying the most of an item. Carried inventory only
 * (never the warehouse); ties go to the lowest id so every instance agrees.
 * Only the id ever leaves the server, never the quantity.
 */
export function topHolderSql(): string {
  return `SELECT "characterId", sum(quantity) q
            FROM inventory_items
           WHERE location = 'inventory' AND "itemId" = $1 AND "characterId" = ANY($2::uuid[])
           GROUP BY 1
           ORDER BY q DESC, "characterId" ASC LIMIT 1`;
}

type Query = (sql: string, params: unknown[]) => Promise<any[]>;

/** Top-holder lookups, cached per town and item for FAUNA_HOLDER_TTL_MS (a query at most every 10 s, never per tick). */
export class FaunaHolders {
  private readonly cache = new Map<string, { at: number; id: string | null }>();

  constructor(private readonly query: Query) {}

  async top(mapId: string, itemId: string, onlineIds: string[], now: number): Promise<string | null> {
    if (onlineIds.length === 0) return null;
    const key = `${mapId}:${itemId}`;
    const hit = this.cache.get(key);
    if (hit && now - hit.at < FAUNA_HOLDER_TTL_MS) return hit.id;
    const rows = await this.query(topHolderSql(), [itemId, onlineIds]);
    const id = rows[0]?.characterId ?? null;
    this.cache.set(key, { at: now, id });
    return id;
  }
}
