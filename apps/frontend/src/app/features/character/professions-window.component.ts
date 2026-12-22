import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { gatheringProgressForXp } from '@nanommo/shared';
import { ApiService } from '../../core/api.service';
import { CatalogService } from '../../core/catalog.service';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { TooltipPositionDirective } from '../play/tooltip-position.directive';
import { ProfessionId, ProfessionTooltip, professionTooltip } from './profession-tooltip';
import { reloadOnChange } from './reload-on-change';

const LEVEL_XP = [0, 20, 44, 78, 128, 328, 828, 1578];
function levelThreshold(level: number): number {
  if (level <= LEVEL_XP.length) return LEVEL_XP[Math.max(0, level - 1)];
  let total = LEVEL_XP[LEVEL_XP.length - 1], step = total - LEVEL_XP[LEVEL_XP.length - 2];
  for (let current = LEVEL_XP.length; current < level; current++) { step = Math.floor(step * 1.5); total += step; }
  return total;
}
function craftProgress(levelValue: unknown, xpValue: unknown) {
  const level = Math.max(1, Number(levelValue ?? 1)), xp = Math.max(0, Number(xpValue ?? 0)), from = levelThreshold(level);
  return { level, xpIntoLevel: Math.max(0, xp - from), xpToNextLevel: Math.max(1, levelThreshold(level + 1) - from) };
}

/** Window P: the level of each profession and what it opens. */
@Component({
  selector: 'app-professions-window', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush, imports: [TooltipPositionDirective],
  template: `
    @for (row of rows(); track row.id) {
      <article class="profession-row" tabindex="0" [attr.data-profession]="row.id">
        <strong>{{ locale.t(row.name) }}</strong><span>{{ locale.t('Level') }} {{ row.level }} · {{ row.xpIntoLevel }}/{{ row.xpToNextLevel }} XP</span>
        <div class="bar"><i [style.width.%]="row.xpToNextLevel ? row.xpIntoLevel / row.xpToNextLevel * 100 : 0"></i></div>
        <div class="item-tooltip profession-tooltip" role="tooltip">
          @if (row.tooltip.kind === 'recipes') {
            <p class="profession-tooltip-title">{{ locale.t(row.tooltip.title) }}</p>
            <div class="profession-recipes">@for (r of row.tooltip.recipes; track r.itemId + $index) {<img [src]="r.icon" [class.locked]="!r.unlocked" [attr.title]="r.name + ' · ' + locale.t('Level') + ' ' + r.requiredLevel" [attr.alt]="r.name" width="24" height="24">}</div>
          } @else { <p class="profession-tooltip-text">{{ gatheringEstimate(row.tooltip.perResource) }}</p> }
        </div>
      </article>
    }`,
  styleUrl: './window-content.css',
  styles: [`
    article { display: grid; grid-template-columns: 1fr auto; align-items: baseline; gap: 7px 14px; padding: 11px 8px; border-bottom: 1px solid #3d2b1b; }
    article:last-child { border-bottom: 0; }
    strong { color: #e6d3ac; font: 18px Georgia, serif; }
    span { color: #b9a17e; white-space: nowrap; }
    .bar { grid-column: 1 / -1; height: 8px; border: 1px solid #493521; background: #0b0907; }
    .bar i { display: block; height: 100%; background: #c49a50; }
  `],
})
export class ProfessionsWindowComponent {
  protected readonly locale = inject(LocaleService);
  private readonly character = inject(CharacterStore);
  private readonly catalog = inject(CatalogService);
  private readonly api = inject(ApiService);
  private readonly cooking = signal<{ level?: number; xp?: number } | null>(null);
  private readSeq = 0;

  protected readonly rows = computed(() => {
    const c: any = this.character.character() ?? {}, cooking = this.cooking(), gathering = gatheringProgressForXp(Number(c.gatheringXp ?? 0));
    return [
      { id: 'gathering' as const, name: 'Gathering', level: Math.max(1, Number(c.gatheringLevel ?? gathering.level)), xpIntoLevel: gathering.xpIntoLevel, xpToNextLevel: gathering.xpToNextLevel },
      { id: 'cooking' as const, name: 'Cooking', ...craftProgress(cooking?.level ?? c.cookingLevel, cooking?.xp ?? c.cookingXp) },
      { id: 'blacksmith' as const, name: 'Blacksmith', ...craftProgress(c.blacksmithLevel, c.blacksmithXp) },
      { id: 'alchemy' as const, name: 'Alchemy', ...craftProgress(c.alchemyLevel, c.alchemyXp) },
    ].map((row) => ({ ...row, tooltip: this.tooltip(row.id, row.level) }));
  });

  constructor() {
    void this.load();
    reloadOnChange(() => [this.character.character()?.stateVersion], () => void this.load());
  }

  private async load(): Promise<void> {
    const seq = ++this.readSeq;
    try { const state = await this.api.get<any>('/town/npcs/uncle_phillip/cooking').toPromise(); if (seq === this.readSeq) this.cooking.set(state?.progress ?? null); }
    catch { /* the levels on the character stand in */ }
  }
  private tooltip(id: ProfessionId, level: number): ProfessionTooltip {
    const data = this.catalog.npcPriceData;
    const recipes = id === 'cooking' ? data.getCookingRecipes() : id === 'blacksmith' ? data.getBlacksmithRecipes() : id === 'alchemy' ? data.getAlchemyRecipes() : [];
    return professionTooltip(id, level, recipes, (itemId) => this.catalog.itemIcon(itemId, false), (itemId) => this.catalog.itemName(itemId));
  }
  protected gatheringEstimate(perResource: string): string { return this.locale.t('Roughly one resource per {time} in an empty 25-sized map. The bigger and more crowded the map, the longer it takes.').replace('{time}', perResource); }
}
