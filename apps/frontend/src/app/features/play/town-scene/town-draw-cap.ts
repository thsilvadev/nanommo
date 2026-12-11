/**
 * How many characters a town draws at once. On a phone or a weak machine only
 * the nearest ones show (self first, then the party, then the nearest to the
 * camera target, then the nearest to the self); the others are hidden, not
 * disposed, so they come back at once. No three.js here.
 */
import type { TownRosterEntry } from '@nanommo/shared';

export type TownDeviceTier = 'desktop' | 'mobile';

/** Most characters drawn at once, by device tier (the roster itself carries up to 200). */
export const TOWN_DRAW_CAP: Record<TownDeviceTier, number> = { desktop: 200, mobile: 60 };

/** Screens at least this wide (CSS px, longest side) are not phones even with a touch pointer. */
const MOBILE_MAX_SCREEN_PX = 1100;

/**
 * Mobile when the pointer is coarse and the screen small, or when the machine
 * reports ≤ 4 cores and ≤ 4 GB (browsers without `deviceMemory` never match that).
 */
export function townDeviceTier(win: Window = window): TownDeviceTier {
  const coarse = !!win.matchMedia?.('(pointer: coarse)').matches;
  const screen = win.screen ? Math.max(win.screen.width, win.screen.height) : Infinity;
  if (coarse && screen < MOBILE_MAX_SCREEN_PX) return 'mobile';
  const nav = win.navigator as Navigator & { deviceMemory?: number };
  const cores = nav?.hardwareConcurrency;
  const memory = nav?.deviceMemory;
  if (typeof cores === 'number' && typeof memory === 'number' && cores <= 4 && memory <= 4) return 'mobile';
  return 'desktop';
}

/**
 * Ids to draw: self always; then party, then nearest to the camera target,
 * then nearest to self; at most `cap`. Ties end on the id, so the same inputs
 * (in any order) give the same set. A character with no known position sorts last.
 */
export function drawnCharacterIds(
  entries: TownRosterEntry[],
  selfId: string | null,
  positions: Map<string, { x: number; z: number }>,
  camTarget: { x: number; z: number },
  cap: number,
  partyIds?: Set<string>,
): Set<string> {
  const self = selfId ? positions.get(selfId) : undefined;
  const distance = (id: string, to: { x: number; z: number } | undefined) => {
    const at = positions.get(id);
    return at && to ? Math.hypot(at.x - to.x, at.z - to.z) : Infinity;
  };
  const ranked = entries.map((e) => {
    const id = e.characterId;
    return { id, rank: id === selfId ? 0 : partyIds?.has(id) ? 1 : 2, camera: distance(id, camTarget), self: distance(id, self) };
  });
  // Not `a - b`: two unknown positions (Infinity - Infinity) would compare as NaN.
  const cmp = <T>(a: T, b: T) => (a < b ? -1 : a > b ? 1 : 0);
  ranked.sort((a, b) => cmp(a.rank, b.rank) || cmp(a.camera, b.camera) || cmp(a.self, b.self) || cmp(a.id, b.id));
  return new Set(ranked.slice(0, Math.max(0, cap)).map((r) => r.id));
}
