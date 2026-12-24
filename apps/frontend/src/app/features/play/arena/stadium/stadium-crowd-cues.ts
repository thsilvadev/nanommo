/**
 * The tournament crowd's reactions, from the battle events crossing the screen: a cheer on a critical hit,
 * a roar at a kill, a gasp at an area attack or a bomb from the stands blowing up (at most one reaction every 1.2 s; a kill always gets one),
 * and a team cheer every 15–30 s, seeded by the battle so every spectator hears the same side. Pure.
 */
import { stadiumRandom } from './stadium-layout';

export type CrowdCue = 'crit' | 'ko' | 'aoe';
type CueEvent = { action: string; actorId: string; payload?: Record<string, unknown> | object };

const REACTION_GAP_MS = 1200;
/** The area skills the crowd gasps at, and when: as the cast starts, as the skill lands, or both. */
const AREA_SKILLS: Readonly<Record<string, readonly string[]>> = { fire_blast: ['cast_start'], heavy_swing: ['cast_start', 'use_skill'], blizzard: ['use_skill'], arrow_rain: ['cast_start'], whirlwind: ['use_skill'], earthbreaker: ['cast_start', 'use_skill'] };
const RANK: Record<CrowdCue, number> = { ko: 3, aoe: 2, crit: 1 };

export class StadiumCrowdCues {
  private lastAt = -Infinity;

  /** The reaction to play for these events (null: none, or too soon after the last one). */
  onEvents(events: ReadonlyArray<CueEvent>, nowMs: number): CrowdCue | null {
    let cue: CrowdCue | null = null;
    for (const event of events) {
      const p = (event.payload ?? {}) as Record<string, unknown>;
      const found: CrowdCue | null = event.action === 'ko' ? 'ko'
        : AREA_SKILLS[String(p['skillId'])]?.includes(event.action)
          || event.action === 'tournament_bomb_blast' ? 'aoe'
        : p['crit'] === true && p['hit'] !== false ? 'crit' : null;
      if (found && (!cue || RANK[found] > RANK[cue])) cue = found;
    }
    if (!cue || (cue !== 'ko' && nowMs - this.lastAt < REACTION_GAP_MS)) return null;
    this.lastAt = nowMs;
    return cue;
  }
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** When each team's fans cheer (ms into the battle), up to `untilMs`. */
export function crowdSwells(battleId: string, untilMs: number): Array<{ atMs: number; side: 'a' | 'b' }> {
  const random = stadiumRandom(hash('swell:' + battleId));
  const out: Array<{ atMs: number; side: 'a' | 'b' }> = [];
  for (let at = 8_000 + Math.floor(random() * 7_000); at < untilMs; at += 15_000 + Math.floor(random() * 15_001)) {
    out.push({ atMs: at, side: random() < 0.5 ? 'a' : 'b' });
  }
  // Both sides get their moment in a long enough fight.
  if (out.length > 2 && out.every((s) => s.side === out[0].side)) out[1].side = out[0].side === 'a' ? 'b' : 'a';
  return out;
}

const SWELL_RISE_MS = 400, SWELL_HOLD_MS = 5_000, SWELL_FALL_MS = 1_000;

/** How hard a side's fans are cheering `elapsedMs` into the battle (0..1). */
export function swellLevel(swells: ReadonlyArray<{ atMs: number; side: 'a' | 'b' }>, elapsedMs: number, side: 'a' | 'b'): number {
  let level = 0;
  for (const swell of swells) {
    if (swell.side !== side) continue;
    const t = elapsedMs - swell.atMs;
    if (t < 0) break;
    const v = t < SWELL_RISE_MS ? t / SWELL_RISE_MS : t < SWELL_RISE_MS + SWELL_HOLD_MS ? 1 : Math.max(0, 1 - (t - SWELL_RISE_MS - SWELL_HOLD_MS) / SWELL_FALL_MS);
    level = Math.max(level, v);
  }
  return level;
}
