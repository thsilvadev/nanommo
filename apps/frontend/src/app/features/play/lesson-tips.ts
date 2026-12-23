import { Injectable, signal } from '@angular/core';

export type LessonId = 'hungry' | 'potions' | 'aggressive' | 'poison';

/** The bag counts as running out below this many HP potions. */
export const POTIONS_LOW = 10;

/** One tip at a time, the most urgent first. */
export function nextLesson(state: {
  hungry: boolean;
  hpPotions: number;
  caughtWhileGathering: boolean;
  poisoned: boolean;
}, seen: ReadonlySet<LessonId>): LessonId | null {
  const due: [LessonId, boolean][] = [
    ['poison', state.poisoned],
    ['aggressive', state.caughtWhileGathering],
    ['hungry', state.hungry],
    ['potions', state.hpPotions < POTIONS_LOW],
  ];
  return due.find(([id, now]) => now && !seen.has(id))?.[0] ?? null;
}

const LESSONS: LessonId[] = ['hungry', 'potions', 'aggressive', 'poison'];

@Injectable({ providedIn: 'root' })
export class LessonTips {
  private readonly dismissed = signal(new Set<string>());
  private key(characterId: string, id: LessonId) { return `nanommo:lesson:${characterId}:${id}`; }

  seen(characterId: string): ReadonlySet<LessonId> {
    const session = this.dismissed();
    return new Set(LESSONS.filter(id => {
      const key = this.key(characterId, id);
      if (session.has(key)) return true;
      try { return localStorage.getItem(key) === 'done'; } catch { return false; }
    }));
  }

  dismiss(characterId: string, id: LessonId) {
    const key = this.key(characterId, id);
    this.dismissed.update(previous => new Set(previous).add(key));
    try { localStorage.setItem(key, 'done'); } catch { /* In-memory preference still applies. */ }
  }
}
