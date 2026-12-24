import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CatalogService } from '../../core/catalog.service';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { skillTooltipModel } from '../../core/skill-tooltip';

/** Mastery "Others": the skills of the worn essences, at the level each one gives. Nothing to spend here. */
@Component({
  selector: 'app-mastery-others', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (group of groups(); track group.title) {
      <h4>{{ locale.t(group.title) }}</h4>
      <ul>
        @for (skill of group.skills; track skill.id) {
          <li [attr.data-skill]="skill.id">
            <img [src]="'/assets/ui/skill-icons/' + skill.id + '.svg'" alt="">
            <div>
              <p class="name"><strong>{{ skill.name }}</strong><small>{{ skill.level }}</small></p>
              <p class="numbers">@for (row of skill.numbers; track row.label) { <span>{{ row.label }} <b>{{ row.value }}</b></span> }</p>
              <p>{{ skill.description }}</p>
              <p class="from">{{ skill.from }}</p>
            </div>
          </li>
        }
      </ul>
    } @empty { <p class="empty">{{ locale.t('Put an essence in your gear to see its skills here.') }}</p> }`,
  styles: [`
    h4 { margin: 0 0 6px; color: #b9a17e; font-size: 14px; font-weight: 700; }
    ul { margin: 0 0 14px; padding: 0; list-style: none; }
    li { display: grid; grid-template-columns: 48px minmax(0, 1fr); gap: 10px; margin: 0 0 6px; padding: 8px; border: 1px solid #3e2d1e; background: #110c09; }
    img { width: 48px; height: 48px; }
    p { margin: 4px 0 0; line-height: 1.4; }
    .name { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 10px; margin: 0; }
    .name strong { color: #f0d9ac; font-size: 15px; }
    .name small { color: #d2b474; font-size: 13px; }
    .numbers { display: flex; flex-wrap: wrap; gap: 2px 14px; color: #9c8b72; font-size: 13px; }
    .numbers b { color: #f0cd7c; }
    .from { color: #9c8b72; font-size: 13px; }
    .empty { padding: 24px 8px; text-align: center; }
  `],
})
export class MasteryOthersComponent {
  protected readonly locale = inject(LocaleService);
  private readonly catalog = inject(CatalogService);
  private readonly character = inject(CharacterStore);

  protected readonly groups = computed(() => {
    const granted = this.character.character()?.grantedSkills ?? [], pt = this.locale.locale() === 'pt-BR';
    const skills = granted.flatMap(({ id, level, maxLevel, kind, sourceItemId }) => {
      const definition: any = this.catalog.skills().find((skill: any) => skill.id === id);
      if (!definition) return [];
      const model = skillTooltipModel(definition, pt);
      const essence = this.catalog.items().find((item: any) => item.essence?.skill?.id === id);
      return [{
        id, kind, name: definition.name, description: [model.description, model.note].filter(Boolean).join(' '),
        level: this.locale.t('Level {level} / {max}').replace('{level}', String(level)).replace('{max}', String(maxLevel)),
        // Only this level's numbers; a row with a single value is the same at every level.
        numbers: [...model.effects, ...model.metrics].map((row) => ({ label: row.label, value: `${row.values[level - 1] ?? row.values[0]}${row.unit ?? ''}` })),
        from: this.locale.t('From {essence}, in {item}').replace('{essence}', this.catalog.itemName(essence?.id ?? '')).replace('{item}', this.catalog.itemName(sourceItemId)),
      }];
    });
    return [{ title: 'Active skills', kind: 'active' }, { title: 'Passive skills', kind: 'passive' }]
      .map(({ title, kind }) => ({ title, skills: skills.filter((skill) => skill.kind === kind) })).filter((group) => group.skills.length);
  });
}
