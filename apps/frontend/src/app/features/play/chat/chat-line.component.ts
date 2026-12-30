import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { CatalogService } from '../../../core/catalog.service';
import { ChatItem, chatParts } from '../../../core/chat-items';
import { ItemTooltipComponent } from '../../../shared/item-tooltip.component';
import { TooltipPositionDirective } from '../tooltip-position.directive';

/** A chat line with items: each name brings the card of the item as it was when the line was sent. */
@Component({
  selector: 'app-chat-line', standalone: true, imports: [ItemTooltipComponent, TooltipPositionDirective], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (part of parts(); track $index) {@if (part.item; as item) {<span class="chat-item" tabindex="0" [class]="catalog.itemTitleClass(item.itemId, item.instanceData)">[{{ catalog.itemName(item.itemId, item.instanceData) }}]<app-item-tooltip class="item-tooltip" [itemId]="item.itemId" [instanceData]="item.instanceData" /></span>} @else {{{ part.text }}}}`,
  styles: [`
    .chat-item { color: #ffd36a; font-weight: 600; cursor: help; }
    .chat-item:focus-visible { outline: 1px solid #ffd36a; outline-offset: 1px; }
  `],
})
export class ChatLineComponent {
  protected readonly catalog = inject(CatalogService);
  readonly message = input.required<string>();
  readonly items = input<readonly ChatItem[]>([]);
  protected readonly parts = computed(() => chatParts(this.message(), this.items()).map((part) => typeof part === 'string' ? { text: part, item: null } : { text: '', item: part }));
}
