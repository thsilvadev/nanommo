import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { BattleEngine } from '@nanommo/shared';
import { LocaleService } from '../../core/locale.service';
import { PREVIEW_STATS } from '../character/attribute-preview';
import { GUIDE_CARD_STYLES } from './guide-card.styles';

/** Fewer would round the regeneration, which moves one point every 20. */
const POINTS = 20;
const GOOD_FOR = [
  ['str', 'Hitting hard with weapons', 'Bater forte com armas'],
  ['agi', 'Attacking more often and dodging', 'Atacar mais vezes e desviar'],
  ['dex', 'Casting faster and missing less', 'Conjurar mais rápido e errar menos'],
  ['vit', 'Taking more hits', 'Aguentar mais pancada'],
  ['int', 'Magic, and SP for your skills', 'Magia, e SP para as habilidades'],
  ['luk', 'Critical hits', 'Acertos críticos'],
] as const;

/** What the same points of each attribute give, asked of the formulas the game uses. */
@Component({
  selector: 'app-attribute-chart', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>{{ locale.t('Attributes') }}</h2>
    <div class="scroll" tabindex="0" role="region" [attr.aria-label]="title()">
      <table>
        <caption>{{ title() }}</caption>
        <thead><tr><th scope="col" class="name"><span class="sr">{{ locale.t('Attributes') }}</span></th><th scope="col">{{ tr('Good for', 'Bom para') }}</th><th scope="col">{{ title() }}</th></tr></thead>
        <tbody>
          @for (row of rows(); track row.name) {
            <tr><th scope="row">{{ row.name }}</th><td>{{ row.use }}</td>
              <td>@for (gain of row.gains; track gain.label) { <span class="gain"><b>{{ gain.value }}</b> {{ gain.label }}</span> }</td></tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styles: [GUIDE_CARD_STYLES, `
    table { text-align: left; }
    thead th { color: #bba98a; font-size: .85rem; }
    .name { width: 4.2rem; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    tbody th { padding-left: .6rem; border-radius: .25rem; background: #3a2c1d; color: #f4d69b; }
    td { padding: .5rem .7rem; border-radius: .25rem; background: #2b231b; font-size: .95rem; line-height: 1.4; }
    .gain { display: block; }
    .gain b { color: #d2ffc4; }
    @media (max-width: 600px) { .name { width: 3rem; } td { padding: .4rem; font-size: .8rem; } tbody th { padding-left: .3rem; font-size: .85rem; } }
  `],
})
export class AttributeChartComponent {
  protected readonly locale = inject(LocaleService);
  protected readonly title = computed(() => this.tr(`${POINTS} points give`, `${POINTS} pontos dão`));
  protected readonly rows = computed(() => {
    // From a multiple of every divisor in the formulas, so that rounding does not favour any of them.
    const base = Object.fromEntries(GOOD_FOR.map(([key]) => [key, 60]));
    const before = BattleEngine.calculateDerivedStats(1, base, {}) as unknown as Record<string, number>;
    return GOOD_FOR.map(([key, en, pt]) => {
      const after = BattleEngine.calculateDerivedStats(1, { ...base, [key]: base[key] + POINTS }, {}) as unknown as Record<string, number>;
      const gains = PREVIEW_STATS.flatMap(([, formula, label]) => {
        const more = formula ? Number((after[formula] - before[formula]).toFixed(1)) : 0;
        if (!more) return [];
        const regen = formula === 'hpRegenPerTenTicks' || formula === 'spRegenPerTenTicks';
        return [{ value: `+${this.locale.formatNumber(more)}${formula === 'critChance' ? '%' : ''}`, label: this.locale.t(label) + (regen ? this.tr(' every 10 s', ' a cada 10 s') : '') }];
      });
      return { name: this.locale.t(key.toUpperCase()), use: this.tr(en, pt), gains };
    });
  });
  protected tr(en: string, pt: string): string { return this.locale.locale() === 'pt-BR' ? pt : en; }
}
