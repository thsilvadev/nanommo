/**
 * The gambit decisions of one actor in a battle log, and what each card looks like at `nowMs`
 * (the sweep that teaches the order, then the winner flashing while its action plays). Pure, like
 * arena-actions: the log never changes, so decisions are built once per battle and card list.
 *
 * The card that lights is always the line that really fired (`payload.gambitLineId`); without an id
 * a card lights only when exactly one enabled card matches. The sweep's tempo is invented: it is
 * timed to end when the action visibly begins.
 */
import { attackSwingStartMs } from '../arena-actions';
import { basicAttackLeadMs } from '../vfx/vfx-projection';
import type { ArenaBattle, ArenaEvent } from '../arena.types';
import type { GambitCard, GambitCardGroup } from './gambit-card-model';

export const SWEEP_MS_PER_CARD = 40, SWEEP_MAX_MS = 400, MIN_FLASH_MS = 600, ACTION_TAIL_MS = 400;
/** A sweep squeezed behind the previous one into less than this is skipped. */
const MIN_SWEEP_MS = 80;
/** A card the light has passed (same group as the winner) dips this long, while the sweep runs. */
const DIP_MS = 120;

export interface GambitDecision { lineId: string | null; group: GambitCardGroup; sweepStartMs: number; actionStartMs: number; endMs: number }
export type CardLift = 'down' | 'rest' | 'dip' | 'up';
export interface GambitCardFrame { id: string; lift: CardLift; flashing: boolean; lit: boolean; faded: boolean }

const memo = new WeakMap<ArenaBattle, Map<string, GambitDecision[]>>();

export function gambitDecisions(battle: ArenaBattle, actorId: string, cards: GambitCard[]): GambitDecision[] {
  let byKey = memo.get(battle);
  if (!byKey) memo.set(battle, (byKey = new Map()));
  const key = actorId + '\n' + cards.map((c) => `${c.id}:${c.enabled ? 1 : 0}:${c.action}:${c.skillId ?? c.itemId ?? ''}`).join('|');
  let decisions = byKey.get(key);
  if (!decisions) byKey.set(key, (decisions = buildDecisions(battle, actorId, cards)));
  return decisions;
}

interface Draft { lineId: string | null; group: GambitCardGroup; actionStartMs: number; endMs: number }

function buildDecisions(battle: ArenaBattle, actorId: string, cards: GambitCard[]): GambitDecision[] {
  const timeOf = (tick: number) => battle.startAtMs + tick * battle.tickMs;
  const def = battle.actors.find((a) => a.id === actorId);
  const drafts: Draft[] = [];
  /** The approach being walked (consecutive steps of one line), until its action or another decision. */
  let approach: Draft | null = null;
  /** The cast (or the held skill) in progress, closed by its use_skill, cast_fizzle, cast_interrupted, channel_end, the actor's ko or a tournament restart. */
  let cast: { draft: Draft; tick: number; skillId: string; lineId: string | null } | null = null;
  /** The last skill used: a `channel_start` right after it keeps its card up. */
  let skill: Draft | null = null;

  const finish = (draft: Draft, endMs: number) => { draft.endMs = Math.max(endMs, draft.actionStartMs + MIN_FLASH_MS); };
  /**
   * A new decision, or the action that ends the approach walked for the same known line (one decision).
   * An approach without an id stays its own decision that stops nowhere: its action, even one matched
   * by the fallback, opens a new one. Items never walk: they leave the approach alone.
   */
  const open = (lineId: string | null, group: GambitCardGroup, actionStartMs: number, walks = true): Draft => {
    const walked = walks && approach && approach.lineId !== null && approach.lineId === lineId ? approach : null;
    if (walks) approach = null;
    if (walked) { walked.group = group; return walked; }
    const draft: Draft = { lineId, group, actionStartMs, endMs: actionStartMs + MIN_FLASH_MS };
    drafts.push(draft);
    return draft;
  };

  for (const e of battle.events) {
    // A tournament restart (logged on any fighter) revives everyone: it ends this actor's cast and walk too.
    if (e.actorId !== actorId && e.action !== 'tournament_restart') continue;
    const t = timeOf(e.tick);
    switch (e.action) {
      case 'move': {
        if (e.payload?.['reason'] !== 'approach') break;
        const lineId = lineOf(e, cards, null);
        if (!approach || approach.lineId !== lineId) {
          approach = { lineId, group: groupOf(lineId, cards, 'attack'), actionStartMs: t, endMs: 0 };
          drafts.push(approach);
        }
        finish(approach, t + ACTION_TAIL_MS);
        break;
      }
      case 'attack': {
        const lineId = lineOf(e, cards, 'attack');
        const visible = attackSwingStartMs(battle, actorId, e.tick) ?? t - (def ? basicAttackLeadMs(def) : 0);
        finish(open(lineId, groupOf(lineId, cards, 'attack'), visible), t + ACTION_TAIL_MS);
        break;
      }
      case 'use_item': {
        const lineId = lineOf(e, cards, 'use_item');
        finish(open(lineId, groupOf(lineId, cards, 'cast'), t, false), t);
        break;
      }
      case 'cast_start': {
        const lineId = lineOf(e, cards, 'use_skill');
        const draft = open(lineId, groupOf(lineId, cards, 'cast'), t);
        const resolvesAt = Number(e.payload?.['resolvesAtTick']);
        finish(draft, Number.isFinite(resolvesAt) ? timeOf(resolvesAt) + ACTION_TAIL_MS : t);
        cast = { draft, tick: e.tick, skillId: String(e.payload?.['skillId'] ?? ''), lineId: e.payload?.['gambitLineId'] ?? null };
        break;
      }
      case 'use_skill': {
        const id: string | null = e.payload?.['gambitLineId'] ?? null;
        // Outside every gauge (a soul kept): its card flashes, and the cast or the walk goes on.
        if (e.payload?.['reaction']) { const lineId = lineOf(e, cards, 'use_skill'); finish(open(lineId, groupOf(lineId, cards, 'cast'), t, false), t); break; }
        const closes = cast && cast.tick < e.tick && (id && cast.lineId ? id === cast.lineId : String(e.payload?.['skillId'] ?? '') === cast.skillId);
        if (cast && closes) finish(skill = cast.draft, t + ACTION_TAIL_MS);
        else {
          const lineId = lineOf(e, cards, 'use_skill');
          finish(skill = open(lineId, groupOf(lineId, cards, 'cast'), t), t);
        }
        cast = null;
        break;
      }
      case 'channel_start':
        if (!skill) break;
        finish(skill, timeOf(Number(e.payload?.['endsAtTick'])));
        cast = { draft: skill, tick: e.tick, skillId: '', lineId: null };
        break;
      case 'channel_end':
      case 'cast_fizzle':
      case 'cast_interrupted':
        if (cast) finish(cast.draft, t + ACTION_TAIL_MS);
        cast = null;
        break;
      case 'ko':
      case 'tournament_restart':
        // Like a fizzle for the cast; the walk keeps its own end unless that comes later.
        if (cast) finish(cast.draft, t + ACTION_TAIL_MS);
        if (approach) finish(approach, Math.min(approach.endMs, t + ACTION_TAIL_MS));
        cast = null;
        approach = null;
        break;
    }
  }
  return sweeps(drafts, cards);
}

