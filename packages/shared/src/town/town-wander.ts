import { Mulberry32, mulberry32Seed } from '../battle-engine/prng';
import type { TownNav } from './town-nav';
import type { TownMove, TownPoint, TownPose, TownRosterEntry, TownRouteStep, TownSceneDef } from './town-scene.types';

/** Duration of one movement leg (walk to a destination, then wait there). */
export const TOWN_LEG_MS = 24000;
/** Walking speed in world units per second. */
export const TOWN_WALK_SPEED = 2.2;
/** Chance that a leg is a short stroll around the previous POI instead of a new POI. */
export const TOWN_STROLL_CHANCE = 0.25;
/** Radius of a short stroll, in world units. */
export const TOWN_STROLL_RADIUS = 6;
/** Click-to-move walking speed, world units per second. */
export const TOWN_MOVE_SPEED = 3;
/** After a click-to-move arrives, the character stands this long, then wanders again. */
export const TOWN_MOVE_RESUME_MS = 30000;
/** The walk must fit in this fraction of the leg; otherwise the speed scales up. */
const MAX_WALK_FRACTION = 0.8;
const POINT_DRAWS = 16;
/** A walk that starts after a click or a wake and involves a deck (the stair is a long way round) takes more legs rather than exceed this, units per second. */
const DECK_WALK_SPEED_CAP = 4;
const DECK_MAX_EXTRA_LEGS = 6;

type WanderEntry = Pick<TownRosterEntry, 'seed' | 'sleeping' | 'wakeFrom' | 'move' | 'emote'>;
interface LegDest { x: number; z: number; lookAt: [number, number] | null; level: string | null }

/**
 * Independent PRNG stream for (seed, salt, k). Hash-seeded so any leg costs
 * O(1) draws — `rngForIndex` forks by advancing N steps, which is O(k) and k
 * here is ~epochMs / TOWN_LEG_MS (tens of millions).
 */
function stream(seed: number, salt: string, k: number): Mulberry32 {
  return new Mulberry32(mulberry32Seed(`${seed}:${salt}:${k}`));
}

function phaseOf(seed: number): number {
  return stream(seed, 'phase', 0).next() * TOWN_LEG_MS;
}

function legIndex(seed: number, t: number): number {
  return Math.floor((t + phaseOf(seed)) / TOWN_LEG_MS);
}

function legStart(seed: number, k: number): number {
  return k * TOWN_LEG_MS - phaseOf(seed);
}

function weightedIndex(def: TownSceneDef, rng: Mulberry32, exclude: number[]): number {
  const pois = def.pointsOfInterest;
  let allowed = pois.map((_, i) => i).filter(i => !exclude.includes(i));
  if (allowed.length === 0) allowed = pois.map((_, i) => i);
  const total = allowed.reduce((sum, i) => sum + Math.max(0, pois[i].weight), 0);
  let pick = rng.next() * total;
  for (const i of allowed) {
    pick -= Math.max(0, pois[i].weight);
    if (pick < 0) return i;
  }
  return allowed[allowed.length - 1];
}

/**
 * POI chosen for leg k. Even legs pick freely; odd legs pick excluding both
 * even neighbours. Consecutive legs therefore never share a POI, and every
 * lookup is O(1) (no recursion back to the epoch).
 */
function poiIndex(def: TownSceneDef, seed: number, k: number): number {
  const evenPick = (j: number) => weightedIndex(def, stream(seed, 'poi', j), []);
  if (((k % 2) + 2) % 2 === 0) return evenPick(k);
  const prev = evenPick(k - 1);
  const next = evenPick(k + 1);
  const rng = stream(seed, 'poi', k);
  if (def.pointsOfInterest.length > 2 || prev === next) return weightedIndex(def, rng, [prev, next]);
  return weightedIndex(def, rng, [prev]);
}

/** Uniform point in a disc on `level` (square rejection: no trig, so identical on every engine). */
function pointNear(def: TownSceneDef, nav: TownNav, rng: Mulberry32, cx: number, cz: number, radius: number, level: string | null): [number, number] | null {
  for (let i = 0; i < POINT_DRAWS; i++) {
    const dx = (rng.next() * 2 - 1) * radius;
    const dz = (rng.next() * 2 - 1) * radius;
    if (dx * dx + dz * dz > radius * radius) continue;
    if (nav.walkableOn(level, cx + dx, cz + dz, def.spawn.x, def.spawn.z)) return [cx + dx, cz + dz];
  }
  return null;
}

