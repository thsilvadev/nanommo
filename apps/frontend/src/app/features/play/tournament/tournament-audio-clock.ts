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
  /** NaN until the first `due()` of this battle, which only sets the cursor. */
  private untilMs = Number.NaN;

  /**
   * Follow this battle; another id starts over, the same one keeps its place. Starting over means "from now on":
   * the first `due()` after a new id only marks the time, so opening the page mid-match plays nothing old.
   */
  reset(battleId: string, timing: { startAtMs: number; tickMs: number } = this.timing): void {
    this.timing = { startAtMs: timing.startAtMs, tickMs: timing.tickMs };
    if (this.battleId === battleId) return;
    this.battleId = battleId;
    this.untilMs = Number.NaN;
  }

  /**
   * The events whose time has come since the last call. `events` is the match log, in tick order (append-only), so it
   * is read backwards from its end and stops at the first event already handed or too old: no copy of the whole log.
   * `extra` (the bomb blasts, a short list) is read whole and handed after the log's events.
   */
  due(events: ReadonlyArray<ArenaEvent>, nowMs: number, extra: ReadonlyArray<ArenaEvent> = []): ArenaEvent[] {
    const after = this.untilMs;
    if (Number.isNaN(after)) {
      this.untilMs = nowMs;
      return [];
    }
    if (nowMs <= after) return [];
    this.untilMs = nowMs;
    const { startAtMs, tickMs } = this.timing;
    const fresh = (event: ArenaEvent) => {
      const at = startAtMs + event.tick * tickMs;
      return at > after && nowMs - at <= TOURNAMENT_AUDIO_LATE_MS;
    };
    const fromLog: ArenaEvent[] = [];
    for (let index = events.length - 1; index >= 0; index--) {
      const event = events[index];
      if (startAtMs + event.tick * tickMs > nowMs) continue;
      if (!fresh(event)) break;
      fromLog.push(event);
    }
    fromLog.reverse();
    return [...fromLog, ...extra.filter(event => startAtMs + event.tick * tickMs <= nowMs && fresh(event))];
  }
}
