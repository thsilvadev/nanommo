import { faunaPoseAt, Mulberry32, TownFaunaDef, TownFaunaGait, TownFaunaLeg, TownFaunaPoint, TownNav, TownSceneDef } from '@nanommo/shared';

/**
 * What a brain sees on one decision. Pure input: brains do no I/O and draw
 * every random number from `rng` (never `Math.random()`).
 */
export interface FaunaCtx {
  now: number;
  def: TownSceneDef;
  nav: TownNav;
  animal: TownFaunaDef;
  /** ONLINE characters only, at their current poses. */
  players: { id: string; x: number; z: number }[];
  /** Followers: top online holder of `animal.follows.itemId` (carried inventory only), else null. */
  holderId: string | null;
  /** Seeded `${animal.id}:${state.decision}`. */
  rng: Mulberry32;
  /** One-shot inputs (S12: the monkey was clicked by this character). */
  clickedBy?: string | null;
}

export interface FaunaState {
  leg: TownFaunaLeg | null;
  /** Grows with every new leg AND every retry (`retryLater`); seeds the next decision's rng. */
  decision: number;
  mode: string;
  /** Mode-specific deadline (epoch ms): next stroll, end of a rest, end of the pen time... */
  until: number;
  data?: Record<string, number>;
  /** Recent event times (epoch ms), e.g. the chicken's dodges inside its window. */
  marks?: number[];
}

/** Returns the same object when nothing changes; a new leg replaces `state.leg` with a higher rev (`nextRev`). */
export type FaunaBrain = (state: FaunaState, ctx: FaunaCtx) => FaunaState;

/**
 * Nothing fit this time (no stroll target): try again at `until`, with a NEW seed. The rng is seeded
 * by `decision`; retrying without growing it repeats the same draw and fails the same way forever
 * (the chicken and the monkey froze for good like that).
 */
export function retryLater(state: FaunaState, mode: string, until: number): FaunaState {
  return { ...state, mode, until, decision: state.decision + 1 };
}

export function initialFaunaState(): FaunaState {
  return { leg: null, decision: 0, mode: 'idle', until: 0, data: {} };
}

/** At most one sound per animal every FAUNA_SOUND_GAP_MS (+ up to FAUNA_SOUND_JITTER_MS). */
export const FAUNA_SOUND_GAP_MS = 20_000;
export const FAUNA_SOUND_JITTER_MS = 6_000;

export type Pt = { x: number; z: number };
export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Where the animal is now (its home before its first leg). */
export function faunaPos(state: FaunaState, ctx: FaunaCtx): TownFaunaPoint & { y: number } {
  if (!state.leg) return { x: ctx.animal.home.x, z: ctx.animal.home.z, y: 0 };
  const p = faunaPoseAt(state.leg, ctx.now);
  return { x: p.x, z: p.z, y: p.y };
}

export const legRunning = (state: FaunaState, now: number): boolean => !!state.leg && now < state.leg.endAt;

/** A free cell of the walk grid reachable from the spawn (animals share the players' grid). */
export function reachable(ctx: FaunaCtx, x: number, z: number): boolean {
  if (x < 0 || z < 0 || x >= ctx.def.size.w || z >= ctx.def.size.h) return false;
  return ctx.nav.reachableFrom(ctx.def.spawn.x, ctx.def.spawn.z).has(Math.floor(z) * ctx.def.size.w + Math.floor(x));
}

export interface LegOpts {
  /** Duration; else distance / speed. */
  ms?: number;
  speed?: number;
  /** Wanted sound: dropped when the animal made one too recently. */
  sound?: string | null;
  /** Play the sound even inside the gap since the last one (the monkey's click scream). */
  forceSound?: boolean;
  /** Ms after the start the sound plays at (default 0). */
  soundDelayMs?: number;
  followId?: string | null;
  from?: TownFaunaPoint;
}

/**
 * A leg's rev: grows with every leg and is at least the server clock, so it
 * keeps growing even when the stored state is lost (Redis flush, an older
 * snapshot): clients drop a leg whose rev is not newer than the one they hold.
 */
export const nextRev = (state: FaunaState, now: number): number => Math.max((state.leg?.rev ?? 0) + 1, now);

/** The next state with a new leg from the current pose to `to`. */
export function withLeg(state: FaunaState, ctx: FaunaCtx, to: TownFaunaPoint, gait: TownFaunaGait, opts: LegOpts = {}): FaunaState {
  const here = opts.from ?? faunaPos(state, ctx);
  const from: TownFaunaPoint = here.y ? { x: here.x, z: here.z, y: here.y } : { x: here.x, z: here.z };
  const target: TownFaunaPoint = to.y ? { x: to.x, z: to.z, y: to.y } : { x: to.x, z: to.z };
  const d = dist(from, target);
  const ms = Math.round(opts.ms ?? Math.max(300, (d / (opts.speed ?? 1)) * 1000));
  const data = { ...(state.data ?? {}) };
  let sound: TownFaunaLeg['sound'] = null;
  if (opts.sound && (opts.forceSound || ctx.now >= (data.nextSoundAt ?? 0))) {
    const at = ctx.now + Math.round(opts.soundDelayMs ?? 0);
    sound = { kind: opts.sound, at };
    data.nextSoundAt = at + FAUNA_SOUND_GAP_MS + Math.floor(ctx.rng.next() * FAUNA_SOUND_JITTER_MS);
  }
  const leg: TownFaunaLeg = {
    animalId: ctx.animal.id, species: ctx.animal.species, rev: nextRev(state, ctx.now),
    from, to: target, startAt: ctx.now, endAt: ctx.now + ms, gait, sound, followId: opts.followId ?? null,
  };
  return { ...state, leg, decision: state.decision + 1, data };
}

/**
 * A stroll target within the home radius: reachable and in a straight clear
 * line. Away from home (after a flee or a follow), the next waypoint of the
 * grid path back home. Null when nothing fits this time.
 */
export function strollTarget(ctx: FaunaCtx, from: Pt, minStep = 0.6): Pt | null {
  const { home } = ctx.animal;
  if (dist(from, home) > home.radius) {
    if (ctx.nav.lineClear(from.x, from.z, home.x, home.z)) return { x: home.x, z: home.z };
    const path = ctx.nav.path(from.x, from.z, home.x, home.z);
    const next = path[1];
    return next ? { x: next[0], z: next[1] } : null;
  }
  for (let i = 0; i < 8; i++) {
    const a = ctx.rng.next() * Math.PI * 2;
    const r = Math.sqrt(ctx.rng.next()) * home.radius;
    const p = { x: home.x + Math.sin(a) * r, z: home.z + Math.cos(a) * r };
    if (dist(p, from) < minStep) continue;
    if (reachable(ctx, p.x, p.z) && ctx.nav.lineClear(from.x, from.z, p.x, p.z)) return p;
  }
  return null;
}

/** Uniform integer in [min, max] from the decision's rng. */
export const between = (ctx: FaunaCtx, min: number, max: number): number => min + Math.floor(ctx.rng.next() * (max - min + 1));
