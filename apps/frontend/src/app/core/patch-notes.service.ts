import { Injectable, computed, signal } from '@angular/core';

/** One entry of /data/patch-notes.json (written by .github/workflows/patch-notes.yml). */
export type PatchNoteEntry = {
  version: string;
  date: string;
  pr: number | null;
  notes: { title: Record<'pt' | 'en', string>; body: Record<'pt' | 'en', string> } | null;
};

const MAX_POSTS = 50;

const pair = (value: any) => typeof value?.pt === 'string' && typeof value?.en === 'string';

/** Keeps only well-formed entries; a malformed note becomes notes:null (the file may be hand-edited). */
function sanitize(raw: unknown[]): PatchNoteEntry[] {
  return raw
    .filter((entry: any) => entry && typeof entry === 'object' && typeof entry.version === 'string')
    .map((entry: any) => ({
      version: entry.version,
      date: String(entry.date ?? ''),
      pr: typeof entry.pr === 'number' ? entry.pr : null,
      notes: pair(entry.notes?.title) && pair(entry.notes?.body) ? entry.notes : null,
    }));
}

@Injectable({ providedIn: 'root' })
export class PatchNotesService {
  private readonly data = signal<PatchNoteEntry[]>([]);
  private loading: Promise<void> | null = null;

  /** Every version, newest first. */
  readonly entries = this.data.asReadonly();
  /** Version shown in the navbar badge; null hides it. */
  readonly currentVersion = computed(() => this.data()[0]?.version ?? null);
  /** Versions that have a player-facing note, newest first. */
  readonly posts = computed(() => this.data().filter((entry) => entry.notes).slice(0, MAX_POSTS));

  load(): Promise<void> {
    this.loading ??= (async () => {
      try {
        const response = await fetch('/data/patch-notes.json', { cache: 'no-cache' });
        if (!response.ok) return;
        const json = await response.json();
        if (Array.isArray(json)) this.data.set(sanitize(json));
      } catch {
        // Patch notes are optional: the badge and page just stay empty.
      }
    })();
    return this.loading;
  }
}
