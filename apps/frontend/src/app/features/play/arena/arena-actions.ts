/**
 * What each combatant is doing at `nowMs` (swing, cast, flinch, stun, death),
 * the visual effects on screen (vfx/), and the floating numbers / flashes on screen — the
 * same timing rules as the Character Summary portrait and the grind-panel
 * monster, generalised to any actor of a V2 log. Pure, like arena-positions.
 */
import { ARROW_FLIGHT_SECONDS, BOW_RELEASE_FRACTION, CLIP_SECONDS, DOUBLE_STRIKE_DELAY_MS, type AnimationState, type HitClip } from '../../../shared/character-animation/animation-state';
import { MONSTER_ATTACK_LEAD_MS, MONSTER_IMPACT_FRACTION } from '../../../shared/monster-viewer/monster-animation-state';
import { damageFeedbackStyle, flashColor, type ArenaFlash, type DamageFeedbackStyle } from '../../../shared/battle-feedback-style';
import { arenaPositions, type ArenaActorPose } from './arena-positions';
import { basicAttackLeadMs, channelInterrupted, vfxAt, type VfxCue } from './vfx/vfx-projection';
import { statusVfx, skillVfx } from './vfx/vfx-recipes';
import type { ArenaActorDef, ArenaBattle, ArenaEvent } from './arena.types';

export interface ArenaFeedback { key: string; targetId: string; atMs: number; text: string; style: DamageFeedbackStyle | 'heal' | 'sp' | 'miss'; flash: ArenaFlash | null }
/** `empties`: a skill being held (channel); its bar runs out instead of filling up. */
export interface ArenaCastBar { startedAtMs: number; endsAtMs: number; skillId: string; empties?: true }
/** How much of the bar is lit at `now`, 0..1. */
export function castBarFill(cast: ArenaCastBar, nowMs: number): number {
  const done = Math.max(0, Math.min(1, (nowMs - cast.startedAtMs) / Math.max(1, cast.endsAtMs - cast.startedAtMs)));
  return cast.empties ? 1 - done : done;
}
export interface ArenaActorFrame extends ArenaActorPose {
  anim: AnimationState;
  cast: ArenaCastBar | null;
  /** Invisible since this instant: a see-through body for its own side, nothing at all (`hidden`) for the player fighting against it. */
  veil?: { sinceMs: number; hidden: boolean };
  /** 0..1 while leaving the scene after a battle (set by arena-phase); a servant rising from the ground or sinking into it. Absent otherwise. */
  exit?: number;
  /** Teleporting since this instant: kneeling inside a column of blue light (set by arena-phase). */
  teleport?: { startedAtMs: number };
  /** Its shield is in the air (Shield Throw): the hand is empty. */
  shieldAway?: true;
}
export interface ArenaFrame { actors: ArenaActorFrame[]; feedback: ArenaFeedback[]; vfx: VfxCue[]; wiped: boolean; ended: boolean }

export const ARENA_FEEDBACK_MS = 1100;
const SP_NUMBER_DELAY_MS = 350;
const STRIKES = new Set(['attack', 'use_skill']);
const DAMAGING = new Set(['attack', 'use_skill', 'splash', 'damage_shared', 'use_item', 'reflect', 'tournament_lightning', 'tournament_bomb_explode']);
/** Damage the log records as the hit fighter's own event (the stadium's bombs): a flinch all the same. */
const SELF_HIT = new Set(['tournament_bomb_explode']);
const DOT = new Set(['status_tick', 'status_damage']);

interface ActionIndex { actions: Map<string, ActorActions>; hits: Map<string, Array<{ t: number; tick: number }>>; feedback: ArenaFeedback[] }
const indices = new WeakMap<ArenaBattle, ActionIndex>();
/** Actions, hits taken and every floating number of a battle, built once (the log never changes). */
function indexOf(battle: ArenaBattle): ActionIndex {
  let index = indices.get(battle);
  if (index) return index;
  const timeOf = (tick: number) => battle.startAtMs + tick * battle.tickMs;
  const actions = new Map(battle.actors.map(def => {
    const actions = actionsOf(battle, def.id, timeOf);
    const swings = def.kind === 'monster' && def.attackStyle !== 'bow'
      ? monsterSwings(actions, battle.startAtMs, def)
      : characterSwings(actions, def.attackStyle);
    return [def.id, { actions, swings }] as const;
  }));
  const hits = new Map<string, Array<{ t: number; tick: number }>>(battle.actors.map((def) => [def.id, []]));
  for (const e of battle.events) {
    if (DOT.has(e.action) || Number(e.payload?.['damage'] ?? 0) <= 0) continue;
    for (const id of e.targetIds) if (id !== e.actorId || SELF_HIT.has(e.action)) hits.get(id)?.push({ t: timeOf(e.tick), tick: e.tick });
  }
  index = { actions, hits, feedback: allFeedback(battle, timeOf) };
  indices.set(battle, index);
  return index;
}
function lastAtOrBefore<T extends { t: number }>(items: T[], now: number): number {
  let lo = 0, hi = items.length - 1, found = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (items[mid].t <= now) { found = mid; lo = mid + 1; } else hi = mid - 1; }
  return found;
}

