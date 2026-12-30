import { AfterViewInit, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, input, output } from '@angular/core';
import type { MapPlayer } from '@nanommo/shared';
import { LocaleService } from '../../../core/locale.service';
import { SocialStore } from '../../../core/social.store';
import { ChatDraftStore } from '../chat/chat-draft.store';

/** Somebody picked on the world map or in the arena. */
@Component({
  selector: 'app-player-popover', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section role="dialog" [attr.aria-label]="player().name">
      <strong>{{ player().name }}</strong><small>{{ locale.t('Lv') }} {{ player().level }}</small>
      <button type="button" class="whisper" (click)="draft.whisperTo(player().name); closed.emit()">{{ locale.t('Private message') }}</button>
      <ng-content />
      @if (!social.isFriend(player().characterId)) { <button type="button" class="friend" [disabled]="social.busy()" (click)="befriend()">{{ locale.t('Add friend') }}</button> }
      <button type="button" class="block" [disabled]="social.busy()" (click)="block()">{{ locale.t('Block') }}</button>
    </section>`,
  styles: [`
    /* The layers it opens from let clicks through; the card takes its own. */
    :host { pointer-events: auto; position: fixed; inset: auto; margin: 0; padding: 0; border: 0; overflow: visible; background: none; color: inherit; cursor: default; }
    section { display: grid; gap: 6px; box-sizing: border-box; width: 210px; padding: 10px 12px; border: 1px solid #b99653; border-radius: 6px; background: #17110df5; box-shadow: 0 8px 26px #000b; text-align: center; }
    strong { overflow: hidden; color: #f1d69a; font: 21px/1.2 Georgia, serif; text-overflow: ellipsis; }
    small { margin-top: -5px; color: #a8926f; font: 13px/1.3 system-ui, sans-serif; }
    button, :host ::ng-deep button { min-height: 34px; padding: 6px 8px; border: 1px solid #76552d; border-radius: 4px; background: #2c1f14; color: #ecd9b0; font: 14px/1.2 system-ui, sans-serif; cursor: pointer; }
    button:hover:enabled, :host ::ng-deep button:hover:enabled { border-color: #d9a441; background: #432f1c; }
    button:focus-visible, :host ::ng-deep button:focus-visible { outline: 2px solid #ffd36a; outline-offset: 1px; }
    button:disabled, :host ::ng-deep button:disabled { opacity: .5; cursor: default; }
    .block { border-color: transparent; background: none; color: #cf9c8b; }
  `],
  host: { popover: 'manual', '(document:keydown.escape)': 'closed.emit()', '(pointerdown)': '$event.stopPropagation()', '(wheel)': '$event.stopPropagation()' },
})
export class PlayerPopoverComponent implements AfterViewInit {
  readonly player = input.required<Pick<MapPlayer, 'characterId' | 'name' | 'level'>>();
  /** The face it was opened from. */
  readonly anchor = input.required<HTMLElement>();
  readonly closed = output<void>();
  protected readonly locale = inject(LocaleService);
  protected readonly social = inject(SocialStore);
  protected readonly draft = inject(ChatDraftStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    const outside = (event: Event) => { if (!this.host.contains(event.target as Node)) this.closed.emit(); };
    document.addEventListener('pointerdown', outside, true); document.addEventListener('wheel', outside, { capture: true, passive: true });
    inject(DestroyRef).onDestroy(() => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('wheel', outside, true); });
  }

  ngAfterViewInit(): void {
    this.host.showPopover?.();
    const face = this.anchor().getBoundingClientRect(), card = this.host.getBoundingClientRect(), page = document.documentElement;
    const beside = face.right + 10 + card.width <= page.clientWidth - 8 ? face.right + 10 : face.left - 10 - card.width;
    this.host.style.left = `${Math.max(8, beside)}px`;
    this.host.style.top = `${Math.max(8, Math.min(face.top - 10, page.clientHeight - card.height - 8))}px`;
    this.host.querySelector('button')?.focus({ preventScroll: true });
  }

  protected async befriend(): Promise<void> { if (await this.social.addFriend(this.player().name)) this.closed.emit(); }
  protected async block(): Promise<void> { if (await this.social.block(this.player().name)) this.closed.emit(); }
}
