import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { BattleEngine, battleTicksToMilliseconds, effectiveSkillCastTicks } from '@nanommo/shared';
import { CatalogService } from '../../core/catalog.service';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { GUIDE_CARD_STYLES } from './guide-card.styles';

/** A short, a middling and a long cast. */
const EXAMPLES = ['power_strike', 'ice_bolt', 'fire_ball'] as const;
/** Cast Time Reduction that takes one more tick off a cast. */
const STEP = 100;
const ROWS = [0, 1, 2, 3, 4] as const;

/** What Cast Time Reduction does to a cast, asked of the rule the battle itself uses: the table cannot drift from it. */
@Component({
  selector: 'app-cast-time-chart', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>{{ tr('Cast time', 'Tempo de conjuração') }}</h2>
    <p class="lead">{{ tr('Some skills take a moment to come out.', 'Algumas habilidades demoram um pouco para sair.') }}
      <strong>{{ tr('Every 100 points of Cast Time Reduction (CTR) make that wait half a second shorter.', 'Cada 100 pontos de Redução do Tempo de Conjuração (CTR) cortam meio segundo dessa espera.') }}</strong></p>
    @if (mine(); as own) {
      <p class="mine">{{ tr('You have', 'Você tem') }} <b>{{ own.ctr }}</b> {{ tr('CTR now.', 'de CTR agora.') }}
        {{ tr('The next half second comes at', 'O próximo meio segundo vem com') }} <b>{{ own.next }}</b>.</p>
    }
    <div class="scroll" tabindex="0" role="region" [attr.aria-label]="tr('Cast time by CTR', 'Tempo de conjuração por CTR')">
      <table>
        <caption>{{ tr('Cast time by CTR', 'Tempo de conjuração por CTR') }}</caption>
        <thead>
          <tr>
            <th scope="col" class="first">{{ tr('Your CTR', 'Seu CTR') }}</th>
            <th scope="col">{{ tr('Time saved', 'Tempo a menos') }}</th>
            @for (skill of skills(); track skill.id) { <th scope="col"><img [src]="'/assets/ui/skill-icons/' + skill.id + '.svg'" alt=""><span>{{ locale.localized(skill, 'name') }}</span></th> }
          </tr>
        </thead>
        <tbody>
          @for (row of rows(); track row.from) {
            <tr [class.own]="row.own">
              <th scope="row">{{ row.from }} {{ tr('to', 'a') }} {{ row.from + 99 }}@if (row.own) { <small>{{ tr('you', 'você') }}</small> }</th>
              <td class="saved">{{ row.saved }}</td>
              @for (cell of row.cells; track $index) { <td [class]="cell.kind">{{ cell.text }}</td> }
            </tr>
          }
        </tbody>
      </table>
    </div>
    <ul>
      <li><b aria-hidden="true">🎯</b><span>{{ tr('Each point of DEX gives ' + perDex + ' CTR, so ' + dexPerStep + ' DEX take half a second off. Some equipment gives CTR too.', 'Cada ponto de ' + locale.t('DEX') + ' dá ' + perDex + ' de CTR. Ou seja, ' + dexPerStep + ' de ' + locale.t('DEX') + ' cortam meio segundo. Alguns equipamentos também dão CTR.') }}</span></li>
      <li><b aria-hidden="true">💯</b><span>{{ tr('Only full hundreds count: 199 is worth the same as 100.', 'Só contam as centenas completas: 199 vale o mesmo que 100.') }}</span></li>
      <li><b aria-hidden="true">⚡</b><span>{{ tr('With enough CTR, the skill comes out instantly.', 'Com CTR suficiente, a habilidade sai na hora.') }}</span></li>
      <li><b aria-hidden="true">🧪</b><span>{{ tr('The Çapó tonic doubles your CTR for 30 seconds.', 'O tônico Çapó dobra o seu CTR por 30 segundos.') }}</span></li>
    </ul>
  `,
  styles: [GUIDE_CARD_STYLES, `
    .lead strong { color: #f4d69b; font-weight: 400; }
    .mine { margin: 0 0 1rem; padding: .5rem .8rem; border-left: 3px solid #e6c084; background: #33271b; font-size: .95rem; }
    .mine b { color: #f4d69b; }
    thead th { font-size: .85rem; vertical-align: bottom; }
    thead th.first { text-align: left; }
    thead th img { display: block; width: 2.1rem; height: 2.1rem; margin: 0 auto .25rem; }
    thead th span { display: block; }
    td { height: 2.5rem; border-radius: .25rem; background: #2b231b; color: #a59679; }
    td.saved { background: none; color: #e6c084; }
    td.faster { background: #35401f; color: #e0eeb4; }
    td.instant { background: #2f5a2c; color: #d2ffc4; font-weight: 700; }
    tr.own th { color: #f4d69b; box-shadow: inset 3px 0 #e6c084; padding-left: .6rem; }
    tr.own small { margin-left: .4rem; padding: .05rem .4rem; border-radius: 1rem; background: #e6c084; color: #21180f; font-size: .75rem; }
    @media (max-width: 600px) { table { font-size: .85rem; } thead th { font-size: .72rem; } tr.own small { display: none; } }
  `],
})
export class CastTimeChartComponent {
  protected readonly locale = inject(LocaleService);
  private readonly catalog = inject(CatalogService);
  private readonly character = inject(CharacterStore);
  protected readonly perDex = BattleEngine.FROM_POINTS.castTimeReduction(1);
  protected readonly dexPerStep = STEP / this.perDex;
  protected readonly skills = computed(() => EXAMPLES.flatMap((id) => this.catalog.skills().find((skill) => skill.id === id) ?? []));
  protected readonly mine = computed(() => {
    const ctr = this.character.character()?.castTimeReduction;
    return ctr === undefined ? null : { ctr, next: (Math.floor(ctr / STEP) + 1) * STEP };
  });
  protected readonly rows = computed(() => {
    const ctr = this.mine()?.ctr;
    return ROWS.map((step) => {
      const from = step * STEP;
      return {
        from, own: ctr !== undefined && ctr >= from && ctr < from + STEP,
        saved: step ? '−' + this.seconds(step) : '—',
        cells: this.skills().map((skill) => {
          const ticks = effectiveSkillCastTicks(skill.baseCastTicks, from);
          return { kind: !ticks ? 'instant' : step ? 'faster' : 'base', text: ticks ? this.seconds(ticks) : this.tr('Instant', 'Na hora') };
        }),
      };
    });
  });
  private seconds(ticks: number): string { return this.locale.formatNumber(battleTicksToMilliseconds(ticks) / 1000) + ' s'; }
  protected tr(en: string, pt: string): string { return this.locale.locale() === 'pt-BR' ? pt : en; }
}
