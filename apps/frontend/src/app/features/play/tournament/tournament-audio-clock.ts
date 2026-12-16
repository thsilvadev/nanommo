import type { ArenaEvent } from '../arena/arena.types';

/** How late a battle sound may still play: the stands' rule for a cheer (a hidden tab ticks only ~1/s). */
export const TOURNAMENT_AUDIO_LATE_MS = 1_500;

/**
 * The one cursor of the match's sounds, driven by a timer rather than the drawing: each event is handed once, at
 * its time, and dropped once it is more than 1.5 s old (a sound missed while away is skipped, not played late).
 */
export class TournamentAudioClock {
  private battleId: string | null = null;
  private timing = { startAtMs: 0, tickMs: 500 };
  private untilMs = -Infinity;

  /** Follow this battle; another id starts over, the same one keeps its place. */
  reset(battleId: string, timing: { startAtMs: number; tickMs: number } = this.timing): void {
    this.timing = { startAtMs: timing.startAtMs, tickMs: timing.tickMs };
    if (this.battleId === battleId) return;
    this.battleId = battleId;
    this.untilMs = -Infinity;
  }

  due(events: ReadonlyArray<ArenaEvent>, nowMs: number): ArenaEvent[] {
    const after = this.untilMs;
    if (nowMs <= after) return [];
    this.untilMs = nowMs;
    const { startAtMs, tickMs } = this.timing;
    return events.filter(event => {
      const at = startAtMs + event.tick * tickMs;
      return at > after && at <= nowMs && nowMs - at <= TOURNAMENT_AUDIO_LATE_MS;
    });
  }
}