/** The POI-based point of leg k (where leg k goes when it is not a stroll). */
function poiPoint(def: TownSceneDef, nav: TownNav, seed: number, k: number): LegDest {
  const poi = def.pointsOfInterest[poiIndex(def, seed, k)];
  const level = nav.deck(poi.level)?.id ?? null;
  const p = pointNear(def, nav, stream(seed, 'offset', k), poi.x, poi.z, poi.radius, level) ?? [poi.x, poi.z];
  return { x: p[0], z: p[1], lookAt: poi.lookAt ?? null, level };
}

function legDest(def: TownSceneDef, nav: TownNav, seed: number, k: number): LegDest {
  const rng = stream(seed, 'leg', k);
  if (rng.next() < TOWN_STROLL_CHANCE) {
    const base = poiPoint(def, nav, seed, k - 1);
    const p = pointNear(def, nav, rng, base.x, base.z, TOWN_STROLL_RADIUS, base.level);
    return p ? { x: p[0], z: p[1], lookAt: null, level: base.level } : { ...base, lookAt: null };
  }
  return poiPoint(def, nav, seed, k);
}

function facingTowards(fromX: number, fromZ: number, toX: number, toZ: number): number {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  if (dx === 0 && dz === 0) return 0;
  return Math.atan2(dx, dz);
}

function pathLength(path: [number, number][]): number {
  let length = 0;
  for (let i = 1; i < path.length; i++) length += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  return length;
}

/** Walking pose `travelled` units along `path` (null once past its end). */
function alongPath(path: [number, number][], travelled: number, y: number, level: string | null): TownPose | null {
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1];
    const [bx, bz] = path[i];
    const seg = Math.hypot(bx - ax, bz - az);
    if (travelled <= seg && seg > 0) {
      const f = travelled / seg;
      return { x: ax + (bx - ax) * f, z: az + (bz - az) * f, facing: facingTowards(ax, az, bx, bz), state: 'walk', y, level };
    }
    travelled -= seg;
  }
  return null;
}

/** Total walk length and stair time of a route. */
function routeCost(steps: TownRouteStep[]): { length: number; stairsMs: number } {
  let length = 0;
  let stairsMs = 0;
  for (const step of steps) {
    if (step.kind === 'walk') length += pathLength(step.path);
    else stairsMs += step.ms;
  }
  return { length, stairsMs };
}

/** Time to follow a route at `speed` (walks) plus its stairs, in ms. */
function routeMs(steps: TownRouteStep[], speed: number): number {
  let ms = 0;
  for (const step of steps) ms += step.kind === 'walk' ? (pathLength(step.path) / speed) * 1000 : step.ms;
  return ms;
}

/**
 * Pose `elapsedMs` into a route: walk steps advance at `speed`, a stair step
 * takes its `ms` (hidden, x/z/y eased from one end to the other). Null once
 * past the end. One walk step gives exactly the old `alongPath` pose.
 */
function alongRoute(steps: TownRouteStep[], elapsedMs: number, speed: number): TownPose | null {
  let left = elapsedMs;
  for (const step of steps) {
    if (step.kind === 'walk') {
      const length = pathLength(step.path);
      const travelled = (left / 1000) * speed;
      if (travelled < length) {
        const pose = alongPath(step.path, travelled, step.y, step.level);
        if (pose) return pose;
      }
      left -= (length / speed) * 1000;
    } else {
      if (left < step.ms) {
        const up = step.to != null;
        const a = up ? step.door : step.landing;
        const b = up ? step.landing : step.door;
        const f = Math.max(0, left) / step.ms;
        return {
          x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, facing: facingTowards(a.x, a.z, b.x, b.z),
          state: 'stairs', y: step.y0 + (step.y1 - step.y0) * f, level: f < 0.5 ? step.from : step.to,
          stair: { from: step.from, to: step.to, elapsedMs: f * step.ms },
        };
      }
      left -= step.ms;
    }
  }
  return null;
}

/** The last walk path of a route (its arrival segment). */
function lastPath(steps: TownRouteStep[]): [number, number][] {
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (step.kind === 'walk') return step.path;
  }
  return [];
}

/** Facing at the end of a path: towards `lookAt` when given, else along the last segment. */
function arrivalFacing(path: [number, number][], toX: number, toZ: number, lookAt: [number, number] | null | undefined): number {
  if (lookAt) return facingTowards(toX, toZ, lookAt[0], lookAt[1]);
  if (path.length >= 2) {
    const [ax, az] = path[path.length - 2];
    return facingTowards(ax, az, toX, toZ);
  }
  return 0;
}

