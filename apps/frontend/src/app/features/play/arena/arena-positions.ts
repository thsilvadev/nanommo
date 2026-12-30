/**
 * Where every combatant stands at `nowMs`, which way it faces, its HP/SP,
 * shown statuses, death and flee — a pure function of (battle, now).
 *
 * Nothing accumulates between calls, so opening the arena mid-battle or after
 * a sleeping tab lands on exactly the frame continuous playback would reach.
 * The log is pre-computed, so an approach step may start before the tick that
 * records it (the actor arrives on that tick).
 */
import type { ArenaBattle, ArenaCell, ArenaEvent } from './arena.types';
import { combineMovePenalties, easedMultiplier } from '@nanommo/shared';

export type ArenaStatusVisual = 'stun' | 'freeze' | 'sleep';
/** A status on an actor right now. */
export interface ArenaEffect { id: string; stacks: number; sinceMs: number; expiresAtMs: number | null; /** Elemental Infusion: what is on the weapon. */ element?: string; /** Ends with the battle, whatever time it has left. */ battleOnly?: true }
export interface ArenaActorPose {
  id: string;
  /** Fractional grid coordinates (between cells while moving; column < 0 when fleeing off-screen). */
  column: number; row: number;
  facing: 1 | -1;
  /** Yaw in world coordinates: 0 points down a row (+Z), π/2 points across columns (+X). */
  headingRad?: number;
  moving: 'walk' | 'dash' | 'slide' | null;
  hp: number; sp: number;
  statuses: ArenaStatusVisual[];
  statusSinceMs: Partial<Record<ArenaStatusVisual, number>>;
  /** Every status on the body (what it looks like: vfx/vfx-recipes.ts). Absent: nothing told yet. */
  effects?: ArenaEffect[];
  deadAtMs: number | null;
  fleeing: { sinceMs: number } | null;
}

export const ARENA_DASH_MS = 150;
export const ARENA_SLIDE_MS = 250;
/** Shield Charge: how long each cell of the run takes. */
export const ARENA_CHARGE_CELL_MS = 75;
export const ARENA_FLEE_SPEED_CELLS_PER_S = 6;
/** The engine fills a movement gauge by `moveSpeed` per tick and steps at 200. */
const MOVE_GAUGE = 200;
const DEFAULT_MOVE_SPEED = 100;
const STATUS_VISUALS: Record<string, ArenaStatusVisual> = { stun: 'stun', freeze: 'freeze', sleep: 'sleep' };
/** An actor doing one of these has stopped walking (it reached its range). */
const ACTS = new Set(['attack', 'use_skill', 'cast_start']);
/** A walk on after the last step never quite reaches the next cell (the engine would have recorded it). */
const TAIL_MAX_CELLS = 0.9;

/** How long one approach step takes on screen at this move speed. */
export function moveDurationMs(moveSpeed: number | null, tickMs: number): number {
  const speed = moveSpeed && moveSpeed > 0 ? moveSpeed : DEFAULT_MOVE_SPEED;
  return (MOVE_GAUGE / speed) * tickMs;
}

/** `paceMs`: how long one step takes at the actor's speed then (walks only; the walk on after a death uses it). */
interface Step { from: ArenaCell; to: ArenaCell; startMs: number; endMs: number; kind: 'walk' | 'dash' | 'slide' | 'snap'; paceMs?: number; /** A charge: when its blow lands. */ strikesAtMs?: number }

/** One actor's recorded state after an event: everything a pose needs, computed once per battle. */
interface StatePoint { t: number; hp: number; sp: number; effects: ArenaEffect[]; deadAtMs: number | null }
interface ActorIndex { /** A monster that got away: from when. */ escapedAtMs: number | null; firstDeath: number | null; steps: Step[]; states: StatePoint[]; /** Who it aims at from `t` on; `untilMs`: it lost sight of them then and keeps looking at that spot. */ targets: Array<{ t: number; id: string; untilMs?: number }>; acts: number[] }
interface BattleIndex { actors: Map<string, ActorIndex> }
const indices = new WeakMap<ArenaBattle, BattleIndex>();

