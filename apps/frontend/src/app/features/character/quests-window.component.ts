import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { CatalogService } from '../../core/catalog.service';
import { CharacterStore, InventoryStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { VendorStore } from '../../core/vendor.store';
import { reloadOnChange } from './reload-on-change';

const PROFESSIONS: Record<string, string> = { gathering: 'Gathering', cooking: 'Cooking', alchemy: 'Alchemy' };

/** Window Q: the quests under way and those already done. */
@Component({
  selector: 'app-quests-window', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    @if (state(); as state) {
      <h3>{{ locale.t('Active Quests') }}</h3>
      @for (quest of state.active ?? []; track quest.id) {
        <article class="quest-card">
          <h4>{{ locale.localized(quest, 'title', quest.title) }}</h4>
          <p>{{ locale.localized(quest, 'description', quest.description) }}</p>
          <p class="who">{{ person('Given by {name}', quest, 'giverNpcName') }}<br>{{ person('Turn in to {name}', quest, 'turnInNpcName') }}@if (quest.expiresAt) {<br>{{ locale.t('Deadline:') }} {{ deadline(quest.expiresAt) }}}</p>
          @for (objective of quest.objectives; track objective.id) {
            <div class="objective" [class.done]="objective.completed"><i aria-hidden="true"></i>{{ objectiveLabel(objective) }}</div>
          }
          @if (rewards(quest); as text) { <p class="rewards"><b>{{ locale.t('Rewards') }}:</b> {{ text }}</p> }
          <footer>
            @if (quest.canTurnIn) { <button type="button" class="turn-in" [disabled]="saving()" (click)="act(quest, 'turn-in')">{{ locale.t('Turn in') }}</button> }
            <button type="button" class="abandon" [disabled]="saving()" (click)="act(quest, 'abandon')">{{ locale.t('Abandon') }}</button>
          </footer>
        </article>
      } @empty { <p class="quest-empty">{{ locale.t('No active quests.') }}</p> }
      <h3 class="second">{{ locale.t('Completed') }}</h3>
      @for (quest of state.completed ?? []; track $index) {
        <p class="completed"><b>{{ locale.localized(quest, 'title', quest.title) }}</b><br>{{ person('Given by {name}', quest, 'giverNpcName') }}</p>
      } @empty { <p class="quest-empty">{{ locale.t('No completed quests.') }}</p> }
    } @else if (!error()) { <p>{{ locale.t('Loading…') }}</p> }`,
  styleUrl: './window-content.css',
  styles: [`
    :host { padding: 4px 6px; }
    h3.second { margin-top: 16px; }
    .quest-card { padding: 4px 0 12px; border-bottom: 1px solid #3d2b1b; margin-bottom: 8px; }
    h4 { margin: 0 0 4px; color: #e6d3ac; font: 17px Georgia, serif; }
    p { margin: 0 0 8px; }
    .who, .quest-empty, .completed { color: #a99472; font-size: 13px; }
    .completed b { color: #d8c4a1; }
    .objective { display: flex; align-items: center; gap: 8px; padding: 3px 0; color: #e0cfae; }
    .objective i { flex: none; width: 8px; height: 8px; border: 1px solid #a07c48; border-radius: 50%; }
    .objective.done { color: #9ccb90; }
    .objective.done i { background: #78a86e; border-color: #78a86e; }
    .rewards { margin-top: 8px; color: #dfc178; }
    .rewards b { color: #a99472; }
    footer { display: flex; justify-content: flex-end; gap: 8px; }
    footer button { padding: 7px 12px; border: 1px solid #62472d; background: #21170f; color: #c4ae8c; font-size: 13px; }
    footer .turn-in { border-color: #a87c40; background: #4a3214; color: #f1d69a; }
    footer button:disabled { opacity: 0.5; }
  `],
})
export class QuestsWindowComponent {
  protected readonly locale = inject(LocaleService);
  private readonly api = inject(ApiService);
  private readonly catalog = inject(CatalogService);
  private readonly character = inject(CharacterStore);
  private readonly inventory = inject(InventoryStore);
  private readonly vendor = inject(VendorStore);
  protected readonly state = signal<{ active?: any[]; completed?: any[] } | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  private readSeq = 0;

  constructor() {
    void this.load();
    // Battles and crafts change the character; taking or advancing a quest at an NPC changes only the NPC panel.
    reloadOnChange(() => [this.character.character()?.stateVersion, this.vendor.availableQuestNotifications(), this.vendor.questInteraction()], () => void this.load());
  }

  private async load(): Promise<void> {
    const seq = ++this.readSeq;
    try { const state = await this.api.get<any>('/quests').toPromise(); if (seq === this.readSeq) this.state.set(state ?? { active: [], completed: [] }); }
    catch (e: any) { if (seq === this.readSeq && !this.state()) this.error.set(this.locale.t(e?.error?.message ?? 'Could not load the quests.')); }
  }

  protected async act(quest: any, action: 'turn-in' | 'abandon'): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true); this.error.set(null);
    try {
      await this.api.post(`/quests/${quest.id}/${action}`, {}).toPromise();
      await Promise.all([this.load(), this.vendor.refreshAvailableQuestNotifications(), this.vendor.loadQuestStateOnly(), ...(action === 'turn-in' ? [this.inventory.load(), this.character.load()] : [])]);
    } catch (e: any) { this.error.set(this.locale.t(e?.error?.message ?? (action === 'turn-in' ? 'Could not turn in the quest.' : 'Could not abandon the quest.'))); }
    finally { this.saving.set(false); }
  }

  protected person(text: string, quest: any, field: string): string { return this.locale.t(text).replace('{name}', this.locale.localized(quest, field, quest[field])); }
  protected deadline(value: unknown): string { const at = Date.parse(String(value ?? '')); return Number.isFinite(at) ? new Date(at).toLocaleString(this.locale.locale()) : ''; }
  protected objectiveLabel(objective: any): string {
    const text: string = objective.description || objective.descriptionLocales
      ? this.locale.localized(objective, 'description', objective.description) : this.locale.t(String(objective.type ?? 'objective').replace(/_/g, ' '));
    const description = text.charAt(0).toUpperCase() + text.slice(1);
    if (objective.type === 'deliver_items') return `${description}: ${(objective.items ?? []).map((item: any) => `${item.owned}/${item.quantity} ${this.catalog.itemName(item.itemId)}`).join(', ')}`;
    if (objective.type === 'monster_drop' && objective.ownedItems !== undefined) return `${description}: ${objective.ownedItems}/${objective.requiredItems}`;
    return `${description}: ${objective.progress}/${objective.required}`;
  }
  protected rewards(quest: any): string {
    const rewards = quest.rewards ?? {};
    return [
      ...(rewards.gold ? [`${this.locale.formatNumber(rewards.gold)} ${this.locale.t('Gold')}`] : []),
      ...(rewards.characterXp ? [`${this.locale.formatNumber(rewards.characterXp)} ${this.locale.t('Character XP')}`] : []),
      ...(rewards.items ?? []).map((item: any) => `${item.quantity} × ${this.catalog.itemName(item.itemId)}`),
      ...(rewards.professionXp ?? []).map((row: any) => `${row.amount} XP (${this.locale.t(PROFESSIONS[row.profession] ?? 'Blacksmith')})`),
    ].join(', ');
  }
}