function walkLeg(
  nav: TownNav,
  from: TownPoint,
  to: LegDest,
  walkStart: number,
  legEnd: number,
  t: number,
): TownPose {
  const steps = nav.route(from, to);
  const { length, stairsMs } = routeCost(steps);
  // The stairs count as walking time: the walk speeds up to fit the rest.
  const available = ((legEnd - walkStart) * MAX_WALK_FRACTION - stairsMs) / 1000;
  const speed = Math.max(TOWN_WALK_SPEED, available > 0 ? length / available : TOWN_WALK_SPEED);
  const pose = alongRoute(steps, Math.max(0, t - walkStart), speed);
  if (pose) return pose;
  return { x: to.x, z: to.z, facing: arrivalFacing(lastPath(steps), to.x, to.z, to.lookAt), state: 'idle', y: nav.levelY(to.level), level: to.level };
}

/** Plain wandering: in leg k, walk from dest(k-1) to dest(k), then wait. */
function wanderPose(def: TownSceneDef, nav: TownNav, seed: number, tMs: number): TownPose {
  const k = legIndex(seed, tMs);
  const start = legStart(seed, k);
  return walkLeg(nav, legDest(def, nav, seed, k - 1), legDest(def, nav, seed, k), start, start + TOWN_LEG_MS, tMs);
}

/**
 * Leg whose destination the first walk from `from` heads to: `first`, or, when
 * the walk involves a deck and would have to run to fit, the first later leg
 * that gives it enough time. Ground-only walks always get `first`.
 */
function firstLeg(def: TownSceneDef, nav: TownNav, seed: number, from: TownPoint, walkStart: number, first: number): number {
  for (let k = first; k < first + DECK_MAX_EXTRA_LEGS; k++) {
    const to = legDest(def, nav, seed, k);
    if (!nav.deck(from.level) && !to.level) return k;
    const { length, stairsMs } = routeCost(nav.route(from, to));
    const available = ((legStart(seed, k) + TOWN_LEG_MS - walkStart) * MAX_WALK_FRACTION - stairsMs) / 1000;
    if (available > 0 && length / available <= DECK_WALK_SPEED_CAP) return k;
  }
  return first + DECK_MAX_EXTRA_LEGS;
}

/**
 * Wandering that starts walking right away from `from` at `at` (after a
 * click-to-move). The first walk heads to the current leg's destination, or,
 * when less than half of that leg is left, to the next leg's (a longer first
 * leg instead of a wait); from then on the legs are the plain ones.
 */
function resumeWander(def: TownSceneDef, nav: TownNav, seed: number, from: TownPoint, at: number, tMs: number): TownPose {
  const k0 = legIndex(seed, at);
  const first = firstLeg(def, nav, seed, from, at, legStart(seed, k0) + TOWN_LEG_MS - at >= TOWN_LEG_MS / 2 ? k0 : k0 + 1);
  const firstEnd = legStart(seed, first) + TOWN_LEG_MS;
  if (tMs < firstEnd) return walkLeg(nav, from, legDest(def, nav, seed, first), at, firstEnd, tMs);
  return wanderPose(def, nav, seed, tMs);
}

/** When a click-to-move reaches its destination (epoch ms). */
function moveRoute(nav: TownNav, move: TownMove): TownRouteStep[] {
  return nav.route({ x: move.fromX, z: move.fromZ, level: move.fromLevel ?? null }, { x: move.toX, z: move.toZ, level: move.toLevel ?? null });
}

/** The level a move ends on (null = the ground; unknown decks count as the ground). */
function moveToLevel(nav: TownNav, move: TownMove): string | null {
  return nav.deck(move.toLevel)?.id ?? null;
}

/** When a click-to-move reaches its destination (epoch ms), stairs included. */
export function townMoveArrival(nav: TownNav, move: TownMove): number {
  return move.at + routeMs(moveRoute(nav, move), TOWN_MOVE_SPEED);
}

function movePose(def: TownSceneDef, nav: TownNav, seed: number, move: TownMove, tMs: number): TownPose {
  const steps = moveRoute(nav, move);
  if (tMs <= move.at) {
    // A client clock slightly behind the server: hold the start instead of replaying older history.
    const first = steps[0];
    const path = first.kind === 'walk' ? first.path : [];
    const facing = path.length >= 2 ? facingTowards(path[0][0], path[0][1], path[1][0], path[1][1]) : 0;
    const level = nav.deck(move.fromLevel)?.id ?? null;
    return { x: move.fromX, z: move.fromZ, facing, state: 'idle', y: nav.levelY(level), level };
  }
  const pose = alongRoute(steps, tMs - move.at, TOWN_MOVE_SPEED);
  if (pose) return pose;
  const level = moveToLevel(nav, move);
  const resumeAt = move.at + routeMs(steps, TOWN_MOVE_SPEED) + TOWN_MOVE_RESUME_MS;
  if (tMs < resumeAt) {
    return { x: move.toX, z: move.toZ, facing: arrivalFacing(lastPath(steps), move.toX, move.toZ, move.lookAt), state: 'idle', y: nav.levelY(level), level };
  }
  return resumeWander(def, nav, seed, { x: move.toX, z: move.toZ, level }, resumeAt, tMs);
}

