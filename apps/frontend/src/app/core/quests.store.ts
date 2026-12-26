import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { ApiService } from './api.service';
import { CharacterStore } from './game.store';
import { VendorStore } from './vendor.store';

export interface QuestState { active?: any[]; completed?: any[] }

/** With nothing known to have changed, the list is still read again after this long (deadlines pass by themselves). */
const FRESH_MS = 60_000;

/**
 * The quests of window Q. They outlive the window, which is destroyed when it closes: it opens on the last known list
 * and corrects it quietly.
 */
@Injectable({ providedIn: 'root' })
export class QuestsStore {
  private readonly api = inject(ApiService);
  private readonly character = inject(CharacterStore);
  private readonly vendor = inject(VendorStore);
  private readonly _state = signal<QuestState | null>(null);
  readonly state = this._state.asReadonly();

  private owner: string | null = null;
  private readSeq = 0;
  private readAt = 0;
  private readFor: readonly unknown[] = [];

  constructor() {
    effect(() => {
      const id = this.character.character()?.id ?? null;
      if (id === this.owner) return;
      const changed = this.owner !== null;
      this.owner = id;
      if (changed) untracked(() => { this.readSeq++; this.readAt = 0; this._state.set(null); });
    }, { allowSignalWrites: true });
  }

  /** What changes the list: battles and crafts change the character; taking or advancing a quest changes only the NPC panel. */
  signature(): readonly unknown[] {
    return [this.character.character()?.stateVersion, this.vendor.availableQuestNotifications(), this.vendor.questInteraction()];
  }

  /** Reads the list unless the one held is recent and nothing changed since. */
  async fresh(): Promise<void> {
    const now = this.signature();
    if (this.readAt && Date.now() - this.readAt < FRESH_MS && now.every((value, i) => value === this.readFor[i])) return;
    await this.load();
  }

  /** Rejects when the server refuses; the list held stays. */
  async load(): Promise<void> {
    const seq = ++this.readSeq, readFor = this.signature();
    const state = await this.api.get<QuestState>('/quests').toPromise();
    if (seq !== this.readSeq) return;
    this._state.set(state ?? { active: [], completed: [] });
    this.readAt = Date.now(); this.readFor = readFor;
  }
}
