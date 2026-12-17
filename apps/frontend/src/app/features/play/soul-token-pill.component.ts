import { Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { LocaleService } from '../../core/locale.service';

/** Top-bar ST balance with an "Get ST" shortcut to the Soul Shop. */
@Component({
  selector: 'app-soul-token-pill', standalone: true,
  template: `
    <button type="button" class="pill" [title]="locale.t('Soul Tokens')" (click)="open()">
      <img src="/assets/ui/soul-token.svg" alt=""><span class="balance">{{ locale.formatNumber(balance()) }}</span>
    </button>
    <button type="button" class="get" [attr.aria-label]="locale.t('Get ST')" (click)="open()">{{ locale.t('Get ST') }}</button>
  `,
  styles: [`
    :host { display: inline-flex; align-items: center; height: 30px; padding: 0 3px 0 2px; border: 1px solid #4c3f78; border-radius: 999px; background: linear-gradient(160deg, #211a3c, #15112a); box-shadow: inset 0 1px 0 #ffffff12; white-space: nowrap; }
    :host(:hover) { border-color: #8f86ff; box-shadow: 0 0 14px #8f86ff44; }
    .pill { display: inline-flex; align-items: center; gap: 5px; padding: 0 8px 0 0; border: 0; background: none; color: #e6e1ff; font: 700 13px/1 Arial, sans-serif; cursor: pointer; }
    .pill img { width: 26px; height: 26px; filter: none; }
    .get { padding: 5px 10px; border: 1px solid #f3d58e; border-radius: 999px; background: linear-gradient(#f8e3a6, #c99a46); color: #1b1208; font: 700 11px/1 Arial, sans-serif; letter-spacing: .02em; cursor: pointer; transition: filter 160ms, transform 160ms; }
    .get:hover { filter: brightness(1.08); transform: translateY(-1px); }
    button:focus-visible { outline: 2px solid #f2dfa6; outline-offset: 2px; }
    @media (max-width: 1399px) and (min-width: 900px) { .get { padding: 4px 7px; font-size: 10px; } .pill { padding-right: 6px; } }
  `],
})
export class SoulTokenPillComponent {
  readonly balance = input.required<number>();
  readonly locale = inject(LocaleService);
  private readonly router = inject(Router);
  open() { void this.router.navigateByUrl('/play/soul-shop'); }
}
