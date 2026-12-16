import { Injectable, NgZone, OnDestroy, inject, signal } from '@angular/core';

const RAINWAVE_URL = 'https://rainwave.cc/api4/info?sid=1';
const REQUEST_TIMEOUT_MS = 8_000;
const MIN_POLL_MS = 10_000;
const MAX_POLL_MS = 60_000;

/** "album - title" and when the song ends, from Rainwave's `info` payload; null for anything unexpected. */
export function parseRainwave(json: unknown): { text: string; endsAtMs: number } | null {
  const sched = (json as { sched_current?: { end?: unknown; songs?: Array<{ title?: unknown; albums?: Array<{ name?: unknown }> }> } } | null)?.sched_current;
  const song = sched?.songs?.[0];
  const title = typeof song?.title === 'string' ? song.title.trim() : '';
  const album = song?.albums?.[0]?.name;
  const end = Number(sched?.end);
  if (!title || typeof album !== 'string' || !album.trim() || !Number.isFinite(end) || end <= 0) return null;
  return { text: `${album.trim()} - ${title}`, endsAtMs: end * 1000 };
}

/** Next poll: just after the song ends, never sooner than 10 s nor later than 60 s. */
export function nextPollDelayMs(endsAtMs: number | null, nowMs: number): number {
  if (endsAtMs === null) return MAX_POLL_MS;
  return Math.min(MAX_POLL_MS, Math.max(MIN_POLL_MS, endsAtMs + 2000 - nowMs));
}

/** What the radio is playing. Provided by the tournament page: polls only between start() and stop(); any failure just hides the ticker. */
@Injectable()
export class NowPlayingService implements OnDestroy {
  readonly track = signal<string | null>(null);
  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private abort: AbortController | null = null;
  private readonly zone = inject(NgZone);

  /** The timers and the fetch run outside Angular's zone: writing the signal is all the page needs to update. */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.zone.runOutsideAngular(() => void this.poll());
  }

  stop(): void {
    this.running = false;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.abort?.abort();
    this.abort = null;
    this.track.set(null);
  }

  ngOnDestroy(): void { this.stop(); }

  private async poll(): Promise<void> {
    const abort = new AbortController();
    this.abort = abort;
    const killer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
    let parsed: { text: string; endsAtMs: number } | null = null;
    try {
      const response = await fetch(RAINWAVE_URL, { signal: abort.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (response.ok) parsed = parseRainwave(await response.json());
    } catch { parsed = null; } finally { clearTimeout(killer); }
    if (!this.running || this.abort !== abort) return;
    this.track.set(parsed?.text ?? null);
    this.timer = setTimeout(() => void this.poll(), nextPollDelayMs(parsed?.endsAtMs ?? null, Date.now()));
  }
}
