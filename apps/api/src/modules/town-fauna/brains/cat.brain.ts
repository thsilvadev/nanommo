import { between, dist, FaunaBrain, FaunaCtx, faunaPos, FaunaState, legRunning, strollTarget, withLeg, retryLater } from './brain.types';

/**
 * Caelum's cat (cidades vivas §10.2): wanders around its home; when an online
 * character carries the most `follows.itemId` (milk), each decision has a 60%
 * chance to follow them for 30-90 s, after which it "changes its mind" and
 * ignores them for 15-30 s (a short sit, then pottering about). With a holder
 * around it never naps for long. Meows now and then.
 */
export const CAT_FOLLOW_CHANCE = 0.6;
export const CAT_ALOOF_MS: [number, number] = [15_000, 30_000];
const FOLLOW_GAP_M = 1.2;
const REDECIDE_MS = 1000;
const RUN_FROM_M = 6;
const WALK_SPEED = 1.2;
const RUN_SPEED = 3.5;
const MEOW_CHANCE = 0.15;

type Player = { id: string; x: number; z: number };

export const catBrain: FaunaBrain = (state, ctx) => {
  const { now } = ctx;
  const holder = ctx.holderId ? ctx.players.find(p => p.id === ctx.holderId) ?? null : null;
  const data = state.data ?? {};
  if (state.mode === 'follow') {
    const pos = faunaPos(state, ctx);
    if (!holder) {
      // The milk is gone (sold, stored) or its carrier left: drop the follow right away.
      const next = withLeg(state, ctx, pos, 'idle', { ms: 1000 });
      return { ...next, mode: 'wander', until: now + between(ctx, 1000, 3000) };
    }
    if (now >= (data.followUntil ?? 0)) {
      // Changed its mind: sits down and ignores the holder for a while.
      const next = withLeg(state, ctx, pos, 'lie', { ms: between(ctx, 4000, 8000), sound: meow(ctx) });
      return { ...next, mode: 'aloof', until: next.leg!.endAt, data: { ...next.data, aloofUntil: now + between(ctx, CAT_ALOOF_MS[0], CAT_ALOOF_MS[1]) } };
    }
    return follow(state, ctx, holder);
  }
  let current = state;
  if (state.mode === 'aloof' && now >= (data.aloofUntil ?? 0)) current = { ...state, mode: 'wander' };
  if (legRunning(current, now) || now < current.until) return current === state ? state : current;
  if (current.mode !== 'aloof' && holder && ctx.rng.chance(CAT_FOLLOW_CHANCE)) {
    const started = { ...current, mode: 'follow', data: { ...(current.data ?? {}), followUntil: now + between(ctx, 30_000, 90_000) } };
    const next = follow(started, ctx, holder, true);
    return next === started ? { ...started, until: now + 1000 } : next;
  }
  return wander(current, ctx, !!holder);
};

function meow(ctx: FaunaCtx): string | null {
  return ctx.rng.chance(MEOW_CHANCE) ? 'meow' : null;
}

/** Re-aims at most every second at the spot 1.2 m from the holder, on the cat's side. */
function follow(state: FaunaState, ctx: FaunaCtx, holder: Player, fresh = false): FaunaState {
  const { now } = ctx;
  if (!fresh && legRunning(state, now) && state.leg?.followId === holder.id && now - state.leg.startAt < REDECIDE_MS) return state;
  const pos = faunaPos(state, ctx);
  const gap = dist(pos, holder);
  const ux = gap > 1e-6 ? (pos.x - holder.x) / gap : 0;
  const uz = gap > 1e-6 ? (pos.z - holder.z) / gap : 1;
  const spot = ctx.nav.nearestReachable(holder.x + ux * FOLLOW_GAP_M, holder.z + uz * FOLLOW_GAP_M, ctx.def.spawn.x, ctx.def.spawn.z);
  if (!spot) return state;
  let to = { x: spot[0], z: spot[1] };
  if (dist(pos, to) < 0.4) {
    if (!fresh && state.leg?.followId === holder.id) return state;
    const next = withLeg(state, ctx, pos, 'idle', { ms: REDECIDE_MS, followId: holder.id, sound: meow(ctx) });
    return { ...next, until: 0 };
  }
  if (!ctx.nav.lineClear(pos.x, pos.z, to.x, to.z)) {
    const step = ctx.nav.path(pos.x, pos.z, to.x, to.z)[1];
    if (!step) return state;
    to = { x: step[0], z: step[1] };
  }
  const running = gap > RUN_FROM_M;
  const next = withLeg(state, ctx, to, running ? 'run' : 'walk', { speed: running ? RUN_SPEED : WALK_SPEED, followId: holder.id, sound: meow(ctx) });
  return { ...next, until: 0 };
}

/** `eager`: a milk holder is around: short sits and short pauses, so the next follow decision comes soon. */
function wander(state: FaunaState, ctx: FaunaCtx, eager = false): FaunaState {
  const { now } = ctx;
  const pos = faunaPos(state, ctx);
  const mode = state.mode === 'aloof' ? 'aloof' : 'wander';
  if (ctx.rng.chance(0.2)) {
    const next = withLeg(state, ctx, pos, 'lie', { ms: eager ? between(ctx, 3000, 6000) : between(ctx, 15_000, 40_000), sound: meow(ctx), soundDelayMs: 800 });
    return { ...next, mode, until: next.leg!.endAt };
  }
  const to = strollTarget(ctx, pos);
  if (!to) return retryLater(state, mode, now + 2000);
  const next = withLeg(state, ctx, to, 'walk', { speed: WALK_SPEED, sound: meow(ctx), soundDelayMs: 300 });
  return { ...next, mode, until: Math.max(next.leg!.endAt, now + (eager ? between(ctx, 1500, 4000) : between(ctx, 4000, 10_000))) };
}