/**
 * When the arena visibly starts the swing of the basic attack `actorId` lands at `tick` (a melee swing
 * starts on its hit, a bow draw before it), or null when that actor has no such swing.
 */
export function attackSwingStartMs(battle: ArenaBattle, actorId: string, tick: number): number | null {
  const strikesAtMs = battle.startAtMs + tick * battle.tickMs;
  return indexOf(battle).actions.get(actorId)?.swings.find((s) => s.strikesAtMs === strikesAtMs)?.startedAtMs ?? null;
}

export function projectArenaBattle(battle: ArenaBattle, nowMs: number): ArenaFrame {
  const index = indexOf(battle);
  const poses = arenaPositions(battle, nowMs);
  const viewerTeam = battle.actors.find((a) => a.id === battle.selfId)?.team;
  const actors = battle.actors.flatMap((def, i) => (def.servantOf && servantGone(def, poses[i], nowMs) ? [] : [veiled(frameOf(def, poses[i], nowMs, index), viewerTeam !== undefined && viewerTeam !== def.team)]));
  // What happens to someone the viewer cannot see stays unseen: only the puff it vanished in is drawn.
  const gone = new Map(actors.flatMap((a) => (a.veil?.hidden ? [[a.id, a.veil.sinceMs] as const] : [])));
  const unseen = (id: string | null, sinceMs: number) => id !== null && sinceMs > (gone.get(id) ?? Infinity);
  const teamA = actors.filter((a) => { const def = battle.actors.find((d) => d.id === a.id)!; return def.team === 'a' && !def.servantOf; });
  const vfx = vfxAt(battle, nowMs);
  for (const cue of vfx) if (cue.type === 'travel' && cue.travel.held) { const thrower = actors.find((a) => a.id === cue.by); if (thrower) thrower.shieldAway = true; }
  return {
    actors,
    feedback: feedbackAt(index.feedback, nowMs).filter((f) => !unseen(f.targetId, f.atMs)),
    vfx: vfx.filter((c) => !unseen(c.to.actorId, c.startMs) && !unseen(c.from.actorId, c.startMs)),
    wiped: teamA.length > 0 && teamA.every((a) => a.deadAtMs !== null && a.deadAtMs <= nowMs),
    ended: nowMs >= battle.endAtMs || (battle.flee !== null && nowMs >= battle.flee.atMs),
  };
}

/** A servant raised during the battle comes up out of the ground in this long; a fallen one lies there, then goes back into it. */
export const SERVANT_RISE_MS = 700;
const SERVANT_LIES_MS = CLIP_SECONDS.Dead * 1000 + 600, SERVANT_SINK_MS = 900;
/** How much of a servant is still in the ground, 0..1 (1: nothing of it is there). */
function servantSunk(def: ArenaActorDef, pose: ArenaActorPose, nowMs: number): number {
  const rising = def.joinsAtMs === undefined ? 0 : 1 - (nowMs - def.joinsAtMs) / SERVANT_RISE_MS;
  const sinking = pose.deadAtMs === null ? 0 : (nowMs - pose.deadAtMs - SERVANT_LIES_MS) / SERVANT_SINK_MS;
  return Math.max(0, Math.min(1, Math.max(rising, sinking)));
}
const servantGone = (def: ArenaActorDef, pose: ArenaActorPose, nowMs: number) => servantSunk(def, pose, nowMs) >= 1;

/** Marks a body whose status veils it (vfx-recipes `body: 'veil'`); for a foe's eyes it also loses its auras and cast bar. */
function veiled(frame: ArenaActorFrame, foeSide: boolean): ArenaActorFrame {
  const veil = frame.effects?.find((e) => statusVfx(e.id)?.body === 'veil');
  if (!veil) return frame;
  return { ...frame, veil: { sinceMs: veil.sinceMs, hidden: foeSide }, ...(foeSide ? { effects: [], cast: null } : {}) };
}

