import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import type { Character } from '../../core/game.models';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { EmblemIconComponent } from '../../shared/emblem-icon.component';

/** Window E: the emblem shown beside the character's name. */
@Component({
  selector: 'app-emblems-window', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush, imports: [EmblemIconComponent],
  template: `
    <div class="list">
      <button type="button" class="emblem-choice" [class.selected]="!character.character()?.selectedEmblem" [attr.aria-pressed]="!character.character()?.selectedEmblem" [disabled]="saving()" (click)="select(null)"><span aria-hidden="true">🛇</span><small>{{ locale.t('No emblem') }}</small></button>
      @if (character.character()?.ownedEmblems?.includes('pre_alpha')) {
        <button type="button" class="emblem-choice" [class.selected]="character.character()?.selectedEmblem === 'pre_alpha'" [attr.aria-pressed]="character.character()?.selectedEmblem === 'pre_alpha'" [disabled]="saving()" [title]="locale.t('Idle Lords Pre-Alpha')" (click)="select('pre_alpha')"><app-emblem-icon emblem="pre_alpha" /><small>{{ locale.t('Pre-Alpha Troop') }}</small></button>
      }
    </div>
    @if (error()) { <p class="error" role="alert">{{locale.t(error())}}</p> }`,
  styleUrl: './window-content.css',
  styles: [`
    .list { display: flex; flex-wrap: wrap; gap: 10px; padding: 6px; }
    .emblem-choice { display: flex; flex: 1; flex-direction: column; align-items: center; gap: 6px; min-width: 110px; padding: 10px; border: 1px solid #62472d; background: #110c09; color: #d8c4a1; }
    .emblem-choice.selected { border-color: #e4c37c; background: #2c1e10; }
    .emblem-choice app-emblem-icon, .emblem-choice > span { height: 52px; font-size: 44px; line-height: 52px; }
    small { font-size: 14px; }
  `],
})
export class EmblemsWindowComponent {
  protected readonly locale = inject(LocaleService);
  protected readonly character = inject(CharacterStore);
  private readonly api = inject(ApiService);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async select(emblem: string | null): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true); this.error.set(null);
    try {
      const character = await this.api.post<Character>('/characters/emblem', { emblem }).toPromise();
      if (character) this.character.applyRealtimeSnapshot(character, character.stateVersion);
    } catch { this.error.set(this.locale.t('Emblem selection failed')); }
    finally { this.saving.set(false); }
  }
}
