import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CatalogService } from '../core/catalog.service';
import { skillAtLevel, type SkillNumber } from '../core/essence-text';
import type { ItemLine, Wearer } from '../core/item-tooltip-lines';
import { LocaleService } from '../core/locale.service';
import { ItemIllustrationComponent } from './item-illustration.component';
import { MetricIconComponent } from './metric-icon.component';

interface SkillBlock { id: string; name: string; level: string; description: string; effects: SkillNumber[]; metrics: SkillNumber[] }
interface ItemCard {
  itemId: string; instanceData: unknown; name: string; nameClass: string;
  meta: ItemLine[]; notes: ItemLine[]; rows: ItemLine[]; warnings: ItemLine[]; sockets: ItemLine[]; comparison: ItemLine[]; skill: SkillBlock | null;
}

/**
 * What an item is and does, the same card everywhere. Gear that holds essences brings the card of each one beside its own.
 * `<app-item-tooltip class="item-tooltip" …>`: TooltipPositionDirective clones it out of here into a floating element, so its
 * looks live in styles.css (`.nm-item-card`).
 */
@Component({
  selector: 'app-item-tooltip', standalone: true, imports: [ItemIllustrationComponent, MetricIconComponent], changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'tooltip', '[class.item-cards]': 'true' },
  template: `
    @for (card of cards(); track $index) {
      <article class="nm-item-card" [class.companion]="$index > 0">
        <header>
          <app-item-illustration [itemId]="card.itemId" [instanceData]="card.instanceData" />
          <div>
            <strong [class]="card.nameClass">{{ card.name }}</strong>
            <p class="card-meta">@for (line of card.meta; track $index) { <span [class.unmet]="line.warning">{{ line.short ?? line.value }}</span> }</p>
          </div>
        </header>
        @if (card.notes.length) {
          <div class="card-notes">@for (line of card.notes; track $index) { <p [class.good]="line.good" [class.bad]="line.bad">{{ line.value }}</p> }</div>
        }
        @if (card.rows.length) {
          <dl class="card-rows">
            @for (line of card.rows; track $index) {
              <div [class.tooltip-rolled-attribute]="line.rolledAttribute" [class.tooltip-rolled-stat]="line.rolledStat">
                <dt>{{ line.label }}</dt><dd>@if (line.originalValue !== undefined) { <del>{{ line.originalValue }}</del>{{ ' ' }} }{{ line.value }}</dd>
              </div>
            }
          </dl>
        }
        @if (card.skill; as skill) {
          <section class="card-skill">
            <p class="card-skill-name"><b>{{ skill.name }}</b><small>{{ skill.level }}</small></p>
            @if (skill.description) { <p class="skill-card-description">{{ skill.description }}</p> }
            @if (skill.effects.length) { <dl class="card-rows">@for (row of skill.effects; track $index) { <div><dt>{{ row.label }}</dt><dd>{{ row.value }}</dd></div> }</dl> }
            <div class="skill-card-resources" [class.only-icon]="!skill.metrics.length">
              <div class="skill-card-metrics">
                @for (row of skill.metrics; track $index) { <div class="skill-metric"><app-metric-icon [icon]="row.icon!" /><span>{{ row.label }}</span><b>{{ row.value }}</b></div> }
              </div>
              <img class="skill-card-icon" [src]="'/assets/ui/skill-icons/' + skill.id + '.svg'" alt="" width="72" height="72" (error)="$any($event.target).hidden = true">
            </div>
          </section>
        }
        @if (card.sockets.length) {
          <ul class="card-sockets">
            @for (line of card.sockets; track $index) {
              <li [class.free]="line.freeSocket">@if (line.essenceId) { <img [src]="catalog.itemIcon(line.essenceId)" alt=""> } @else { <i></i> }{{ line.essenceName ?? line.value }}</li>
            }
          </ul>
        }
        @if (card.warnings.length) {
          <div class="card-warnings">@for (line of card.warnings; track $index) { <p>{{ line.value }}</p> }</div>
        }
        @if (card.comparison.length) {
          <dl class="card-rows card-comparison">
            @for (line of card.comparison; track $index) {
              @if (line.comparisonHeader) { <p class="comparison-header">{{ line.value }}</p> }
              @else { <div [class.comparison-positive]="line.comparisonPositive" [class.comparison-negative]="line.comparisonNegative"><dt>{{ line.label }}</dt><dd>{{ line.value }}</dd></div> }
            }
          </dl>
        }
      </article>
    }`,
})
export class ItemTooltipComponent {
  protected readonly catalog = inject(CatalogService);
  private readonly locale = inject(LocaleService);
  readonly itemId = input.required<string>();
  readonly instanceData = input<any>(null);
  /** Where it is worn, when it is; `ownWorn`: by the player. */
  readonly slot = input<string>();
  readonly ownWorn = input(false);
  /** A recipe's result or ingredient: says what crafting it may bring. `wearer`: who would use it. */
  readonly crafting = input(false);
  readonly wearer = input<Wearer | null>(null);
  /** Rows of the caller's own in place of the item's (the food being digested). */
  readonly rows = input<ItemLine[]>();

  protected readonly cards = computed<ItemCard[]>(() => {
    const id = this.itemId(), data = this.instanceData();
    const lines: ItemLine[] = this.crafting() ? this.catalog.craftItemTooltipLines(id, data, this.wearer()) : this.catalog.itemTooltipLines(id, data, this.slot(), this.ownWorn());
    const own = this.rows();
    const held = [...new Set(lines.flatMap(line => line.essenceId ?? []))];
    return [
      this.card(id, data, own ? [...lines.filter(line => line.meta), ...own] : lines),
      ...held.map(essence => this.card(essence, null, this.catalog.itemTooltipLines(essence))),
    ];
  });

  private card(itemId: string, instanceData: unknown, lines: ItemLine[]): ItemCard {
    const is = (test: (line: ItemLine) => unknown) => lines.filter(test);
    const own = (line: ItemLine) => !line.meta && !line.comparison && !line.comparisonHeader && !line.essenceId && !line.freeSocket && !line.skillId;
    return {
      itemId, instanceData, name: this.catalog.craftItemName(itemId, instanceData), nameClass: this.catalog.itemTitleClass(itemId, instanceData),
      meta: is(line => line.meta),
      notes: is(line => own(line) && !line.label && !line.warning),
      rows: is(line => own(line) && line.label),
      warnings: is(line => own(line) && !line.label && line.warning),
      sockets: is(line => line.essenceId || line.freeSocket),
      comparison: is(line => line.comparison || line.comparisonHeader),
      skill: this.skill(itemId, lines.find(line => line.skillId)),
    };
  }
  private skill(itemId: string, line?: ItemLine): SkillBlock | null {
    const level = (this.catalog.item(itemId) as any)?.essence?.skill?.level, definition = line && this.catalog.skills().find((skill: any) => skill.id === line.skillId);
    if (!line || !definition) return null;
    const { description, numbers } = skillAtLevel(definition, level, this.locale.locale() === 'pt-BR');
    return { id: definition.id, name: line.label, level: line.value, description, effects: numbers.filter(row => !row.icon), metrics: numbers.filter(row => row.icon) };
  }
}
