import { EssenceGlowDirective } from '../../../shared/essence-glow.directive';
import { weaponTypeIcon } from '../../../shared/weapon-type-icon';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { LocaleService } from '../../../core/locale.service';
import { CatalogService } from '../../../core/catalog.service';
import { projectCombatTimers, type CombatTimer } from '../../../shared/combat-timers';
import { CombatTimersComponent } from '../combat-timers.component';
import type { FaceLook } from '../arena/character-face.service';
import type { ArenaBattle } from '../arena/arena.types';
import { SkillTooltipComponent } from '../../../shared/skill-tooltip.component';
import { ItemIllustrationComponent } from '../../../shared/item-illustration.component';
import { TooltipPositionDirective } from '../tooltip-position.directive';
import { TournamentPortraits } from './tournament-portraits';
import { TournamentPadlockComponent } from './tournament-padlock.component';

interface UnitGear { slot: string; itemId: string; instanceData?: unknown }
interface TournamentUnit {
  id: string; name: string; kind?: string; team?: string; locked?: boolean;
  main?: string[]; look?: FaceLook | null; gear?: UnitGear[]; gearInfluence?: Partial<Record<'str' | 'agi' | 'dex' | 'vit' | 'int' | 'luk', number>>; attributes?: Record<string, number>;
  mastery?: { category: string; ranks: Record<string, number> }[]; courtesy?: string[]; diet?: string[];
}

const slots = [
  ['head', 'Head', 'head'], ['body', 'Body', 'body'], ['cape', 'Cape', 'cape'], ['shoes', 'Boots', 'boots'],
  ['mainHand', 'Main hand', 'hand'], ['offHand', 'Off hand', 'hand'],
  ['accessoryLeft', 'Left accessory', 'accessory'], ['accessoryRight', 'Right accessory', 'accessory'],
] as const;

