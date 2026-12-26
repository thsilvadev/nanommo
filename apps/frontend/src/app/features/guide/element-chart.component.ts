import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ELEMENTS, elementalMultiplier } from '@nanommo/shared';
import { ELEMENT_NAMES } from '../../core/element-names';
import { LocaleService } from '../../core/locale.service';

type Kind = 'strong' | 'even' | 'weak' | 'same';
const KIND: Readonly<Record<string, Kind>> = { '1.5': 'strong', '1': 'even', '0.75': 'weak', '0.5': 'same' };
/** Each one beats the next, back to where it started. */
const CYCLE = ['fire', 'earth', 'wind', 'water', 'fire'] as const;

/** Which element beats which, asked of the rule the battle itself uses: the table cannot drift from it. */
@Component({
  selector: 'app-element-chart', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>{{ locale.t('Elements') }}</h2>
    <div class="who-beats">
      <p class="chain">
        @for (element of cycle; track $index) {
          <span class="element"><img [src]="icon(element)" alt="">{{ name(element) }}</span>
          @if (!$last) { <i aria-hidden="true">➜</i> }
        }
        <small>{{ locale.t('Each one beats the next.') }}</small>
      </p>
      <p class="chain">
        <span class="element"><img [src]="icon('holy')" alt="">{{ name('holy') }}</span><i aria-hidden="true">⇄</i>
        <span class="element"><img [src]="icon('shadow')" alt="">{{ name('shadow') }}</span>
        <small>{{ locale.t('Each one beats the other.') }}</small>
      </p>
    </div>
    <div class="scroll" tabindex="0" role="region" [attr.aria-label]="locale.t('Damage by element')">
      <table>
        <caption>{{ locale.t('Damage by element') }}</caption>
        <thead>
          <tr><td class="corner"><span>{{ locale.t('Attack') }} ▾</span><span>{{ locale.t('Target') }} ▸</span></td>
            @for (element of elements; track element) { <th scope="col"><img [src]="icon(element)" alt=""><span>{{ name(element) }}</span></th> }
          </tr>
        </thead>
        <tbody>
          @for (row of rows(); track row.element) {
            <tr><th scope="row"><img [src]="icon(row.element)" alt=""><span>{{ name(row.element) }}</span></th>
              @for (cell of row.cells; track $index) { <td [class]="cell.kind">{{ cell.text }}</td> }
            </tr>
          }
        </tbody>
      </table>
    </div>
    <ul>
      <li><img [src]="icon('neutral')" alt=""><span>{{ locale.t('Neutral deals and takes normal damage against everything.') }}</span></li>
      <li><b aria-hidden="true">👢</b><span>{{ locale.t('The element of your body comes from your shoes.') }}</span></li>
      <li><b aria-hidden="true">⚔️</b><span>{{ locale.t('Your attack takes the element of your weapon, and each skill has its own.') }}</span></li>
    </ul>
  `,
  styles: [`
    :host { display: block; margin-top: 1.6rem; padding: 1rem 1.2rem 1.1rem; border: 1px solid #766044; border-radius: .4rem; background: linear-gradient(180deg, #2a2018, #1b1510); }
    h2 { margin: 0 0 .8rem; color: #f4d69b; font: 1.4rem Georgia, serif; }
    img { display: inline-block; width: 1.8rem; height: 1.8rem; vertical-align: middle; }
    .who-beats { display: flex; flex-wrap: wrap; gap: .7rem 2.5rem; margin-bottom: 1rem; }
    .chain { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem .6rem; margin: 0; }
    .chain i { color: #e6c084; font-style: normal; }
    .chain small { flex-basis: 100%; color: #bba98a; font-size: .85rem; }
    .element { display: inline-flex; align-items: center; gap: .35rem; }
    .scroll { overflow-x: auto; }
    table { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 3px; text-align: center; font-variant-numeric: tabular-nums; }
    caption { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    th { padding: .35rem .3rem; font-weight: 400; color: #e7dbc4; }
    thead th span { display: block; font-size: .85rem; }
    tbody th { text-align: left; white-space: nowrap; }
    tbody th span { margin-left: .4rem; }
    .corner { color: #bba98a; font-size: .8rem; text-align: left; }
    .corner span { display: block; }
    td.strong, td.weak, td.same, td.even { height: 2.5rem; border-radius: .25rem; }
    td.even { background: #2b231b; color: #a59679; }
    td.strong { background: #2f5a2c; color: #d2ffc4; font-weight: 700; }
    td.weak { background: #58401c; color: #ffdf9c; }
    td.same { background: #5c2620; color: #ffc6b8; }
    @media (max-width: 600px) { thead th span { display: none; } .corner { width: 5.2rem; } tbody th { font-size: .8rem; } tbody th img { width: 1.3rem; height: 1.3rem; } td { font-size: .85rem; } }
    ul { display: grid; gap: .35rem; margin: .9rem 0 0; padding: 0; list-style: none; font-size: .95rem; }
    li { display: flex; align-items: center; gap: .55rem; }
    li img, li b { width: 1.5rem; text-align: center; flex: none; }
  `],
})
export class ElementChartComponent {
  protected readonly locale = inject(LocaleService);
  protected readonly elements = ELEMENTS;
  protected readonly cycle = CYCLE;
  protected readonly rows = computed(() => {
    const number = new Intl.NumberFormat(this.locale.locale());
    return ELEMENTS.map((element) => ({ element, cells: ELEMENTS.map((target) => {
      const times = elementalMultiplier(element, target);
      return { kind: KIND[times], text: '×' + number.format(times) };
    }) }));
  });
  protected name(element: string): string { return this.locale.t(ELEMENT_NAMES[element]); }
  protected icon(element: string): string { return `/assets/ui/elements/${element}.svg`; }
}
