/**
 * Dev-only performance readout of the town scene: `?townPerf=1` shows fps
 * (1 s average), draw calls, triangles and drawn/total characters over the
 * scene. The meter alone also serves the screenshot harness (`--perf`).
 * Production builds never read the URL.
 */
import { environment } from '../../../../environments/environment';

export interface TownPerfSample {
  /** Average frames per second over the window. */
  fps: number;
  /** Average main-thread time of a frame's tick (update + render submission), ms. */
  cpuMs: number;
  /** Last frame's `renderer.info.render`. */
  calls: number;
  triangles: number;
  drawn: number;
  total: number;
  frames: number;
}

/** `?townPerf=1`; always false in production builds (the URL is not read there). */
export function townPerfEnabled(search?: string): boolean {
  if (environment.production) return false;
  return new URLSearchParams(search ?? globalThis.location?.search ?? '').get('townPerf') === '1';
}

/** Counts frames: `frame()` after each render, `sample()` averages since the last `reset()`. */
export class TownPerfMeter {
  private startedAt: number | null = null;
  private frames = 0;
  private cpuTotal = 0;
  private last = { calls: 0, triangles: 0, drawn: 0, total: 0 };
  /** The overlay's latest 1 s reading. */
  private shown: TownPerfSample | null = null;
  private overlay: HTMLElement | null = null;

  frame(at: number, cpuMs: number, info: { calls: number; triangles: number }, drawn: number, total: number): void {
    if (this.startedAt === null) { this.startedAt = at; this.frames = 0; this.cpuTotal = 0; }
    else { this.frames++; this.cpuTotal += cpuMs; }
    this.last = { calls: info.calls, triangles: info.triangles, drawn, total };
    if (this.overlay && at - this.startedAt >= 1000) {
      this.shown = this.sample(at);
      this.overlay.textContent = format(this.shown);
      this.reset();
    }
  }

  reset(): void { this.startedAt = null; }

  sample(at = performance.now()): TownPerfSample {
    const elapsed = this.startedAt === null ? 0 : at - this.startedAt;
    return {
      fps: elapsed > 0 ? (this.frames * 1000) / elapsed : 0,
      cpuMs: this.frames ? this.cpuTotal / this.frames : 0,
      ...this.last,
      frames: this.frames,
    };
  }

  /** Shows the readout in the corner of `host` (refreshed every second). */
  attach(host: HTMLElement): void {
    const el = document.createElement('div');
    el.className = 'town-perf';
    el.setAttribute('aria-hidden', 'true');
    Object.assign(el.style, {
      position: 'absolute', left: '6px', bottom: '6px', zIndex: '5', pointerEvents: 'none', whiteSpace: 'pre',
      font: '11px/1.35 ui-monospace, monospace', color: '#e8ffe8', background: 'rgba(0,0,0,0.6)', padding: '4px 6px', borderRadius: '4px',
    });
    el.textContent = 'fps …';
    host.appendChild(el);
    this.overlay = el;
  }

  dispose(): void { this.overlay?.remove(); this.overlay = null; }
}

function format(s: TownPerfSample): string {
  return `fps ${s.fps.toFixed(1)}  cpu ${s.cpuMs.toFixed(1)} ms\ncalls ${s.calls}  tris ${(s.triangles / 1000).toFixed(0)}k\nchars ${s.drawn}/${s.total}`;
}
