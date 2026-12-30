import { mulberry32Seed, type WorldPlayer } from '@nanommo/shared';

export interface Point { x: number; y: number }
/** How far from the middle somebody walks: never past 0.08 and 0.92 of the map. */
const REACH = 0.42;
/** Around the first of the group. */
const GROUP_RADIUS = 0.055;
/** Turns a second, in radians, of the two waves of each axis: at most 0.02 of the map a second, both axes together. */
const SLOW = 0.0125, FAST = 0.025;

const cache = new Map<string, number[]>();
function numbers(seed: string): number[] {
  let known = cache.get(seed);
  if (!known) {
    if (cache.size > 4000) cache.clear();
    const start = mulberry32Seed(seed);
    known = Array.from({ length: 9 }, (_, index) => { let t = Math.imul(start + index * 0x6d2b79f5, 0x9e3779b1); t = Math.imul(t ^ (t >>> 15), 0x85ebca6b); return ((t ^ (t >>> 13)) >>> 0) / 4294967296; });
    cache.set(seed, known);
  }
  return known;
}

/**
 * Where a dot is on its map, from 0 to 1. For show only: the game knows the map somebody is on, not the spot. It comes from
 * the seed and the clock, so everybody sees about the same without anything being sent.
 */
export function dotPosition(seed: string, nowMs: number, reach = REACH): Point {
  const n = numbers(seed), turn = 2 * Math.PI, pause = 14 + 12 * n[8], seconds = nowMs / 1000;
  // Time itself slows to a stop and picks up again: people walk, look around and walk on.
  const walked = seconds + (pause / turn) * Math.sin((seconds / pause) * turn);
  const axis = (i: number) => 0.5 + reach * (0.7 * Math.sin(walked * SLOW * (0.7 + 0.3 * n[i]) + turn * n[i + 1]) + 0.3 * Math.sin(walked * FAST * (0.7 + 0.3 * n[i + 1]) + turn * n[i]));
  return { x: axis(0), y: axis(4) };
}

/** `rank`: place in the group; the first one walks and the others stay around. */
export function groupPosition(partyId: string, rank: number, nowMs: number): Point {
  const at = dotPosition(partyId, nowMs, REACH - GROUP_RADIUS);
  if (!rank) return at;
  const angle = (rank - 1) * Math.PI / 2 + 2 * Math.PI * numbers(partyId)[3];
  return { x: at.x + GROUP_RADIUS * Math.cos(angle), y: at.y + GROUP_RADIUS * Math.sin(angle) };
}

/** Each player with their place in their group, or null when alone there. */
export function groupRanks(players: readonly WorldPlayer[]): Map<string, number | null> {
  const groups = new Map<string, string[]>();
  for (const player of players) if (player.partyId) groups.set(player.partyId, [...(groups.get(player.partyId) ?? []), player.characterId].sort());
  return new Map(players.map((player) => {
    const group = player.partyId ? groups.get(player.partyId)! : [];
    return [player.characterId, group.length > 1 ? group.indexOf(player.characterId) : null];
  }));
}
