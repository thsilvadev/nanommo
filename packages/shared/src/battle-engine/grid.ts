import type { GridPosition } from '../types/group-battle';
export const BATTLE_GRID_SIZE = 10;
export const gridKey = (p: GridPosition): string => `${p.row}:${p.column}`;
export const validGridPosition = (p: GridPosition): boolean => Number.isInteger(p?.row) && Number.isInteger(p?.column) && p.row >= 0 && p.column >= 0 && p.row < 10 && p.column < 10;
/** Stable cardinal order is up, left, right, down. */
export function gridNeighbors(p: GridPosition): GridPosition[] {
  return [{row:p.row-1,column:p.column},{row:p.row,column:p.column-1},{row:p.row,column:p.column+1},{row:p.row+1,column:p.column}].filter(validGridPosition);
}
export const gridDistance = (a: GridPosition,b: GridPosition): number => Math.max(Math.abs(a.row-b.row),Math.abs(a.column-b.column));
/** Path excludes its starting square and includes its destination. */
export function findGridPath(from:GridPosition,to:GridPosition,blocked:GridPosition[]):GridPosition[]|null {
  return findGridPathToRange(from,to,blocked,0);
}
/** `crossOnly`: cells it may go over and never end on. */
export function findGridPathToRange(from:GridPosition,to:GridPosition,blocked:GridPosition[],range=1,crossOnly:GridPosition[]=[]):GridPosition[]|null {
  if(!validGridPosition(from)||!validGridPosition(to)) return null;
  const occupied=new Set(blocked.map(gridKey)); occupied.delete(gridKey(from));const noStop=new Set(crossOnly.map(gridKey));
  const queue:Array<{p:GridPosition;path:GridPosition[]}>= [{p:from,path:[]}]; const seen=new Set([gridKey(from)]);
  for(let i=0;i<queue.length;i++) {
    const {p,path}=queue[i];
    if(gridDistance(p,to)<=range && !noStop.has(gridKey(p)) && (!occupied.has(gridKey(p)) || gridKey(p)===gridKey(from))) return path;
    for(const next of gridNeighbors(p)) { const key=gridKey(next); if(seen.has(key)||occupied.has(key)) continue; seen.add(key); queue.push({p:next,path:[...path,next]}); }
  }
  return null;
}
export function nearestFreeGridPosition(origin:GridPosition,blocked:GridPosition[]):GridPosition {
  const occupied=new Set(blocked.map(gridKey)); const queue=[origin];const seen=new Set([gridKey(origin)]);
  for(let i=0;i<queue.length;i++) { const p=queue[i]; if(!occupied.has(gridKey(p))) return {...p};for(const n of gridNeighbors(p)) if(!seen.has(gridKey(n))){seen.add(gridKey(n));queue.push(n);} }
  throw new Error('Battle grid has no free position');
}

/** One breadth-first distance field services all candidate targets for an action. */
export function gridDistanceField(from:GridPosition,blocked:GridPosition[]):Map<string,number> {
  const occupied=new Set(blocked.map(gridKey));occupied.delete(gridKey(from));
  const distances=new Map<string,number>([[gridKey(from),0]]);const queue=[from];
  for(let i=0;i<queue.length;i++)for(const next of gridNeighbors(queue[i])){
    const key=gridKey(next);if(occupied.has(key)||distances.has(key))continue;
    distances.set(key,distances.get(gridKey(queue[i]))!+1);queue.push(next);
  }
  return distances;
}

/** The 8 neighbours, clockwise from up (row −1 is up). */
const RING: Array<[number, number]> = [[-1,0],[-1,1],[0,1],[1,1],[1,0],[1,-1],[0,-1],[-1,-1]];
/** The free cell beside `center` (diagonals count) closest to `from`; ties go by straight line, then clockwise from up. */
export function nearestFreeAdjacentPosition(center: GridPosition, from: GridPosition, blocked: GridPosition[]): GridPosition | null {
  const occupied = new Set(blocked.map(gridKey));
  const squared = (p: GridPosition) => (p.row - from.row) ** 2 + (p.column - from.column) ** 2;
  return RING.map(([r, c]) => ({ row: center.row + r, column: center.column + c }))
    .filter(p => validGridPosition(p) && !occupied.has(gridKey(p)))
    .sort((a, b) => gridDistance(a, from) - gridDistance(b, from) || squared(a) - squared(b))[0] ?? null;
}
/** Blink: the free cell whose nearest foe is farthest, ties by row then column; null when no cell is farther than `from`. */
export function farthestFreeCell(from: GridPosition, foes: GridPosition[], blocked: GridPosition[]): GridPosition | null {
  const occupied = new Set(blocked.map(gridKey));
  const room = (p: GridPosition) => Math.min(...foes.map(foe => gridDistance(p, foe)));
  let best: GridPosition | null = null; let most = foes.length ? room(from) : Infinity;
  for (let row = 0; row < BATTLE_GRID_SIZE; row++) for (let column = 0; column < BATTLE_GRID_SIZE; column++) {
    const cell = { row, column };
    if (!occupied.has(gridKey(cell)) && room(cell) > most) { best = cell; most = room(cell); }
  }
  return best;
}
/** Three cells side by side next to `caster`, on the side `target` is (on an exact diagonal: along the row), and the way out of them. */
export function wallCells(caster: GridPosition, target: GridPosition): { cells: GridPosition[]; away: GridPosition } {
  const rows = target.row - caster.row; const columns = target.column - caster.column;
  const away = Math.abs(rows) > Math.abs(columns) ? { row: Math.sign(rows), column: 0 } : { row: 0, column: Math.sign(columns) || 1 };
  const cells = [-1, 0, 1].map(side => ({ row: caster.row + away.row + (away.row ? 0 : side), column: caster.column + away.column + (away.column ? 0 : side) }));
  return { cells: cells.filter(validGridPosition), away };
}
/**
 * The straight line from `from` through `through` and on to the edge of the grid: one cell a step (diagonals count), without `from`.
 * A step that falls exactly between two cells takes the lower row (or column, when the line runs along the rows). Empty from a cell to itself.
 */
export function gridLine(from: GridPosition, through: GridPosition): GridPosition[] {
  const rows = through.row - from.row; const columns = through.column - from.column;
  const steps = Math.max(Math.abs(rows), Math.abs(columns)); const cells: GridPosition[] = [];
  // Rounds halves down; `+ 0` keeps -0 out.
  const at = (start: number, delta: number, step: number) => Math.ceil(start + (delta * step) / steps - 0.5) + 0;
  for (let step = 1; steps > 0; step++) {
    const cell = { row: at(from.row, rows, step), column: at(from.column, columns, step) };
    if (!validGridPosition(cell)) break;
    cells.push(cell);
  }
  return cells;
}
/**
 * Blink Strike landing cells around `target`, in preference order, off-grid cells removed:
 * behind, left, right, front, then back-left, back-right, front-left, front-right.
 * "Front" faces the caster; left/right are the caster's own as it looks at the target.
 */
export function blinkLandingOrder(caster: GridPosition, target: GridPosition): GridPosition[] {
  const front: [number, number] = [Math.sign(caster.row - target.row), Math.sign(caster.column - target.column)];
  const k = Math.max(0, RING.findIndex(([r, c]) => r === front[0] && c === front[1]));
  return [4, 2, 6, 0, 3, 5, 1, 7]
    .map(step => RING[(k + step) % 8])
    .map(([r, c]) => ({ row: target.row + r, column: target.column + c }))
    .filter(validGridPosition);
}
