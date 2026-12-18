import { between, dist, FaunaBrain, FaunaCtx, faunaPos, legRunning, Pt, reachable, strollTarget, withLeg } from './brain.types';

/**
 * Sierra's chicken (cidades vivas §10.2): always flees online players. When
 * cornered (no way out, or 3 flees within 20 s) it flies into its coop, outside
 * the walk grid, and comes out after exactly CHICKEN_PEN_MS.
 */
export const CHICKEN_PEN_MS = 120_000;
export const CHICKEN_THREAT_M = 4;
const NEAR_M = 6;
const FLEE_MIN_M = 6;
const FLEE_MAX_M = 9;
const CORNER_WINDOW_MS = 20_000;
/** Flights (into and out of the coop) last distance / speed, clamped to a few seconds. */
export const CHICKEN_FLY_SPEED = 9;
const FLY_MIN_MS = 2_500;
const FLY_MAX_MS = 6_000;
const flyMs = (from: Pt, to: Pt): number => Math.round(Math.min(FLY_MAX_MS, Math.max(FLY_MIN_MS, (dist(from, to) / CHICKEN_FLY_SPEED) * 1000)));
const WALK_SPEED = 1.0;
const RUN_SPEED = 4.2;
/** Flee headings tried, in degrees off "straight away from the nearest player". */
const HEADINGS = [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180];

export const chickenBrain: FaunaBrain = (state, ctx) => {
  const { now } = ctx;
  if (state.mode === 'penned') return now < state.until ? state : flyOut(state, ctx);
  // A flight or a flee runs to its end.
  if (legRunning(state, now) && (state.leg!.gait === 'fly' || state.mode === 'flee')) return state;

  const pos = faunaPos(state, ctx);
  const threats = ctx.players.filter(p => dist(p, pos) <= CHICKEN_THREAT_M);
  if (threats.length) {
    const data = state.data ?? {};
    const third = data.fleeB != null && now - data.fleeB < CORNER_WINDOW_MS;
    const target = third ? null : fleeTarget(ctx, pos, threats);
    if (!target) {
      const pen = ctx.animal.pen!;
      const next = withLeg(state, ctx, { x: pen.x, z: pen.z }, 'fly', { ms: flyMs(pos, pen), sound: 'squawk' });
      const { fleeA: _a, fleeB: _b, ...rest } = next.data ?? {};
      return { ...next, mode: 'penned', until: next.leg!.endAt + CHICKEN_PEN_MS, data: rest };
    }
    const next = withLeg(state, ctx, target, 'run', { speed: RUN_SPEED, sound: 'squawk' });
    const fleeData: Record<string, number> = { ...(next.data ?? {}), fleeA: now };
    if (data.fleeA != null) fleeData.fleeB = data.fleeA;
    return { ...next, mode: 'flee', until: next.leg!.endAt, data: fleeData };
  }

  if (legRunning(state, now) || now < state.until) return state;
  const to = strollTarget(ctx, pos);
  if (!to) return { ...state, mode: 'idle', until: now + 2000 };
  const cluck = ctx.rng.chance(0.25) ? 'cluck' : null;
  const next = withLeg(state, ctx, to, 'walk', { speed: WALK_SPEED, sound: cluck, soundDelayMs: 300 });
  return { ...next, mode: 'idle', until: Math.max(next.leg!.endAt, now + between(ctx, 4000, 8000)) };
};

/**
 * The first heading (closest to straight away first) whose end, 6–9 m off, is a
 * reachable cell in a clear line and moves away from every player within 6 m
 * along the whole run. Null = cornered.
 */
function fleeTarget(ctx: FaunaCtx, pos: Pt, threats: { x: number; z: number }[]): Pt | null {
  const nearest = threats.reduce((a, b) => (dist(b, pos) < dist(a, pos) ? b : a));
  const near = ctx.players.filter(p => dist(p, pos) <= NEAR_M);
  const base = Math.atan2(pos.x - nearest.x, pos.z - nearest.z);
  const d = FLEE_MIN_M + ctx.rng.next() * (FLEE_MAX_M - FLEE_MIN_M);
  for (const deg of HEADINGS) {
    const a = base + (deg * Math.PI) / 180;
    const c = { x: pos.x + Math.sin(a) * d, z: pos.z + Math.cos(a) * d };
    if (!reachable(ctx, c.x, c.z) || !ctx.nav.lineClear(pos.x, pos.z, c.x, c.z)) continue;
    // Moving away from p along the whole straight run ⇔ the step points away from p.
    const away = near.every(p => (c.x - pos.x) * (p.x - pos.x) + (c.z - pos.z) * (p.z - pos.z) < 0);
    if (away) return c;
  }
  return null;
}

/** Out of the coop: a flight to the reachable cell nearest the square edge closest to the pen. */
function flyOut(state: Parameters<FaunaBrain>[0], ctx: FaunaCtx) {
  const pen = ctx.animal.pen!;
  const { w, h } = ctx.def.size;
  const edge = { x: Math.min(w - 0.5, Math.max(0.5, pen.x)), z: Math.min(h - 0.5, Math.max(0.5, pen.z)) };
  const spot = ctx.nav.nearestReachable(edge.x, edge.z, ctx.def.spawn.x, ctx.def.spawn.z);
  const to = spot ? { x: spot[0], z: spot[1] } : { x: ctx.animal.home.x, z: ctx.animal.home.z };
  const next = withLeg(state, ctx, to, 'fly', { ms: flyMs(pen, to), from: { x: pen.x, z: pen.z } });
  return { ...next, mode: 'out', until: next.leg!.endAt };
}
