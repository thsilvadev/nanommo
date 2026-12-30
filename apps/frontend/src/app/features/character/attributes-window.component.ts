import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { elementalResistances, magicReductionPercent } from '@nanommo/shared';
import { ELEMENT_NAMES } from '../../core/element-names';
import { CombatActionsStore } from '../../core/combat-actions.store';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { ProgressionStore } from '../../core/progression.store';
import { ActionStateComponent } from '../../shared/action-state.component';
import { TooltipPositionDirective } from '../play/tooltip-position.directive';
import { attributePreview, PREVIEW_STATS } from './attribute-preview';

const ATTRIBUTES = [
  ['str', 'STR increases Physical ATK.'], ['agi', 'AGI increases Attack Speed and Evasion.'],
  ['dex', 'DEX increases Accuracy and Cast Time Reduction.'], ['vit', 'VIT increases Max HP and HP Regen.'],
  ['int', 'INT increases Max SP, SP Regen and Magic ATK.'], ['luk', 'LUK increases Critical Chance.'],
] as const;

/** Window C: spend attribute points and see what they change. */
@Component({
  selector: 'app-attributes-window', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, ActionStateComponent, TooltipPositionDirective],
  template: `
    <div class="columns">
      <section>
        <h3>{{ locale.t('Attributes') }}</h3>
        <p class="points" [class.some]="pointsLeft() > 0">{{ pointsText() }}</p>
        @for (row of attributes; track row[0]) {
          <div class="attribute" [attr.data-attribute]="row[0]">
            <span class="name" tabindex="0">{{ locale.t(row[0]).toUpperCase() }}<span class="item-tooltip" role="tooltip"><span>{{ locale.t(row[1]) }}</span></span></span>
            <button type="button" class="less" [disabled]="!delta(row[0])" [attr.aria-label]="locale.t(row[0]).toUpperCase() + ' −1'" (click)="change(row[0], -1)">−</button>
            <span class="value" [class.changed]="delta(row[0])">{{ value(row[0]) }}@if (bonus(row[0])) {<em> (+{{ bonus(row[0]) }})</em>}</span>
            <button type="button" class="more" [disabled]="pointsLeft() <= 0" [attr.aria-label]="locale.t(row[0]).toUpperCase() + ' +1'" (click)="change(row[0], 1)">+</button>
          </div>
        }
        <div class="actions">
          <button type="button" class="reset" [disabled]="saving() || !hasDraft()" (click)="reset()">{{ locale.t('Reset') }}</button>
          <button type="button" class="apply" [disabled]="saving() || !hasDraft() || actions.busy('attributes', {})" (click)="apply()">{{ locale.t(saving() ? 'Applying…' : 'Apply') }}</button>
          <app-action-state [state]="actions.attributes()" [detail]="queued()" [text]="true" />
        </div>
        @if (error()) { <p class="error" role="alert">{{locale.t(error())}}</p> }
      </section>
      <section>
        <h3>{{ locale.t('Stats') }}</h3>
        <dl>
          @for (stat of statRows(); track stat.key) {
            <dt [attr.title]="stat.hint">{{ locale.t(stat.label) }}</dt>
            <dd>@if (stat.resource !== undefined) {{{ stat.resource }} / }{{ stat.value }}{{ stat.suffix }}
              @if (stat.change; as change) { <strong [class.up]="change.delta > 0">→ {{ change.after | number: '1.0-2' }}{{ stat.suffix }}</strong> }</dd>
          }
          @for (row of elementalResistanceRows(); track row.element) { <dt class="elemental-resistance" [attr.data-element]="row.element">{{ row.label }}</dt><dd>{{ row.value }}%</dd> }
        </dl>
      </section>
    </div>`,
  styleUrl: './window-content.css',
  styles: [`
    .columns { display: grid; grid-template-columns: 210px minmax(0, 1fr); gap: 18px; padding: 4px 6px 2px; }
    .points { margin: 0 0 8px; color: #9c8b72; }
    .points.some { color: #f0cd7c; font-weight: 700; }
    .attribute { display: grid; grid-template-columns: 44px 32px minmax(0, 1fr) 32px; align-items: center; gap: 6px; margin: 6px 0; }
    .name { color: #e0cba7; font-weight: 700; cursor: help; }
    .attribute button { width: 32px; height: 32px; padding: 0; border: 1px solid #7c5a33; background: #2b1c10; color: #f0cd7c; font-size: 18px; line-height: 1; }
    .attribute button:disabled { border-color: #3a2c1c; color: #5f5140; }
    .value { text-align: center; font-size: 16px; font-weight: 700; }
    .value em, .value.changed { color: #8de0a4; font-style: normal; }
    dl { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 5px 12px; margin: 0; }
    dt { color: #a99577; }
    dd { margin: 0; color: #e0cfae; text-align: end; white-space: nowrap; }
    dd strong { color: #ebbc8b; }
    dd strong.up { color: #8de0a4; }
  `],
})
export class AttributesWindowComponent {
  protected readonly attributes = ATTRIBUTES;
  protected readonly locale = inject(LocaleService);
  protected readonly actions = inject(CombatActionsStore);
  private readonly character = inject(CharacterStore);
  private readonly draft = inject(ProgressionStore).attributeDraft;
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly pointsLeft = computed(() => Number(this.character.character()?.unspentAttributePoints ?? 0) - Object.values(this.draft()).reduce((sum, points) => sum + points, 0));
  protected readonly hasDraft = computed(() => Object.keys(this.draft()).length > 0);
  protected readonly pointsText = computed(() => {
    const points = Math.max(0, this.pointsLeft());
    return this.locale.t(points === 0 ? 'No points to spend' : points === 1 ? '1 point to spend' : '{n} points to spend').replace('{n}', String(points));
  });
  protected readonly statRows = computed(() => {
    const character = this.character.character(), draft = this.draft();
    const preview = new Map((character && Object.keys(draft).length ? attributePreview(character, draft) : []).map((row) => [row.key, row]));
    return PREVIEW_STATS.map(([key, , label]) => ({
      key, label, change: key === 'moveSpeed' ? undefined : preview.get(key),
      value: key === 'moveSpeed' ? this.moveSpeed() : character?.[key],
      resource: key === 'maxHp' ? character?.hpCurrent : key === 'maxSp' ? character?.spCurrent : undefined,
      suffix: key === 'criticalChance' ? '%' : key.endsWith('PerTenTicks') ? ' / 10 s' : '',
      hint: key === 'mdef' ? this.locale.t('Reduces magic damage by {n}%').replace('{n}', String(magicReductionPercent(Number(character?.mdef ?? 0)))) : null,
    }));
  });

