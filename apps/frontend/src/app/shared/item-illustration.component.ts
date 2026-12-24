import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { essenceGlow } from '@nanommo/shared';
import { CatalogService } from '../core/catalog.service';

// Ragnarok-style picture at the top-left of an item tooltip (cidades vivas §11). Falls back to
// the unframed item icon until the item has an illustration in the manifest. Loaded on the loading
// screen (UiImagePreload), so it is drawn with the tooltip: not lazy, decoded in step. Styles live in
// styles.css (`.item-illustration`) because tooltips are cloned into a floating element by
// TooltipPositionDirective, and the tooltip carries the `has-illustration` class in its template.
@Component({
  selector: 'app-item-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'classes()', 'aria-hidden': 'true' },
  template: `<img [src]="src()" [class.is-icon]="!illustration()" decoding="sync" alt="" width="96" height="96">`,
})
export class ItemIllustrationComponent {
  private readonly catalog = inject(CatalogService);
  readonly itemId = input.required<string>();
  /** The piece's own data, when there is one: with an essence in it, the frame glows in its tier's colour. */
  readonly instanceData = input<unknown>(null);
  protected readonly classes = computed(() => {
    const tier = essenceGlow(this.catalog.item(this.itemId()) as { tier?: number } | undefined, this.instanceData());
    return tier ? `item-illustration glows glow-${tier}` : 'item-illustration';
  });
  readonly illustration = computed(() => this.catalog.itemIllustration(this.itemId()));
  readonly src = computed(() => this.illustration() ?? this.catalog.itemIcon(this.itemId(), false));
}
