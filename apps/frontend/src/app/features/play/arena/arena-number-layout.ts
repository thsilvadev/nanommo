/**
 * Where a floating number starts so it does not sit on top of another: numbers that appeared in the last moments
 * keep their spot, and a new one takes the first free slot round its fighter, alternating sides and rising.
 * Pure (screen pixels), so the HUD and the tests share it.
 */
export interface PlacedNumber { x: number; y: number; atMs: number }
export interface NumberPlacement { dx: number; dy: number; /** Arc to the right instead of the left. */ mirror: boolean }

/** A number keeps its start spot this long (its arc then carries it away from new ones). */
export const NUMBER_HOLD_MS = 700;
/** Two starts closer than this (px) overlap: a big critical number is ~44 px tall and a few digits wide. */
const MIN_DX = 46, MIN_DY = 30;
const SLOTS: ReadonlyArray<readonly [number, number]> = [
  [0, 0], [34, -24], [-34, -24], [0, -48], [58, 4], [-58, 4], [34, -72], [-34, -72], [0, -96], [80, -40], [-80, -40], [58, -100], [-58, -100],
];

export function placeNumber(recent: ReadonlyArray<PlacedNumber>, x: number, y: number, nowMs: number): NumberPlacement {
  const live = recent.filter((n) => nowMs - n.atMs < NUMBER_HOLD_MS);
  const free = (px: number, py: number) => live.every((n) => Math.abs(n.x - px) >= MIN_DX || Math.abs(n.y - py) >= MIN_DY);
  for (const [dx, dy] of SLOTS) {
    if (free(x + dx, y + dy)) return { dx, dy, mirror: dx > 0 };
  }
  // Crowded: stack above everything still on screen.
  const top = Math.min(...live.map((n) => n.y));
  return { dx: 0, dy: top - y - MIN_DY, mirror: live.length % 2 === 1 };
}

/** A fighter's name and bars on screen: `y` is the anchor over its head; the box keeps a fixed offset to it. */
export interface PlacedHud { x: number; y: number; height: number }
const HUD_WIDTH = 76;

/** Where the next name and bars go: lifted over the ones already there that they would cover. */
export function stackHud(placed: ReadonlyArray<PlacedHud>, x: number, y: number, height: number): number {
  let at = y;
  for (;;) {
    const hit = placed.find((p) => Math.abs(p.x - x) < HUD_WIDTH && at < p.y + p.height && p.y < at + height);
    if (!hit) return at;
    at = hit.y - height;
  }
}
