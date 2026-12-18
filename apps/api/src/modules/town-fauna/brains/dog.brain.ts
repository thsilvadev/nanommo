import { between, dist, FaunaBrain, FaunaCtx, faunaPos, FaunaState, legRunning, strollTarget, withLeg, retryLater } from './brain.types';

/**
 * The Outpost's dog (cidades vivas §10.2): always follows the online character
 * carrying the most of `follows.itemId` (meat); with nobody to follow it
 * potters around home or lies down. Barks now and then.
 */
export const DOG_FOLLOW_GAP_M = 1.5;
const REDECIDE_MS = 1000;
const RUN_FROM_M = 6;
const WALK_SPEED = 1.8;
const RUN_SPEED = 5.0;
const BARK_CHANCE = 0.2;

export const dogBrain: FaunaBrain = (state, ctx) => {
  const holder = ctx.holderId ? ctx.players.find(p => p.id === ctx.holderId) ?? null : null;
  if (holder) return follow(state, ctx, holder);
  return wander(state, ctx);
};

function bark(ctx: FaunaCtx): string | null {
  return ctx.rng.chance(BARK_CHANCE) ? 'bark' : null;
}

/** Every decision (≤ 1 s) a leg toward the cell 1.5 m behind the holder, on the dog's side. */
function follow(state: FaunaState, ctx: FaunaCtx, holder: { id: string; x: number; z: number }): FaunaState {
  const { now } = ctx;
  const following = state.mode === 'follow' && state.leg?.followId === holder.id;
  if (following && legRunning(state, now) && now - state.leg!.startAt < REDECIDE_MS) return state;
  const pos = faunaPos(state, ctx);
  const gap = dist(pos, holder);
  const ux = gap > 1e-6 ? (pos.x - holder.x) / gap : 0;
  const uz = gap > 1e-6 ? (pos.z - holder.z) / gap : 1;
  const spot = ctx.nav.nearestReachable(holder.x + ux * DOG_FOLLOW_GAP_M, holder.z + uz * DOG_FOLLOW_GAP_M, ctx.def.spawn.x, ctx.def.spawn.z);
  if (!spot) return state;
  const target = { x: spot[0], z: spot[1] };
  if (dist(pos, target) < 0.4) {
    if (following) return state;
    // Already beside them: a short stand so every client learns who it follows.
    const next = withLeg(state, ctx, pos, 'idle', { ms: REDECIDE_MS, followId: holder.id, sound: bark(ctx) });
    return { ...next, mode: 'follow', until: 0 };
  }
  let to = target;
  if (!ctx.nav.lineClear(pos.x, pos.z, target.x, target.z)) {
    const step = ctx.nav.path(pos.x, pos.z, target.x, target.z)[1];
    if (step) to = { x: step[0], z: step[1] };
  }
  const running = gap > RUN_FROM_M;
  const next = withLeg(state, ctx, to, running ? 'run' : 'walk', { speed: running ? RUN_SPEED : WALK_SPEED, followId: holder.id, sound: bark(ctx) });
  return { ...next, mode: 'follow', until: 0 };
}

function wander(state: FaunaState, ctx: FaunaCtx): FaunaState {
  const { now } = ctx;
  const pos = faunaPos(state, ctx);
  if (state.mode === 'follow') {
    // The followed character left or went offline: drop the follow right away.
    const next = withLeg(state, ctx, pos, 'idle', { ms: 1000 });
    return { ...next, mode: 'idle', until: now + between(ctx, 1000, 3000) };
  }
  if (legRunning(state, now) || now < state.until) return state;
  if (ctx.rng.chance(0.25)) {
    const next = withLeg(state, ctx, pos, 'lie', { ms: between(ctx, 20_000, 60_000), sound: bark(ctx), soundDelayMs: 1500 });
    return { ...next, mode: 'rest', until: next.leg!.endAt };
  }
  const to = strollTarget(ctx, pos);
  if (!to) return retryLater(state, 'idle', now + 2000);
  const next = withLeg(state, ctx, to, 'walk', { speed: WALK_SPEED, sound: bark(ctx), soundDelayMs: 400 });
  return { ...next, mode: 'idle', until: Math.max(next.leg!.endAt, now + between(ctx, 5000, 12_000)) };
}
