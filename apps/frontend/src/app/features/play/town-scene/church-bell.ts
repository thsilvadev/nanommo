/**
 * Sierra's church bell: at the top of every hour it strikes once per hour of the clock (12-hour dial, 0 h → 12),
 * on Brasília time from the server clock, so every client hears the same strikes at the same moment.
 * Pure functions of the time: the pose and the strike instants are derived, never stored.
 */

export const CHURCH_BELL_TIME_ZONE = 'America/Sao_Paulo';
/** One full swing per strike; the clapper hits at the far end of each swing. */
export const CHURCH_BELL_STRIKE_MS = 2600;
/** Swing amplitude (radians) while ringing. */
export const CHURCH_BELL_AMPLITUDE = 0.55;
/** After the last strike the swing dies away over about this long. */
export const CHURCH_BELL_SETTLE_MS = 3000;
/** A strike heard later than this (a tab coming back, a slow frame) is skipped instead of played late. */
export const CHURCH_BELL_LATE_MS = 1000;

const HOUR_MS = 3_600_000;
let hourFormat: Intl.DateTimeFormat | null = null;

/** Hour of the day (0..23) on Brasília time. */
export function brasiliaHour(nowMs: number): number {
  hourFormat ??= new Intl.DateTimeFormat('en-US', { timeZone: CHURCH_BELL_TIME_ZONE, hour: 'numeric', hourCycle: 'h23' });
  const part = hourFormat.formatToParts(new Date(nowMs)).find(p => p.type === 'hour');
  // Fallback without the zone database: Brasília has kept UTC−3 all year since 2019.
  const hour = part ? Number(part.value) : new Date(nowMs - 3 * HOUR_MS).getUTCHours();
  return hour % 24;
}

/** Strikes for an hour of the day: 12-hour dial, midnight and noon both 12. */
export function churchStrikeCount(hour: number): number {
  return hour % 12 || 12;
}

/** Brasília is a whole number of hours off UTC, so its hours start with UTC's. */
function hourStart(nowMs: number): number {
  return Math.floor(nowMs / HOUR_MS) * HOUR_MS;
}

/** Instant of strike `k` (0-based) within the hour that starts at `start`. */
function strikeAt(start: number, k: number): number {
  return start + k * CHURCH_BELL_STRIKE_MS + CHURCH_BELL_STRIKE_MS / 4;
}

/** The bell's swing angle (radians) at a moment: still outside the ringing, which starts on the hour. */
export function churchBellAngle(nowMs: number): number {
  const start = hourStart(nowMs);
  const strikes = churchStrikeCount(brasiliaHour(nowMs));
  const t = nowMs - start;
  const ringing = strikes * CHURCH_BELL_STRIKE_MS;
  const swing = Math.sin((2 * Math.PI * t) / CHURCH_BELL_STRIKE_MS);
  if (t <= ringing) return CHURCH_BELL_AMPLITUDE * swing;
  const after = t - ringing;
  if (after >= CHURCH_BELL_SETTLE_MS * 2) return 0;
  return CHURCH_BELL_AMPLITUDE * swing * Math.exp((-3 * after) / CHURCH_BELL_SETTLE_MS);
}

/**
 * Strikes whose instant falls in (fromMs, toMs], as { strike (1-based), of }, skipping any older than
 * CHURCH_BELL_LATE_MS at `toMs`. Spans at most the current and the previous hour (a frame is never longer).
 */
export function churchStrikesBetween(fromMs: number, toMs: number): Array<{ strike: number; of: number }> {
  if (!(toMs > fromMs)) return [];
  const out: Array<{ strike: number; of: number }> = [];
  for (const start of new Set([hourStart(fromMs), hourStart(toMs)])) {
    const of = churchStrikeCount(brasiliaHour(start));
    for (let k = 0; k < of; k++) {
      const at = strikeAt(start, k);
      if (at > fromMs && at <= toMs && toMs - at <= CHURCH_BELL_LATE_MS) out.push({ strike: k + 1, of });
    }
  }
  return out;
}
