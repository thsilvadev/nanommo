import { TOWN_FAUNA_SCALE, TownFaunaGait } from '@nanommo/shared';
import { between, dist, FaunaBrain, FaunaCtx, faunaPos, FaunaState, legRunning, Pt, strollTarget, withLeg, retryLater } from './brain.types';

/**
 * Aramaia's monkey (cidades vivas §10.2). From `roam`, each decision picks:
 * climb a column (0.25) and sit on top 5-15 s; hide up on a column (0.10)
 * for 3-8 s; follow a random online player (0.15) for 20-40 s, re-aiming at
 * their current pose and poking them within 1.2 m; ride a unicycle (0.10)
 * around 4-6 waypoints at 4 m/s; else stroll. A click (`clickedBy`) while it
 * is on the ground makes it scream, run to the nearest column and climb it,
 * at most once every 5 s; clicks while it is up a column are ignored.
 *
 * A column trip: walk to the free cell by it (F), to its foot (G), climb up
 * outside the column and its cap (columns taper from r and carry a cap of
 * half-width 1.1·r) to the rim (R), step onto the cap (T), stay, step back to
 * the rim, climb down, walk back to F. Perch `y` is the top of the cap.
 */
export const MONKEY_UNICYCLE_SPEED = 4;
export const MONKEY_FLEE_COOLDOWN_MS = 5000;
export const MONKEY_POKE_MS = 1200;
export const MONKEY_POKE_REACH_M = 1.2;
const WALK_SPEED = 2;
const RUN_SPEED = 4.5;
const CLIMB_SPEED = 1.6;
const FOLLOW_GAP_M = 0.9;
const REDECIDE_MS = 1000;
const CHATTER_CHANCE = 0.2;
const PILLAR_R = 0.8;
/** Modes in which the monkey is up a column (or on its way up/down): clicks are ignored. */
const UP_HIGH = new Set(['climbUp', 'onTop', 'top', 'hidden', 'topRest', 'toEdge', 'climbDown']);

/** What to do once up the column. */
const THEN_SIT = 0;
const THEN_HIDE = 1;

type Player = { id: string; x: number; z: number };

export const monkeyBrain: FaunaBrain = (state, ctx) => {
  const { now } = ctx;
  const data = state.data ?? {};
  const pos = faunaPos(state, ctx);
  const upHigh = UP_HIGH.has(state.mode) || pos.y > 0.01;
  if (ctx.clickedBy && !upHigh && now - (data.lastFleeAt ?? -Infinity) >= MONKEY_FLEE_COOLDOWN_MS) {
    return flee(state, ctx, pos);
  }
  switch (state.mode) {
    case 'flee': case 'toPerch': case 'toBase': case 'climbUp': case 'onTop': case 'top': case 'hidden': case 'topRest': case 'toEdge': case 'climbDown': case 'leaveBase':
      return column(state, ctx, pos);
    case 'follow':
      return follow(state, ctx, pos);
    case 'unicycle':
      return unicycle(state, ctx, pos);
    default:
      return roam(state, ctx, pos);
  }
};

function chatter(ctx: FaunaCtx): string | null {
  if (!ctx.rng.chance(CHATTER_CHANCE)) return null;
  return ctx.rng.chance(0.5) ? 'monkey_chatter' : 'monkey_hoot';
}

function roam(state: FaunaState, ctx: FaunaCtx, pos: Pt): FaunaState {
  const { now } = ctx;
  if (legRunning(state, now) || now < state.until) return state;
  const r = ctx.rng.next();
  const perches = ctx.animal.perches ?? [];
  if (r < 0.35 && perches.length) {
    const i = Math.floor(ctx.rng.next() * perches.length);
    return column({ ...state, mode: 'toPerch', data: { ...(state.data ?? {}), perch: i, then: r < 0.25 ? THEN_SIT : THEN_HIDE } }, ctx, pos);
  }
  if (r < 0.5 && ctx.players.length) {
    const target = ctx.players[Math.floor(ctx.rng.next() * ctx.players.length)];
    const started: FaunaState = { ...state, mode: 'follow', data: { ...(state.data ?? {}), followUntil: now + between(ctx, 20_000, 40_000) } };
    return follow(started, ctx, pos, target);
  }
  if (r >= 0.5 && r < 0.6) {
    const started: FaunaState = {
      ...state, mode: 'unicycle',
      data: { ...(state.data ?? {}), wp: 0, wpn: between(ctx, 4, 6), wpa: ctx.rng.next() * Math.PI * 2 },
    };
    return unicycle(started, ctx, pos);
  }
  const to = strollTarget(ctx, pos);
  if (!to) return retryLater(state, 'roam', now + 2000);
  const next = withLeg(state, ctx, to, 'walk', { speed: WALK_SPEED, sound: chatter(ctx), soundDelayMs: 300 });
  return { ...next, mode: 'roam', until: Math.max(next.leg!.endAt, now + between(ctx, 2000, 5000)) };
}

