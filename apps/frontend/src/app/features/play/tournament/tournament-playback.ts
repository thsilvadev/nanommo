import { ARROW_FLIGHT_SECONDS, BOW_RELEASE_FRACTION, CLIP_SECONDS } from '../../../shared/character-animation/animation-state';
import { ARENA_FEEDBACK_MS } from '../arena/arena-actions';
import type { ArenaEvent } from '../arena/arena.types';

export const TOURNAMENT_POLL_MS = 850;
/** While the socket streams the match, the view is only polled for what is the viewer's own (wager, balance). */
export const TOURNAMENT_LIVE_POLL_MS = 5_000;
const BOW_LEAD_MS = Math.ceil((CLIP_SECONDS.Attack * BOW_RELEASE_FRACTION + ARROW_FLIGHT_SECONDS) * 1000);
const CLOCK_NOISE_MS = 250;
const DEATH_TAIL_MS = Math.ceil(CLIP_SECONDS.Dead * 1000);

/** A delayed projection of the published log. The delay leaves room to draw a bow before its hit is revealed. */
export class TournamentPlayback {
  events: ArenaEvent[] = [];
  throughTick = -1;
  feedbackAfter = -Infinity;
  private offset = 0;
  private frameAt: number;
  private nextFeedback = 0;
  private suppress = true;
  private restingSince: number | null = null;

  constructor(readonly startAt: number, readonly endAt: number, readonly tickMs: number) {
    this.frameAt = startAt;
  }

  receive(through: number, events: ArenaEvent[], serverNow: number, sentAt: number, receivedAt: number): void {
    if (through < this.throughTick) return;
    const measuredOffset = serverNow - receivedAt + Math.min(CLOCK_NOISE_MS, (receivedAt - sentAt) / 2);
    if (Number.isFinite(measuredOffset) && (this.throughTick === -1 || Math.abs(measuredOffset - this.offset) >= CLOCK_NOISE_MS)) {
      this.offset = measuredOffset;
    }
    const fresh = events.filter(event => event.tick > this.throughTick && event.tick <= through);
    if (fresh.length) this.events = [...this.events, ...fresh];
    this.throughTick = through;
  }

  /**
   * A slice of the log from the socket stream, published after tick `from`. False when it starts past what this
   * playback holds (a slice was missed): the caller refetches the view instead of leaving a hole.
   */
  append(from: number, through: number, events: ArenaEvent[]): boolean {
    if (through <= this.throughTick) return true;
    if (from > this.throughTick) return false;
    const fresh = events.filter(event => event.tick > this.throughTick && event.tick <= through);
    if (fresh.length) this.events = [...this.events, ...fresh];
    this.throughTick = through;
    return true;
  }

  now(localNow: number): number {
    const desired = localNow + this.offset - (TOURNAMENT_POLL_MS + this.tickMs + BOW_LEAD_MS + 250);
    const published = this.startAt + this.throughTick * this.tickMs;
    const horizon = published >= this.endAt
      ? this.endAt + DEATH_TAIL_MS
      : published + this.tickMs - BOW_LEAD_MS - 1;
    this.frameAt = Math.max(this.frameAt, Math.min(desired, horizon));
    return this.frameAt;
  }

  suppressOnNextFrame(): void { this.suppress = true; }

  /** History drives pose and resources on every frame. Only recent newly crossed events can make sound. */
  feedback(now: number): ArenaEvent[] {
    const suppress = this.suppress;
    if (suppress) {
      this.feedbackAfter = now;
      this.suppress = false;
    }
    const due: ArenaEvent[] = [];
    for (; this.nextFeedback < this.events.length; ++this.nextFeedback) {
      const event = this.events[this.nextFeedback];
      const at = this.startAt + event.tick * this.tickMs;
      if (at > now) break;
      if (!suppress && at > this.feedbackAfter && now - at < ARENA_FEEDBACK_MS) due.push(event);
    }
    return due;
  }

  /**
   * The clock of the 3D scene: the match's clock while it plays, then running on from the end (the fighters rest and
   * the stands cheer while the result shows) instead of holding the last frame. The match clock, the sounds and the
   * lines stay on `now`, which stops at the end.
   */
  sceneNow(localNow: number): number {
    const now = this.now(localNow);
    if (now < this.endAt + DEATH_TAIL_MS) { this.restingSince = null; return now; }
    this.restingSince ??= localNow;
    return now + Math.max(0, localNow - this.restingSince);
  }

  finished(localNow: number): boolean {
    return this.now(localNow) >= this.endAt + DEATH_TAIL_MS;
  }
}