/** `strikesAtMs`: the hit this swing delivers (its action's `strikesAtMs`). */
interface Swing { startedAtMs: number; endsAtMs: number; speed: number; strikesAtMs: number; double?: boolean }
interface ActorActions { actions: Action[]; swings: Swing[] }
/** `double`: a basic attack that landed two blows (Double Strike, `damageComponents` > 1, the VFX `double_strike` signal). */
interface Action { startsAtMs: number; strikesAtMs: number; casts: boolean; strikes: boolean; skillId: string; attack: boolean; targetId: string | null; double?: boolean; channel?: true }

/** The cast bar of a monster preparing to escape (not a skill: no casting pose). */
export const FLEE_CAST_ID = 'flee';

/**
 * One actor's attacks and skills in time order: `cast_start` opens a cast resolved by its next use_skill (or cast_fizzle),
 * `channel_start` one that lasts until its `channel_end` (it comes right after the use_skill).
 */
function actionsOf(battle: ArenaBattle, id: string, timeOf: (tick: number) => number): Action[] {
  const out: Action[] = [];
  let open: { tick: number; skillId: string; resolvesAtTick: number | null; channel?: true } | null = null;
  for (const e of battle.events) {
    if (e.actorId !== id && e.action !== 'tournament_restart') continue;
    if (e.action === 'cast_fizzle' || e.action === 'cast_interrupted' || e.action === 'channel_end' || e.action === 'ko' || e.action === 'tournament_restart' || e.action === 'flee_cancel' || e.action === 'flee_fail' || e.action === 'flee_success') {
      if (open && open.tick < e.tick) out.push({ startsAtMs: timeOf(open.tick), strikesAtMs: timeOf(e.tick), casts: true, strikes: false, skillId: open.skillId, attack: false, targetId: null, channel: open.channel });
      open = null;
      continue;
    }
    if (e.action === 'cast_start' || e.action === 'flee_start') {
      open = { tick: e.tick, skillId: e.action === 'flee_start' ? FLEE_CAST_ID : String(e.payload['skillId'] ?? ''), resolvesAtTick: Number.isFinite(Number(e.payload['resolvesAtTick'])) ? Number(e.payload['resolvesAtTick']) : null };
      continue;
    }
    if (e.action === 'channel_start') {
      open = { tick: e.tick, skillId: String(e.payload['skillId'] ?? ''), resolvesAtTick: Number(e.payload['endsAtTick']), channel: true };
      continue;
    }
    if (!STRIKES.has(e.action) || e.payload['reaction']) continue;
    const castFrom = e.action === 'use_skill' && open && open.tick < e.tick ? open : null;
    open = null;
    out.push({
      startsAtMs: timeOf(castFrom?.tick ?? e.tick), strikesAtMs: timeOf(e.tick), casts: !!castFrom, strikes: true,
      skillId: String(e.payload['skillId'] ?? castFrom?.skillId ?? ''), attack: e.action === 'attack', targetId: e.targetIds[0] ?? null,
      double: e.action === 'attack' && Array.isArray(e.payload['damageComponents']) && e.payload['damageComponents'].length > 1,
    });
  }
  // A cast still open at the end of the log (or of what is known) resolves at its announced tick.
  if (open && open.resolvesAtTick !== null) out.push({ startsAtMs: timeOf(open.tick), strikesAtMs: timeOf(open.resolvesAtTick), casts: true, strikes: false, skillId: open.skillId, attack: false, targetId: null, channel: open.channel });
  return out.sort((a, b) => a.strikesAtMs - b.strikesAtMs);
}

function frameOf(def: ArenaActorDef, pose: ArenaActorPose, nowMs: number, index: ActionIndex): ArenaActorFrame {
  const sunk = def.servantOf ? servantSunk(def, pose, nowMs) : 0;
  return sunk > 0 ? { ...actingFrame(def, pose, nowMs, index), exit: sunk } : actingFrame(def, pose, nowMs, index);
}

/** Where in its swing a weapon is held out in front of the body (greatsword-pose.ts), and how long it takes to get there from rest. */
const HELD_OUT = 0.18, HELD_OUT_MS = 300;
const SWING_MS = CLIP_SECONDS.Attack * 1000;
/**
 * Turns done `sinceMs` into a spin of `turnMs` each (vfx-recipes `spinMs`). It starts from rest, slows down after each blow and is at
 * full speed on the next, as a turn is complete.
 */
