import { Mulberry32, rngForIndex } from './prng';
import { essenceItemIds } from '../essences';

/**
 * SPEC §11.5 Drop rates (confirmed, apply per kill - multiple can trigger)
 *
 * | Drop category                                | Chance per kill |
 * | | Monster part (common)                    | 5%             |
 * | | Consumable (tier-appropriate)            | 1%             |
 * | | Equipment (tier-appropriate, map pool)   | 0.1%           |
 * | | Monster part (rare)                      | 0.01%          |
 *
 * Those chances live in `monsters.json` under each monster's `drops[].chance`;
 * this module only interprets them and resolves the sentinel pool ids.
 */

/** Sentinel ids used by monsters.json to mean "resolve from a pool at roll time". */
export const CONSUMABLE_POOL_SENTINEL = 'item_consumable_random_map_tier';
export const EQUIPMENT_POOL_SENTINEL_PREFIX = 'equip_';
export const EQUIPMENT_POOL_SENTINEL_SUFFIX = '_roll';

export interface ResolvedDrop {
  itemId: string;
  quantity: number;
  /** Only present for equipment: SPEC §11.2 equipment attribute rolls. */
  instanceData?: Record<string, unknown>;
}

/** Global Grind XP pacing multiplier. The monster catalog keeps the canonical base rewards. */
export const GRIND_XP_RATE = 0.8;

export interface BattleRewards {
  xpGain: number;
  goldGain: number;
  drops: ResolvedDrop[];
}

export interface ItemsCatalog {
  consumables?: any[];
  equipment?: any[];
  monsterParts?: any[];
  materials?: any[];
  essences?: any[];
}

/**
 * XP: SPEC §11 - the monster's `xpReward` is the payout on a win.
 * Nothing is granted on a loss (SPEC §6.4 XP loss is handled by the caller).
 */
export function grindXpLevelMultiplier(characterLevel: number, monsterLevel: number): number {
  const gap = Math.max(0, Math.floor(Number(characterLevel) || 0) - Math.max(1, Math.floor(Number(monsterLevel) || 1)));
  if (gap <= 10) return 1;
  if (gap <= 12) return 0.8;
  if (gap <= 14) return 0.6;
  if (gap <= 16) return 0.4;
  return 0.1;
}

export function resolveXpGain(monster: any, outcome: 'win' | 'loss', characterLevel = Number(monster?.level ?? 1)): number {
  if (outcome !== 'win') return 0;
  const xpReward = Number(monster?.xpReward);
  if (!Number.isFinite(xpReward) || xpReward <= 0) return 0;
  return Math.max(0, Math.floor(xpReward * GRIND_XP_RATE * grindXpLevelMultiplier(characterLevel, Number(monster?.level ?? 1))));
}

/** Monster kills do not award gold. Gold remains available through non-monster sources such as vendors. */
export function resolveGoldGain(_monster: any, _rng: Mulberry32): number {
  return 0;
}

/**
 * Resolves a consumable drop to a specific item id: uniform pick from the 15
 * consumables (foods included - SPEC §11.5).
 */
export function resolveConsumablePool(items: ItemsCatalog, rng: Mulberry32): string | null {
  const pool = items?.consumables ?? [];
  if (pool.length === 0) return null;
  return rng.pick(pool).id;
}

/**
 * Resolves an equipment drop to a specific item id: uniform pick from
 * `items.equipment` entries whose `dropPool` includes the current mapId
 * (SPEC §11.2 / §11.5).
 */
export function resolveEquipmentPool(
  items: ItemsCatalog,
  mapId: string,
  rng: Mulberry32,
): any | null {
  const pool = (items?.equipment ?? []).filter(
    (e: any) => Array.isArray(e?.dropPool) && e.dropPool.includes(mapId),
  );
  if (pool.length === 0) return null;
  return rng.pick(pool);
}

/**
 * SPEC §11.2: "equipment attribute rolls" also go through mulberry32.
 */
