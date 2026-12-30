import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { masteryProgressForXp, skillGates, treeLayout } from '@nanommo/shared';
import { ApiService } from '../../core/api.service';
import { CatalogService } from '../../core/catalog.service';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { MasteryRow, ProgressionStore } from '../../core/progression.store';
import { skillTooltipModel } from '../../core/skill-tooltip';
import { SkillTooltipComponent } from '../../shared/skill-tooltip.component';
import { weaponTypeIcon } from '../../shared/weapon-type-icon';
import { GameAudioService } from '../../shared/game-audio.service';
import { TooltipPositionDirective } from '../play/tooltip-position.directive';
import { MasteryOthersComponent } from './mastery-others.component';

const WEAPONS = [['sword', 'Sword'], ['greatsword', 'Greatsword'], ['dagger', 'Dagger'], ['bow', 'Bow'], ['staff', 'Staff'], ['rod', 'Rod'], ['shield', 'Shield'], ['rune', 'Rune'], ['others', 'Others']] as const;

/** Window S: the skill tree of each weapon, and "Others", what the worn essences give. */
@Component({
  selector: 'app-mastery-window', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MasteryOthersComponent, SkillTooltipComponent, TooltipPositionDirective],
  template: `
    <div class="columns">
      @if (selectedWeapon() === 'others') { <section><h3>{{ weaponName() }}</h3><app-mastery-others /></section> } @else {
      <section>
        <h3>{{ weaponName() }}<small [title]="locale.t('Total XP: {n}').replace('{n}', '' + progress().totalXp)">{{ locale.t('Level') }} {{ progress().level }} · {{ maxed() ? locale.t('Max level') : progress().xpIntoLevel + '/' + progress().xpToNextLevel + ' XP' }}</small></h3>
        <div class="bar"><i [style.width.%]="maxed() ? 100 : progress().xpIntoLevel / progress().xpToNextLevel * 100"></i></div>
        <p class="points" [class.some]="points() > 0">{{ pointsText() }}</p>
        <div class="tree" [style.--cols]="tree().cols" [style.--rows]="tree().rows">
          <svg class="lines" [attr.viewBox]="'0 0 ' + tree().cols + ' ' + tree().rows" preserveAspectRatio="none" aria-hidden="true">
            @for (line of tree().lines; track line.from + line.to) { <path [attr.data-from]="line.from" [attr.data-to]="line.to" [attr.d]="line.d" [class.lit]="line.lit" /> }
          </svg>
          @for (skill of skills(); track skill.id) {
            <div class="skill" [attr.data-skill]="skill.id" [style.--x]="tree().at[skill.id].x" [style.--row]="tree().at[skill.id].row"
              [class.locked]="rank(skill) === 0 && !met(skill)" [class.unlearned]="rank(skill) === 0 && met(skill)" [class.maxed]="rank(skill) >= skill.maxRank" [class.pending]="rank(skill) > savedRank(skill)">
              <button #node type="button" [attr.aria-label]="skill.name + ', ' + locale.t('Rank') + ' ' + rank(skill) + ' / ' + skill.maxRank" [attr.aria-disabled]="saving() || !canAllocate(skill)"
                [attr.aria-describedby]="'mastery-about-' + skill.id"
                (pointerenter)="point($event)" (pointerdown)="point($event); pointer = $event.pointerType" (keydown)="point(); pointer = ''" (blur)="armed = null" (click)="press(skill, node)">
                <img [src]="'/assets/ui/skill-icons/' + skill.id + '.svg'" alt="">
              </button>
              <span class="about" [id]="'mastery-about-' + skill.id">{{ about(skill) }}</span>
              <div class="item-tooltip mastery-tooltip" role="tooltip"><app-skill-tooltip [skill]="skill" [rank]="rank(skill)" [pending]="rank(skill) > savedRank(skill)" [gateNames]="names()" /></div>
            </div>
          }
        </div>
        @if (error()) { <p class="error" role="alert">{{locale.t(error())}}</p> }
        <div class="actions">
          <button type="button" class="reset" [disabled]="saving() || !hasDraft()" (click)="reset()">{{ locale.t('Reset') }}</button>
          <button type="button" class="apply" [disabled]="saving() || !hasDraft()" (click)="apply()">{{ locale.t(saving() ? 'Applying…' : 'Apply') }}</button>
        </div>
      </section>
      }
      <section class="weapons">
        <h3>{{ locale.t('Weapons') }}</h3>
        @for (weapon of weapons; track weapon[0]) {
          <button type="button" class="weapon" [class.selected]="selectedWeapon() === weapon[0]" [attr.aria-pressed]="selectedWeapon() === weapon[0]" (click)="selectWeapon(weapon[0])">
            <img [src]="icon(weapon[0])" alt=""><span>{{ locale.t(weapon[1]) }}</span>
            @if (progression.masteryPoints(weapon[0]) > 0) { <img class="dot" src="/assets/ui/notification_dot.png" [alt]="locale.t('New')"> }
            @if (weapon[0] !== 'others') { <b>{{ progression.masteryRows()[weapon[0]]?.level ?? 0 }}</b> }
          </button>
        }
      </section>
    </div>`,
  styleUrl: './window-content.css',
  styles: [`
    .columns { display: grid; grid-template-columns: minmax(0, 1fr) 176px; gap: 16px; padding: 4px 6px 2px; }
    h3 { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
    h3 small { color: #b9a17e; font: 13px Arial, sans-serif; white-space: nowrap; }
    .bar { height: 8px; margin: 0 0 8px; border: 1px solid #493521; background: #0b0907; }
    .bar i { display: block; height: 100%; background: #c49a50; }
    .points { margin: 0 0 8px; color: #9c8b72; }
    .points.some { color: #f0cd7c; font-weight: 700; }
    /* Only icons: one column per icon around the first skill, one row per depth, the lines in one SVG behind them. */
    .tree { --icon: 48px; --col: 64px; --step: 76px; position: relative; width: calc(var(--col) * var(--cols)); height: calc(var(--step) * var(--rows)); margin: 0 auto; }
    .lines { position: absolute; inset: 0; width: 100%; height: 100%; fill: none; }
    .lines path { stroke: #4d3d29; stroke-width: 2px; vector-effect: non-scaling-stroke; }
    .lines path.lit { stroke: #e0b45c; }
    .skill { position: absolute; left: calc(var(--col) * (var(--x) + 0.5) - var(--icon) / 2); top: calc(var(--step) * (var(--row) + 0.5) - var(--icon) / 2); width: var(--icon); height: var(--icon); }
    .skill button { display: block; width: var(--icon); height: var(--icon); padding: 0; border: 0; border-radius: 4px; background: #110c09; touch-action: manipulation; }
    .about { display: none; }
    /* Away from the gold rim of a maxed icon, in a colour no state uses. */
    .skill button:focus-visible { outline: 2px solid #7fd8ff; outline-offset: 5px; }
    .skill img { display: block; width: var(--icon); height: var(--icon); }
    .skill button:hover img { filter: brightness(1.2); }
    .skill.unlearned img { filter: grayscale(0.7) brightness(0.9); }
    .skill.locked img { filter: grayscale(1) brightness(0.55); }
    .skill.maxed button { box-shadow: 0 0 0 3px #ffd766, 0 0 12px 3px #ffb52e99; }
    .skill.pending button { box-shadow: 0 0 0 3px #6fe08a; animation: drafted 1.2s ease-in-out infinite; }
    @keyframes drafted { 50% { box-shadow: 0 0 0 3px #6fe08a, 0 0 14px 6px #6fe08aaa; } }
    @media (max-width: 599px) { .tree { --icon: 40px; --col: 52px; --step: 64px; } }
    @media (prefers-reduced-motion: reduce) { .skill.pending button { animation: none; } }
    .weapon { position: relative; display: grid; grid-template-columns: 26px minmax(0, 1fr) auto auto; align-items: center; gap: 8px; width: 100%; margin: 0 0 5px; padding: 6px 8px; border: 1px solid #3e2d1e; background: #110c09; color: #b9a17e; font-size: 14px; text-align: left; }
    .weapon > img:first-child { width: 24px; height: 24px; filter: brightness(0) invert(1); }
    .weapon .dot { width: 26px; height: 26px; margin: -5px; }
    .weapon b { color: #d2b474; }
    .weapon.selected { border-color: #b58b4c; background: #342316; color: #f0d9ac; }
    /* A phone: the weapons go under the tree, as icons with their level. */
    @media (max-width: 599px) {
      .columns { grid-template-columns: minmax(0, 1fr); }
      .weapons { display: flex; flex-wrap: wrap; gap: 5px; }
      .weapons h3 { flex-basis: 100%; margin: 0; }
      .weapon { display: flex; width: auto; min-height: 40px; margin: 0; }
      .weapon span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    }
  `],
})
export class MasteryWindowComponent {
  protected readonly weapons = WEAPONS;
  protected readonly icon = weaponTypeIcon;
  protected readonly locale = inject(LocaleService);
  protected readonly progression = inject(ProgressionStore);
  private readonly api = inject(ApiService);
  private readonly catalog = inject(CatalogService);
  private readonly character = inject(CharacterStore);
  private readonly audio = inject(GameAudioService);
  readonly selectedWeapon = signal<string>(WEAPONS[0][0]);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Whose remembered weapon is showing, and a choice made before the character had loaded. */
  private weaponOf: string | null = null;
  private pickedEarly = false;

