import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ApiService } from '../../../../core/api.service';
import { CharacterStore } from '../../../../core/game.store';
import { CombatActionsStore } from '../../../../core/combat-actions.store';
import { CatalogService } from '../../../../core/catalog.service';
import { LocaleService } from '../../../../core/locale.service';
import { ServerClockService } from '../../../../core/server-clock.service';
import { combatIntentStatus, type CombatIntentResponse } from '../../../../core/combat-intent';
import type { GambitLine, GambitPage } from '../../../../core/game.models';
import { AutosaveQueue, type AutosaveStatus } from '../../tournament/autosave-queue';

export type GambitCardsMode = 'grind' | 'tournament' | 'off';

/** Skills that never hit a foe (the battle engine has its own list, for old fights only). */
const NON_DAMAGE_EFFECTS = ['self_heal', 'defense_buff', 'magic_barrier', 'arcane_dynamo_passive', 'dispel', 'party_heal', 'party_buff', 'revive_skill', 'capture_soul', 'summon_servant'];

const byPriority = (lines: GambitLine[]) => [...lines].sort((a, b) => a.priority - b.priority);
/** The arena coming back shows the lines it has; older than this, it reads them again. */
const LINES_FRESH_MS = 60_000;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/**
 * Source of truth for the gambit cards: the active page's lines (grind) or the viewer's locked tournament
 * lines (read-only). Edits show at once, save through the same `gambit_update` path as the Gambit editor
 * (coalesced, one request at a time) and revert on failure. No DOM or animation concerns live here.
 */
@Injectable({ providedIn: 'root' })
export class GambitCardsStore {
  private readonly api = inject(ApiService);
  private readonly character = inject(CharacterStore);
  private readonly actions = inject(CombatActionsStore);
  private readonly catalog = inject(CatalogService);
  private readonly locale = inject(LocaleService);

  private readonly clock = inject(ServerClockService);
  /** Server time (battle startAtMs is server time). Replaceable in tests. */
  protected now: () => number = () => this.clock.now();
  protected confirmFn: (message: string) => boolean = message => window.confirm(message);

  private readonly grindActive = signal(false);
  private readonly tournamentOwn = signal<{ actorId: string; lines: GambitLine[] } | null>(null);
  private readonly grindLines = signal<GambitLine[]>([]);
  private readonly status = signal<AutosaveStatus>('idle');
  private readonly undoSnapshot = signal<GambitLine[] | null>(null);
  private readonly _lastError = signal<string | null>(null);

  private pageId: string | null = null;
  private pageTitle = '';
  private serverLines: GambitLine[] = [];
  private changedAt = new Map<string, number>();
  private reorderedAt = 0;
  private previousPageLines: GambitLine[] | null = null;
  private switchConfirmedAtMs = 0;
  private lastActivePageId: string | undefined;
  private refreshSeq = 0;
  /** Bumped by every local edit and finished save; a GET that started before a bump is stale. */
  private mutation = 0;
  /** A party-pending save is outstanding: the server still shows the old lines, so a GET must not overwrite ours. */
  private pendingIntent = false;
  /** The waiting save was in the feedback: its absence then means it was applied. */
  private pendingSeen = false;
  /** When the lines were last read, and whether something else changed them since (0: read them again). */
  private readAt = 0;
  private readonly queue = new AutosaveQueue(() => this.send(), status => this.status.set(status));

  readonly mode = computed<GambitCardsMode>(() => this.tournamentOwn() ? 'tournament' : this.grindActive() ? 'grind' : 'off');
  readonly lines = computed<GambitLine[]>(() => byPriority(this.tournamentOwn()?.lines ?? this.grindLines()));
  readonly readOnly = computed(() => this.mode() === 'tournament');
  readonly saving = computed(() => this.status() === 'pending' || this.status() === 'saving');
  readonly lastError = this._lastError.asReadonly();
  /** True after a reorder until the next edit; the toast shows "Order changed · Undo" while it is. */
  readonly canUndo = computed(() => this.undoSnapshot() !== null);