/** Back to roaming after a short idle (drops a follow, parks the unicycle). */
function settle(state: FaunaState, ctx: FaunaCtx, pos: Pt): FaunaState {
  const next = withLeg(state, ctx, pos, 'idle', { ms: 1000 });
  return { ...next, mode: 'roam', until: ctx.now + between(ctx, 1500, 4000) };
}

/** Scream and run for the nearest column, then climb it and sit. */
function flee(state: FaunaState, ctx: FaunaCtx, pos: Pt): FaunaState {
  const perches = ctx.animal.perches ?? [];
  if (!perches.length) return state;
  let best = 0;
  let bestD = Infinity;
  perches.forEach((_, i) => {
    const d = dist(pos, columnPoints(ctx, i).f);
    if (d < bestD) { bestD = d; best = i; }
  });
  const fleeing: FaunaState = { ...state, mode: 'flee', data: { ...(state.data ?? {}), perch: best, then: THEN_SIT, lastFleeAt: ctx.now } };
  return columnStep(fleeing, ctx, pos, true);
}

type High = { x: number; z: number; y: number };
/** The points of a column trip for perch `i`. */
function columnPoints(ctx: FaunaCtx, i: number): { f: Pt; g: Pt; rim: High; top: High; down: Pt } {
  const p = ctx.animal.perches![i];
  const cell = ctx.nav.nearestReachable(p.x, p.z, ctx.def.spawn.x, ctx.def.spawn.z) ?? [p.x, p.z + PILLAR_R + 0.6];
  const f = { x: cell[0], z: cell[1] };
  const d = dist(f, p);
  const ux = d > 1e-6 ? (f.x - p.x) / d : 0;
  const uz = d > 1e-6 ? (f.z - p.z) / d : 1;
  const pillar = ctx.def.obstacles.find(o => Math.abs(o.x - p.x) < 0.01 && Math.abs(o.z - p.z) < 0.01) as { r?: number } | undefined;
  const r = typeof pillar?.r === 'number' ? pillar.r : PILLAR_R;
  const at = (k: number) => ({ x: p.x + ux * k, z: p.z + uz * k });
  // Outside the base (r) and the cap (1.1·r), by a gap that grows with the drawn body (TOWN_FAUNA_SCALE);
  // each climb steps a little inward first, so clients turn it to face the column.
  const k = TOWN_FAUNA_SCALE;
  return { f, g: at(r + 0.17 * k), rim: { ...at(r + 0.15 * k), y: p.y }, top: { ...at(Math.max(0, r - 0.35)), y: p.y }, down: at(r + 0.14 * k) };
}

function column(state: FaunaState, ctx: FaunaCtx, pos: Pt): FaunaState {
  if (legRunning(state, ctx.now)) return state;
  return columnStep(state, ctx, pos, false);
}

function columnStep(state: FaunaState, ctx: FaunaCtx, pos: Pt, scream: boolean): FaunaState {
  const { now } = ctx;
  const data = state.data ?? {};
  const i = data.perch ?? 0;
  const pts = columnPoints(ctx, i);
  const run = state.mode === 'flee';
  const gait: TownFaunaGait = run ? 'run' : 'walk';
  const speed = run ? RUN_SPEED : WALK_SPEED;
  const sound = scream ? 'monkey_scream' : null;
  const as = (next: FaunaState, mode: string): FaunaState => ({ ...next, mode, until: next.leg!.endAt });
  switch (state.mode) {
    case 'flee': case 'toPerch': {
      if (dist(pos, pts.f) > 0.3) {
        let to: Pt = pts.f;
        if (!ctx.nav.lineClear(pos.x, pos.z, to.x, to.z)) {
          const step = ctx.nav.path(pos.x, pos.z, to.x, to.z)[1];
          if (!step) return settle(state, ctx, pos);
          to = { x: step[0], z: step[1] };
        }
        return as(withLeg(state, ctx, to, gait, { speed, sound, forceSound: scream }), state.mode);
      }
      return as(withLeg(state, ctx, pts.g, gait, { speed, sound, forceSound: scream }), 'toBase');
    }
    case 'toBase':
      return climbUp(state, ctx, pts);
    case 'climbUp':
      return as(withLeg(state, ctx, pts.top, 'walk', { from: pts.rim, ms: 700 }), 'onTop');
    case 'onTop': {
      if (data.then === THEN_HIDE) return as(withLeg(state, ctx, pts.top, 'hidden', { from: pts.top, ms: between(ctx, 3000, 8000) }), 'hidden');
      return as(withLeg(state, ctx, pts.top, 'idle', { from: pts.top, ms: between(ctx, 5000, 15_000), sound: chatter(ctx), soundDelayMs: 1000 }), 'top');
    }
    case 'hidden':
      return as(withLeg(state, ctx, pts.top, 'idle', { from: pts.top, ms: between(ctx, 2000, 4000) }), 'topRest');
    case 'top': case 'topRest':
      return as(withLeg(state, ctx, pts.rim, 'walk', { from: pts.top, ms: 700 }), 'toEdge');
    case 'toEdge':
      return as(withLeg(state, ctx, pts.down, 'climb', { from: pts.rim, ms: (pts.rim.y / CLIMB_SPEED) * 1000 + 200 }), 'climbDown');
    case 'climbDown':
      return as(withLeg(state, ctx, pts.f, 'walk', { from: pts.down, speed: WALK_SPEED }), 'leaveBase');
    default: { // leaveBase
      const next = { ...state, mode: 'roam', until: now + between(ctx, 1000, 3000) };
      return next;
    }
  }
}