  protected readonly weaponName = computed(() => this.locale.t(WEAPONS.find(([type]) => type === this.selectedWeapon())?.[1]));
  protected readonly skills = computed<any[]>(() => this.catalog.skills().filter((skill: any) => skill.category === this.selectedWeapon() && !skill.hidden && !skill.deprecated));
  /** The catalogue's prerequisites drawn as a tree, the first skill in the middle of the top row. */
  protected readonly tree = computed(() => {
    const skills = this.skills(), { nodes, edges } = treeLayout(skills);
    const half = Math.max(0, ...nodes.map((node) => Math.abs(node.x)));
    const at = Object.fromEntries(nodes.map((node) => [node.id, node]));
    const lines = edges.map(({ from, to, rank }) => {
      const a = at[from], b = at[to];
      return { from, to, lit: this.rank(skills.find((skill) => skill.id === from)) >= rank, d: `M ${a.x + half + 0.5} ${a.row + 0.5} V ${a.row + 1} H ${b.x + half + 0.5} V ${b.row + 0.5}` };
    });
    // Lit lines last: they share their first stretch with the unlit ones.
    lines.sort((a, b) => Number(a.lit) - Number(b.lit));
    return { at: Object.fromEntries(nodes.map((node) => [node.id, { x: node.x + half, row: node.row }])), lines, cols: 2 * half + 1, rows: Math.max(0, ...nodes.map((node) => node.row)) + 1 };
  });
  /** How the last press began, and the skill whose tooltip a first tap opened. */
  protected pointer = '';
  protected armed: string | null = null;
  readonly progress = computed(() => masteryProgressForXp(Number(this.progression.masteryRows()[this.selectedWeapon()]?.xp ?? 0)));
  protected readonly maxed = computed(() => this.progress().nextLevelAtXp === null);
  readonly points = computed(() => this.progression.masteryPoints(this.selectedWeapon()));
  /** Ranks to save: the skills this tree shows, saved and drafted. */
  private readonly ranks = computed<Record<string, number>>(() => {
    const ids = new Set(this.skills().map((skill) => skill.id));
    return Object.fromEntries(Object.entries(this.progression.ranks(this.selectedWeapon())).filter(([id]) => ids.has(id)));
  });
  protected readonly hasDraft = computed(() => this.skills().some((skill) => this.rank(skill) > this.savedRank(skill)));
  protected readonly pointsText = computed(() => {
    const drafted = this.skills().reduce((sum, skill) => sum + this.rank(skill) - this.savedRank(skill), 0), points = Math.max(0, this.points() - drafted);
    return this.locale.t(points === 0 ? 'No points to spend' : points === 1 ? '1 point to spend' : '{n} points to spend').replace('{n}', String(points));
  });

