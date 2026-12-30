import { Injectable, signal } from '@angular/core';

export type LessonId = 'hungry' | 'potions' | 'aggressive' | 'poison' | 'cecilia' | 'inspect';

/** From this level on, a player who has not taken Cecilia's quest is sent to her: the quest's own `minLevel`. */
export const CECILIA_LEVEL = 3;
export const CECILIA_QUEST = 'cecilia_lucky_ring';

/** The bag counts as running out below this many HP potions. */
export const POTIONS_LOW = 10;

/** One tip at a time, the most urgent first. */
export function nextLesson(state: {
  hungry: boolean;
  hpPotions: number;
  caughtWhileGathering: boolean;
  poisoned: boolean;
  ceciliaWaits?: boolean;
  fought?: boolean;
}, seen: ReadonlySet<LessonId>): LessonId | null {
  const due: [LessonId, boolean][] = [
    ['poison', state.poisoned],
    ['aggressive', state.caughtWhileGathering],
    ['hungry', state.hungry],
    ['cecilia', !!state.ceciliaWaits],
    ['inspect', !!state.fought],
    ['potions', state.hpPotions < POTIONS_LOW],
  ];
  return due.find(([id, now]) => now && !seen.has(id))?.[0] ?? null;
}

const LESSONS: LessonId[] = ['hungry', 'potions', 'aggressive', 'poison', 'cecilia', 'inspect'];

/** Where a hunt stands: under way, back in town hungry and not yet explained, or ended by hunger. */
export type Hunt = 'hunting' | 'checking' | 'starved';

/**
 * The server does not say why a character is back in town, so follow it from one read to the next:
 * only a hunt (or gathering) that turns into a hungry character in town can have been ended by hunger.
 * Walking home is seen as travel first, and digesting in town never follows a hunt.
 */
export function huntAfter(previous: Hunt | null, character: {
  status: string;
  hungry: boolean;
  travelIntent?: unknown;
  pendingMapTransition?: unknown;
}): Hunt | null {
  if (character.travelIntent || character.pendingMapTransition) return null;
  if (character.status === 'grinding') return 'hunting';
  if (character.status !== 'town' || !character.hungry) return null;
  return previous === 'hunting' ? 'checking' : previous;
}

const ELSEWHERE_KEY = 'nanommo:lesson:elsewhere';

@Injectable({ providedIn: 'root' })
export class LessonTips {
  private readonly dismissed = signal(new Set<string>());
  private readonly hunts = signal(new Map<string, Hunt | null>());
  private readonly elsewhere = new Set<string>(readElsewhere());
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

  /** Kept in the browser: hunger often ends a hunt while the game is closed. */
  hunt(characterId: string): Hunt | null {
    const session = this.hunts();
    if (session.has(characterId)) return session.get(characterId)!;
    try { return localStorage.getItem('nanommo:hunt:' + characterId) as Hunt | null; } catch { return null; }
  }

  setHunt(characterId: string, hunt: Hunt | null) {
    if (this.hunt(characterId) === hunt) return;
    this.hunts.update(previous => new Map(previous).set(characterId, hunt));
    try {
      if (hunt) localStorage.setItem('nanommo:hunt:' + characterId, hunt);
      else localStorage.removeItem('nanommo:hunt:' + characterId);
    } catch { /* Kept for this session. */ }
  }

  /** Battles seen outside the gathering stance: switching stance keeps them running, but they were not gathering. */
  markElsewhere(battleId: string) {
    if (this.elsewhere.has(battleId)) return;
    this.elsewhere.add(battleId);
    try { sessionStorage.setItem(ELSEWHERE_KEY, JSON.stringify([...this.elsewhere].slice(-20))); } catch { /* Kept until the page closes. */ }
  }

  wasElsewhere(battleId: string) { return this.elsewhere.has(battleId); }
}

function readElsewhere(): string[] {
  try { return JSON.parse(sessionStorage.getItem(ELSEWHERE_KEY) ?? '[]'); } catch { return []; }
}
