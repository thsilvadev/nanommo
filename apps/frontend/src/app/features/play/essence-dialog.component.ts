import { EssenceGlowDirective } from '../../shared/essence-glow.directive';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, HostListener, computed, inject, input, output, signal } from '@angular/core';
import { essenceIds, essenceSocketError } from '@nanommo/shared';
import type { InventoryItem } from '../../core/game.models';
import { CatalogService } from '../../core/catalog.service';
import { ChatNoticeService } from '../../core/chat-notice.service';
import { InventoryStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { ScreenDialogDirective } from '../../shared/screen-dialog.directive';

const REASONS = { tier: 'Tier 1 gear cannot hold an essence.', full: 'That gear cannot hold any more essences.', duplicate: 'That gear already holds this essence.' };
const sameItem = (a: InventoryItem, b: InventoryItem) => a.id === b.id && a.itemId === b.itemId && JSON.stringify(a.instanceData ?? null) === JSON.stringify(b.instanceData ?? null);

/** "Use essence": pick a piece from the bag, read the warning, and the essence goes in for good. */
@Component({
  selector: 'app-essence-dialog', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EssenceGlowDirective, CdkTrapFocus, ScreenDialogDirective],
  templateUrl: './essence-dialog.component.html', styleUrl: './essence-dialog.component.css',
})
export class EssenceDialogComponent {
  /** The essence in the bag being used; nothing shows without one. */
  readonly essence = input.required<InventoryItem | null>();
  readonly closed = output<void>();
  protected readonly locale = inject(LocaleService);
  protected readonly catalog = inject(CatalogService);
  private readonly inventory = inject(InventoryStore);
  private readonly notices = inject(ChatNoticeService);

  protected readonly busy = signal(false);
  protected readonly error = signal('');
  private readonly picked = signal<InventoryItem | null>(null);
  /** Bag pieces of the essence's slot; the ones that cannot take it say why. */
  protected readonly rows = computed(() => {
    const essence = this.catalog.item(this.essence()?.itemId ?? '');
    return this.inventory.items().filter((row) => row.location === 'inventory').flatMap((row) => {
      const error = essenceSocketError(essence, this.catalog.item(row.itemId), row.instanceData);
      return error === 'slot' ? [] : [{ row, reason: error ? REASONS[error] : '' }];
    }).sort((a, b) => Number(!!a.reason) - Number(!!b.reason));
  });
  protected readonly anyFits = computed(() => this.rows().some(({ reason }) => !reason));
  /** Only while the bag still shows the piece as it was picked. */
  protected readonly piece = computed(() => { const picked = this.picked(); return picked ? this.rows().find(({ row, reason }) => !reason && sameItem(row, picked))?.row ?? null : null; });

  protected say(text: string, values: Record<string, string> = {}): string {
    return this.locale.t(text).replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');
  }
  protected name(row: InventoryItem): string { return this.catalog.itemName(row.itemId, row.instanceData); }
  protected held(row: InventoryItem): string[] { return essenceIds(row.instanceData); }

  protected pick(row: InventoryItem | null): void { if (!this.busy()) { this.picked.set(row); this.error.set(''); } }
  @HostListener('document:keydown.escape')
  protected close(): void {
    if (!this.essence() || this.busy()) return;
    this.finish();
  }
  private finish(): void { this.picked.set(null); this.error.set(''); this.closed.emit(); }

  protected async confirm(): Promise<void> {
    const essence = this.essence(), piece = this.piece();
    if (!essence || !piece || this.busy()) return;
    this.busy.set(true); this.error.set('');
    try {
      await this.inventory.socketEssence(essence, piece);
      this.finish();
    } catch (error: any) {
      // The bag may have changed, or it went through without an answer: read it again either way.
      await this.inventory.load().catch(() => undefined);
      if (error?.combatActionUncertain) {
        // The request is sent again on its own, so this is not a failure and must not invite another try.
        if (!this.inventory.holdsEssence(piece.id, essence.itemId)) this.notices.error(this.locale.t('The server took too long to answer. The essence may still go into the piece: check it in a moment.'));
        return this.finish();
      }
      const message = this.locale.t(error?.error?.message ?? error?.message ?? 'Unable to use item');
      // Without the essence the window is gone, and the message with it.
      if (this.inventory.items().some((row) => row.id === essence.id && row.itemId === essence.itemId)) this.error.set(message); else { this.notices.error(message); this.finish(); }
    } finally { this.busy.set(false); }
  }
}
