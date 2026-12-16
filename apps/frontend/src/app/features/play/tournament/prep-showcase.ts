/**
 * The preparation showcase: while teams set up their builds, the two boxes beside the chat show the
 * 40 drawn fighters, 20 per box, 5 s each, doing a pre-fight routine. Driven by the preparation
 * deadline, so every spectator sees the same fighter at the same moment. Pure (no three.js).
 */
import type { HandWeaponType, VisibleEquipment } from '@nanommo/shared';
import type { AnimationState } from '../../../shared/character-animation/animation-state';
import { portraitEquipment, portraitHandTypes } from '../character-portrait';

export const SHOWCASE_SLOT_MS = 5_000;
/** Matches TOURNAMENT_PREPARATION_MS (apps/api tournament.service.ts). */
export const PREPARATION_MS = 100_000;
/** The routines below are written for a 10 s slot and squeezed into SHOWCASE_SLOT_MS. */
const ROUTINE_SCALE = SHOWCASE_SLOT_MS / 10_000;
/** Mastery categories with a weapon to show (shields and runes are off-hand only). */
const SHOWN_CATEGORIES = new Set(['sword', 'greatsword', 'dagger', 'bow', 'staff', 'rod']);
const BLADES = new Set<HandWeaponType>(['sword', 'greatsword', 'dagger']);

export interface ShowcaseFighter {
  id: string; name: string; team: string; kind?: string;
  /** Highest mastery categories (always public). */
  main?: string[];
  look?: { appearance?: unknown; sex?: string; heightCm?: number; dominantHand?: 'right' | 'left' } | null;
  /** Only an ally's build is public during preparation. */
  gear?: ReadonlyArray<{ slot: string; itemId: string; instanceData?: unknown }>;
  /** An opponent's gear as drawn (bare ids), sent only while their build is hidden. */
  showcaseGear?: ReadonlyArray<{ slot: string; itemId: string }>;
}

/** Left: the fighters of the first four teams; right: the last four (bracket colour order). Idle Lords are not drawn. */
export function showcaseSides<F extends ShowcaseFighter>(roster: readonly F[], colors: readonly string[]): [F[], F[]] {
  const of = (teams: readonly string[]) => teams.flatMap((team) => roster.filter((fighter) => fighter.team === team));
  return [of(colors.slice(0, 4)), of(colors.slice(4, 8))];
}

/** Which of `count` fighters is on show, and when their slot began. Past the deadline it stays on the last slot. */
export function showcaseIndex(count: number, deadlineMs: number, nowMs: number): { index: number; slotStartMs: number } {
  if (count <= 0) return { index: -1, slotStartMs: nowMs };
  const startMs = deadlineMs - PREPARATION_MS;
  const slot = Math.max(0, Math.min(PREPARATION_MS / SHOWCASE_SLOT_MS - 1, Math.floor((nowMs - startMs) / SHOWCASE_SLOT_MS)));
  return { index: slot % count, slotStartMs: startMs + slot * SHOWCASE_SLOT_MS };
}

/** What the model wears: an ally's real build, else an opponent's draw-time gear; otherwise only a plain weapon of the fighter's main mastery. */
export function showcaseLoadout(fighter: ShowcaseFighter, item: (id: string) => { weaponType?: string } | undefined):
  { equipment: VisibleEquipment; hands: { main: HandWeaponType | null; off: HandWeaponType | null }; weapon: HandWeaponType | null } {
  const worn = fighter.gear?.length ? fighter.gear : fighter.showcaseGear?.length ? fighter.showcaseGear : null;
  if (worn) {
    const hands = portraitHandTypes(worn, item);
    return { equipment: portraitEquipment(worn), hands, weapon: hands.main };
  }
  const category = (fighter.main ?? []).find((c) => SHOWN_CATEGORIES.has(c));
  if (!category) return { equipment: {}, hands: { main: null, off: null }, weapon: null };
  const id = `equip_${category}_t1`;
  const type = (item(id)?.weaponType ?? category) as HandWeaponType;
  return { equipment: { mainHand: id }, hands: { main: type, off: null }, weapon: type };
}

/** A warm-up (scripted over 10 s, squeezed into one slot) from `slotStartMs`: sharpening and practice swings, warming up a staff, testing a bow, or a little dance. */
export function prefightRoutine(weapon: HandWeaponType | null, slotStartMs: number, seed: number): (nowMs: number) => AnimationState {
  const loopOffsetMs = (seed * 997) % 4000;
  const at = (ms: number) => slotStartMs + ms * ROUTINE_SCALE;
  const quick = 1 / Math.max(ROUTINE_SCALE, 0.65);
  const swing = (t: number, starts: number[], speed = quick) => {
    const start = starts.filter((s) => t >= at(s) && t < at(s) + 1533 / speed).pop();
    return start === undefined ? undefined : { clip: 'Attack' as const, startedAtMs: at(start), speed };
  };
  if (weapon && BLADES.has(weapon)) {
    return (t) => t < at(4000)
      ? { base: 'Idle', loopOffsetMs, oneShot: { clip: 'Gather', startedAtMs: slotStartMs, speed: 1.3 * quick } }
      : { base: 'CombatIdle', loopOffsetMs, oneShot: swing(t, [5000, 7600]) };
  }
  if (weapon === 'staff' || weapon === 'rod') {
    return (t) => t >= at(1500) && t < at(6000)
      ? { base: 'Idle', loopOffsetMs, cast: { startedAtMs: at(1500), endsAtMs: at(6000) } }
      : { base: t < at(1500) ? 'Idle' : 'CombatIdle', loopOffsetMs };
  }
  if (weapon === 'bow') return (t) => ({ base: 'CombatIdle', loopOffsetMs, oneShot: swing(t, [2500, 6500]) });
  return (t) => ({ base: t < at(5000) ? 'Idle' : 'Dance', loopOffsetMs });
}
