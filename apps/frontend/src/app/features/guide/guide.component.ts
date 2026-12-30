import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TOWN_MAP_ID } from '@nanommo/shared';
import { GAME_WINDOWS } from '../../core/game-windows.store';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { FirstTrip } from '../play/first-trip';
import { ElementChartComponent } from './element-chart.component';
import { GUIDE } from './guide-content';

@Component({
  standalone: true,
  imports: [ElementChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="guide">
      <header>
        <h1>{{ locale.t('Game guide') }}</h1>
        @if (canReplay()) {
          <button type="button" (click)="replay()">{{ locale.t('Revisit the first trip') }}</button>
        }
      </header>
      <div class="topics">
        @for (group of groups; track group.title[0]) {
          <section>
            <h2>{{ group.title[language()] }}</h2>
            @for (topic of group.topics; track topic[0][0]) {
              <details>
                <summary>{{ topic[0][language()] }}</summary>
                <p>{{ text(topic[1][language()]) }}</p>
              </details>
            }
          </section>
        }
      </div>
      <app-element-chart />
    </article>
  `,
  styles: [`
    :host { display: block; height: 100%; overflow: auto; color: #e7dbc4; }
    .guide { max-width: 62rem; margin: 0 auto; padding: clamp(1rem, 4vw, 2.5rem); }
    header { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 1rem; border-bottom: 1px solid #766044; }
    h1 { font: 2rem Georgia, serif; margin: 0 0 .75rem; color: #f4d69b; }
    header button { border: 1px solid #99794b; color: #f4d69b; background: #2e2118; padding: .45rem .75rem; border-radius: .3rem; cursor: pointer; }
    .topics { display: grid; gap: .7rem 2rem; grid-template-columns: repeat(auto-fit,minmax(min(100%,17rem),1fr)); align-items: start; }
    h2 { color: #e6c084; font: 1.25rem Georgia, serif; margin: 1.2rem 0 .45rem; }
    details { border-bottom: 1px solid #594633; }
    summary { cursor: pointer; padding: .55rem .2rem; line-height: 1.25; }
    details p { margin: 0 .2rem .7rem 1.2rem; font-size: .9rem; line-height: 1.5; white-space: pre-line; }
  `],
})
export class GuideComponent {
  protected readonly locale = inject(LocaleService);
  protected readonly language = computed(() => this.locale.locale() === 'pt-BR' ? 1 : 0);
  protected readonly groups = GUIDE;
  /** The windows and their keys, from the windows themselves. */
  private readonly windowKeys = computed(() => this.windows.map((def) => `${this.locale.t(def.button ?? def.title)} (${def.key.toUpperCase()})`).join(', '));
  protected text(answer: string): string { return answer.replace('{windows}', this.windowKeys()); }
  private readonly windows = inject(GAME_WINDOWS);
  private readonly character = inject(CharacterStore);
  private readonly trip = inject(FirstTrip);
  private readonly router = inject(Router);
  protected readonly canReplay = computed(() => this.character.character()?.currentMapId === TOWN_MAP_ID);

  protected replay() {
    const character = this.character.character();
    if (!character || !this.canReplay()) return;
    this.trip.replay(character.id);
    void this.router.navigateByUrl('/play/grind');
  }
}
