import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { availableMasterySkillPoints, masteryLevelForXp } from '@nanommo/shared';
import { ApiService } from './api.service';
import { BrowserNotificationsService } from './browser-notifications.service';
import { CatalogService } from './catalog.service';
import { GameWindowId, GameWindowsStore } from './game-windows.store';
import { BattleStore, CharacterStore } from './game.store';

export interface MasteryRow { weaponType: string; level: number; xp: number; spentSkillPoints: number; skillRanks: Record<string, number> }

/** With the Mastery window closed only its dot needs the ranks: one read a minute is enough. */
const IDLE_READ_MS = 60_000;

/**
 * What the character windows share and must outlive them, since a closed window is destroyed: points chosen but not
 * applied yet, the weapon masteries, and the dots on the buttons.
 */
@Injectable({ providedIn: 'root' })
export class ProgressionStore {
  private readonly api = inject(ApiService);
  private readonly character = inject(CharacterStore);
  private readonly catalog = inject(CatalogService);
  private readonly notifications = inject(BrowserNotificationsService);
  private readonly rows = signal<Record<string, MasteryRow>>({});
  readonly masteryRows = this.rows.asReadonly();
  /** Points chosen and not applied: attribute → points. */
  readonly attributeDraft = signal<Record<string, number>>({});
  /** Weapon → skill → the rank wanted. */
  readonly masteryDraft = signal<Record<string, Record<string, number>>>({});

  /** Dots on the window buttons. */
  readonly notices = computed<Partial<Record<GameWindowId, boolean>>>(() => ({
    character: Number(this.character.character()?.unspentAttributePoints ?? 0) > 0,
    mastery: Object.keys(this.rows()).some((category) => this.masteryPoints(category) > 0),
  }));
  readonly hasGambitDiscoveries = computed(() => {
    const known = new Set((this.character.character() as { knownItemIds?: string[] } | null)?.knownItemIds ?? []);
    const granted = new Set((this.character.character()?.grantedSkills ?? []).map((skill) => skill.id));
    return this.catalog.items().some((item: any) => known.has(item.id) && item.type === 'consumable' && !String(item.id).startsWith('food_') && !this.notifications.hasAcknowledged('gambit:item:' + item.id))
      || this.catalog.skills().some((skill: any) => skill.kind === 'active' && (granted.has(skill.id) || Number(this.rows()[skill.category]?.skillRanks?.[skill.id] ?? 0) > 0) && !this.notifications.hasAcknowledged('gambit:skill:' + skill.id));
  });

  private owner: string | null = null;
  private readSeq = 0;
  private lastReadAt = 0;
  /** False until the ranks were read once: with none known, nothing may say a skill is not learned. */
  readonly masteryKnown = signal(false);

  constructor() {
    const battle = inject(BattleStore), windows = inject(GameWindowsStore);
    effect(() => {
      const id = this.character.character()?.id ?? null;
      if (id === this.owner) return;
      const changed = this.owner !== null;
      this.owner = id;
      if (changed) untracked(() => this.forget());
    }, { allowSignalWrites: true });
    effect(() => {
      if (!battle.lastResolved()) return;
      untracked(() => { if (windows.isOpen('mastery') || Date.now() - this.lastReadAt >= IDLE_READ_MS) void this.loadMastery(); });
    }, { allowSignalWrites: true });
  }

  masteryPoints(category: string): number {
    const row = this.rows()[category];
    return availableMasterySkillPoints(masteryLevelForXp(Number(row?.xp ?? 0)), Number(row?.spentSkillPoints ?? 0));
  }

  /** Saved ranks with the draft on top; a draft never lowers a rank that was saved after it was made. */
  ranks(category: string): Record<string, number> {
    const ranks: Record<string, number> = { ...this.rows()[category]?.skillRanks };
    for (const [skill, rank] of Object.entries(this.masteryDraft()[category] ?? {})) ranks[skill] = Math.max(Number(ranks[skill] ?? 0), rank);
    return ranks;
  }

  async loadMastery(): Promise<void> {
    const seq = ++this.readSeq;
    this.lastReadAt = Date.now();
    try {
      const rows = await this.api.get<MasteryRow[]>('/characters/weapon-proficiency').toPromise() ?? [];
      if (seq === this.readSeq) { this.rows.set(Object.fromEntries(rows.map((row) => [row.weaponType, row]))); this.masteryKnown.set(true); }
    } catch { /* keep what is known: the next read corrects it */ }
  }

  /** Reads the masteries unless they are known and recent. */
  async freshMastery(): Promise<void> {
    if (!this.masteryKnown() || Date.now() - this.lastReadAt >= IDLE_READ_MS) await this.loadMastery();
  }

  applyMasteryRow(row: MasteryRow): void {
    this.readSeq++; // a read already on its way is older than this
    this.rows.update((rows) => ({ ...rows, [row.weaponType]: row }));
  }

  private forget(): void {
    this.readSeq++;
    this.masteryKnown.set(false);
    this.rows.set({}); this.attributeDraft.set({}); this.masteryDraft.set({});
    if (this.owner) void this.loadMastery();
  }
}