/** The line that fired: its id when the log has one, else the only enabled card with that action. */
function lineOf(e: ArenaEvent, cards: GambitCard[], action: GambitCard['action'] | null): string | null {
  const id = e.payload?.['gambitLineId'];
  if (typeof id === 'string' && id) return id;
  if (!action) return null;
  const what = action === 'use_skill' ? e.payload?.['skillId'] : action === 'use_item' ? e.payload?.['itemId'] : undefined;
  const matches = cards.filter((c) => c.enabled && c.action === action && (action === 'attack' || (action === 'use_skill' ? c.skillId : c.itemId) === what));
  return matches.length === 1 ? matches[0].id : null;
}

function groupOf(lineId: string | null, cards: GambitCard[], fallback: GambitCardGroup): GambitCardGroup {
  return cards.find((c) => c.id === lineId)?.group ?? fallback;
}

/**
 * The cards the light crosses for a decision: the enabled ones, plus the winner in its place even when it was
 * turned off after the battle was made (it still won this battle).
 */
function pathOf(lineId: string | null, cards: GambitCard[]): GambitCard[] {
  return cards.filter((c) => c.enabled || (lineId !== null && c.id === lineId));
}

/** How many cards of its path the light crosses: up to the winner, or all of them when no card won. */
function stepsOf(lineId: string | null, path: GambitCard[]): number {
  const k = path.findIndex((c) => c.id === lineId);
  return k >= 0 ? k + 1 : path.length;
}

/** Each sweep ends on its action; one that would overlap the previous starts at its end, or is skipped. */
function sweeps(drafts: Draft[], cards: GambitCard[]): GambitDecision[] {
  let previousEnd = -Infinity;
  return [...drafts].sort((a, b) => a.actionStartMs - b.actionStartMs).map((d) => {
    let sweepStartMs = d.actionStartMs - Math.min(SWEEP_MS_PER_CARD * stepsOf(d.lineId, pathOf(d.lineId, cards)), SWEEP_MAX_MS);
    if (sweepStartMs < previousEnd) {
      sweepStartMs = previousEnd;
      if (d.actionStartMs - sweepStartMs < MIN_SWEEP_MS) sweepStartMs = d.actionStartMs;
    }
    previousEnd = d.actionStartMs;
    return { lineId: d.lineId, group: d.group, sweepStartMs, actionStartMs: d.actionStartMs, endMs: d.endMs };
  });
}

export function projectGambitCards(cards: GambitCard[], decisions: GambitDecision[], nowMs: number): GambitCardFrame[] {
  const frames = new Map(cards.map((c) => [c.id, { id: c.id, lift: (c.enabled ? 'rest' : 'down') as CardLift, flashing: false, lit: false, faded: false }]));
  for (const d of decisions) {
    if (nowMs < d.sweepStartMs || nowMs >= d.endMs) continue;
    if (nowMs >= d.actionStartMs && nowMs < d.endMs) {
      // The line that fired flashes; one turned off since stays down (off and pending) but still flashes.
      const winner = frames.get(d.lineId ?? '');
      if (winner) { if (winner.lift !== 'down') winner.lift = 'up'; winner.flashing = true; }
    }
    const span = d.actionStartMs - d.sweepStartMs;
    if (nowMs >= d.actionStartMs || span <= 0) continue;
    const path = pathOf(d.lineId, cards);
    const steps = stepsOf(d.lineId, path);
    const stepMs = span / steps;
    const light = Math.min(Math.floor(((nowMs - d.sweepStartMs) / span) * steps), steps - 1);
    for (let j = 0; j < steps; j++) {
      const c = path[j], f = frames.get(c.id)!;
      if (c.group !== d.group) f.faded = true;
      if (j === light) f.lit = true;
      const passedAtMs = d.sweepStartMs + (j + 1) * stepMs;
      if (c.group === d.group && nowMs >= passedAtMs && nowMs < passedAtMs + DIP_MS && f.lift === 'rest') f.lift = 'dip';
    }
  }
  return cards.map((c) => frames.get(c.id)!);
}
