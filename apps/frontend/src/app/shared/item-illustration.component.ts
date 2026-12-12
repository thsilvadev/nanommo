import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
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
  host: { class: 'item-illustration', 'aria-hidden': 'true' },
  template: `<img [src]="src()" [class.is-icon]="!illustration()" decoding="sync" alt="" width="96" height="96">`,
})
export class ItemIllustrationComponent {
  private readonly catalog = inject(CatalogService);
  readonly itemId = input.required<string>();
  readonly illustration = computed(() => this.catalog.itemIllustration(this.itemId()));
  readonly src = computed(() => this.illustration() ?? this.catalog.itemIcon(this.itemId(), false));
}
