import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TOWN_MAP_ID } from '@nanommo/shared';
import { GAME_WINDOWS } from '../../core/game-windows.store';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { FirstTrip } from '../play/first-trip';
import { AttributeChartComponent } from './attribute-chart.component';
import { CastTimeChartComponent } from './cast-time-chart.component';
import { ElementChartComponent } from './element-chart.component';
import { GUIDE, GuideChart } from './guide-content';
import { guideBlocks } from './guide-text';

const CHART_NAMES: Readonly<Record<GuideChart, readonly [en: string, pt: string]>> = {
  attributes: ['Attributes', 'Atributos'], cast: ['Cast time', 'Tempo de conjuração'], elements: ['Elements', 'Elementos'],
};

@Component({
  standalone: true,
  imports: [NgTemplateOutlet, AttributeChartComponent, CastTimeChartComponent, ElementChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template #line let-spans>@for (span of spans; track $index) {@switch (span.kind) {@case ('strong') {<strong>{{ span.text }}</strong>}@case ('key') {<kbd>{{ span.text }}</kbd>}@default {{{ span.text }}}}}</ng-template>
    <article class="guide">
      <header>
        <h1>{{ locale.t('Game guide') }}</h1>
        @if (canReplay()) {
          <button type="button" (click)="replay()">{{ locale.t('Revisit the first trip') }}</button>
        }
      </header>
      <nav [attr.aria-label]="locale.t('Game guide')">
        @for (link of links(); track link.id) { <button type="button" (click)="show(link.id)">{{ link.name }}</button> }
      </nav>
      @for (group of groups(); track group.id) {
        <section [attr.data-guide]="group.id">
          <h2>{{ group.title }}</h2>
          @for (topic of group.topics; track topic.title) {
            <details>
              <summary>{{ topic.title }}</summary>
              <div class="answer">
                @for (block of topic.blocks; track $index) {
                  @switch (block.kind) {
                    @case ('list') { <ul>@for (item of block.items; track $index) { <li><ng-container *ngTemplateOutlet="line; context: { $implicit: item }" /></li> }</ul> }
                    @case ('steps') { <ol>@for (item of block.items; track $index) { <li><ng-container *ngTemplateOutlet="line; context: { $implicit: item }" /></li> }</ol> }
                    @case ('rows') {
                      <table><tbody>@for (row of block.rows; track $index) {
                        <tr><th scope="row"><ng-container *ngTemplateOutlet="line; context: { $implicit: row[0] }" /></th><td><ng-container *ngTemplateOutlet="line; context: { $implicit: row[1] }" /></td></tr>
                      }</tbody></table>
                    }
                    @case ('text') { <p><ng-container *ngTemplateOutlet="line; context: { $implicit: block.spans }" /></p> }
                  }
                }
              </div>
            </details>
          }
        </section>
        @for (chart of group.charts; track chart) {
          @switch (chart) {
            @case ('attributes') { <app-attribute-chart data-guide="attributes" /> }
            @case ('cast') { <app-cast-time-chart data-guide="cast" /> }
            @case ('elements') { <app-element-chart data-guide="elements" /> }
          }
        }
      }
    </article>
  `,
  styles: [`
    :host { display: block; height: 100%; overflow: auto; color: #e7dbc4; font-size: 1.05rem; }
    .guide { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.2rem; max-width: 56rem; margin: 0 auto; padding: clamp(1rem, 4vw, 2.5rem); }
    header { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 1rem; border-bottom: 1px solid #766044; }
    h1 { font: 2rem Georgia, serif; margin: 0 0 .75rem; color: #f4d69b; }
    header button, nav button { border: 1px solid #99794b; color: #f4d69b; background: #2e2118; padding: .45rem .75rem; border-radius: .3rem; cursor: pointer; font-size: .95rem; }
    nav { display: flex; flex-wrap: wrap; gap: .5rem; }
    nav button { border-color: #594633; border-radius: 2rem; padding: .3rem .85rem; }
    header button:hover, nav button:hover { border-color: #e6c084; background: #3d2c1f; }
    section { padding: 1rem 1.2rem .6rem; border: 1px solid #766044; border-radius: .4rem; background: linear-gradient(180deg, #2a2018, #1b1510); }
    [data-guide] { scroll-margin-top: 1rem; }
    h2 { margin: 0 0 .5rem; color: #f4d69b; font: 1.4rem Georgia, serif; }
    details + details { border-top: 1px solid #463727; }
    summary { display: flex; align-items: center; gap: .6rem; padding: .6rem .2rem; line-height: 1.3; cursor: pointer; list-style: none; }
    summary::-webkit-details-marker { display: none; }
    summary::before { content: ''; flex: none; width: .45rem; height: .45rem; border: solid #c49a50; border-width: 0 2px 2px 0; rotate: -45deg; transition: rotate .15s; }
    summary:hover, details[open] > summary { color: #f4d69b; }
    details[open] > summary::before { rotate: 45deg; }
    .answer { display: grid; gap: .55rem; margin: 0 .2rem 1rem .25rem; padding-left: 1rem; border-left: 2px solid #594633; font-size: .98rem; line-height: 1.5; }
    .answer p { margin: 0; }
    .answer strong { color: #f0cd8c; }
    .answer ul, .answer ol { display: grid; gap: .25rem; margin: 0; padding-left: 1.4rem; }
    .answer ul { list-style: disc; }
    .answer ol { list-style: decimal; }
    .answer li::marker { color: #c49a50; }
    .answer table { width: 100%; border-collapse: separate; border-spacing: 0 3px; }
    .answer th, .answer td { padding: .4rem .7rem; background: #2f2419; text-align: left; vertical-align: top; }
    .answer th { width: 34%; border-radius: .25rem 0 0 .25rem; font-weight: 400; }
    .answer td { border-radius: 0 .25rem .25rem 0; }
    kbd { display: inline-block; padding: .05rem .45rem; border: 1px solid #766044; border-bottom-width: 2px; border-radius: .25rem; background: #17110c; color: #f4d69b; font: .88rem ui-monospace, Consolas, monospace; }
  `],
})
export class GuideComponent {
  protected readonly locale = inject(LocaleService);
  private readonly windows = inject(GAME_WINDOWS);
  private readonly character = inject(CharacterStore);
  private readonly trip = inject(FirstTrip);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly language = computed(() => this.locale.locale() === 'pt-BR' ? 1 : 0);
  /** The windows and their keys, from the windows themselves. */
  private readonly windowKeys = computed(() => this.windows.map((def) => `\`${def.key.toUpperCase()}\` | ${this.locale.t(def.button ?? def.title)}`).join('\n'));
  protected readonly groups = computed(() => GUIDE.map((group) => ({
    id: group.id, title: group.title[this.language()], charts: group.charts ?? [],
    topics: group.topics.map(([title, answer]) => ({ title: title[this.language()], blocks: guideBlocks(answer[this.language()].replace('{windows}', this.windowKeys())) })),
  })));
  protected readonly links = computed(() => this.groups().flatMap((group) => [
    { id: group.id, name: group.title }, ...group.charts.map((chart) => ({ id: chart as string, name: CHART_NAMES[chart][this.language()] })),
  ]));
  protected readonly canReplay = computed(() => this.character.character()?.currentMapId === TOWN_MAP_ID);

  protected show(id: string) { this.host.nativeElement.querySelector(`[data-guide="${id}"]`)?.scrollIntoView({ behavior: 'smooth' }); }

  protected replay() {
    const character = this.character.character();
    if (!character || !this.canReplay()) return;
    this.trip.replay(character.id);
    void this.router.navigateByUrl('/play/grind');
  }
}
