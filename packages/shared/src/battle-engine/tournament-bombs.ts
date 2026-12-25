import type { GridPosition } from '../types/group-battle';
import { gridKey, validGridPosition } from './grid';
import { secondsToBattleTicks } from './time';

/** Regular time per tournament rules version; sudden death starts right after it. */
export const TOURNAMENT_SUDDEN_DEATH_SECONDS: Record<1 | 2, number> = { 1: 300, 2: 240 };
/** Rules v2: seconds before each bomb (the first counts from the start of sudden death); one per second afterwards. */
export const TOURNAMENT_BOMB_GAPS_SECONDS = [1, 28, 14, 7, 4, 2] as const;
export const TOURNAMENT_BOMB = { fuseSeconds: 3, damage: 350, radius: 1, pushCells: 2 } as const;

/** Ticks between bomb n-1 and bomb n (bomb 0 counts from the start of sudden death). */
export function tournamentBombGapTicks(n: number): number {
  return secondsToBattleTicks(TOURNAMENT_BOMB_GAPS_SECONDS[n] ?? 1);
}

/** Every landing tick from the start of sudden death through `throughTick` (inclusive). */
export function tournamentBombLandTicks(suddenDeathTick: number, throughTick: number): number[] {
  const ticks: number[] = [];
  for (let n = 0, tick = suddenDeathTick + tournamentBombGapTicks(0); tick <= throughTick; n++, tick += tournamentBombGapTicks(n)) ticks.push(tick);
  return ticks;
}

/** The eight push directions as [row step, column step]. */
export const BOMB_PUSH_DIRECTIONS: ReadonlyArray<readonly [number, number]> = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

/**
 * Where a fighter hit by a bomb ends up: `pushCells` cells straight away from the bomb (diagonals included), stopping
 * early at the edge or at an occupied cell. A fighter on the bomb's own cell goes the way `pickDirection` says.
 * `barrier`: a hostile wall on a cell. The fighter stops on it, or before it when it already met it this tick.
 */
export function bombPushTarget(bomb: GridPosition, unit: GridPosition, occupied: ReadonlySet<string>, pickDirection: () => [number, number],
  barrier: (cell: GridPosition) => 'met' | 'meets' | null = () => null): GridPosition {
  let dr = Math.sign(unit.row - bomb.row), dc = Math.sign(unit.column - bomb.column);
  if (dr === 0 && dc === 0) [dr, dc] = pickDirection();
  let at = { row: unit.row, column: unit.column };
  for (let step = 0; step < TOURNAMENT_BOMB.pushCells; step++) {
    const next = { row: at.row + dr, column: at.column + dc };
    if (!validGridPosition(next) || occupied.has(gridKey(next))) break;
    const wall = barrier(next);
    if (wall === 'met') break;
    at = next;
    if (wall) break;
  }
  return at;
}
