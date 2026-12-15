/** What the save indicator shows. */
export type AutosaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

/**
 * Batches edits into few saves: every change calls `schedule()`; the save goes out once the edits pause for
 * `debounceMs` (or `maxWaitMs` after the first unsent change, so a long burst still saves). One request at a
 * time: changes made while one is in flight go out together right after it. `send` reads the current state when
 * it runs, so a batch always carries the latest edits. A failed save waits for the next change (or `flush()`)
 * instead of retrying on its own, so a rejected setup never hammers the server.
 */
export class AutosaveQueue {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private firstChangeAt: number | null = null;
  private inFlight: Promise<void> | null = null;
  private dirty = false;
  private disposed = false;
  private _status: AutosaveStatus = 'idle';

  constructor(
    private readonly send: () => Promise<void>,
    private readonly onStatus: (status: AutosaveStatus) => void = () => undefined,
    private readonly debounceMs = 700,
    private readonly maxWaitMs = 2500,
    private readonly now: () => number = () => Date.now(),
  ) {}

  get status(): AutosaveStatus { return this._status; }
  /** Unsent or in-flight changes (the polling refresh must not overwrite them). */
  get busy(): boolean { return this.dirty || this.inFlight !== null; }

  schedule(): void {
    if (this.disposed) return;
    this.dirty = true;
    this.firstChangeAt ??= this.now();
    this.setStatus(this.inFlight ? 'saving' : 'pending');
    if (this.inFlight) return; // goes out when the current request settles
    this.arm();
  }

  /** Sends whatever is pending now and resolves once nothing is left (for the padlock, or leaving the page). */
  async flush(): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    while (!this.disposed && (this.inFlight || this.dirty)) {
      if (this.inFlight) await this.inFlight.catch(() => undefined);
      else await this.run();
      if (this._status === 'error') throw new Error('save failed');
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private arm(): void {
    if (this.timer) clearTimeout(this.timer);
    const waited = this.now() - (this.firstChangeAt ?? this.now());
    this.timer = setTimeout(() => { this.timer = null; void this.run().catch(() => undefined); }, Math.max(0, Math.min(this.debounceMs, this.maxWaitMs - waited)));
  }

  private run(): Promise<void> {
    if (this.inFlight || !this.dirty || this.disposed) return this.inFlight ?? Promise.resolve();
    this.dirty = false;
    this.firstChangeAt = null;
    this.setStatus('saving');
    const request = this.send().then(
      () => { this.inFlight = null; this.afterSettle(true); },
      (error) => { this.inFlight = null; this.afterSettle(false); throw error; },
    );
    this.inFlight = request;
    return request;
  }

  private afterSettle(ok: boolean): void {
    if (this.disposed) return;
    if (!ok) { this.setStatus('error'); return; }
    if (this.dirty) { this.firstChangeAt ??= this.now(); this.setStatus('pending'); this.arm(); return; }
    this.setStatus('saved');
  }

  private setStatus(status: AutosaveStatus): void {
    if (this._status === status) return;
    this._status = status;
    this.onStatus(status);
  }
}

/** Locale key for the save indicator. */
export function autosaveLabel(status: AutosaveStatus): string {
  switch (status) {
    case 'pending': case 'saving': return 'Saving…';
    case 'saved': return 'All changes saved';
    case 'error': return 'Not saved. Change something to try again.';
    default: return 'Changes save automatically';
  }
}