  constructor() {
    effect(() => {
      const id = this.character.character()?.id;
      if (!id || id === this.weaponOf) return;
      this.weaponOf = id;
      if (this.pickedEarly) { this.pickedEarly = false; untracked(() => this.remember(id)); return; }
      let saved: string | null = null;
      try { saved = localStorage.getItem('nanommo.mastery.weapon.' + id); } catch { /* storage blocked: the first weapon */ }
      this.selectedWeapon.set(WEAPONS.find(([type]) => type === saved)?.[0] ?? WEAPONS[0][0]);
    }, { allowSignalWrites: true });
    void this.progression.loadMastery();
  }

  selectWeapon(type: string): void {
    if (!WEAPONS.some(([id]) => id === type)) return;
    if (this.selectedWeapon() !== type) { this.error.set(null); this.selectedWeapon.set(type); }
    const id = this.character.character()?.id;
    if (id) this.remember(id); else this.pickedEarly = true;
  }
  private remember(characterId: string): void { try { localStorage.setItem('nanommo.mastery.weapon.' + characterId, this.selectedWeapon()); } catch { /* storage blocked: only this window remembers */ } }

  protected rank(skill: any): number { return Number(this.ranks()[skill?.id] ?? 0); }
  protected savedRank(skill: any): number { return Number(this.progression.masteryRows()[this.selectedWeapon()]?.skillRanks?.[skill.id] ?? 0); }
  protected readonly names = computed<Record<string, string>>(() => Object.fromEntries(this.skills().map((skill) => [skill.id, skill.name])));
  /** The description and the requirements, for screen readers. */
  protected about(skill: any): string {
    const text = skillTooltipModel(skill, this.locale.locale() === 'pt-BR').description;
    return [text, ...skillGates(skill).map((gate) => `${this.locale.t('Requires')} ${this.names()[gate.skillId] ?? ''} · ${this.locale.t('Rank')} ${gate.rank}`)].join(' ');
  }
  /** A finger gets the card docked away from the icon it is on; mouse and keyboard keep it beside the pointer. */
  protected point(event?: PointerEvent): void {
    const button = (event?.currentTarget ?? document.activeElement) as HTMLElement | null;
    button?.parentElement?.querySelector('.item-tooltip')?.classList.toggle('tooltip-dock', event?.pointerType === 'touch');
  }
  protected met(skill: any): boolean {
    return skillGates(skill).every((gate) => this.rank({ id: gate.skillId }) >= gate.rank);
  }
  protected canAllocate(skill: any): boolean {
    const used = Object.values(this.ranks()).reduce((sum, rank) => sum + Number(rank || 0), 0);
    return used < this.progress().level && this.rank(skill) < Number(skill.maxRank ?? 5) && this.met(skill);
  }
  /** A click adds a point. On touch the first tap only opens the tooltip; the next one on the same icon adds. */
  protected press(skill: any, button: HTMLButtonElement): void {
    const touch = this.pointer === 'touch';
    this.pointer = '';
    if (touch) {
      const first = this.armed !== skill.id;
      // Refocus: it (re)opens the tooltip, which the finger lifting off has just asked to close.
      button.blur(); button.focus();
      this.armed = skill.id;
      if (first) return;
    }
    this.stage(skill);
  }
  protected stage(skill: any): void {
    if (this.saving() || !this.canAllocate(skill)) return;
    const category = this.selectedWeapon();
    this.progression.masteryDraft.update((all) => ({ ...all, [category]: { ...all[category], [skill.id]: this.rank(skill) + 1 } }));
  }
  protected reset(): void { this.clearDraft(this.selectedWeapon()); this.error.set(null); }
  private clearDraft(category: string): void { this.progression.masteryDraft.update((all) => ({ ...all, [category]: {} })); }

  protected async apply(): Promise<void> {
    if (!this.hasDraft() || this.saving()) return;
    const category = this.selectedWeapon();
    this.saving.set(true); this.error.set(null);
    try {
      const row = await this.api.post<Omit<MasteryRow, 'weaponType'>>('/characters/mastery/apply', { category, targetRanks: this.ranks() }).toPromise();
      if (row) this.progression.applyMasteryRow({ ...row, weaponType: category });
      this.clearDraft(category);
      this.audio.playMoment?.('mastery_point_spent');
    } catch (e: any) { this.error.set(this.locale.t(e?.error?.message ?? 'Could not apply the points.')); }
    finally { this.saving.set(false); }
  }
}
