import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CatalogService } from '../../core/catalog.service';
import { LocaleService } from '../../core/locale.service';
import { Friend, SocialStore } from '../../core/social.store';
import { weaponTypeIcon } from '../../shared/weapon-type-icon';
import { ChatDraftStore } from '../play/chat/chat-draft.store';

/** While the window is open: who came, who left and where they are. */
const REFRESH_MS = 30_000;

/** Window F: my friends, and the players I blocked. */
@Component({
  selector: 'app-friends-window', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tabs" role="tablist">
      <button type="button" role="tab" [attr.aria-selected]="tab() === 'friends'" (click)="tab.set('friends')">{{ locale.t('Friends') }} ({{ social.friends().length }}/100)</button>
      <button type="button" role="tab" [attr.aria-selected]="tab() === 'blocked'" (click)="tab.set('blocked')">{{ locale.t('Blocked') }}</button>
    </div>
    <form (submit)="$event.preventDefault(); add(field)">
      <input #field type="text" maxlength="16" autocomplete="off" [placeholder]="locale.t('Character name')" [attr.aria-label]="locale.t('Character name')">
      <button type="submit" [disabled]="social.busy()">{{ locale.t(tab() === 'friends' ? 'Add friend' : 'Block') }}</button>
    </form>
    @if (tab() === 'friends') {
      <ul>
        @for (friend of social.friends(); track friend.characterId) {
          <li [class.offline]="!friend.online">
            <img [src]="weaponIcon(friend.weaponType)" alt="" width="28" height="28">
            <div><strong>{{ friend.name }}</strong><small>{{ locale.t('Lv') }} {{ friend.level }} · {{ friend.online ? mapName(friend) : locale.t('offline') }}</small></div>
            @if (leaving() === friend.characterId) {
              <button type="button" class="danger" [disabled]="social.busy()" (click)="social.removeFriend(friend)">{{ locale.t('Remove') }}</button>
              <button type="button" (click)="leaving.set(null)">{{ locale.t('Cancel') }}</button>
            } @else {
              @if (friend.online) { <button type="button" [attr.aria-label]="locale.t('Send {name} a private message').replace('{name}', friend.name)" (click)="whisper(friend.name)">PM</button> }
              <button type="button" class="remove" [attr.aria-label]="locale.t('Remove {name} from your friends').replace('{name}', friend.name)" [title]="locale.t('Remove')" (click)="leaving.set(friend.characterId)">×</button>
            }
          </li>
        } @empty { <li class="empty">{{ locale.t('No friends yet. Write a name above to send a request.') }}</li> }
      </ul>
    } @else {
      <ul>
        @for (row of social.blocks(); track row.characterId) {
          <li><div><strong>{{ row.name }}</strong></div><button type="button" [disabled]="social.busy()" (click)="social.unblock(row.characterId)">{{ locale.t('Unblock') }}</button></li>
        } @empty { <li class="empty">{{ locale.t('Nobody is blocked.') }}</li> }
      </ul>
    }`,
  styleUrl: '../character/window-content.css',
  styles: [`
    :host { gap: 8px; }
    .tabs { display: flex; gap: 4px; border-bottom: 1px solid #3d2b1b; }
    .tabs button { flex: 1; padding: 7px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: #a8926f; font-size: 14px; }
    .tabs button[aria-selected=true] { border-color: #d0a552; color: #f1d69a; }
    form { display: flex; gap: 6px; }
    input { flex: 1; min-width: 0; padding: 6px 8px; border: 1px solid #493521; background: #080605; color: #dfcfb3; font: 14px Arial; }
    form button, li button { padding: 5px 10px; border: 1px solid #76552d; background: #352414; color: #dfc58d; font-size: 13px; }
    button:disabled { opacity: .5; }
    ul { margin: 0; padding: 0; list-style: none; max-height: 380px; overflow: auto; }
    li { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 4px 2px; border-bottom: 1px solid #2c1f14; }
    li > div { flex: 1; min-width: 0; }
    strong { display: block; color: #e6d2a8; font-size: 14px; }
    small { color: #8fbc91; font-size: 12px; }
    .offline { opacity: .6; }
    .offline small { color: #a8926f; }
    li .remove { padding: 3px 8px; border-color: transparent; background: transparent; color: #a8926f; font-size: 17px; }
    li .danger { border-color: #a14f3d; background: #451c14; color: #ffc4b4; }
    .empty { color: #8d7a60; }
  `],
})
export class FriendsWindowComponent {
  protected readonly locale = inject(LocaleService);
  protected readonly social = inject(SocialStore);
  private readonly catalog = inject(CatalogService);
  private readonly draft = inject(ChatDraftStore);
  private readonly router = inject(Router);
  protected readonly tab = signal<'friends' | 'blocked'>('friends');
  /** The friend whose × was clicked: asks once more. */
  protected readonly leaving = signal<string | null>(null);
  protected readonly weaponIcon = weaponTypeIcon;

  constructor() {
    void this.social.refresh();
    const timer = setInterval(() => void this.social.refresh(), REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected mapName(friend: Friend): string { return this.catalog.mapList().find((map: any) => map?.id === friend.mapId)?.name ?? ''; }

  protected async add(field: HTMLInputElement): Promise<void> {
    const name = field.value.trim();
    if (!name) return;
    if (await (this.tab() === 'friends' ? this.social.addFriend(name) : this.social.block(name))) field.value = '';
  }

  /** The chat lives in the hunt: from another page it opens there, with the name written. */
  protected whisper(name: string): void {
    this.draft.whisperTo(name);
    if (!this.draft.onScreen()) void this.router.navigateByUrl('/play/grind');
  }
}
