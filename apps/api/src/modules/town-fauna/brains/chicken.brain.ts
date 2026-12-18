import { between, dist, FaunaBrain, FaunaCtx, faunaPos, FaunaState, legRunning, Pt, reachable, strollTarget, withLeg } from './brain.types';

/**
 * Sierra's chicken (cidades vivas §10.2): pecks around its home. An online
 * player within 4 m pushes it away (a 6-9 m run, away from everyone near); a
 * click (`clickedBy`) makes it dodge: a squawk and a short run away from the
 * clicker. Pushes and dodges count together: the 10th within 30 s is too
 * much, and it flies (unhurried) into its coop, outside the walk grid, and
 * comes out after exactly CHICKEN_PEN_MS. Clicks and players are ignored while
 * it flies or sits in the coop.
 */
export const CHICKEN_PEN_MS = 120_000;
export const CHICKEN_DODGES_TO_PEN = 10;
export const CHICKEN_DODGE_WINDOW_MS = 30_000;
export const CHICKEN_DODGE_MIN_M = 1.5;
export const CHICKEN_DODGE_MAX_M = 2.5;
export const CHICKEN_THREAT_M = 4;
const NEAR_M = 6;
const FLEE_MIN_M = 6;
const FLEE_MAX_M = 9;
const RUN_SPEED = 4.2;
/** Flights (into and out of the coop) last distance / speed, clamped to a few seconds. */
export const CHICKEN_FLY_SPEED = 3;
export const CHICKEN_FLY_MIN_MS = 4_000;
const FLY_MAX_MS = 10_000;
const flyMs = (from: Pt, to: Pt): number => Math.round(Math.min(FLY_MAX_MS, Math.max(CHICKEN_FLY_MIN_MS, (dist(from, to) / CHICKEN_FLY_SPEED) * 1000)));
const WALK_SPEED = 1.0;
const DODGE_SPEED = 4.5;
/** Dodge headings tried, in degrees off "straight away from the clicker". */
const HEADINGS = [0, 30, -30, 60, -60, 90, -90, 120, -120, 150, -150];

export const chickenBrain: FaunaBrain = (state, ctx) => {
  const { now } = ctx;
  if (state.mode === 'penned') return now < state.until ? state : flyOut(state, ctx);
  // A flight runs to its end (clicks on a flying chicken are lost).
  if (legRunning(state, now) && state.leg!.gait === 'fly') return state;

  const pos = faunaPos(state, ctx);
  if (ctx.clickedBy) return dodge(state, ctx, pos);
  // A push runs to its end.
  if (legRunning(state, now) && state.mode === 'flee') return state;
  const threats = ctx.players.filter(p => dist(p, pos) <= CHICKEN_THREAT_M);
  if (threats.length) return flee(state, ctx, pos, threats);

  if (legRunning(state, now) || now < state.until) return state;
  const to = strollTarget(ctx, pos);
  if (!to) return { ...state, mode: 'idle', until: now + 2000 };
  const cluck = ctx.rng.chance(0.25) ? 'cluck' : null;
  const next = withLeg(state, ctx, to, 'walk', { speed: WALK_SPEED, sound: cluck, soundDelayMs: 300 });
  return { ...next, mode: 'idle', until: Math.max(next.leg!.endAt, now + between(ctx, 4000, 8000)) };
};

/** One more push or dodge inside the window; null below the 10th, else the flight into the coop. */
function tooMuch(state: FaunaState, ctx: FaunaCtx, pos: Pt): { marks: number[]; penned: FaunaState | null } {
  const { now } = ctx;
  const marks = [...(state.marks ?? []).filter(t => now - t < CHICKEN_DODGE_WINDOW_MS), now];
  if (marks.length < CHICKEN_DODGES_TO_PEN) return { marks, penned: null };
  const pen = ctx.animal.pen!;
  const next = withLeg(state, ctx, { x: pen.x, z: pen.z }, 'fly', { ms: flyMs(pos, pen), sound: 'squawk', forceSound: true });
  return { marks, penned: { ...next, mode: 'penned', until: next.leg!.endAt + CHICKEN_PEN_MS, marks: [] } };
}