  constructor() {
    effect(() => {
      const id = this.character.character()?.activeGambitPageId;
      untracked(() => this.onActivePage(id));
    });
    // A save waiting for the battle to end: once applied it is gone from the feedback, once rejected or cancelled it is
    // 'failed'. Either way the server's lines are the truth again. A request the server never took still carries its own
    // id: `send` answers for that one, and the save before it goes on waiting.
    effect(() => {
      this.actions.feedback();
      untracked(() => {
        if (!this.pageId) return;
        const row = this.actions.page(this.pageId, 'gambit_update');
        if (this.pendingIntent) {
          if (row && (row.phase !== 'failed' || row.id === row.clientRequestId)) { this.pendingSeen = true; return; }
          if (!row && !this.pendingSeen) return;
          this.pendingIntent = false;
          void this.refresh();
        } else if (row && !row.local && row.phase === 'queued') this.showQueued();
      });
    });
  }

  /** The arena calls this when cards may show in grind (own character, arena visible, not town). */
  setGrindActive(active: boolean): void {
    if (this.grindActive() === active) return;
    this.grindActive.set(active);
    if (active && Date.now() - this.readAt >= LINES_FRESH_MS) void this.refresh();
  }

  setTournament(own: { actorId: string; lines: GambitLine[] } | null): void {
    this.tournamentOwn.set(own);
  }

  /** The pages changed elsewhere (the Gambit editor): what is held here is old. */
  invalidate(): void {
    this.readAt = 0;
    if (this.grindActive()) void this.refresh();
  }

  /** Loads the active page from the server (after finishing any unsent edits). */
  async refresh(): Promise<void> {
    const seq = ++this.refreshSeq;
    await this.queue.flush().catch(() => undefined);
    const mutationAtStart = this.mutation;
    let pages: GambitPage[] | undefined;
    try {
      pages = await this.api.get<GambitPage[]>('/gambits').toPromise();
    } catch {
      return;
    }
    if (seq !== this.refreshSeq || this.queue.busy || this.mutation !== mutationAtStart || this.pendingIntent) return;
    const activeId = this.character.character()?.activeGambitPageId;
    const page = (pages ?? []).find(p => p.id === activeId) ?? null;
    this.pageId = page?.id ?? null;
    this.pageTitle = page?.title ?? '';
    this.serverLines = clone(page?.lines ?? []);
    this.grindLines.set(clone(this.serverLines));
    this.changedAt.clear();
    this.reorderedAt = 0;
    this.undoSnapshot.set(null);
    this.readAt = Date.now();
    this.showQueued();
  }

  /** An edit already waiting for the battle to end (made in the editor, or before a reload) is what the cards show and build on. */
  private showQueued(): void {
    const row = this.pageId ? this.actions.page(this.pageId, 'gambit_update') : null;
    const lines = row?.phase === 'queued' ? row.target.draft?.lines as GambitLine[] | undefined : undefined;
    if (!lines || this.queue.busy || JSON.stringify(lines) === JSON.stringify(this.serverLines)) return;
    this.serverLines = clone(lines);
    this.grindLines.set(clone(lines));
    this.pageTitle = row!.target.draft?.title ?? this.pageTitle;
    this.reorderedAt = this.now();
    this.pendingIntent = this.pendingSeen = true;
  }

  async toggle(lineId: string): Promise<'saved' | 'cancelled'> {
    if (this.mode() !== 'grind') return 'cancelled';
    const current = this.grindLines();
    const next = current.map(line => line.id === lineId ? { ...line, enabled: line.enabled === false } : line);
    if (!current.some(l => l.id === lineId)) return 'cancelled';
    if (this.dealsDamage(current) && !this.dealsDamage(next)
      && !this.confirmFn(this.locale.t('No enabled line deals damage. Your character will stall. Save anyway?'))) return 'cancelled';
    this.undoSnapshot.set(null);
    this.changedAt.set(lineId, this.now());
    this.grindLines.set(next);
    this.autosave();
    return 'saved';
  }

