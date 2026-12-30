import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CatalogService } from '../../core/catalog.service';
import { CharacterStore, InventoryStore } from '../../core/game.store';
import { GameWindowsStore } from '../../core/game-windows.store';
import { LocaleService } from '../../core/locale.service';
import { UiClockService } from '../../core/ui-clock.service';

@Component({
  selector: 'app-hunger-help',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="hunger">
      <strong role="status">{{ locale.t('Hungry') }}</strong>
      <span>{{ locale.t(returnedToTown() ? 'You returned to town when food ran out.' : leavingTown() ? 'Eat something before leaving town.' : 'Eat to resume hunting.') }}</span>
      @if (food(); as item) {
        <button type="button" [disabled]="busy()" (click)="eat(item.itemId, item.id)">
          {{ locale.t('Eat {food}').replace('{food}', catalog.itemName(item.itemId)) }}
        </button>
      } @else {
        <button type="button" (click)="openInventory()">{{ locale.t('Open inventory') }}</button>
      }
      @if (error()) { <small role="alert">{{locale.t(error())}}</small> }
    </section>
  `,
  styles: [`
    :host(.at-map) { position: absolute; bottom: calc(var(--canvas-bottom, 0px) + .75rem + var(--map-corner-room, 0px)); left: .75rem; z-index: 8; max-width: min(17rem, calc(100% - 6.5rem)); }
    .hunger { display: grid; justify-items: start; gap: .3rem; padding: .55rem .7rem; border-inline-start: 2px solid #bd9350; color: #e7d4ae; background: #2c2116; font-size: .82rem; }
    strong { color: #f9d28b; }
    button { color: #ffe3b2; background: #3b2b19; border: 1px solid #957244; border-radius: .25rem; padding: .25rem .45rem; cursor: pointer; }
    button:disabled { opacity: .6; cursor: default; }
    small { color: #ffc9a3; }
  `],
})
export class HungerHelpComponent {
  readonly leavingTown = input(false);
  readonly returnedToTown = input(false);
  protected readonly locale = inject(LocaleService);
  protected readonly catalog = inject(CatalogService);
  private readonly character = inject(CharacterStore);
  private readonly inventory = inject(InventoryStore);
  private readonly windows = inject(GameWindowsStore);
  private readonly router = inject(Router);
  private readonly now = inject(UiClockService).now;
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly food = computed(() => {
    const character = this.character.character();
    const now = this.now();
    const foods = this.inventory.items().filter(item => item.quantity > 0
      && this.catalog.item(item.itemId)?.type === 'food'
      && !(Date.parse(character?.dietLevels?.[item.itemId]?.lastDigestUntil ?? '') > now));
    return foods.find(item => item.itemId === 'food_bread') ?? foods[0];
  });

  protected openInventory() {
    this.windows.open('inventory');
    if (!this.windows.isAvailable('inventory')) void this.router.navigateByUrl('/play/grind');
  }

  protected async eat(itemId: string, inventoryItemId: string) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try { await this.inventory.useConsumable(itemId, inventoryItemId); }
    catch (error: any) {
      if (!error?.combatActionUncertain) this.error.set(this.locale.t(error?.error?.message ?? 'Unable to use item'));
    } finally { this.busy.set(false); }
  }
}
