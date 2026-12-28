import { visibleEssence, type EssenceItem } from '@nanommo/shared';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LocaleService } from '../../../core/locale.service';
import { CatalogService } from '../../../core/catalog.service';
import { CharacterViewerComponent } from '../../../shared/character-viewer/character-viewer.component';
import { portraitEquipment, portraitHandTypes, portraitRefinement } from '../character-portrait';
import type { SharedActorLook } from '../arena/arena-battle';
import { tournamentTeamName } from './tournament-team-name';

interface Champion {
  streak: number;
  fighters: {
    id: string;
    name: string;
    kind: string;
    gear?: { slot: string; itemId: string; instanceData?: unknown }[];
    look?: SharedActorLook;
  }[];
}

@Component({
  selector: 'app-tournament-victory',
  standalone: true,
  imports: [CharacterViewerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="stage" aria-labelledby="victory-title">
      <div class="confetti" aria-hidden="true">
        @for (piece of confetti; track $index) {
          <i [style.left.%]="piece.left" [style.background-color]="piece.color"
            [style.animation-duration.s]="piece.duration" [style.animation-delay.s]="piece.delay"></i>
        }
      </div>
      <header>
        <h2 id="victory-title">{{ teamName('idle-lords', champion().streak) }}</h2>
        <p>{{locale.t('Tournament Champions')}}</p>
      </header>
      <div class="lineup">
        @for (fighter of lineup(); track fighter.id) {
          <figure>
            @if (fighter.look; as look) {
              @if (look.appearance; as appearance) {
                <app-character-viewer framing="portrait" [sex]="look.sex" [heightCm]="look.heightCm"
                  [appearance]="appearance" [dominantHand]="look.dominantHand ?? 'right'"
                  [mainHandType]="fighter.hands.main" [offHandType]="fighter.hands.off"
                  [equipment]="fighter.equipment" [refinement]="fighter.refinement" [essence]="fighter.essence"
                  [animation]="fighter.animation" [attr.aria-label]="fighter.name" />
              }
            }
            <figcaption [class.bot]="fighter.kind === 'bot'">{{fighter.name}}</figcaption>
          </figure>
        }
      </div>
    </section>
  `,
  styleUrl: './tournament-victory.component.css',
})
export class TournamentVictoryComponent {
  protected readonly locale = inject(LocaleService);
  private readonly catalog = inject(CatalogService);
  readonly champion = input.required<Champion>();
  protected readonly teamName = tournamentTeamName;
  protected readonly lineup = computed(() => this.champion().fighters.map((fighter, index) => {
    const gear = fighter.gear ?? [];
    return { ...fighter, hands: portraitHandTypes(gear, id => this.catalog.item(id)),
      equipment: portraitEquipment(gear), refinement: portraitRefinement(gear), essence: visibleEssence(gear, id => this.catalog.item(id) as EssenceItem | undefined),
      animation: { base: 'Dance' as const, loopOffsetMs: index * 713 } };
  }));
  protected readonly confetti = Array.from({ length: 55 }, (_, index) => ({
    left: (index * 37) % 101,
    duration: 3 + (index % 9) * .34,
    delay: -(index % 13) * .51,
    color: ['#ffd873', '#d8abff', '#ace4e6', '#eb896c', '#fff7d2'][index % 5],
  }));
}