/** A player came within 4 m: a 6-9 m run away from everyone near (a short hop in place when cornered). */
function flee(state: FaunaState, ctx: FaunaCtx, pos: Pt, threats: Pt[]): FaunaState {
  const { marks, penned } = tooMuch(state, ctx, pos);
  if (penned) return penned;
  const to = fleeTarget(ctx, pos, threats) ?? pos;
  const next = withLeg(state, ctx, to, 'run', { speed: RUN_SPEED, ms: to === pos ? 400 : undefined, sound: 'squawk' });
  return { ...next, mode: 'flee', until: next.leg!.endAt, marks };
}

/**
 * The first heading (closest to straight away first) whose end, 6-9 m off, is a
 * reachable cell in a clear line and moves away from every player within 6 m
 * along the whole run. Null = cornered.
 */
function fleeTarget(ctx: FaunaCtx, pos: Pt, threats: Pt[]): Pt | null {
  const nearest = threats.reduce((a, b) => (dist(b, pos) < dist(a, pos) ? b : a));
  const near = ctx.players.filter(p => dist(p, pos) <= NEAR_M);
  const base = Math.atan2(pos.x - nearest.x, pos.z - nearest.z);
  const d = FLEE_MIN_M + ctx.rng.next() * (FLEE_MAX_M - FLEE_MIN_M);
  for (const deg of [...HEADINGS, 180]) {
    const a = base + (deg * Math.PI) / 180;
    const c = { x: pos.x + Math.sin(a) * d, z: pos.z + Math.cos(a) * d };
    if (!reachable(ctx, c.x, c.z) || !ctx.nav.lineClear(pos.x, pos.z, c.x, c.z)) continue;
    // Moving away from p along the whole straight run ⇔ the step points away from p.
    if (near.every(p => (c.x - pos.x) * (p.x - pos.x) + (c.z - pos.z) * (p.z - pos.z) < 0)) return c;
  }
  return null;
}

/** A click: the dodge run, or the flight into the coop on the 10th push or dodge within the window. */
function dodge(state: FaunaState, ctx: FaunaCtx, pos: Pt): FaunaState {
  const { marks, penned } = tooMuch(state, ctx, pos);
  if (penned) return penned;
  const clicker = ctx.players.find(p => p.id === ctx.clickedBy) ?? null;
  const to = dodgeTarget(ctx, pos, clicker) ?? pos;
  const next = withLeg(state, ctx, to, 'run', { speed: DODGE_SPEED, ms: to === pos ? 400 : undefined, sound: 'squawk', forceSound: true });
  return { ...next, mode: 'dodge', until: next.leg!.endAt + between(ctx, 1500, 3000), marks };
}

/** The first heading (closest to straight away from the clicker first) whose end is reachable in a clear line. */
function dodgeTarget(ctx: FaunaCtx, pos: Pt, clicker: Pt | null): Pt | null {
  const base = clicker && dist(clicker, pos) > 1e-6 ? Math.atan2(pos.x - clicker.x, pos.z - clicker.z) : ctx.rng.next() * Math.PI * 2;
  const d = CHICKEN_DODGE_MIN_M + ctx.rng.next() * (CHICKEN_DODGE_MAX_M - CHICKEN_DODGE_MIN_M);
  for (const deg of HEADINGS) {
    const a = base + (deg * Math.PI) / 180;
    const c = { x: pos.x + Math.sin(a) * d, z: pos.z + Math.cos(a) * d };
    if (!reachable(ctx, c.x, c.z) || !ctx.nav.lineClear(pos.x, pos.z, c.x, c.z)) continue;
    if (clicker && dist(c, clicker) <= dist(pos, clicker)) continue;
    return c;
  }
  return null;
}

/** Out of the coop: a flight to the reachable cell nearest the square edge closest to the pen. */
function flyOut(state: FaunaState, ctx: FaunaCtx): FaunaState {
  const pen = ctx.animal.pen!;
  const { w, h } = ctx.def.size;
  const edge = { x: Math.min(w - 0.5, Math.max(0.5, pen.x)), z: Math.min(h - 0.5, Math.max(0.5, pen.z)) };
  const spot = ctx.nav.nearestReachable(edge.x, edge.z, ctx.def.spawn.x, ctx.def.spawn.z);
  const to = spot ? { x: spot[0], z: spot[1] } : { x: ctx.animal.home.x, z: ctx.animal.home.z };
  const next = withLeg(state, ctx, to, 'fly', { ms: flyMs(pen, to), from: { x: pen.x, z: pen.z } });
  return { ...next, mode: 'out', until: next.leg!.endAt };
}