export function spinTurns(sinceMs: number, turnMs: number): number {
  const u = Math.max(0, sinceMs) / turnMs, rush = 0.5;
  return u < 1 ? (2 - rush) * u * u - (1 - rush) * u * u * u : u + rush * Math.sin(2 * Math.PI * u) / (2 * Math.PI);
}
/** The newest held skill that spins its caster: how far it turned, and where in its swing the weapon is. Null when it is over (its follow-through included). */
function spinAt(actions: Action[], nowMs: number): { rad: number; swing: number } | null {
  const last = actions.filter((a) => a.startsAtMs <= nowMs).pop();
  const turnMs = last?.channel ? skillVfx(last.skillId).spinMs : undefined;
  if (!last || !turnMs) return null;
  if (nowMs < last.strikesAtMs) return { rad: spinTurns(nowMs - last.startsAtMs, turnMs) * 2 * Math.PI, swing: HELD_OUT * Math.min(1, (nowMs - last.startsAtMs) / HELD_OUT_MS) };
  // The last blow carries the blade up and back to rest.
  const swing = HELD_OUT + (nowMs - last.strikesAtMs) / SWING_MS;
  return swing < 1 ? { rad: 0, swing } : null;
}

function actingFrame(def: ArenaActorDef, pose: ArenaActorPose, nowMs: number, index: ActionIndex): ArenaActorFrame {
  const { actions, swings } = index.actions.get(def.id)!;
  const casting = actions.find((a) => a.casts && a.startsAtMs <= nowMs && nowMs < a.strikesAtMs) ?? null;
  const cast: ArenaCastBar | null = casting && pose.deadAtMs === null ? { startedAtMs: casting.startsAtMs, endsAtMs: casting.strikesAtMs, skillId: casting.skillId, ...(casting.channel ? { empties: true } : {}) } : null;

  const base: AnimationState['base'] = pose.fleeing || pose.moving === 'dash' ? 'Sprint' : pose.moving === 'walk' ? 'Walk' : 'CombatIdle';
  if (pose.deadAtMs !== null && nowMs >= pose.deadAtMs) {
    return { ...pose, anim: { base: 'CombatIdle', oneShot: { clip: 'Dead', startedAtMs: pose.deadAtMs, speed: 1 } }, cast: null };
  }
  const anim: AnimationState = { base };
  // Shut in ice (vfx-recipes `body: 'block'`): standing as it was, nothing moves it.
  const iced = pose.effects?.find((e) => statusVfx(e.id)?.body === 'block');
  if (iced) return { ...pose, anim: { base: 'CombatIdle', freezeAtMs: iced.sinceMs }, cast };
  const spin = spinAt(actions, nowMs);
  const disabled = pose.statusSinceMs.stun ?? pose.statusSinceMs.sleep;
  if (disabled !== undefined) {
    anim.oneShot = { clip: 'Stun', startedAtMs: disabled, speed: 1 };
    anim.freezeAtMs = disabled;
  } else if (spin && (cast || !pose.moving)) {
    anim.oneShot = { clip: 'Attack', startedAtMs: nowMs - spin.swing * SWING_MS, speed: 1 };
  } else if (cast && cast.skillId !== FLEE_CAST_ID) {
    anim.cast = { startedAtMs: cast.startedAtMs, endsAtMs: cast.endsAtMs };
  } else if (!pose.fleeing) {
    const swing = currentSwing(swings, nowMs, def.kind === 'monster' && def.attackStyle !== 'bow');
    if (swing) anim.oneShot = { clip: 'Attack', startedAtMs: swing.startedAtMs, speed: swing.speed };
    // Bows and greatswords have their own attack poses; Double Strike is a dagger passive anyway.
    const ownStyle = def.attackStyle === 'bow' || def.look?.mainHandType === 'greatsword' || def.look?.offHandType === 'greatsword';
    const offHand = def.kind === 'character' && !ownStyle ? offHandStrikeAt(swings, nowMs) : null;
    if (offHand) anim.offHandStrike = offHand;
  }

  const hits = index.hits.get(def.id) ?? [];
  const hit = hits[lastAtOrBefore(hits, nowMs)];
  if (hit) {
    const clip: HitClip = def.kind === 'monster' || hit.tick % 2 === 0 ? 'Damage' : 'Damage2';
    const startedAtMs = hit.t;
    if (nowMs < startedAtMs + CLIP_SECONDS[clip] * 1000) anim.hit = { clip, startedAtMs };
  }
  return { ...pose, ...(spin?.rad && disabled === undefined ? { headingRad: (pose.headingRad ?? pose.facing * Math.PI / 2) + spin.rad } : {}), anim, cast };
}