  protected value(key: string): number { return Number((this.character.character() as any)?.[key] ?? 0) + this.delta(key); }
  protected delta(key: string): number { return this.draft()[key] ?? 0; }
  protected bonus(key: string): number { return Number((this.character.character() as any)?.attributeBonuses?.[key.toUpperCase()] ?? 0); }
  protected change(key: string, by: number): void {
    if (by > 0 && this.pointsLeft() <= 0) return;
    const next = { ...this.draft(), [key]: this.delta(key) + by };
    if (next[key] <= 0) delete next[key];
    this.draft.set(next);
  }
  protected reset(): void { this.draft.set({}); this.error.set(null); }
  protected async apply(): Promise<void> {
    if (!this.hasDraft() || this.saving() || this.actions.busy('attributes', {})) return;
    this.saving.set(true); this.error.set(null);
    try { await this.character.spend(this.draft()); this.draft.set({}); }
    catch (e: any) { if (!e?.combatActionUncertain) this.error.set(this.locale.t(e?.error?.message ?? e?.message ?? 'Could not apply the points.')); }
    finally { this.saving.set(false); }
  }
  protected queued(): string {
    return Object.entries((this.actions.attributes()?.target.attributes ?? {}) as Record<string, number>).filter(([, points]) => points > 0)
      .map(([key, points]) => `${this.locale.t(key).toUpperCase()} +${points}`).join(', ');
  }
  protected elementalResistanceRows() {
    const c = this.character.character();
    const values: Record<string, number> = c?.elementalResistances ?? elementalResistances(c?.elementalAffinity);
    return ['water', 'earth', 'fire', 'wind', 'holy', 'shadow'].map((element) => ({ element, label: this.locale.t(`${ELEMENT_NAMES[element]} Resistance`), value: Number(values[element] ?? 0) }));
  }
  private moveSpeed(): number | string { const c = this.character.character() as any, level = Number(c?.level ?? 0); return level > 0 ? Number(c?.moveSpeed ?? 50 + level) : '—'; }
}
