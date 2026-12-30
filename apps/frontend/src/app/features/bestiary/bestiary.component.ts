import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { CatalogService } from '../../core/catalog.service';
import { elementName } from '../../core/element-names';
import { GameSocketService } from '../../core/game.socket.service';
import { LocaleService } from '../../core/locale.service';
import { skillTooltipModel } from '../../core/skill-tooltip';
import { CharacterViewerComponent } from '../../shared/character-viewer/character-viewer.component';
import type { AnimationState } from '../../shared/character-animation/animation-state';
import type { MonsterAnimationState } from '../../shared/monster-viewer/monster-animation-state';
import { MonsterViewerComponent, loadMonsterManifest, monsterManifestKey, type MonsterManifestEntry } from '../../shared/monster-viewer/monster-viewer.component';
import { arenaRegionAssets, arenaRegionOf } from '../play/arena/arena-region';
import { combatantStatRows, type CombatantStatRow } from '../play/combatant-details.component';
import { MonsterPictureService } from '../play/monster-picture.service';
import { LAST_KILL, RANDOM_CONSUMABLE, UNLOCKS, countToFind, findMonsters, knownMonsters, monsterSkillIds, type BestiaryMonster, type BestiaryRow } from './bestiary-model';

/** Every monster this character has fought. Each of the first five kills tells more about it. `?m=<monster id>` opens a page. */
@Component({
  selector: 'app-bestiary', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CharacterViewerComponent, MonsterViewerComponent],
  templateUrl: './bestiary.component.html', styleUrl: './bestiary.component.css',
})
export class BestiaryComponent {
  protected readonly locale = inject(LocaleService);
  protected readonly catalog = inject(CatalogService);
  protected readonly pictures = inject(MonsterPictureService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);

  protected readonly need = UNLOCKS;
  protected readonly steps = Array.from({ length: LAST_KILL }, (_, i) => i + 1);
  protected readonly term = signal('');
  protected readonly loaded = signal(false);
  protected readonly error = signal(false);
  private readonly rows = signal<BestiaryRow[]>([]);
  private readonly asked = toSignal(inject(ActivatedRoute).queryParamMap.pipe(map(params => params.get('m'))), { initialValue: null });
  private readonly manifest = signal<Record<string, MonsterManifestEntry> | null>(null);
  protected readonly manifestReady = computed(() => this.manifest() !== null);

  protected readonly known = computed(() => knownMonsters(this.rows(), this.catalog.monsters(), this.catalog.maps(), id => this.catalog.itemName(id), this.locale.t('Random consumable')));
  protected readonly total = computed(() => countToFind(this.rows(), this.catalog.maps()));
  protected readonly found = computed(() => findMonsters(this.known(), this.term()));
  /** The page that was asked for, or the only monster the search leaves. */
  protected readonly open = computed<BestiaryMonster | null>(() => {
    const asked = this.asked();
    if (asked) return this.known().find(m => m.id === asked) ?? null;
    return this.term().trim() && this.found().length === 1 ? this.found()[0] : null;
  });

  protected readonly standing = (): AnimationState => ({}) as AnimationState;
  protected readonly standingMonster = (): MonsterAnimationState => ({});

  constructor() {
    void this.catalog.load();
    void this.load();
    loadMonsterManifest().then(manifest => this.manifest.set(manifest), () => this.manifest.set({}));
    // A kill that unlocks something shows at once, with the page open.
    inject(GameSocketService).on('battle:resolved').pipe(takeUntilDestroyed()).subscribe(() => { if (this.known().some(m => m.kills < LAST_KILL) || this.known().length < this.total()) void this.load(); });
  }

  protected async load(): Promise<void> {
    try {
      const { entries } = await firstValueFrom(this.api.get<{ entries: BestiaryRow[] }>('/bestiary'));
      this.rows.set(entries);
      this.error.set(false);
      this.loaded.set(true);
    } catch { if (!this.loaded()) this.error.set(true); }
  }

  protected search(term: string): void { this.term.set(term); if (this.asked()) this.goTo(null); }
  protected show(id: string): void { this.goTo(id); }
  protected close(): void { this.term.set(''); this.goTo(null); }
  private goTo(m: string | null): void { void this.router.navigate([], { queryParams: { m }, queryParamsHandling: 'merge' }); }

  protected about(m: BestiaryMonster): string { return this.locale.fill(m.kills === 0 ? 'Level {level} · no kills' : m.kills === 1 ? 'Level {level} · 1 kill' : 'Level {level} · {n} kills', { level: m.level, n: m.kills }); }
  protected missing(m: BestiaryMonster, need: number): string { const n = need - m.kills; return n === 1 ? this.locale.t('1 kill to go') : this.locale.fill('{n} kills to go', { n }); }
  protected element(m: BestiaryMonster): string { return elementName(m.monster.element, this.locale.locale() === 'pt-BR') ?? ''; }
  protected percent(value: number): string { return new Intl.NumberFormat(this.locale.locale(), { maximumFractionDigits: 3 }).format(value) + '%'; }
  protected stats(m: BestiaryMonster): CombatantStatRow[] { return combatantStatRows(m.monster); }
  protected skills(m: BestiaryMonster): any[] { return monsterSkillIds(m.monster).map(id => this.catalog.skills().find((skill: any) => skill.id === id)).filter(Boolean); }

  protected skillText(skill: any): string { return skillTooltipModel(skill, this.locale.locale() === 'pt-BR').description; }
  protected dropIcon(itemId: string): string { return itemId === RANDOM_CONSUMABLE ? '/assets/ui/bag.svg' : this.catalog.itemIcon(itemId); }

  /** Some are drawn as a person, by the character viewer. */
  protected character(id: string): NonNullable<MonsterManifestEntry['character']> | null { const entry = this.manifest()?.[monsterManifestKey(id)]; return entry?.rig === 'char' ? entry.character ?? null : null; }

  /** The scenery of where it is most common. */
  protected scene(m: BestiaryMonster): { sky: string; far: string; ground: string } {
    const { sky, far, ground } = arenaRegionAssets(arenaRegionOf(m.places[0]?.mapId));
    return { sky: `url(${sky})`, far: `url(${far})`, ground: `url(${ground})` };
  }
}