/** Character rules (animation-state.ts): a melee swing starts on its hit, sped up to end before the next action; a bow shot opens early so the arrow lands on the hit. */
function characterSwings(actions: Action[], style: ArenaActorDef['attackStyle']): Swing[] {
  const draw = CLIP_SECONDS.Attack * BOW_RELEASE_FRACTION;
  return actions.filter((a) => a.strikes).map((strike) => {
    if (style === 'bow' && !strike.casts) {
      const previous = actions.filter((a) => a.strikesAtMs < strike.strikesAtMs).pop();
      const room = previous ? (strike.strikesAtMs - previous.strikesAtMs) / 1000 - ARROW_FLIGHT_SECONDS : Infinity;
      const speed = room < draw ? draw / Math.max(room, 0.05) : 1;
      return { startedAtMs: strike.strikesAtMs - (draw / speed + ARROW_FLIGHT_SECONDS) * 1000, speed, strikesAtMs: strike.strikesAtMs };
    }
    const next = actions.find((a) => a.startsAtMs > strike.strikesAtMs);
    const interval = next ? (next.startsAtMs - strike.strikesAtMs) / 1000 : Infinity;
    return { startedAtMs: strike.strikesAtMs, speed: interval < CLIP_SECONDS.Attack ? CLIP_SECONDS.Attack / interval : 1, strikesAtMs: strike.strikesAtMs, double: strike.double };
  }).map(shot => ({ ...shot, endsAtMs: shot.startedAtMs + CLIP_SECONDS.Attack / shot.speed * 1000 }));
}

/**
 * Monster rules (monster-animation-state.ts): the swing leads its hit by MONSTER_ATTACK_LEAD_MS (never
 * before the previous action) and the blow sits at MONSTER_IMPACT_FRACTION of the window. Expressed as an
 * Attack one-shot whose window is [startedAtMs, startedAtMs + Attack/speed]; MonsterModel maps it onto
 * the species' own clip. Bow monsters shoot like characters.
 */
function monsterSwings(actions: Action[], battleStartMs: number, def: ArenaActorDef): Swing[] {
  // A species that throws or spits lets go when its projectile leaves.
  const flight = basicAttackLeadMs(def);
  let previousImpact = battleStartMs;
  const swings: Swing[] = [];
  for (const a of actions) {
    if (a.strikes && !a.casts) {
      const release = a.attack ? Math.max(a.strikesAtMs - flight, previousImpact) : a.strikesAtMs;
      const start = Math.max(release - MONSTER_ATTACK_LEAD_MS, previousImpact);
      const lead = Math.max(50, release - start);
      const startedAtMs = release - lead;
      const endsAtMs = release + lead * (1 - MONSTER_IMPACT_FRACTION) / MONSTER_IMPACT_FRACTION;
      swings.push({ startedAtMs, endsAtMs, speed: CLIP_SECONDS.Attack / Math.max(0.05, (endsAtMs - startedAtMs) / 1000), strikesAtMs: a.strikesAtMs });
    }
    previousImpact = a.strikesAtMs;
  }
  return swings;
}

/**
 * Double Attack: the off-hand strike of the newest double swing whose window holds `now`. It follows
 * its swing by DOUBLE_STRIKE_DELAY_MS (at the swing's speed) and is sped up to end with the swing,
 * so both strikes fit the attack window. AttackOff is cut from the Attack clip: CLIP_SECONDS.Attack
 * is its length too.
 */
function offHandStrikeAt(swings: Swing[], nowMs: number): { startedAtMs: number; speed: number } | null {
  for (let i = swings.length - 1; i >= 0; --i) {
    const swing = swings[i];
    if (swing.startedAtMs > nowMs) continue;
    if (nowMs >= swing.endsAtMs) break; // character swings do not overlap: older ones ended earlier
    if (!swing.double) return null;
    const startedAtMs = swing.startedAtMs + DOUBLE_STRIKE_DELAY_MS / swing.speed;
    if (nowMs < startedAtMs) return null;
    return { startedAtMs, speed: (CLIP_SECONDS.Attack * 1000) / (swing.endsAtMs - startedAtMs) };
  }
  return null;
}

