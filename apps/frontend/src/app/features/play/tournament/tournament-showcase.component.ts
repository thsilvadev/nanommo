import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import type { CharacterAppearance, Sex } from '@nanommo/shared';
import { CharacterViewerComponent } from '../../../shared/character-viewer/character-viewer.component';
import type { AnimationSource } from '../../../shared/character-viewer/character-viewer.types';
import { weaponTypeIcon } from '../../../shared/weapon-type-icon';
import { CatalogService } from '../../../core/catalog.service';
import { prefightRoutine, showcaseIndex, showcaseLoadout, showcaseSides, type ShowcaseFighter } from './prep-showcase';
import { tournamentTeamName } from './tournament-team-name';

/**
 * One box of the preparation showcase (left: the first four teams, right: the last four): the fighter
 * whose 10 s slot is running, in 3D, warming up for the fight.
 */
@Component({
  selector: 'app-tournament-showcase',
  standalone: true,
  imports: [CharacterViewerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.left]': "side() === 'left'", '[class.right]': "side() === 'right'" },
  template: `
    @if (shown(); as s) {
      <figure class="showcase" [attr.data-team]="s.fighter.team" [attr.aria-label]="s.fighter.name">
        @for (view of [s]; track view.key) {
          <div class="showcase-stage">
            @if (view.look; as look) {
              <app-character-viewer framing="portrait" [sex]="look.sex" [heightCm]="look.heightCm" [appearance]="look.appearance"
                [dominantHand]="look.dominantHand" [mainHandType]="view.loadout.hands.main" [offHandType]="view.loadout.hands.off"
                [equipment]="view.loadout.equipment" [animation]="view.animation" />
            }
          </div>
        }
        <figcaption>
          <span class="showcase-team">{{ teamName(s.fighter.team) }}</span>
          <strong class="showcase-name" [class.bot]="s.fighter.kind === 'bot'">{{ s.fighter.name }}</strong>
          @if (s.loadout.weapon) { <img class="showcase-weapon" [src]="weaponIcon(s.loadout.weapon)" [alt]="s.loadout.weapon"> }
          <span class="showcase-count">{{ s.index + 1 }}/{{ s.count }}</span>
        </figcaption>
      </figure>
    }
  `,
  styleUrl: './tournament-showcase.css',
})
export class TournamentShowcaseComponent {
  private readonly catalog = inject(CatalogService);
  readonly side = input.required<'left' | 'right'>();
  readonly roster = input.required<ReadonlyArray<ShowcaseFighter>>();
  readonly colors = input.required<readonly string[]>();
  /** End of the preparation (ISO). */
  readonly deadline = input.required<string>();
  /** Server time (the deadline's clock). */
  readonly clock = input<() => number>(() => Date.now());
  private readonly tick = signal(0);
  protected readonly teamName = (team: string) => tournamentTeamName(team);
  protected readonly weaponIcon = weaponTypeIcon;

  constructor() {
    const timer = setInterval(() => this.tick.update((n) => n + 1), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected readonly shown = computed(() => {
    this.tick();
    const fighters = showcaseSides(this.roster(), this.colors())[this.side() === 'left' ? 0 : 1];
    const now = this.clock()();
    const { index, slotStartMs } = showcaseIndex(fighters.length, Date.parse(this.deadline()), now);
    if (index < 0) return null;
    const fighter = fighters[index];
    const loadout = showcaseLoadout(fighter, (id) => this.catalog.item(id) as { weaponType?: string } | undefined);
    const routine = prefightRoutine(loadout.weapon, slotStartMs, index);
    // The viewer's rig runs on the browser clock; the routine on the server's.
    const skew = now - Date.now();
    const animation: AnimationSource = (t: number) => routine(t + skew);
    const raw = fighter.look;
    const look = raw?.appearance ? {
      appearance: raw.appearance as CharacterAppearance, sex: (raw.sex ?? 'male') as Sex, heightCm: raw.heightCm ?? 175, dominantHand: raw.dominantHand ?? 'right',
    } : null;
    return { key: `${fighter.id}@${slotStartMs}`, fighter, index, count: fighters.length, loadout, look, animation };
  }, { equal: (a, b) => a?.key === b?.key });
}
