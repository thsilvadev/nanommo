import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { CatalogService } from '../../core/catalog.service';
import { BattleStore, CharacterStore, InventoryStore } from '../../core/game.store';
import { Character } from '../../core/game.models';
import { LocaleService } from '../../core/locale.service';
import { isSharedBattleCurrent } from '../../core/party-projection';
import { PartyStore } from '../../core/party.store';
import { UiClockService } from '../../core/ui-clock.service';
import { CombatTimersService } from './combat-timers.service';
import { VendorStore } from '../../core/vendor.store';
import { CECILIA_LEVEL, CECILIA_QUEST, huntAfter, LessonId, LessonTips, nextLesson } from './lesson-tips';

const COPY: Record<LessonId, string> = {
  hungry: 'You got hungry and stopped hunting. Eat something from your bag. One wheat makes one bread in the city kitchen.',
  potions: 'Your potions are running out. Sell monster parts in the city and buy more.',
  cecilia: 'Cecilia has a job for you in Sierra! Look for the fortune teller with the ! over her head, near the entrance of the square.',
  inspect: 'Point at a monster\'s portrait during a battle to see its stats and drops. The ones you defeat go to the Bestiary.',
  aggressive: 'This monster is aggressive and caught you while you gathered. More speed helps you evade unwanted combat while gathering.',
  poison: 'You are poisoned. An Antidote cures it and protects you for 3 minutes. Add it to your Gambit so you drink it on your own.',
};

@Component({
  selector: 'app-lesson-tip',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.idle]': '!lesson()' },
  template: `
    <div role="status">
      @if (lesson(); as id) {
        <aside>
          <span>{{ locale.t(copy[id]) }}</span>
          <button type="button" [attr.aria-label]="locale.t('Close')" [attr.title]="locale.t('Close')" (click)="close(id)">&times;</button>
        </aside>
      }
    </div>
  `,
  // Desktop: over the canvas, under the stances and the camera button, left of where the inventory opens (game-window-defs:
  // 260px wide, 110px in from the right edge) and above a window dragged over it (window layer: 900).
  // Narrow screens: a row of its own at the top of the page, so it covers nothing.
  styles: [`
    :host {
      grid-column: 2 / 3;
      grid-row: 1;
      position: absolute;
      top: 206px;
      left: 14px;
      z-index: 901;
      width: min(19rem, calc(100% - 392px));
      pointer-events: none;
    }
    :host([hidden]) { display: none; }
    aside {
      display: flex;
      align-items: flex-start;
      gap: .5rem;
      padding: .55rem .5rem .55rem .7rem;
      border: 1px solid #b99653;
      border-radius: .35rem;
      background: #221912;
      color: #f7e4be;
      box-shadow: 0 3px 13px #0009;
      font: .82rem/1.35 system-ui, sans-serif;
      pointer-events: auto;
    }
    span { flex: 1; }
    button { flex: none; width: 1.75rem; height: 1.75rem; margin: -.25rem 0; background: transparent; border: 0; color: #dfbc86; font-size: 1.25rem; line-height: 1; cursor: pointer; }
    @media (max-width: 899px) {
      :host { grid-column: auto; grid-row: auto; position: static; z-index: 8; width: auto; }
      :host(.idle) { position: absolute; }
    }
  `],
})
export class LessonTipComponent {
  protected readonly locale = inject(LocaleService);
  protected readonly copy = COPY;
  private readonly tips = inject(LessonTips);
  private readonly character = inject(CharacterStore);
  private readonly inventory = inject(InventoryStore);
  private readonly battle = inject(BattleStore);
  private readonly party = inject(PartyStore);
  private readonly catalog = inject(CatalogService);
  private readonly timers = inject(CombatTimersService);
  private readonly vendor = inject(VendorStore);
  private readonly now = inject(UiClockService).now;
  private readonly api = inject(ApiService);
  private confirming = false;

  /** An empty bag that is still loading is not an empty bag. Later reloads keep the last read. */
  private readonly bagRead = signal(false);
  /** A fight or a poison lasts seconds: the tip stays until this character closes it. */
  private readonly happened = signal(new Set<string>());