function climbUp(state: FaunaState, ctx: FaunaCtx, pts: ReturnType<typeof columnPoints>): FaunaState {
  // A short step onto the face (so it turns to the column), then straight up to the rim.
  const next = withLeg(state, ctx, pts.rim, 'climb', { from: pts.g, ms: (pts.rim.y / CLIMB_SPEED) * 1000 + 200 });
  return { ...next, mode: 'climbUp', until: next.leg!.endAt };
}

/** Every decision (≤ 1 s) re-aims at the followed player's CURRENT pose; pokes them within reach. */
function follow(state: FaunaState, ctx: FaunaCtx, pos: Pt, fresh?: Player): FaunaState {
  const { now } = ctx;
  const id = fresh?.id ?? state.leg?.followId ?? null;
  const target = fresh ?? (id ? ctx.players.find(p => p.id === id) ?? null : null);
  if (!target || now >= (state.data?.followUntil ?? 0)) return settle(state, ctx, pos);
  if (!fresh && legRunning(state, now) && now - state.leg!.startAt < REDECIDE_MS) return state;
  const gap = dist(pos, target);
  if (gap <= MONKEY_POKE_REACH_M) {
    const next = withLeg(state, ctx, pos, 'poke', { ms: MONKEY_POKE_MS, followId: target.id, sound: 'monkey_hoot', soundDelayMs: 200 });
    return { ...next, mode: 'roam', until: now + MONKEY_POKE_MS + between(ctx, 3000, 6000) };
  }
  const ux = (pos.x - target.x) / gap;
  const uz = (pos.z - target.z) / gap;
  const spot = ctx.nav.nearestReachable(target.x + ux * FOLLOW_GAP_M, target.z + uz * FOLLOW_GAP_M, ctx.def.spawn.x, ctx.def.spawn.z);
  if (!spot) return settle(state, ctx, pos);
  let to: Pt = { x: spot[0], z: spot[1] };
  if (!ctx.nav.lineClear(pos.x, pos.z, to.x, to.z)) {
    const step = ctx.nav.path(pos.x, pos.z, to.x, to.z)[1];
    if (!step) return settle(state, ctx, pos);
    to = { x: step[0], z: step[1] };
  }
  const running = gap > 6;
  const next = withLeg(state, ctx, to, running ? 'run' : 'walk', { speed: running ? RUN_SPEED : WALK_SPEED, followId: target.id, sound: chatter(ctx) });
  return { ...next, mode: 'follow', until: 0 };
}

/** A loop of 4-6 waypoints around home on the unicycle. */
function unicycle(state: FaunaState, ctx: FaunaCtx, pos: Pt): FaunaState {
  if (legRunning(state, ctx.now)) return state;
  const data = state.data ?? {};
  let wp = data.wp ?? 0;
  const n = data.wpn ?? 4;
  const { home } = ctx.animal;
  const ring = home.radius * 0.6;
  const point = (k: number): Pt | null => {
    const a = (data.wpa ?? 0) + (k * Math.PI * 2) / n;
    const c = ctx.nav.nearestReachable(home.x + Math.sin(a) * ring, home.z + Math.cos(a) * ring, ctx.def.spawn.x, ctx.def.spawn.z);
    return c ? { x: c[0], z: c[1] } : null;
  };
  let target = wp < n ? point(wp) : null;
  while (target && dist(pos, target) < 0.3 && wp < n) { wp++; target = wp < n ? point(wp) : null; }
  if (!target) return settle({ ...state, data: { ...data, wp } }, ctx, pos);
  let to = target;
  if (!ctx.nav.lineClear(pos.x, pos.z, to.x, to.z)) {
    const step = ctx.nav.path(pos.x, pos.z, to.x, to.z)[1];
    if (!step) return settle(state, ctx, pos);
    to = { x: step[0], z: step[1] };
  }
  const next = withLeg({ ...state, data: { ...data, wp } }, ctx, to, 'unicycle', { speed: MONKEY_UNICYCLE_SPEED });
  return { ...next, mode: 'unicycle', until: next.leg!.endAt };
}
