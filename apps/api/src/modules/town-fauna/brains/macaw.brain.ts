import { TownFaunaPoint } from '@nanommo/shared';
import { between, dist, FaunaBrain, FaunaCtx, FaunaState, legRunning, withLeg } from './brain.types';

/**
 * Kwaiouá's macaw pair (cidades vivas §10.2), one entry drawn as two birds:
 * perched on a tree crown for 8-25 s, then a flight (an arc) to another perch,
 * screaming on take-off now and then. The pair never leaves town: a state
 * stored hidden or leaving by an older server flies back in from 20 m beyond
 * the square right away.
 */
export const MACAW_OUTSKIRTS_M = 20;
const FLY_SPEED = 10;
const SCREAM_CHANCE = 0.3;

type Perch = { x: number; z: number; y: number };

export const macawBrain: FaunaBrain = (state, ctx) => {
  const perches = ctx.animal.perches ?? [];
  if (perches.length === 0) return state;
  const { now } = ctx;
  if (!state.leg) {
    const i = Math.floor(ctx.rng.next() * perches.length);
    return perch(state, ctx, i);
  }
  if (state.mode === 'hidden') {
    const i = Math.floor(ctx.rng.next() * perches.length);
    return flight(state, ctx, outskirts(ctx, perches[i]), i, 'arriving');
  }
  if (legRunning(state, now)) return state;
  const at = state.data?.perch ?? 0;
  if (state.mode === 'leaving') return flight(state, ctx, state.leg.to, at, 'arriving');
  if (state.leg.gait === 'fly') return perch(state, ctx, at);
  const others = perches.map((_, i) => i).filter(i => i !== at);
  const to = others.length ? others[Math.floor(ctx.rng.next() * others.length)] : at;
  return flight(state, ctx, perches[at], to, 'perch');
};

/** An idle leg sitting on perch `i`. */
function perch(state: FaunaState, ctx: FaunaCtx, i: number): FaunaState {
  const p = ctx.animal.perches![i];
  const next = withLeg(state, ctx, p, 'idle', { from: p, ms: between(ctx, 8000, 25_000) });
  return { ...next, mode: 'perch', until: next.leg!.endAt, data: { ...next.data, perch: i } };
}

/** A flight from `from` to perch `i`. */
function flight(state: FaunaState, ctx: FaunaCtx, from: TownFaunaPoint, i: number, mode: string): FaunaState {
  const to = ctx.animal.perches![i];
  const ms = Math.min(9000, Math.max(3000, (dist(from, to) / FLY_SPEED) * 1000));
  const sound = ctx.rng.chance(SCREAM_CHANCE) ? 'macaw_scream' : null;
  const next = withLeg(state, ctx, to, 'fly', { from, ms, sound });
  return { ...next, mode, until: next.leg!.endAt, data: { ...next.data, perch: i } };
}

/** 20 m beyond the square edge closest to `p`, a bit higher than it. */
function outskirts(ctx: FaunaCtx, p: Perch): Perch {
  const { w, h } = ctx.def.size;
  const edges = [
    { d: p.x, at: { x: -MACAW_OUTSKIRTS_M, z: p.z } },
    { d: w - p.x, at: { x: w + MACAW_OUTSKIRTS_M, z: p.z } },
    { d: p.z, at: { x: p.x, z: -MACAW_OUTSKIRTS_M } },
    { d: h - p.z, at: { x: p.x, z: h + MACAW_OUTSKIRTS_M } },
  ];
  const best = edges.reduce((a, b) => (b.d < a.d ? b : a));
  return { ...best.at, y: p.y + 4 };
}