@Component({
  standalone: true, selector: 'app-tournament-unit-card', imports: [EssenceGlowDirective, CommonModule, CombatTimersComponent, SkillTooltipComponent, ItemIllustrationComponent, TooltipPositionDirective, TournamentPadlockComponent],
  templateUrl: './tournament-unit-card.component.html', styleUrl: './tournament-unit-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The followed fighter's card in the side panel: icons twice the size, larger text.
  host: { '[class.big]': 'focused() || large()' },
})
export class TournamentUnitCardComponent {
  readonly fighter = input.required<TournamentUnit>();
  readonly focused = input(false);
  /** Big icons and text without the focused extras (the pre-battle side rosters). */
  readonly large = input(false);
  /** A spectator sees only names of other teams: no empty build block under them. */
  protected hasBuild(): boolean {
    const f = this.fighter();
    return !!(f.attributes || f.gearInfluence || f.gear || f.courtesy?.length || f.diet?.length || f.mastery?.length);
  }
  readonly readOnly = input(false);
  readonly battle = input<ArenaBattle | null>(null);
  readonly now = input<(() => number) | null>(null);
  private readonly portraits = inject(TournamentPortraits);
  protected readonly locale = inject(LocaleService);
  protected readonly catalog = inject(CatalogService);
  protected readonly portrait = signal<string | null>(null);
  protected readonly expanded = signal(true);
  protected readonly timers = signal<CombatTimer[]>([]);
  protected readonly skillTimers = computed(() => new Map(this.timers()
    .filter(timer => timer.kind === 'skill').map(timer => [timer.id, { ...timer, seconds: Math.ceil(timer.remainingSeconds) }])));
  protected readonly otherTimers = computed(() => this.timers().filter(timer => timer.kind !== 'skill'));
  protected readonly equipment = computed(() => slots.map(([id, label, icon]) => {
    const row = this.fighter().gear?.find(gear => gear.slot === id);
    return { id, label: this.locale.t(label), row, name: row ? this.catalog.itemName(row.itemId, row.instanceData) : this.locale.t('Empty'),
      icon: row ? this.catalog.itemIcon(row.itemId) : '/assets/ui/character-slots/' + icon + '.png', empty: !row };
  }));
  /** The weapon types in hand as icons (the weapon names are on the equipment icons); spectators see the main types. */
  protected readonly weaponIcons = computed(() => {
    const fighter = this.fighter();
    const label = (type: string) => this.locale.t(type.charAt(0).toUpperCase() + type.slice(1));
    if (!fighter.gear) return (fighter.main ?? []).map(type => ({ type, icon: weaponTypeIcon(type), title: label(type) }));
    return fighter.gear.filter(gear => gear.slot === 'mainHand' || gear.slot === 'offHand').map(gear => {
      const type = (this.catalog.item(gear.itemId) as { weaponType?: string } | undefined)?.weaponType ?? '';
      return { type, icon: weaponTypeIcon(type), title: this.catalog.itemName(gear.itemId, gear.instanceData) };
    });
  });
  /** What the worn gear adds per attribute (fixed order); an empty list means the gear adds nothing, null a hidden build. */
  protected readonly gearInfluence = computed(() => {
    const influence = this.fighter().gearInfluence;
    if (!influence) return null;
    return (['str', 'agi', 'dex', 'vit', 'int', 'luk'] as const)
      .filter(key => (influence[key] ?? 0) > 0).map(key => ({ key, label: key.toUpperCase(), value: influence[key]! }));
  });
  /** Weapon categories in the hands: a clone fights only with those Masteries' skills (as the server builds it). */
  private readonly handCategories = computed(() => {
    const gear = this.fighter().gear;
    if (!gear) return null;
    const hands = gear.filter(row => row.slot === 'mainHand' || row.slot === 'offHand');
    const types = hands.map(row => (this.catalog.item(row.itemId) as { weaponType?: string } | undefined)?.weaponType);
    // Catalogue not loaded yet: do not hide anything rather than guess.
    if (types.some(type => type === undefined)) return null;
    return new Set(types);
  });
  protected readonly skills = computed(() => (this.fighter().mastery ?? [])
    .filter(row => this.handCategories()?.has(row.category) ?? true).flatMap(row =>
    Object.entries(row.ranks).filter(([, rank]) => rank > 0).map(([id, rank]) => {
      const definition = this.catalog.skills().find(skill => skill.id === id);
      return { id, rank, definition, name: definition?.name ?? id };
    })));
  protected readonly diet = computed(() => (this.fighter().diet ?? []).map(id => ({ id, name: this.catalog.itemName(id), icon: this.catalog.itemIcon(id) })));
  protected readonly courtesy = computed(() => (this.fighter().courtesy ?? []).map(id => {
    const item = this.catalog.item(id) as { alchemyCategory?: string } | undefined;
    return { id, name: this.catalog.itemName(id), icon: this.catalog.itemIcon(id),
      uses: item?.alchemyCategory === 'potions' || id.startsWith('pot_') ? 4 : 1 };
  }));

  constructor() {
    effect(onCleanup => {
      const look = this.fighter().look;
      let active = true;
      if (look?.appearance) void this.portraits.get(look).then(url => { if (active) this.portrait.set(url); });
      else this.portrait.set(null);
      onCleanup(() => { active = false; });
    }, { allowSignalWrites: true });
    effect(onCleanup => {
      const battle = this.battle(), now = this.now(), actorId = this.fighter().id;
      if (!this.focused() || !battle || !now) { this.timers.set([]); return; }
      const startAt = new Date(battle.startAtMs).toISOString();
      const team = battle.actors.find(actor => actor.id === actorId)?.team;
      const foes = battle.actors.filter(actor => team && actor.team !== team).map(actor => ({ id: actor.id, name: actor.name }));
      const update = () => {
        const time = now();
        const tick = Math.floor((time - battle.startAtMs) / battle.tickMs);
        let restart = battle.events.length - 1;
        while (restart >= 0) {
          const event = battle.events[restart];
          if (event.action === 'tournament_restart' && event.tick <= tick) break;
          restart--;
        }
        this.timers.set(projectCombatTimers({
          startAt, tickDurationMs: battle.tickMs, actorId, snapshot: {}, foes,
          events: restart < 0 ? battle.events : battle.events.slice(restart + 1),
        }, time));
      };
      update();
      const interval = setInterval(update, 250);
      onCleanup(() => clearInterval(interval));
    }, { allowSignalWrites: true });
  }
}