function currentSwing(swings: Swing[], nowMs: number, overlapping: boolean): Swing | null {
  for (let i = swings.length - 1; i >= 0; --i) {
    const swing = swings[i];
    if (swing.startedAtMs > nowMs) continue;
    if (nowMs < swing.endsAtMs) return swing;
    if (!overlapping) break;
  }
  return null;
}

/** What its target loses to a blow: a guard's part (Guardian Link) has its own number, over the guard. */
const taken = (p: ArenaEvent['payload']): number => Math.floor(Number(p['damage'])) - Number(p['shared'] ?? 0);

/** Every floating number of the battle, in time order. */
function allFeedback(battle: ArenaBattle, timeOf: (tick: number) => number): ArenaFeedback[] {
  const team = new Map(battle.actors.map((a) => [a.id, a.team]));
  const out: ArenaFeedback[] = [];
  const shrugged = new Set<string>();
  battle.events.forEach((e: ArenaEvent, index) => {
    const atMs = timeOf(e.tick);
    const p = e.payload ?? {};
    // Lifesteal names the foe it came from; the life goes to who struck.
    const targetId = e.action === 'lifesteal' ? e.actorId : e.targetIds[0] ?? e.actorId;
    const own = team.get(targetId) === 'a';
    const key = `${e.tick}:${index}:${targetId}`;
    if (DOT.has(e.action) && Number(p['damage'] ?? 0) > 0) {
      const status = String(p['statusId'] ?? '');
      const style = damageFeedbackStyle({ action: 'status_damage', status });
      out.push({ key, targetId, atMs, text: String(taken(p)), style, flash: battle.tournament && !['burn','poison'].includes(status) ? 'white' : flashColor({ action: e.action, status }, own) });
    } else if (e.action === 'cast_interrupted' || e.action === 'flee_cancel' || channelInterrupted(e)) {
      out.push({ key, targetId: e.actorId, atMs, text: 'Interrupted!', style: 'miss', flash: null });
    } else if (e.action === 'immune') {
      // Once per blow, whatever the number of things it shrugs off.
      const once = `${e.tick}:${targetId}`;
      if (!shrugged.has(once)) out.push({ key, targetId, atMs, text: 'Immune', style: 'miss', flash: null });
      shrugged.add(once);
    } else if (DAMAGING.has(e.action) && p['hit'] === false) {
      out.push({ key, targetId, atMs, text: p['parried'] ? 'Parry!' : p['reason'] === 'too_healthy' ? 'Too healthy!' : 'Miss', style: 'miss', flash: null });
    } else if (DAMAGING.has(e.action) && p['immune'] === true) {
      out.push({ key, targetId, atMs, text: 'Immune', style: 'miss', flash: null });
    } else if (DAMAGING.has(e.action) && Number(p['damage'] ?? 0) > 0) {
      const style: DamageFeedbackStyle = battle.tournament ? (p['crit'] === true ? 'critical' : 'monster-damage') : own ? 'character-damage' : p['crit'] === true ? 'critical' : 'monster-damage';
      out.push({ key, targetId, atMs, text: String(taken(p)), style, flash: battle.tournament ? 'white' : flashColor({ action: e.action, crit: p['crit'] === true }, own) });
    } else if (Number(p['healAmount'] ?? 0) > 0) {
      out.push({ key, targetId, atMs, text: `+${Math.floor(Number(p['healAmount']))}`, style: 'heal', flash: null });
    }
    // SP restored by an item, a moment after the HP when it gives both.
    if (e.action === 'use_item' && Number(p['spGain'] ?? 0) > 0) {
      out.push({ key: `${key}:sp`, targetId, atMs: atMs + (Number(p['healAmount'] ?? 0) > 0 ? SP_NUMBER_DELAY_MS : 0), text: `+${Math.floor(Number(p['spGain']))} SP`, style: 'sp', flash: null });
    }
  });
  return out.sort((a, b) => a.atMs - b.atMs);
}

/** The numbers on screen at `now` (shown for ARENA_FEEDBACK_MS after they appear). */
function feedbackAt(all: ArenaFeedback[], nowMs: number): ArenaFeedback[] {
  let lo = 0, hi = all.length - 1, last = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (all[mid].atMs <= nowMs) { last = mid; lo = mid + 1; } else hi = mid - 1; }
  const out: ArenaFeedback[] = [];
  for (let i = last; i >= 0 && nowMs - all[i].atMs < ARENA_FEEDBACK_MS; i--) out.unshift(all[i]);
  return out;
}
