/** The world map's cells (x −7…7, y 6…−6) and the boxes of the blocks that are repainted. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '../..');
export const COLS = 15, ROWS = 13;
/** Pixels of a cell in the art the game had until now, and in the final one. */
export const CELL = 153, FINAL_CELL = 918;
export const SOURCE = path.join(ROOT, 'apps/frontend/assets/maps/map-background.png');
/** The map being painted, at the final size; fit.mjs starts it from SOURCE. Every block is cut from it, so it sees its new neighbours. */
export const CURRENT = path.join(HERE, 'out/map.png');
export const cells = JSON.parse(readFileSync(path.join(HERE, 'cells.json'), 'utf8'));
/** Repairs over the finished blocks, where two of them meet badly: squares of the same size, off the grid. */
export const patches = JSON.parse(readFileSync(path.join(HERE, 'patches.json'), 'utf8'));
export const colOf = (x) => x + 7;
export const rowOf = (y) => 6 - y;
export const blockNames = [...new Set([...cells, ...patches].map((cell) => cell.repaint).filter(Boolean))];

/** What the generator offers in 2K (width : height). */
export const RATIOS = { '1:1': [2048, 2048], '5:4': [2272, 1817], '4:3': [2336, 1752], '3:2': [2496, 1664], '16:9': [2720, 1530], '4:5': [1817, 2272], '3:4': [1752, 2336], '2:3': [1664, 2496], '9:16': [1530, 2720] };
const MARGIN = 0.5;

/**
 * A block's cells and its box, in cells: at least half a cell of today's art all round, for the new part to join, and
 * grown to the nearest ratio the generator has. Slides back inside the map instead of leaving it.
 */
export function blockBox(name) {
  const own = [...cells, ...patches].filter((cell) => cell.repaint === name);
  if (!own.length) throw new Error(`no such block: ${name} (${blockNames.join(', ')})`);
  const cols = own.map((cell) => colOf(cell.x)), rows = own.map((cell) => rowOf(cell.y));
  let left = Math.max(0, Math.min(...cols) - MARGIN), top = Math.max(0, Math.min(...rows) - MARGIN);
  let width = Math.min(COLS, Math.max(...cols) + 1 + MARGIN) - left, height = Math.min(ROWS, Math.max(...rows) + 1 + MARGIN) - top;
  const best = Object.entries(RATIOS).map(([ratio, [w, h]]) => {
    const grown = width / height < w / h ? { w: height * w / h, h: height } : { w: width, h: width * h / w };
    return { ratio, ...grown };
  }).filter((one) => one.w <= COLS && one.h <= ROWS).sort((a, b) => a.w * a.h - b.w * b.h)[0];
  left = Math.max(0, Math.min(COLS - best.w, left - (best.w - width) / 2));
  top = Math.max(0, Math.min(ROWS - best.h, top - (best.h - height) / 2));
  return { cells: own, ratio: best.ratio, left, top, width: best.w, height: best.h };
}

/** The box in whole pixels of an image whose cells are `cell` wide. */
export function boxPixels(box, cell) {
  const left = Math.round(box.left * cell), top = Math.round(box.top * cell);
  return { left, top, width: Math.min(COLS * cell - left, Math.round(box.width * cell)), height: Math.min(ROWS * cell - top, Math.round(box.height * cell)) };
}
