/** A frame longer than this missed a 60 Hz refresh. */
const SLOW_FRAME_MS = 21;
/** Longer gaps are a hidden tab or a loading stall, not the drawing speed. */
const STALL_MS = 250;
const WINDOW_MS = 2000;
/** This share of slow frames, for this many windows in a row, asks for fewer pixels. */
const SLOW_SHARE = 0.25;
const SLOW_WINDOWS = 3;
const STEP = 0.75;
/** On a 1× screen this brings the full-width canvas back to about the pixels of the old, smaller one. */
const FLOOR = 0.75;

interface Learned { ratio: number; stopped: boolean }
/** What each kind of scene learned in this page load: a scene is rebuilt on every switch of view. */
const learned = new Map<string, Learned>();

/**
 * Pixel ratio of a 3D canvas that lowers itself on a machine that cannot keep
 * up with the canvas' size, and stays sharp everywhere else. If a step does not
 * make the frames shorter (a 30 Hz screen, a busy processor), it is undone and
 * no other is tried.
 */
export class AdaptiveResolution {
  private lastAt: number | null = null;
  private frames = 0;
  private slow = 0;
  private span = 0;
  private slowWindows = 0;
  private stopped = false;
  private before: { ratio: number; frameMs: number } | null = null;

  constructor(public ratio: number, private readonly kind?: string) {
    const known = kind ? learned.get(kind) : undefined;
    if (known) { this.ratio = Math.min(ratio, known.ratio); this.stopped = known.stopped; }
  }

  /** Call once per drawn frame, before drawing; returns the new ratio when it changes. */
  frame(at: number): number | null {
    const dt = this.lastAt === null ? 0 : at - this.lastAt;
    this.lastAt = at;
    if (this.stopped || dt <= 0 || dt > STALL_MS) return null;
    this.frames++;
    this.span += dt;
    if (dt > SLOW_FRAME_MS) this.slow++;
    if (this.span < WINDOW_MS) return null;
    const share = this.slow / this.frames, frameMs = this.span / this.frames;
    this.frames = this.slow = this.span = 0;
    if (share < SLOW_SHARE) { this.slowWindows = 0; this.before = null; return null; }
    if (++this.slowWindows < SLOW_WINDOWS) return null;
    this.slowWindows = 0;
    if (this.before && frameMs > this.before.frameMs * 0.95) return this.set(this.before.ratio, true);
    this.before = null; // it helped: later loads are not compared with that moment
    if (this.ratio <= FLOOR) return null;
    this.before = { ratio: this.ratio, frameMs };
    return this.set(Math.max(FLOOR, this.ratio * STEP), false);
  }

  private set(ratio: number, stopped: boolean): number {
    this.ratio = ratio;
    this.stopped = stopped;
    if (this.kind) learned.set(this.kind, { ratio, stopped });
    return ratio;
  }
}