/** The battle's moves, states and targets per actor, built once (the log never changes). */
function indexOf(battle: ArenaBattle): BattleIndex {
  let index = indices.get(battle);
  if (index) return index;
  const timeOf = (tick: number) => battle.startAtMs + tick * battle.tickMs;
  index = { actors: new Map() };
  for (const def of battle.actors) index.actors.set(def.id, { escapedAtMs: null, firstDeath: null, steps: movementSteps(battle, def.id, def.moveSpeed, timeOf, def.slowShare, def.joinsAtMs), states: [], targets: [], acts: [] });
  const running = new Map(battle.actors.map((def) => [def.id, { effects: [] as ArenaEffect[], dead: null as number | null }]));
  for (const e of battle.events) {
    const t = timeOf(e.tick);
    if (e.action === 'target' && e.targetIds[0] && e.targetIds[0] !== e.actorId) index.actors.get(e.actorId)?.targets.push({ t, id: e.targetIds[0] });
    if (e.action === 'target_lost' && e.targetIds[0]) index.actors.get(e.actorId)?.targets.push({ t, id: e.targetIds[0], untilMs: t });
    if (ACTS.has(e.action) && !e.payload?.['reaction']) index.actors.get(e.actorId)?.acts.push(t);
    if (e.action === 'flee_success') { const runner = index.actors.get(e.actorId); if (runner) runner.escapedAtMs = t; }
    if (!e.actorStates) continue;
    for (const [id, state] of Object.entries(e.actorStates)) {
      const actor = index.actors.get(id), run = running.get(id);
      if (!actor || !run) continue;
      run.effects = effectsOf(state.statusEffects ?? [], run.effects, t, timeOf);
      run.dead = state.hp <= 0 ? run.dead ?? t : null;
      actor.firstDeath ??= run.dead;
      actor.states.push({ t, hp: state.hp, sp: state.sp, effects: run.effects, deadAtMs: run.dead });
    }
  }
  indices.set(battle, index);
  return index;
}

/** The statuses on a body after an event: stacks counted, `sinceMs` kept while a status stays on, the last stack's end. */
function effectsOf(raw: Array<{ id?: string; type?: string; expiresAtTick?: number; element?: string; thisFight?: boolean; fromGround?: boolean }>, before: ArenaEffect[], t: number, timeOf: (tick: number) => number): ArenaEffect[] {
  if (!raw.length) return before.length ? [] : before;
  const out = new Map<string, ArenaEffect>();
  for (const s of raw) {
    const id = String(s.type ?? s.id ?? '');
    const ends = Number.isFinite(Number(s.expiresAtTick ?? NaN)) ? timeOf(Number(s.expiresAtTick)) : null;
    const same = out.get(id);
    if (same) { same.stacks++; same.expiresAtMs = same.expiresAtMs === null || ends === null ? null : Math.max(same.expiresAtMs, ends); continue; }
    const old = before.find((x) => x.id === id && (x.expiresAtMs === null || t <= x.expiresAtMs));
    out.set(id, { id, stacks: 1, sinceMs: old?.sinceMs ?? t, expiresAtMs: ends, ...(s.element !== undefined ? { element: s.element } : {}), ...(s.thisFight || s.fromGround ? { battleOnly: true as const } : {}) });
  }
  return [...out.values()];
}

/** Index of the last item with t ≤ now (−1 when none). */
function lastAtOrBefore<T extends { t: number }>(items: T[], now: number): number {
  let lo = 0, hi = items.length - 1, found = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (items[mid].t <= now) { found = mid; lo = mid + 1; } else hi = mid - 1; }
  return found;
}

/** Where the steps put an actor at `now`, and whether it is between cells. */
function placeAt(steps: Step[], start: ArenaCell, nowMs: number, settled = false): {
  column: number; row: number; moving: ArenaActorPose['moving']; walkHeading: number | null;
} {
  let column = start.column, row = start.row;
  let moving: ArenaActorPose['moving'] = null;
  let walkHeading = null;
  for (const step of steps) {
    if (nowMs < step.startMs) break;
    if (settled && step.endMs > nowMs) continue;
    if (step.kind === 'walk' || step.kind === 'dash') {
      walkHeading = cellHeading(step.from, step.to) ?? walkHeading;
    }
    if (nowMs >= step.endMs || step.kind === 'snap') { column = step.to.column; row = step.to.row; moving = null; continue; }
    const f = (nowMs - step.startMs) / (step.endMs - step.startMs);
    column = step.from.column + (step.to.column - step.from.column) * f;
    row = step.from.row + (step.to.row - step.from.row) * f;
    moving = step.kind;
  }
  return { column, row, moving, walkHeading };
}

function cellHeading(from: ArenaCell, to: ArenaCell): number | null {
  const dc = to.column - from.column, dr = to.row - from.row;
  return Math.hypot(dc, dr) > 0.0001 ? Math.atan2(dc, dr) : null;
}

