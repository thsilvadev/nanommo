import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** The small drawing beside SP, cooldown, cast time and range. Looks in styles.css (`.skill-metric-icon`): tooltips are cloned out of their component. */
@Component({
  selector: 'app-metric-icon', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': `'skill-metric-icon metric-' + icon()`, 'aria-hidden': 'true' },
  template: `
    @if (icon() !== 'mana') {
      <svg viewBox="0 0 20 20">
        @switch (icon()) {
          @case ('cooldown') { <path d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16 M10 5v5l3 2"/> }
          @case ('cast') { <path d="M5 2h10 M5 18h10 M6 2c0 5 8 11 8 16 M14 2c0 5-8 11-8 16"/> }
          @case ('range') { <path d="M3 17A14 14 0 0 1 17 3 M3 12a9 9 0 0 1 9-9 M3 7a4 4 0 0 1 4-4"/> }
        }
      </svg>
    }`,
})
export class MetricIconComponent { readonly icon = input.required<string>(); }
