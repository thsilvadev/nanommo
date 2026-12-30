/** One slot of the bag window and the space around the grid, in pixels. */
const SLOT = 49, GAP = 3, FRAME = 14;

/** 60, 70 and 80 slots grow sideways and keep ten rows; 55, 65 and 75 keep the five columns and grow down. */
export function inventoryColumns(slots: number): number {
  return slots % 10 === 0 && slots >= 50 ? Math.min(8, slots / 10) : 5;
}
export function inventoryWidth(slots: number): number {
  const columns = inventoryColumns(slots);
  return columns * SLOT + (columns - 1) * GAP + FRAME;
}
/** The whole window with ten rows: what has to fit in an HD screen without scrolling. */
export const TEN_ROWS_HEIGHT = 10 * SLOT + 9 * GAP + FRAME + 30;
