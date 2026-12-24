import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { masteryProgressForXp } from '@nanommo/shared';
import { ApiService } from '../../core/api.service';
import { CatalogService } from '../../core/catalog.service';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { MasteryRow, ProgressionStore } from '../../core/progression.store';
import { SkillTooltipComponent } from '../../shared/skill-tooltip.component';
import { weaponTypeIcon } from '../../shared/weapon-type-icon';
import { TooltipPositionDirective } from '../play/tooltip-position.directive';

const WEAPONS = [['sword', 'Sword'], ['greatsword', 'Greatsword'], ['dagger', 'Dagger'], ['bow', 'Bow'], ['staff', 'Staff'], ['rod', 'Rod'], ['shield', 'Shield'], ['rune', 'Rune']] as const;

/** Window S: the skill tree of each weapon. */
@Component({
  selector: 'app-mastery-window', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SkillTooltipComponent, TooltipPositionDirective],
  template: `
    <div class="columns">
      <section>
        <h3>{{ weaponName() }}<small [title]="locale.t('Total XP: {n}').replace('{n}', '' + progress().totalXp)">{{ locale.t('Level') }} {{ progress().level }} · {{ maxed() ? locale.t('Max level') : progress().xpIntoLevel + '/' + progress().xpToNextLevel + ' XP' }}</small></h3>
        <div class="bar"><i [style.width.%]="maxed() ? 100 : progress().xpIntoLevel / progress().xpToNextLevel * 100"></i></div>
        <p class="points" [class.some]="points() > 0">{{ pointsText() }}</p>
        <div class="tree">
          @for (skill of skills(); track skill.id) {
            <div class="skill" [attr.data-skill]="skill.id" [class.pending]="rank(skill) > savedRank(skill)" [class.locked]="!canAllocate(skill) && rank(skill) === 0">
              <button type="button" [attr.aria-label]="skill.name + ', ' + locale.t('Rank') + ' ' + rank(skill) + ' / ' + skill.maxRank" [attr.aria-disabled]="saving() || !canAllocate(skill)" (click)="stage(skill)">
                <img [src]="'/assets/ui/skill-icons/' + skill.id + '.svg'" alt="">
                <b>{{ skill.name }}</b><span>{{ locale.t('Rank') }} {{ rank(skill) }} / {{ skill.maxRank }}</span>
              </button>
              <div class="item-tooltip mastery-tooltip" role="tooltip"><app-skill-tooltip [skill]="skill" [rank]="rank(skill)" [pending]="rank(skill) > savedRank(skill)" [prerequisiteName]="prerequisite(skill)" /></div>
            </div>
          }
        </div>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        <div class="actions">
          <button type="button" class="reset" [disabled]="saving() || !hasDraft()" (click)="reset()">{{ locale.t('Reset') }}</button>
          <button type="button" class="apply" [disabled]="saving() || !hasDraft()" (click)="apply()">{{ locale.t(saving() ? 'Applying…' : 'Apply') }}</button>
        </div>
      </section>
      <section>
        <h3>{{ locale.t('Weapons') }}</h3>
        @for (weapon of weapons; track weapon[0]) {
          <button type="button" class="weapon" [class.selected]="selectedWeapon() === weapon[0]" [attr.aria-pressed]="selectedWeapon() === weapon[0]" (click)="selectWeapon(weapon[0])">
            <img [src]="icon(weapon[0])" alt=""><span>{{ locale.t(weapon[1]) }}</span>
            @if (progression.masteryPoints(weapon[0]) > 0) { <img class="dot" src="/assets/ui/notification_dot.png" [alt]="locale.t('New')"> }
            <b>{{ progression.masteryRows()[weapon[0]]?.level ?? 0 }}</b>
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
    .tree { display: grid; gap: 12px; }
    .skill { position: relative; }
    .skill:not(:first-child)::before { content: ''; position: absolute; left: 30px; bottom: 100%; height: 12px; border-left: 2px solid #6b5535; }
    .skill button { display: grid; grid-template-columns: 48px minmax(0, 1fr) auto; align-items: center; gap: 12px; width: 100%; padding: 5px 12px 5px 6px; border: 1px solid #4a3622; background: #110c09; color: #c9b79a; text-align: left; }
    .skill button:hover { border-color: #8b6a3b; }
    .skill img { width: 48px; height: 48px; object-fit: contain; }
    .skill b { color: #e6d3ac; font: 16px Georgia, serif; }
    .skill.locked img { filter: grayscale(1); opacity: 0.55; }
    .skill.locked b, .skill.locked span { color: #85765f; }
    .skill.pending button { border-color: #4f9a5f; }
    .skill.pending span { color: #8de0a4; font-weight: 700; }
    .weapon { position: relative; display: grid; grid-template-columns: 26px minmax(0, 1fr) auto auto; align-items: center; gap: 8px; width: 100%; margin: 0 0 5px; padding: 6px 8px; border: 1px solid #3e2d1e; background: #110c09; color: #b9a17e; font-size: 14px; text-align: left; }
    .weapon > img:first-child { width: 24px; height: 24px; filter: brightness(0) invert(1); }
    .weapon .dot { width: 26px; height: 26px; margin: -5px; }
    .weapon b { color: #d2b474; }
    .weapon.selected { border-color: #b58b4c; background: #342316; color: #f0d9ac; }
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
  readonly selectedWeapon = signal<string>(WEAPONS[0][0]);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Whose remembered weapon is showing, and a choice made before the character had loaded. */
  private weaponOf: string | null = null;
  private pickedEarly = false;

  protected readonly weaponName = computed(() => this.locale.t(WEAPONS.find(([type]) => type === this.selectedWeapon())?.[1]));
  protected readonly skills = computed<any[]>(() => this.catalog.skills().filter((skill: any) => skill.category === this.selectedWeapon() && !skill.hidden && !skill.deprecated));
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
  protected prerequisite(skill: any): string { return this.skills().find((other) => other.id === skill.prerequisite?.skillId)?.name ?? ''; }
  protected canAllocate(skill: any): boolean {
    const skills = this.skills(), first = skills.find((other) => other.node === 1) ?? skills[0];
    const used = Object.values(this.ranks()).reduce((sum, rank) => sum + Number(rank || 0), 0);
    return used < this.progress().level && this.rank(skill) < Number(skill.maxRank ?? 5)
      && (!skill.prerequisite || this.rank(skills.find((other) => other.id === skill.prerequisite.skillId)) >= skill.prerequisite.rank)
      && (!skill.node || skill.node === 1 || !!skill.prerequisite || this.rank(first) >= 5);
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
    } catch (e: any) { this.error.set(this.locale.t(e?.error?.message ?? 'Could not apply the points.')); }
    finally { this.saving.set(false); }
  }
}
