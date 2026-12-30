import { Component, computed, inject } from '@angular/core';
import { CharacterStore } from '../../core/game.store';
import { LocaleService } from '../../core/locale.service';
import { PartyStore, whoAnswers } from '../../core/party.store';
import { SocialStore } from '../../core/social.store';
import { UiClockService } from '../../core/ui-clock.service';

interface Popup { title: string; text: string; name: string; expiresAt: string; busy: boolean; answer(accept: boolean): void }

/**
 * An invitation addressed to me, over the game until I answer or it expires: to a group, or to be friends. The server lets
 * only one at a time reach a player.
 */
@Component({
  selector: 'app-social-popup', standalone: true,
  template: `
    @if (popup(); as popup) {
      <div class="invite-popup" role="alertdialog" aria-modal="false" [attr.aria-label]="locale.t(popup.title)">
        <strong>{{ locale.t(popup.title) }}</strong>
        <p>{{ locale.t(popup.text).replace('{name}', popup.name) }}</p>
        <small>{{ secondsLeft(popup) }}s</small>
        <div class="actions">
          <button type="button" class="accept" [disabled]="popup.busy" (click)="popup.answer(true)">{{ locale.t('Accept') }}</button>
          <button type="button" [disabled]="popup.busy" (click)="popup.answer(false)">{{ locale.t('Decline') }}</button>
        </div>
      </div>
    }`,
  styles: [`:host{position:fixed;left:50%;top:22%;transform:translateX(-50%);z-index:1000;pointer-events:none}
    .invite-popup{pointer-events:auto;min-width:260px;max-width:min(360px,calc(100vw - 32px));box-sizing:border-box;display:flex;flex-direction:column;gap:8px;padding:14px 16px;background:#17110d;border:1px solid #c4a568;box-shadow:0 8px 28px rgba(0,0,0,.6);color:#e3cfaa;font:13px/1.4 Arial;text-align:center}
    strong{color:#f6cf72;letter-spacing:1px;text-transform:uppercase;font-size:12px}p{margin:0}small{color:#a8926f}
    .actions{display:flex;gap:8px;justify-content:center}button{font:12px Arial;color:#e3cfaa;background:#241a11;border:1px solid #78603f;padding:6px 14px;border-radius:2px;cursor:pointer}
    button.accept{background:#554024;border-color:#c4a568}button:disabled{opacity:.45;cursor:default}button:focus-visible{outline:2px solid #d5b76e;outline-offset:2px}`],
})
export class SocialPopupComponent {
  private readonly party = inject(PartyStore);
  private readonly social = inject(SocialStore);
  private readonly character = inject(CharacterStore);
  protected readonly locale = inject(LocaleService);
  private readonly now = inject(UiClockService).now;
  protected readonly popup = computed<Popup | null>(() => {
    const me = this.character.character()?.id;
    const live = (row: { expiresAt: string }) => Date.parse(row.expiresAt) > this.now();
    const invite = this.party.invites().find((row) => row.status === 'offered' && whoAnswers(row) === me && live(row));
    const toJoin = invite?.mode === 'request';
    if (invite) return {
      title: toJoin ? 'Request to join the group' : 'Group invitation', text: toJoin ? '{name} wants to join your group.' : '{name} invites you to a group.',
      name: (toJoin ? invite.candidateName : invite.inviterName) || '?', expiresAt: invite.expiresAt, busy: this.party.busy(),
      answer: (accept) => void (accept ? this.party.accept(invite.id) : this.party.cancelInvite(invite.id)),
    };
    const request = this.social.request();
    if (request && live(request)) return {
      title: 'Friend request', text: '{name} sent you a friend request.', name: request.name, expiresAt: request.expiresAt, busy: this.social.busy(),
      answer: (accept) => void this.social.answer(accept),
    };
    return null;
  });
  protected secondsLeft(popup: Popup): number { return Math.max(0, Math.ceil((Date.parse(popup.expiresAt) - this.now()) / 1000)); }
}
