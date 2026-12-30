import { CommonModule } from '@angular/common';
import { Component, Input, inject } from '@angular/core';
import { battleTicksToMilliseconds } from '@nanommo/shared';
import { LocaleService } from '../../core/locale.service';

/** `sentence`: the label is a text to translate, not an abbreviation. */
export interface CombatantStatRow { label: string; value: string; sentence?: true }
export interface CombatantDropRow { name: string; percent: number }

/** Shared snapshot vocabulary for monsters and future player target details. How often a monster hits is only in its definition: spread it under the snapshot to show it. */
export function combatantStatRows(snapshot: object | null | undefined): CombatantStatRow[] {
  const values = (snapshot ?? {}) as Record<string, unknown>;
  const ticks = Number(values['atkSpeedTicks']);
  const rows: CombatantStatRow[] = [['HP', values['maxHp'] == null ? 'hp' : 'maxHp'],['SP', values['maxSp'] == null ? 'sp' : 'maxSp'],['ATK','atk'],['MATK','matk'],['DEF','def'],['MDEF', values['mdef'] == null && values['mdefPercent'] != null ? 'mdefPercent' : 'mdef'],['ACC','accuracy'],['EVA','evasion'],['CRIT','critChance'],['MSPD', values['moveSpeed'] == null ? 'moveSpd' : 'moveSpeed']].map(([label,key]) => ({
    label, value: values[key] == null ? '—' : String(values[key]) + (key === 'mdefPercent' || key === 'critChance' ? '%' : ''),
  }));
  if (ticks > 0) rows.push({ label: 'Attacks every', sentence: true, value: `${battleTicksToMilliseconds(ticks) / 1000}s` });
  return rows;
}

/** Omit drops for players; pass an array (including empty) for monsters. */
@Component({
  selector: 'app-combatant-details', standalone: true, imports: [CommonModule],
  template: `
    <small class="portrait-section-label">{{ locale.t('STATS') }}</small>
    <div class="portrait-detail-row" *ngFor="let stat of stats"><span>{{stat.sentence ? locale.t(stat.label) : stat.label}}</span><b>{{locale.decimal(stat.value)}}</b></div>
    <ng-container *ngIf="drops !== null">
      <small class="portrait-section-label portrait-drops-heading">{{ locale.t('DROPS') }}</small>
      <div class="portrait-detail-row" *ngFor="let drop of drops"><span>{{drop.name}}</span><b>{{locale.decimal((drop.percent | number:'1.0-3') + '%')}}</b></div>
      <small *ngIf="!drops?.length">{{ locale.t('No listed drops.') }}</small>
    </ng-container>`,
})
export class CombatantDetailsComponent {
  protected readonly locale = inject(LocaleService);
  @Input() stats: CombatantStatRow[] = [];
  @Input() drops: CombatantDropRow[] | null = null;
}