export function arenaPositions(battle: ArenaBattle, nowMs: number): ArenaActorPose[] {
  const index = indexOf(battle);
  return battle.actors.map((def) => {
    const actor = index.actors.get(def.id)!;
    let { column, row, moving, walkHeading } = placeAt(actor.steps, def.start, nowMs);
    const point = actor.states[lastAtOrBefore(actor.states, nowMs)];
    const hp = point?.hp ?? def.hp, sp = point?.sp ?? def.sp;
    const deadAtMs = point?.deadAtMs ?? null;
    const firstDeath = actor.firstDeath;
    // Revived since: it stands (or walks) on its own recorded cells again.
    const tail = firstDeath !== null && nowMs >= firstDeath && deadAtMs === null ? null : walkOnBeforeDeath(actor, firstDeath, nowMs);
    if (tail) { column += tail.column; row += tail.row; moving = tail.moving; }
    // A status ends on its own tick, with or without an event to say so; a fallen body carries none.
    const effects = !point ? undefined : deadAtMs === null ? point.effects.filter((x) => x.expiresAtMs === null || nowMs < x.expiresAtMs) : [];
    const statusSinceMs: ArenaActorPose['statusSinceMs'] = {};
    for (const x of effects ?? []) if (STATUS_VISUALS[x.id]) statusSinceMs[STATUS_VISUALS[x.id]] = x.sinceMs;
    const statuses = (Object.keys(statusSinceMs) as ArenaStatusVisual[]).sort();

    let facing: 1 | -1 = def.team === 'a' ? 1 : -1;
    const aimedAt = deadAtMs ?? nowMs;
    const aim = actor.targets[lastAtOrBefore(actor.targets, aimedAt)];
    const target = aim ? battle.actors.find((a) => a.id === aim.id) : null;
    let aimHeading = null;
    if (target) {
      // Aim at the target's last authoritative cell. Its next step might not have arrived yet.
      const settled = placeAt(index.actors.get(target.id)!.steps, target.start, Math.min(aimedAt, aim.untilMs ?? Infinity), true);
      aimHeading = cellHeading({ row, column }, settled);
    }
    const followingStep = moving === 'walk' || moving === 'dash';
    let headingRad = (followingStep ? walkHeading : aimHeading) ?? walkHeading ?? facing * Math.PI / 2;
    const horizontal = Math.sin(headingRad);
    if (Math.abs(horizontal) > 0.0001) facing = horizontal > 0 ? 1 : -1;

    let fleeing: ArenaActorPose['fleeing'] = null;
    if (battle.flee && def.team === 'a' && nowMs >= battle.flee.atMs && deadAtMs === null) {
      const atFlee = placeAt(actor.steps, def.start, battle.flee.atMs, true);
      column = atFlee.column - ((nowMs - battle.flee.atMs) / 1000) * ARENA_FLEE_SPEED_CELLS_PER_S;
      row = atFlee.row;
      facing = -1; headingRad = -Math.PI / 2; moving = null;
      fleeing = { sinceMs: battle.flee.atMs };
    }
    // A monster that got away runs off the far side, the way a fleeing party leaves by the near one.
    if (actor.escapedAtMs !== null && nowMs >= actor.escapedAtMs) {
      const away = def.team === 'b' ? 1 : -1;
      const from = placeAt(actor.steps, def.start, actor.escapedAtMs, true);
      column = from.column + away * ((nowMs - actor.escapedAtMs) / 1000) * ARENA_FLEE_SPEED_CELLS_PER_S;
      row = from.row;
      facing = away; headingRad = away * Math.PI / 2; moving = null;
      fleeing = { sinceMs: actor.escapedAtMs };
    }
    return { id: def.id, column, row, facing, headingRad, moving, hp, sp, statuses, statusSinceMs, ...(effects ? { effects } : {}), deadAtMs, fleeing };
  });
}

/**
 * An actor killed while walking up was between cells: the engine records a step only when it is
 * complete, so the step under way when the blow landed never shows up. Keep it walking from its last
 * step's end until it dies (at its pace, in that step's direction) instead of standing idle there.
 */
function walkOnBeforeDeath(actor: ActorIndex, deadAtMs: number | null, nowMs: number): { column: number; row: number; moving: ArenaActorPose['moving'] } | null {
  if (deadAtMs === null) return null;
  const last = actor.steps.filter((s) => s.endMs <= deadAtMs).pop();
  if (!last || last.kind !== 'walk' || !last.paceMs || nowMs < last.endMs) return null;
  // It stopped (it reached its range) if it struck or started a cast after arriving.
  if (actor.acts.some((t) => t >= last.endMs && t <= deadAtMs)) return null;
  if (deadAtMs - last.endMs >= last.paceMs) return null;
  const until = Math.min(nowMs, deadAtMs);
  const f = Math.min(TAIL_MAX_CELLS, (until - last.endMs) / last.paceMs);
  const dc = Math.sign(last.to.column - last.from.column), dr = Math.sign(last.to.row - last.from.row);
  return { column: dc * f, row: dr * f, moving: nowMs < deadAtMs ? 'walk' : null };
}