export function rollEquipmentInstance(item: any, rng: Mulberry32): Record<string, unknown> | undefined {
  const roll = item?.randomRollOnDrop;
  if (!roll?.enabled) return undefined;
  const statsPool: string[] = Array.isArray(roll.statsPool) ? roll.statsPool : [];
  if (statsPool.length > 0) {
    const stat = rng.pick(statsPool);
    const range = roll.rolls?.[stat] ?? { min: roll.min ?? 1, max: roll.max ?? 1 };
    return {
      rolledStat: stat,
      rolledStatValue: rng.nextIntInclusive(range.min ?? 1, range.max ?? 1),
    };
  }
  const pool: string[] = Array.isArray(roll.attributesPool) ? roll.attributesPool : [];
  if (pool.length === 0) return undefined;
  return {
    rolledAttribute: rng.pick(pool),
    rolledValue: rng.nextIntInclusive(roll.min ?? 1, roll.max ?? 1),
  };
}

/**
 * Which slice of a drop's roll counts, as multiples of its chance: a drop lands when
 * `from × chance <= roll < to × chance`. The default is the plain chance. A drop-chance bonus of 2
 * is { from: 0, to: 2 }; { from: 1, to: 2 } is only what that bonus adds. The roll itself never
 * changes, so a bonus keeps every drop the battle would have given without it.
 */
export interface DropRollWindow { from: number; to: number }
const PLAIN_ROLL: DropRollWindow = { from: 0, to: 1 };
function rollLands(rng: Mulberry32, chance: number, window: DropRollWindow): boolean {
  const roll = rng.next();
  return roll >= chance * window.from && roll < chance * window.to;
}

/**
 * SPEC §11.2 `nextDrops(monsterId, perMonsterKillCount[monsterId])`:
 * for each drop entry in monster.drops (independent rolls, a kill CAN yield
 * multiple items) - roll against `drop.chance`.
 *
 * Each entry gets its own deterministic sub-stream derived from
 * `${streamSeed}:${monsterId}:${killIndex}:${entryIndex}` so the rolls are
 * independent of each other while staying replayable.
 *
 * `streamSeed` must be the battle seed (characterId + mapId + epoch + ...).
 * Without it the stream depends only on the per-monster kill count, which every
 * character shares and which `resetEncounterSequence()` zeroes on every map
 * exit/death - so the same low kill counts kept dropping the same items with
 * the same rolled stat for everyone. An empty seed keeps the legacy key.
 */
export function resolveDrops(
  monster: any,
  mapId: string,
  items: ItemsCatalog,
  killIndex: number,
  streamSeed = '',
  window: DropRollWindow = PLAIN_ROLL,
): ResolvedDrop[] {
  // Existing queued battles keep their immutable legacy mapId. Resolve only the
  // reward pool to the monster's new level band without rewriting that snapshot.
  const legacyMap = ['map_green_grounds', 'map_menace', 'map_ruins'].includes(mapId);
  const level = Math.max(1, Number(monster?.level ?? 1));
  const levelMapId = level <= 5 ? 'map_lv_1' : level <= 10 ? 'map_lv_6' : level <= 15 ? 'map_lv_11' : level <= 20 ? 'map_lv_16' : level <= 25 ? 'map_lv_21' : 'map_lv_26';
  const effectiveMapId = legacyMap ? levelMapId : mapId;
  const drops: ResolvedDrop[] = [];
  const entries: any[] = Array.isArray(monster?.drops) ? monster.drops : [];
  const monsterId = monster?.id ?? 'unknown_monster';
  const streamPrefix = streamSeed ? `${streamSeed}:` : '';

  entries.forEach((entry, entryIndex) => {
    const chance = Number(entry?.chance);
    if (!Number.isFinite(chance) || chance <= 0) return;

    const rng = rngForIndex(`${streamPrefix}${monsterId}:${killIndex}:${entryIndex}`, 0);
    if (!rollLands(rng, chance, window)) return;

    const itemId: string = entry?.itemId;
    if (!itemId) return;

    if (itemId === CONSUMABLE_POOL_SENTINEL) {
      const pickRng = rngForIndex(`${streamPrefix}${monsterId}:${killIndex}:${entryIndex}:consumable`, 0);
      const resolved = resolveConsumablePool(items, pickRng);
      if (resolved) drops.push({ itemId: resolved, quantity: 1 });
      return;
    }

    if (itemId.startsWith(EQUIPMENT_POOL_SENTINEL_PREFIX) && itemId.endsWith(EQUIPMENT_POOL_SENTINEL_SUFFIX)) {
      // Legacy sentinel support for already queued/catalogued data. New equipment
      // drops are concrete item IDs declared per monster in monsters.json.
      const pickRng = rngForIndex(`${streamPrefix}${monsterId}:${killIndex}:${entryIndex}:equipment`, 0);
      const equip = resolveEquipmentPool(items, effectiveMapId, pickRng);
      if (!equip) return;
      const instanceData = rollEquipmentInstance(equip, pickRng);
      drops.push({
        itemId: equip.id,
        quantity: 1,
        ...(instanceData ? { instanceData } : {}),
      });
      return;
    }

    // Concrete equipment IDs get the same per-instance stat roll as legacy
    // pool-resolved equipment; ordinary materials/monster parts stay unchanged.
    const equipment = (items?.equipment ?? []).find((item: any) => item?.id === itemId);
    if (equipment) {
      const equipmentRng = rngForIndex(`${streamPrefix}${monsterId}:${killIndex}:${entryIndex}:equipment-instance`, 0);
      const instanceData = rollEquipmentInstance(equipment, equipmentRng);
      drops.push({ itemId, quantity: 1, ...(instanceData ? { instanceData } : {}) });
      return;
    }

    // Concrete non-equipment item (monster parts, materials, etc.)
    drops.push({ itemId, quantity: 1 });
  });

  return drops;
}

