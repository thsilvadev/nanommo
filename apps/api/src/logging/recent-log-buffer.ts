/**
 * Keeps the last errors and warnings the API printed (Nest logger, console, stderr) in memory, for the GM admin
 * panel's health section. Lines without ERROR/WARN (or a JS `Error:`) are dropped; long lines are cut.
 */
export interface RecentLogEntry {
  at: string;
  level: 'ERROR' | 'WARN';
  text: string;
}

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g;
const MAX_LINE = 1000;

export class RecentLogBuffer {
  private readonly entries: RecentLogEntry[] = [];
  private readonly counts = { ERROR: 0, WARN: 0 };
  readonly since: string;

  constructor(private readonly capacity = 100, private readonly now: () => Date = () => new Date()) {
    this.since = now().toISOString();
  }

  ingest(chunk: unknown, encoding?: unknown): void {
    try {
      const text = typeof chunk === 'string'
        ? chunk
        : Buffer.isBuffer(chunk) || chunk instanceof Uint8Array
          ? Buffer.from(chunk).toString(typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8')
          : String(chunk);
      for (const raw of text.replace(ANSI, '').split('\n')) {
        const line = raw.trimEnd();
        if (!line) continue;
        const level = /\bERROR\b|\bError:/.test(line) ? 'ERROR' : /\bWARN\b/.test(line) ? 'WARN' : null;
        if (!level) continue;
        this.counts[level] += 1;
        this.entries.push({ at: this.now().toISOString(), level, text: line.slice(0, MAX_LINE) });
        if (this.entries.length > this.capacity) this.entries.shift();
      }
    } catch { /* logging must never break the API */ }
  }

  /** Newest first. */
  snapshot(): RecentLogEntry[] {
    return [...this.entries].reverse();
  }

  /** Lines seen since the process started (not capped). */
  totals(): { ERROR: number; WARN: number } {
    return { ...this.counts };
  }
}

/** The process-wide buffer read by the admin panel. */
export const recentLogs = new RecentLogBuffer();

/** Tees stdout/stderr into `recentLogs`; output itself is untouched. */
export function installRecentLogBuffer(buffer: RecentLogBuffer = recentLogs): () => void {
  const tee = (target: NodeJS.WriteStream) => {
    const original = target.write.bind(target);
    target.write = ((chunk: unknown, encoding?: unknown, callback?: unknown) => {
      buffer.ingest(chunk, encoding);
      return (original as (...args: unknown[]) => boolean)(chunk, encoding, callback);
    }) as typeof target.write;
    return () => { target.write = original as typeof target.write; };
  };
  const restoreOut = tee(process.stdout);
  const restoreErr = tee(process.stderr);
  return () => { restoreOut(); restoreErr(); };
}
