import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ELEMENT_NAMES } from '../core/element-names';
import { LocaleService } from '../core/locale.service';

/** The element of a fighter as a round icon, with its name in a tooltip. Draws nothing for an element it does not know. */
@Component({
  selector: 'app-element-badge', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (name(); as name) { <span class="disc" role="img" tabindex="0" [attr.aria-label]="name"><img [src]="'/assets/ui/elements/' + element() + '.svg'" alt="" draggable="false"></span> }`,
  styles: [`
    :host { display: block; width: var(--element-size, 26px); height: var(--element-size, 26px); }
    .disc { position: relative; display: block; width: 100%; height: 100%; cursor: help; }
    img { display: block; width: 100%; height: 100%; filter: drop-shadow(0 1px 2px #000); }
    .disc::after { content: attr(aria-label); display: none; position: absolute; top: calc(100% + 4px); left: 0; padding: 5px 7px; background: #100b09; border: 1px solid #7d6440; color: #f2dfc0; font: 12px/1.3 Arial, sans-serif; white-space: nowrap; box-shadow: 0 3px 8px #000; z-index: 100; }
    .disc:hover::after, .disc:focus::after { display: block; }`],
})
export class ElementBadgeComponent {
  readonly element = input<string | null | undefined>();
  private readonly locale = inject(LocaleService);
  protected readonly name = computed(() => {
    const id = this.element() ?? '';
    return Object.hasOwn(ELEMENT_NAMES, id) ? this.locale.t('Element: {name}').replace('{name}', this.locale.t(ELEMENT_NAMES[id])) : null;
  });
}