/**
 * Independent global item rolls. Percent rates are converted to probability only
 * here, and each item uses its own stream so adding a global item never shifts
 * any existing monster-drop result.
 */
export function resolveGlobalItemDrops(monster: any, definitions: any[], killIndex: number, streamSeed = '', window: DropRollWindow = PLAIN_ROLL): ResolvedDrop[] {
  const level = Math.max(1, Math.floor(Number(monster?.level ?? 1)));
  const monsterId = String(monster?.id ?? 'unknown_monster');
  const out: ResolvedDrop[] = [];
  for (const rule of definitions ?? []) {
    const itemId = String(rule?.itemId ?? '');
    if (!itemId) continue;
    const base = Math.max(0, Number(rule.baseChancePercent ?? 0));
    const perLevel = Math.max(0, Number(rule.perLevelIncreasePercent ?? 0));
    const baseLevel = Math.max(1, Math.floor(Number(rule.baseMonsterLevel ?? 1)));
    const cap = Math.max(base, Number(rule.maxChancePercent ?? base));
    const chancePercent = Math.min(cap, base + Math.max(0, level - baseLevel) * perLevel);
    const rng = rngForIndex(`${streamSeed ? `${streamSeed}:` : ''}${monsterId}:${killIndex}:${itemId}:global-item-drop`, 0);
    if (rollLands(rng, chancePercent / 100, window)) out.push({ itemId, quantity: 1 });
  }
  return out;
}

/**
 * Full reward bundle for a resolved battle.
 */
export function resolveRewards(params: {
  monster: any;
  mapId: string;
  outcome: 'win' | 'loss';
  items: ItemsCatalog;
  killIndex: number;
  seed: string;
  characterLevel?: number;
  globalItemDrops?: any[];
  /** Drop-chance bonus (equippedDropMultiplier); absent = the plain chances. */
  dropWindow?: DropRollWindow;
}): BattleRewards {
  const { monster, mapId, outcome, items, killIndex, seed, characterLevel, globalItemDrops, dropWindow } = params;
  if (outcome !== 'win') {
    return { xpGain: 0, goldGain: 0, drops: [] };
  }
  const own = resolveDrops(monster, mapId, items, killIndex, seed, dropWindow), essences = essenceItemIds(items);
  return {
    xpGain: resolveXpGain(monster, outcome, characterLevel ?? Number(monster?.level ?? 1)),
    goldGain: 0,
    drops: [
      ...own.filter((drop) => !essences.has(drop.itemId)),
      ...resolveGlobalItemDrops(monster, globalItemDrops ?? [], killIndex, seed, dropWindow),
      // Last, so that finding an essence moves no other drop (a party raffles each drop by its place in this list).
      ...own.filter((drop) => essences.has(drop.itemId)),
    ],
  };
}
