import { Mulberry32 } from '@nanommo/shared';

/** One pass begins in every slot, up to a third of it late: 20 to 40 s between two of them. */
export const PASS_EVERY_MS = 30_000;
export const PASS_JITTER_MS = 10_000;
/** Nobody, and no group, comes back before this many slots (six minutes). */
export const PASS_AGAIN_SLOTS = 12;
export const PASSER_SPEED_M_S = 5.5;
/** People of a group run this far behind one another. */
export const PASSER_GAP_M = 1.2;

export interface PasserIdentity { characterId: string; partyId: string | null }
export type PasserStopKind = 'gather' | 'sit';
/** `at`: 0 … 1 across the picture, from where they came in; `kinds`: what each one does meanwhile, in the order of `ids`. */
export interface PasserStop { at: number; ms: number; kinds: PasserStopKind[] }
/** `depth`: 0 … 1 across the strip behind the fight; `ids` in the order they run. */
export interface PassingRun { slot: number; startMs: number; direction: 1 | -1; depth: number; ids: string[]; /** Most only run by. */ stop: PasserStop | null }

export function slotAt(nowMs: number): number { return Math.floor(nowMs / PASS_EVERY_MS); }

/**
 * Who runs by in a time slot of a map, when and which way: the same for everybody looking at that map. Each one, or
 * each group, has its own turn in every round of `PASS_AGAIN_SLOTS` and draws a lot of their own against those who share it, so a list that differs by a name or two (mine lacks me) still picks the same.
 */
export function passingRun(mapId: string, players: readonly PasserIdentity[], slot: number, limit: number): PassingRun | null {
  const seed = `passers:${mapId}:${slot}`;
  const groups = new Map<string, string[]>();
  for (const { characterId, partyId } of players) {
    const key = partyId ?? characterId;
    groups.set(key, [...(groups.get(key) ?? []), characterId]);
  }
  let chosen: string[] | null = null, best = Infinity, tie = '';
  const turn = slot % PASS_AGAIN_SLOTS;
  for (const [key, ids] of groups) {
    if (Math.floor(new Mulberry32(`passers:${mapId}:${key}`).next() * PASS_AGAIN_SLOTS) !== turn) continue;
    const lot = new Mulberry32(`${seed}:${key}`).next();
    if (lot > best || (lot === best && key > tie)) continue;
    best = lot; tie = key; chosen = ids;
  }
  if (!chosen || limit < 1) return null;
  const draw = new Mulberry32(seed);
  draw.next();
  const ids = [...chosen].sort().slice(0, limit);
  return {
    slot, startMs: slot * PASS_EVERY_MS + Math.floor(draw.next() * PASS_JITTER_MS), direction: draw.next() < 0.5 ? 1 : -1, depth: draw.next(), ids,
    stop: draw.next() < STOP_CHANCE
      ? { at: 0.25 + draw.next() * 0.5, ms: 10_000 + Math.floor(draw.next() * 12_000), kinds: ids.map((id) => (new Mulberry32(`${seed}:stop:${id}`).next() < SIT_CHANCE ? 'sit' : 'gather')) }
      : null,
  };
}

const STOP_CHANCE = 0.45, SIT_CHANCE = 0.4;
/** The last steps before a stop are walked. */
const WALK_M = 1.5, WALK_M_S = 1.8;
export const PASSER_WALK_MS = WALK_M / WALK_M_S * 1000;

/** How far along they are `elapsedMs` after coming in, when they stop `stopM` later for `stayMs` (null: they never do). */
export function passerMove(elapsedMs: number, stopM: number | null, stayMs: number): { m: number; phase: 'run' | 'walk' | 'stay'; stayedMs: number } {
  const ran = PASSER_SPEED_M_S * elapsedMs / 1000;
  if (stopM === null) return { m: ran, phase: 'run', stayedMs: 0 };
  const slowM = Math.max(0, stopM - WALK_M), slowMs = slowM / PASSER_SPEED_M_S * 1000, thereMs = slowMs + (stopM - slowM) / WALK_M_S * 1000;
  if (elapsedMs < slowMs) return { m: ran, phase: 'run', stayedMs: 0 };
  if (elapsedMs < thereMs) return { m: slowM + WALK_M_S * (elapsedMs - slowMs) / 1000, phase: 'walk', stayedMs: 0 };
  const stayedMs = elapsedMs - thereMs;
  if (stayedMs <= stayMs) return { m: stopM, phase: 'stay', stayedMs };
  return { m: stopM + PASSER_SPEED_M_S * (stayedMs - stayMs) / 1000, phase: 'run', stayedMs: stayMs };
}
