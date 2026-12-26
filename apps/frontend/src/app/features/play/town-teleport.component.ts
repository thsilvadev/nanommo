import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { teleportDestinations, type TownNpc } from '@nanommo/shared';
import { ApiService } from '../../core/api.service';
import { CatalogService } from '../../core/catalog.service';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { PartyStore } from '../../core/party.store';

const REFUSALS: Record<string, string> = {
  TELEPORT_GOLD: 'You do not have enough gold.',
  TELEPORT_PARTY: 'The stone takes one person at a time. Leave your party first.',
  TELEPORT_PLACE: 'You need to be standing in town, by the stone.',
  TELEPORT_ROUTE: 'The stone does not reach that town.',
};

/** The Teleporter: one button per town her stone reaches from here. */
@Component({
  selector: 'app-town-teleport', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="gold">{{say('You have {n} gold.', { n: locale.formatNumber(gold()) })}}</p>
    @for (town of towns(); track town.id) {
      <button type="button" class="trip" [disabled]="busy() || !!missing() || inParty()" (click)="go(town.id)">
        <strong>{{town.name}}</strong><span>{{say('{n} gold', { n: locale.formatNumber(price()) })}}</span>
      </button>
    }
    @if (inParty()) { <p class="refusal">{{say('The stone takes one person at a time. Leave your party first.')}}</p> }
    @else if (missing()) { <p class="refusal">{{say('You are {n} gold short.', { n: locale.formatNumber(missing()) })}}</p> }
    @if (error()) { <p class="refusal" role="alert">{{error()}}</p> }
  `,
  styles: [`
    :host { display: grid; gap: 8px; margin: 8px 0; }
    p { margin: 0; }
    .gold { color: #f0cf7a; }
    .trip { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; min-height: 48px; padding: 8px 14px; border: 1px solid #3f8fa3; border-radius: 3px; background: linear-gradient(135deg, #10303a, #1d4c58); color: #d8f6ff; font: 18px/1.2 Georgia, serif; cursor: pointer; }
    .trip span { color: #f0cf7a; font-size: 15px; white-space: nowrap; }
    .trip:hover:not(:disabled) { border-color: #7fe9ff; box-shadow: 0 0 12px #38c8ff44; }
    .trip:disabled { opacity: .55; cursor: default; }
    .refusal { color: #ff9d83; }
  `],
})
export class TownTeleportComponent {
  readonly npc = input.required<TownNpc>();
  readonly locale = inject(LocaleService);
  private readonly api = inject(ApiService);
  private readonly catalog = inject(CatalogService);
  private readonly character = inject(CharacterStore);
  private readonly party = inject(PartyStore);

  readonly busy = signal(false);
  readonly error = signal('');
  readonly gold = computed(() => Number(this.character.character()?.gold ?? 0));
  readonly price = computed(() => Number(this.npc().teleport?.price ?? 0));
  readonly missing = computed(() => Math.max(0, this.price() - this.gold()));
  readonly inParty = computed(() => { const party = this.party.party(); return !!party && party.kind !== 'auto'; });
  readonly towns = computed(() => teleportDestinations(this.npc(), this.character.character()?.currentMapId)
    .map(id => { const map = this.catalog.maps().find(row => row.id === id); return { id, name: this.locale.localized(map, 'name', map?.name ?? id) }; }));

  say(text: string, values: Record<string, string | number> = {}): string {
    return this.locale.t(text).replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''));
  }

  async go(destinationMapId: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    try {
      const result = await firstValueFrom(this.api.post<{ character?: Record<string, unknown> }>('/maps/town-teleport', { destinationMapId }).pipe(timeout(10_000)));
      if (result?.character) this.character.applyPatch(result.character as any);
      else await this.character.load();
    } catch (e: any) {
      // It may have gone through without an answer: the character is read again either way.
      await this.character.load();
      if (this.character.character()?.currentMapId !== destinationMapId) {
        this.error.set(this.say(REFUSALS[e?.error?.code ?? e?.error?.message] ?? 'Could not complete the operation due to a connection error.'));
      }
    } finally { this.busy.set(false); }
  }
}
