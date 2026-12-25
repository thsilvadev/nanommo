import { EssenceGlowDirective } from '../../shared/essence-glow.directive';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, HostListener, Injector, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';
import { essenceIds, refinementLevel, type TownNpc } from '@nanommo/shared';
import type { InventoryItem } from '../../core/game.models';
import { CatalogService } from '../../core/catalog.service';
import { CharacterStore, InventoryStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { VendorStore } from '../../core/vendor.store';
import { ScreenDialogDirective } from '../../shared/screen-dialog.directive';
import { ItemIllustrationComponent } from '../../shared/item-illustration.component';
import { TooltipPositionDirective } from './tooltip-position.directive';

const sameItem = (a: InventoryItem, b: InventoryItem) => a.id === b.id && a.itemId === b.itemId && JSON.stringify(a.instanceData ?? null) === JSON.stringify(b.instanceData ?? null);

/** Dona Zefa: pick a piece from the bag, then what to keep. Whatever is not kept is destroyed. */
@Component({
  selector: 'app-essence-split', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EssenceGlowDirective, NgTemplateOutlet, CdkTrapFocus, ItemIllustrationComponent, ScreenDialogDirective, TooltipPositionDirective],
  templateUrl: './essence-split.component.html', styleUrl: './essence-split.component.css',
})
export class EssenceSplitComponent {
  readonly npc = input.required<TownNpc>();
  readonly locale = inject(LocaleService);
  readonly catalog = inject(CatalogService);
  private readonly vendor = inject(VendorStore);
  private readonly inventory = inject(InventoryStore);
  private readonly character = inject(CharacterStore);

  private readonly injector = inject(Injector);
  private readonly opener = viewChild<ElementRef<HTMLElement>>('opener');
  private readonly nothing = viewChild<ElementRef<HTMLElement>>('nothing');
  private readonly answer = viewChild<ElementRef<HTMLElement>>('answer');
  private readonly final = viewChild<ElementRef<HTMLElement>>('final');
  private readonly closing = viewChild<ElementRef<HTMLElement>>('closing');

  readonly open = signal<true | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  /** What she says once it is done. */
  readonly done = signal('');
  readonly keep = signal<'equipment' | 'essence' | null>(null);
  readonly essenceId = signal('');
  private readonly picked = signal<InventoryItem | null>(null);

  readonly rows = computed(() => this.inventory.items().filter(row => row.location === 'inventory' && essenceIds(row.instanceData).length > 0));
  /** Only while the bag still shows the piece as it was picked: an equip can leave another one in the same slot. */
  readonly piece = computed(() => { const picked = this.picked(); return picked ? this.rows().find(row => sameItem(row, picked)) ?? null : null; });
  readonly essences = computed(() => essenceIds(this.piece()?.instanceData));
  /** The essence that is destroyed when the equipment is kept; empty until one of two is chosen. */
  readonly lost = computed(() => this.essences().length === 1 ? this.essences()[0] : this.essences().find(id => id === this.essenceId()) ?? '');
  readonly gold = computed(() => Number(this.character.character()?.gold ?? 0));
  readonly price = computed(() => {
    const tier = (this.catalog.item(this.piece()?.itemId ?? '') as { tier?: number } | undefined)?.tier;
    return Number(this.npc().essenceSplit?.priceByTier?.[String(tier)] ?? 0);
  });
  readonly missingGold = computed(() => Math.max(0, this.price() - this.gold()));
  readonly ready = computed(() => !!this.piece() && this.price() > 0 && !this.missingGold() && !this.busy() && (this.keep() === 'essence' || this.keep() === 'equipment' && !!this.lost()));

  /** One whole sentence per key; the names go in after it is translated. */
  say(text: string, values: Record<string, string | number> = {}): string {
    return this.locale.t(text).replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''));
  }
  gp(amount: number): string { return this.locale.formatNumber(amount); }
  name(row: InventoryItem): string { return this.catalog.itemName(row.itemId, row.instanceData); }
  held(row: InventoryItem): string[] { return essenceIds(row.instanceData); }
  essence(id: string): string { return this.catalog.itemName(id); }

  gearStays(row: InventoryItem): string {
    const other = this.essences().find(id => id !== this.lost());
    if (this.essences().length < 2) return this.say('{item} stays in your bag, with the socket free.', { item: this.name(row) });
    return this.lost() ? this.say('{item} stays in your bag and keeps {essence}.', { item: this.name(row), essence: this.essence(other!) })
      : this.say('{item} stays in your bag and keeps one of the essences.', { item: this.name(row) });
  }
  essenceGoes(): string {
    return this.lost() ? this.say('You lose {item} for good.', { item: this.essence(this.lost()) }) : this.say('You lose one of the essences for good. Choose which:');
  }
  essencesReturn(): string {
    const [first, second] = this.essences();
    return second ? this.say('{first} and {second} go back to your bag.', { first: this.essence(first), second: this.essence(second) })
      : this.say('{item} goes back to your bag.', { item: this.essence(first) });
  }
  gearGoes(row: InventoryItem): string {
    return this.say(refinementLevel(row.instanceData) ? 'You lose {item} for good, refinement and all.' : 'You lose {item} for good.', { item: this.name(row) });
  }
  /** The last button names what it destroys. */
  finalText(row: InventoryItem): string {
    if (this.busy()) return this.say('One moment...');
    if (!this.keep()) return this.say('Choose what you want to keep');
    if (this.keep() === 'essence') return this.say('Destroy {item}', { item: this.name(row) });
    return this.lost() ? this.say('Destroy {item}', { item: this.essence(this.lost()) }) : this.say('Choose the essence you will lose');
  }

  show(): void { this.pick(null); this.done.set(''); this.open.set(true); }
  /** On the document: once the work is done the focused button is gone, and the key would not reach the window. */
  @HostListener('document:keydown.escape')
  close(): void {
    if (!this.open() || this.busy()) return;
    this.open.set(null);
    // The button that opened the window is gone when no piece is left.
    this.focus(() => this.opener() ?? this.nothing());
  }
  /** The pressed button may be off or gone by now, and the keyboard would fall back to the page behind the window. */
  private focus(target: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(() => target()?.nativeElement.focus(), { injector: this.injector });
  }
  pick(row: InventoryItem | null): void {
    if (this.busy()) return;
    this.picked.set(row); this.keep.set(null); this.essenceId.set(''); this.error.set('');
    if (row) this.done.set('');
  }
  choose(keep: 'equipment' | 'essence', essenceId = ''): void {
    if (this.busy()) return;
    this.keep.set(keep); this.error.set('');
    if (essenceId) this.essenceId.set(essenceId);
  }
  async confirm(): Promise<void> {
    const row = this.piece(), keep = this.keep();
    if (!row || !keep || !this.ready()) return;
    this.busy.set(true); this.error.set('');
    const refusal = await this.vendor.splitEssence(row, keep, keep === 'equipment' ? this.lost() : undefined);
    this.busy.set(false);
    if (refusal) { this.error.set(refusal); this.focus(() => this.final() ?? this.closing()); return; }
    this.pick(null);
    this.done.set(this.say(keep === 'equipment' ? 'There, clean as new. The essence stays with me.' : 'There. The gear did not make it, but what was stuck in it is yours again.'));
    this.focus(() => this.answer());
  }
}
