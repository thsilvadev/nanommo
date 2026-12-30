import { Mulberry32 } from '@nanommo/shared';

/** One pass begins in every slot, up to a third of it late: 20 to 40 s between two of them. */
export const PASS_EVERY_MS = 30_000;
export const PASS_JITTER_MS = 10_000;
export const PASSER_SPEED_M_S = 5.5;
/** People of a group run this far behind one another. */
export const PASSER_GAP_M = 1.2;

export interface PasserIdentity { characterId: string; partyId: string | null }
/** `depth`: 0 … 1 across the strip behind the fight; `ids` in the order they run. */
export interface PassingRun { slot: number; startMs: number; direction: 1 | -1; depth: number; ids: string[] }

export function slotAt(nowMs: number): number { return Math.floor(nowMs / PASS_EVERY_MS); }

/**
 * Who runs by in a time slot of a map, when and which way: the same for everybody looking at that map. Each one, or
 * each group, draws a lot of their own, so a list that differs by a name or two (mine lacks me) still picks the same.
 */
export function passingRun(mapId: string, players: readonly PasserIdentity[], slot: number, limit: number): PassingRun | null {
  const seed = `passers:${mapId}:${slot}`;
  const groups = new Map<string, string[]>();
  for (const { characterId, partyId } of players) {
    const key = partyId ?? characterId;
    groups.set(key, [...(groups.get(key) ?? []), characterId]);
  }
  let chosen: string[] | null = null, best = Infinity, tie = '';
  for (const [key, ids] of groups) {
    const lot = new Mulberry32(`${seed}:${key}`).next();
    if (lot > best || (lot === best && key > tie)) continue;
    best = lot; tie = key; chosen = ids;
  }
  if (!chosen || limit < 1) return null;
  const draw = new Mulberry32(seed);
  draw.next();
  return {
    slot, startMs: slot * PASS_EVERY_MS + Math.floor(draw.next() * PASS_JITTER_MS), direction: draw.next() < 0.5 ? 1 : -1, depth: draw.next(),
    ids: [...chosen].sort().slice(0, limit),
  };
}
