/**
 * Town fauna (cidades vivas §10): server-driven animals every player sees the
 * same way. The server decides a `TownFaunaLeg` at a time; every client (and
 * the server itself, to know where an animal is) poses it with `faunaPoseAt`
 * from the server clock.
 */

export const TOWN_FAUNA_SPECIES = ['chicken', 'dog', 'cat', 'macaw', 'monkey'] as const;
export type TownFaunaSpecies = typeof TOWN_FAUNA_SPECIES[number];
export type TownFaunaGait = 'idle' | 'walk' | 'run' | 'fly' | 'climb' | 'hidden' | 'lie' | 'unicycle' | 'poke';

/** Catalogue entry (`town_scenes.json` → `towns[].fauna[]`). */
export interface TownFaunaDef {
  id: string;
  species: TownFaunaSpecies;
  /** Where the animal lives: a free, reachable cell and the radius it potters around in. */
  home: { x: number; z: number; radius: number };
  /** Chicken: the coop it flies into when cornered; outside the walkable square, so unreachable by construction. */
  pen?: { x: number; z: number };
  /** Macaw/monkey (S12): perches (tree crowns, column tops) with their height. */
  perches?: { x: number; z: number; y: number }[];
  /** Followers: the item whose top online holder (carried inventory only) the animal follows. */
  follows?: { itemId: string };
  /** Macaw (S12): one entry drawn as a pair of birds. */
  pair?: boolean;
}

export interface TownFaunaPoint { x: number; z: number; y?: number }

/** One stretch of an animal's life, decided by the server and broadcast on the town socket. */
export interface TownFaunaLeg {
  animalId: string;
  species: TownFaunaSpecies;
  /** Grows with every new leg of this animal: a client keeps the highest one it saw. */
  rev: number;
  from: TownFaunaPoint;
  to: TownFaunaPoint;
  startAt: number; // epoch ms (server clock)
  endAt: number;
  gait: TownFaunaGait;
  /** A sound the animal makes once, at `at` (epoch ms). */
  sound?: { kind: string; at: number } | null;
  /** Character id being followed (never quantities). */
  followId?: string | null;
}

export interface TownFaunaPose { x: number; z: number; y: number; facing: number; gait: TownFaunaGait }

/**
 * Clients draw every animal this much bigger than its model (cidades vivas
 * feedback: +80%). The server keeps body-sized gaps (a monkey climbing outside
 * a column) in step with it.
 */
export const TOWN_FAUNA_SCALE = 1.8;

/** Highest point of a flight above the straight line between its ends. */
export const TOWN_FAUNA_FLY_MAX_ARC = 6;
export const TOWN_FAUNA_FLY_ARC_PER_M = 0.35;

/** Gaits that are kept once the leg has ended (the others settle to idle). */
const HELD_GAITS: ReadonlySet<TownFaunaGait> = new Set(['hidden', 'lie']);

/**
 * Pose of an animal on a leg at `tMs`.
 * - Ground gaits move linearly.
 * - `fly` adds a sine arc of height min(6, 0.35·distance).
 * - `climb` crosses x/z at `from.y` first, then rises to `to.y` in place (time split by distance).
 * - `hidden` keeps the gait for the whole leg.
 * Before `startAt` → `from`; after `endAt` → `to` with gait `idle` (`hidden`/`lie` are kept).
 */
export function faunaPoseAt(leg: TownFaunaLeg, tMs: number): TownFaunaPose {
  const { from, to } = leg;
  const fy = from.y ?? 0;
  const ty = to.y ?? 0;
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const across = Math.hypot(dx, dz);
  const facing = across > 1e-9 ? Math.atan2(dx, dz) : 0;
  const span = leg.endAt - leg.startAt;
  const u = span <= 0 ? (tMs >= leg.endAt ? 1 : 0) : Math.min(1, Math.max(0, (tMs - leg.startAt) / span));

  let gait: TownFaunaGait = leg.gait;
  if (!HELD_GAITS.has(leg.gait) && (tMs < leg.startAt || tMs >= leg.endAt)) gait = 'idle';

  if (leg.gait === 'climb') {
    const up = Math.abs(ty - fy);
    const split = across + up > 0 ? across / (across + up) : 1;
    if (u < split) {
      const k = split > 0 ? u / split : 1;
      return { x: from.x + dx * k, z: from.z + dz * k, y: fy, facing, gait };
    }
    const k = split < 1 ? (u - split) / (1 - split) : 1;
    return { x: to.x, z: to.z, y: fy + (ty - fy) * k, facing, gait };
  }

  let y = fy + (ty - fy) * u;
  if (leg.gait === 'fly') y += Math.sin(Math.PI * u) * Math.min(TOWN_FAUNA_FLY_MAX_ARC, TOWN_FAUNA_FLY_ARC_PER_M * across);
  return { x: from.x + dx * u, z: from.z + dz * u, y, facing, gait };
}
