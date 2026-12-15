import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** A small padlock: closed when locked, open otherwise. Decorative; the owner supplies the accessible name. */
@Component({
  standalone: true, selector: 'app-tournament-padlock', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<svg viewBox="0 0 16 18" aria-hidden="true" [class.closed]="closed()">
    <path class="shackle" [attr.d]="closed() ? 'M4 8V5.5a4 4 0 0 1 8 0V8' : 'M4 8V5.5a4 4 0 0 1 7.6-1.7'" fill="none" stroke-width="2" stroke-linecap="round" />
    <rect x="2" y="8" width="12" height="9" rx="2" />
    <circle cx="8" cy="12.3" r="1.4" class="hole" />
  </svg>`,
  styles: [`:host { display:inline-grid; place-items:center; width:1em; height:1.1em; line-height:0; }
    svg { width:100%; height:100%; }
    .shackle { stroke:currentColor; }
    rect { fill:currentColor; }
    .hole { fill:#1b1510; }`],
})
export class TournamentPadlockComponent {
  readonly closed = input(false);
}