/** A pose someone can stand at: out of the stair, at its nearer end, when the pose is inside one. */
export function townStandingPose(nav: TownNav, pose: TownPose): TownPose {
  if (pose.state !== 'stairs') return pose;
  const exit = nav.stairExit(pose.x, pose.z, pose.level);
  return { x: exit.x, z: exit.z, facing: pose.facing, state: 'idle', y: nav.levelY(exit.level), level: exit.level };
}

/**
 * Start of a click-to-move record from a pose at `now`. Inside a stair the
 * transit goes on (or turns back) from where it is, by backdating the record:
 * clicking again never restarts the climb.
 */
export function townMoveStart(nav: TownNav, pose: TownPose, toLevel: string | null, now: number): { x: number; z: number; level: string | null; at: number } {
  const stair = pose.state === 'stairs' ? pose.stair : undefined;
  if (!stair || (toLevel !== stair.to && toLevel !== stair.from)) {
    const p = townStandingPose(nav, pose);
    return { x: p.x, z: p.z, level: p.level ?? null, at: now };
  }
  const { door, landing, ms } = nav.deck(stair.from ?? stair.to)!.stair;
  const onward = toLevel === stair.to;
  const start = onward ? stair.from : stair.to;
  const end = start == null ? door : landing;
  return { x: end.x, z: end.z, level: start, at: now - (onward ? stair.elapsedMs : ms - stair.elapsedMs) };
}

/**
 * Deterministic town position of a character at server time `tMs`.
 *
 * Time is split into legs of TOWN_LEG_MS aligned to a global epoch with a
 * per-seed phase. In leg k the character walks from dest(k-1) to dest(k)
 * and waits there. dest(k) depends only on (seed, k), so every client
 * computes the same pose without simulating from the epoch.
 *
 * Player input only adds small records the server stores and broadcasts once:
 * a click-to-move (`move`, which then hands back to wandering by itself), an
 * emote or `/sleep` (the pose held from their `at`). Nothing runs on the server
 * between them, online or offline.
 */
export function positionAt(def: TownSceneDef, nav: TownNav, entry: WanderEntry, tMs: number): TownPose {
  const { seed, sleeping, wakeFrom } = entry;
  if (sleeping) {
    const pose = positionAt(def, nav, { ...entry, sleeping: null, emote: null }, sleeping.at);
    return { ...townStandingPose(nav, pose), state: 'sleep' };
  }
  if (entry.emote) {
    const pose = positionAt(def, nav, { ...entry, emote: null }, entry.emote.at);
    return { ...townStandingPose(nav, pose), state: entry.emote.kind };
  }
  if (entry.move) return movePose(def, nav, seed, entry.move, tMs);

  const k = legIndex(seed, tMs);

  if (wakeFrom && wakeFrom.at <= tMs) {
    const kw = legIndex(seed, wakeFrom.at);
    // Too little of the wake leg left to walk at normal speed: wait in place
    // and start from the wake point on the next leg instead.
    const wakeLeg = legStart(seed, kw) + TOWN_LEG_MS - wakeFrom.at >= TOWN_LEG_MS / 2 ? kw : kw + 1;
    const level = nav.deck(wakeFrom.level)?.id ?? null;
    if (k < wakeLeg) return { x: wakeFrom.x, z: wakeFrom.z, facing: 0, state: 'idle', y: nav.levelY(level), level };
    const walkStart = wakeLeg === kw ? wakeFrom.at : legStart(seed, wakeLeg);
    const from = { x: wakeFrom.x, z: wakeFrom.z, level };
    // Far past the wake there is nothing to look up: plain legs.
    const target = k <= wakeLeg + DECK_MAX_EXTRA_LEGS ? firstLeg(def, nav, seed, from, walkStart, wakeLeg) : wakeLeg;
    if (k <= target) {
      return walkLeg(nav, from, legDest(def, nav, seed, target), walkStart, legStart(seed, target) + TOWN_LEG_MS, tMs);
    }
  }

  return wanderPose(def, nav, seed, tMs);
}