  /** Moves a line to `toIndex`; false when nothing changed (read-only, unknown line, same place). */
  move(lineId: string, toIndex: number): boolean {
    if (this.mode() !== 'grind') return false;
    const ordered = this.lines();
    const from = ordered.findIndex(line => line.id === lineId);
    if (from < 0) return false;
    const target = Math.max(0, Math.min(ordered.length - 1, toIndex));
    if (target === from) return false;
    this.undoSnapshot.set(clone(ordered));
    this.applyOrder(this.reorder(ordered, from, target));
    return true;
  }

  undoMove(): void {
    const snapshot = this.undoSnapshot();
    if (!snapshot || this.mode() !== 'grind') return;
    this.undoSnapshot.set(null);
    this.applyOrder(snapshot);
  }

  /** A change is pending for a battle that started before it was made: the battle still plays the old setup. */
  isPending(lineId: string, battleStartAtMs: number | null): boolean {
    if (battleStartAtMs === null || this.mode() !== 'grind') return false;
    return Math.max(this.changedAt.get(lineId) ?? 0, this.reorderedAt) > battleStartAtMs;
  }

  /** Lines for the battle playing now: after a page switch the old page stays until a newer battle plays. */
  displayedFor(battleStartAtMs: number | null): GambitLine[] {
    if (this.mode() === 'grind' && this.previousPageLines && battleStartAtMs !== null && battleStartAtMs < this.switchConfirmedAtMs) {
      return byPriority(this.previousPageLines);
    }
    return this.lines();
  }

  private onActivePage(id: string | undefined): void {
    const previous = this.lastActivePageId;
    this.lastActivePageId = id;
    if (previous === undefined || id === previous) return;
    this.pendingIntent = false;
    this.previousPageLines = clone(this.grindLines());
    this.switchConfirmedAtMs = this.now();
    void this.refresh();
  }

  private applyOrder(ordered: GambitLine[]): void {
    this.grindLines.set(ordered.map((line, i) => ({ ...line, priority: i + 1 })));
    this.reorderedAt = this.now();
    this.autosave();
  }

  private reorder(lines: GambitLine[], from: number, to: number): GambitLine[] {
    const copy = [...lines];
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved);
    return copy;
  }

  private autosave(): void {
    this.mutation++;
    this._lastError.set(null);
    this.queue.schedule();
  }

  private dealsDamage(lines: GambitLine[]): boolean {
    return lines.some(line => {
      if (line.enabled === false) return false;
      const action: any = line.action;
      if (action?.id === 'attack') return true;
      if (action?.id !== 'use_skill') return false;
      const skillId = action.params?.skillId ?? action.skillId;
      const skill: any = this.catalog.skills().find((s: any) => s.id === skillId);
      if (!skill) return true; // unknown skill: never nag on missing data
      return skill.target !== 'self' && !NON_DAMAGE_EFFECTS.includes(String(skill.effect?.type ?? ''));
    });
  }

  private async send(): Promise<void> {
    const pageId = this.pageId;
    if (!pageId) return;
    const payload = { title: this.pageTitle, lines: byPriority(clone(this.grindLines())) };
    try {
      const response = await this.actions.run('gambit_update', { pageId, draft: payload },
        id => this.api.put<CombatIntentResponse>('/gambits/' + pageId, { ...payload, clientRequestId: id }).toPromise());
      // 'pending' (party) means saved, applies later: keep our lines and ignore GETs until an applied save or a page switch.
      this.pendingIntent = combatIntentStatus(response) === 'pending';
      this.pendingSeen = this.pendingIntent && this.actions.page(pageId, 'gambit_update') !== null;
      this.serverLines = clone(payload.lines);
      this.mutation++;
    } catch (e: any) {
      this.mutation++;
      if (e?.combatActionUncertain) {
        // Outcome unknown (like the editor): keep the optimistic lines, no error, and re-read once the queue is idle.
        void this.refresh();
        return;
      }
      this.grindLines.set(clone(this.serverLines));
      this.changedAt.clear();
      this.reorderedAt = 0;
      this.undoSnapshot.set(null);
      this._lastError.set(e?.error?.message?.join?.('\n') ?? e?.error?.message ?? e?.message ?? 'Gambit save rejected');
      throw e;
    }
  }
}