/** Move speed with the slows the actor carries then (status fields the engine copies onto each effect). */
function effectiveMoveSpeed(base: number | null, statuses: Array<Record<string, unknown>> | undefined, slowShare = 1): number | null {
  if (!statuses?.length) return base;
  const speed = base && base > 0 ? base : DEFAULT_MOVE_SPEED;
  const penalty = combineMovePenalties(statuses, (s) => Number(s['moveSpeedPenalty']));
  let multiplier = 1;
  for (const s of statuses) {
    if (Number.isFinite(Number(s['moveSpeedMultiplier']))) multiplier *= Math.max(0, Number(s['moveSpeedMultiplier']));
  }
  return Math.max(1, (speed - penalty * slowShare) * easedMultiplier(multiplier, slowShare));
}

/** Who a move event moves: a push, a pull, a throw back, a body shoved aside or a revive is the caster's event, the cells are its target's. */
function movedActorId(e: ArenaEvent): string {
  const reason = (e.payload as { reason?: string }).reason;
  return (reason === 'push' || reason === 'pull' || reason === 'knockback' || reason === 'shove' || reason === 'revive') && e.targetIds[0] ? e.targetIds[0] : e.actorId;
}

/** The engine's recorded moves for one actor as on-screen windows. */
function movementSteps(battle: ArenaBattle, id: string, moveSpeed: number | null, timeOf: (tick: number) => number, slowShare?: number, joinsAtMs?: number): Step[] {
  const steps: Step[] = [];
  let previousEnd = joinsAtMs ?? battle.startAtMs;
  for (const e of battle.events) {
    if (e.action === 'tournament_restart') {
      const position = e.actorStates?.[id]?.position;
      if (position) {
        const t = timeOf(e.tick);
        steps.push({ from: position, to: position, startMs: t, endMs: t, kind: 'snap' });
        previousEnd = t;
      }
      continue;
    }
    if (e.action !== 'move' || movedActorId(e) !== id) continue;
    const payload = e.payload as { from?: ArenaCell; to?: ArenaCell; reason?: string };
    if (!payload.from || !payload.to) continue;
    const t = timeOf(e.tick);
    if (payload.reason === 'blinkstrike') steps.push({ from: payload.from, to: payload.to, startMs: t, endMs: t + ARENA_DASH_MS, kind: 'dash' });
    // It gets there as its blow lands, like an approach; with no room before it (it acted a moment ago), a dash.
    else if (payload.reason === 'charge') {
      const cells = Math.max(Math.abs(payload.to.row - payload.from.row), Math.abs(payload.to.column - payload.from.column));
      const startMs = Math.min(t, Math.max(t - Math.max(ARENA_DASH_MS, cells * ARENA_CHARGE_CELL_MS), previousEnd));
      steps.push({ from: payload.from, to: payload.to, startMs, endMs: Math.max(t, startMs + ARENA_DASH_MS), kind: 'dash', strikesAtMs: t });
    }
    else if (payload.reason === 'push' || payload.reason === 'pull' || payload.reason === 'knockback' || payload.reason === 'shove') steps.push({ from: payload.from, to: payload.to, startMs: t, endMs: t + ARENA_SLIDE_MS, kind: 'slide' });
    else if (payload.reason === 'revive' || payload.reason === 'blink') steps.push({ from: payload.from, to: payload.to, startMs: t, endMs: t, kind: 'snap' });
    else {
      // Approach: arrive on the tick, starting no earlier than the previous step ended. A step that
      // could not start before (taken on the tick a push slid the actor) walks on after it, briefly.
      const pace = moveDurationMs(effectiveMoveSpeed(moveSpeed, e.actorStates?.[id]?.statusEffects as Array<Record<string, unknown>> | undefined, slowShare), battle.tickMs);
      const startMs = Math.max(t - pace, previousEnd);
      const endMs = Math.max(t, startMs + Math.min(pace, battle.tickMs));
      steps.push({ from: payload.from, to: payload.to, startMs, endMs, kind: endMs > startMs ? 'walk' : 'snap', paceMs: pace });
    }
    previousEnd = steps[steps.length - 1].endMs;
  }
  return steps;
}

/** When the charge whose blow lands at `atMs` runs, and from where to where. */
export function chargeRunAt(battle: ArenaBattle, actorId: string, atMs: number): { from: ArenaCell; to: ArenaCell; startMs: number; endMs: number } | null {
  return indexOf(battle).actors.get(actorId)?.steps.find((s) => s.strikesAtMs === atMs) ?? null;
}

export type { ArenaEvent };