  readonly lesson = computed(() => {
    const character = this.character.character();
    if (!character || !this.bagRead() || !this.catalog.items().length) return null;
    const happened = this.happened();
    return nextLesson({
      // Still hungry, and it was hunger that ended the hunt: being hungry in town is not enough.
      hungry: character.hungry && this.tips.hunt(character.id) === 'starved',
      hpPotions: this.inventory.items()
        .filter(row => ['heal_hp', 'heal_hp_sp'].includes((this.catalog.item(row.itemId) as any)?.effect?.type))
        .reduce((total, row) => total + row.quantity, 0),
      caughtWhileGathering: happened.has(`${character.id}:aggressive`),
      poisoned: happened.has(`${character.id}:poison`),
      fought: happened.has(`${character.id}:inspect`),
      ceciliaWaits: character.level >= CECILIA_LEVEL && this.vendor.availableQuestNotifications().some((quest: any) => quest.id === CECILIA_QUEST),
    }, this.tips.seen(character.id));
  });

  constructor() {
    effect(() => {
      if (this.inventory.state() === 'loaded') this.bagRead.set(true);
    }, { allowSignalWrites: true });
    effect(() => {
      const character = this.character.character();
      if (character) untracked(() => this.followHunt(character));
    }, { allowSignalWrites: true });
    effect(() => {
      const id = this.character.character()?.id;
      if (id && this.timers.own().some(timer => timer.kind === 'status' && timer.id === 'poison')) this.remember(`${id}:poison`);
    }, { allowSignalWrites: true });
    effect(() => {
      const id = this.character.character()?.id;
      if (id && this.fightingNow()) this.remember(`${id}:inspect`);
    }, { allowSignalWrites: true });
    effect(() => {
      const id = this.character.character()?.id;
      if (id && this.caughtNow()) this.remember(`${id}:aggressive`);
    }, { allowSignalWrites: true });
  }

  close(id: LessonId) {
    const character = this.character.character();
    if (character) this.tips.dismiss(character.id, id);
  }

  private followHunt(character: Character) {
    const hunt = huntAfter(this.tips.hunt(character.id), character);
    this.tips.setHunt(character.id, hunt);
    if (hunt === 'checking') void this.ruleOutDefeat(character.id);
  }

  /** A defeat also ends a hunt, and hunger may set in later: then the last battle is a loss. */
  private async ruleOutDefeat(characterId: string) {
    if (this.confirming) return;
    this.confirming = true;
    try {
      const history = await firstValueFrom(this.api.get<{ outcome: 'win' | 'loss' }[]>('/battles/history'));
      if (this.tips.hunt(characterId) === 'checking') this.tips.setHunt(characterId, history[0]?.outcome === 'loss' ? null : 'starved');
    } catch { /* Still 'checking': the next read asks again. */ }
    finally { this.confirming = false; }
  }

  private remember(key: string) {
    this.happened.update(previous => previous.has(key) ? previous : new Set(previous).add(key));
  }

  private fightingNow(): boolean {
    const now = this.now(), entry = this.battle.active();
    return isSharedBattleCurrent(this.party.battle(), now) || (!!entry && now >= Date.parse(entry.startAt) && now < Date.parse(entry.endAt));
  }

  /** While gathering only an aggressive monster that noticed the character starts a fight. */
  private caughtNow(): boolean {
    const character = this.character.character(), now = this.now();
    const entry = this.battle.active(), shared = this.party.battle();
    const party = isSharedBattleCurrent(shared, now) ? shared : null;
    const fight = party ?? entry;
    if (!character || !fight) return false;
    if (character.lastGrindStance !== 'gathering' || character.travelIntent || this.party.party()?.routeActivity) {
      this.tips.markElsewhere(fight.id);
      return false;
    }
    if (character.status !== 'grinding' || this.tips.wasElsewhere(fight.id)) return false;
    if (now < Date.parse(fight.startAt) || now >= Date.parse(fight.endAt)) return false;
    const foes = party
      ? party.snapshot.actors.filter(actor => actor.kind === 'monster').map(actor => actor.definitionId ?? actor.monsterId)
      : [entry!.monsterId, (entry!.log as any)?.header?.raidMonsterId];
    return foes.some(id => !!id && this.catalog.monster(id)?.isAggressive === true);
  }
}
