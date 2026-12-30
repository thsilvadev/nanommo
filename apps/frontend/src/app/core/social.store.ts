import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, Subscription, firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';
import { ChatNoticeService } from './chat-notice.service';
import { GameSocketService } from './game.socket.service';
import { LocaleService } from './locale.service';
import { errorCode, socialText } from './social-text';

export interface PlayerRef { characterId: string; name: string }
export interface Friend extends PlayerRef { level: number; weaponType: string | null; online: boolean; mapId: string | null }
export interface FriendRequest { id: string; name: string; expiresAt: string }
interface Overview { friends: Friend[]; request: FriendRequest | null }

/** Friends, blocked players and the friend request on my screen. The server decides everything; this only shows it. */
@Injectable({ providedIn: 'root' })
export class SocialStore {
  private readonly api = inject(ApiService);
  private readonly socket = inject(GameSocketService);
  private readonly notices = inject(ChatNoticeService);
  private readonly locale = inject(LocaleService);
  private readonly _friends = signal<Friend[]>([]);
  /** Online first; the server sends them by name. */
  readonly friends = computed(() => [...this._friends()].sort((a, b) => Number(b.online) - Number(a.online)));
  readonly blocks = signal<PlayerRef[]>([]);
  readonly request = signal<FriendRequest | null>(null);
  readonly busy = signal(false);
  private readonly blockedIds = computed(() => new Set(this.blocks().map((row) => row.characterId)));
  private subscriptions: Subscription[] = [];
  private reads = 0;

  start(): void {
    if (this.subscriptions.length) return;
    this.socket.connect();
    this.subscriptions = [
      this.socket.on<FriendRequest>('social:friendRequest').subscribe((request) => { if (request?.id) this.request.set(request); }),
      this.socket.on<{ answer?: 'accepted' | 'declined'; name?: string }>('social:changed').subscribe((change) => {
        if (change?.answer) this.say(change.answer === 'accepted' ? '{name} accepted your friend request.' : '{name} declined your friend request.', change.name, change.answer === 'accepted');
        void this.refresh();
      }),
      this.socket.onConnectionState().subscribe((state) => { if (state === 'connected') void this.refresh(); }),
    ];
    void this.refresh();
  }

  stop(): void {
    this.subscriptions.forEach((subscription) => subscription.unsubscribe());
    this.subscriptions = [];
    this.reads++;
    this._friends.set([]); this.blocks.set([]); this.request.set(null);
  }

  isBlocked(characterId: string | null | undefined): boolean { return !!characterId && this.blockedIds().has(characterId); }
  isFriend(characterId: string): boolean { return this._friends().some((friend) => friend.characterId === characterId); }

  async refresh(): Promise<void> {
    const read = ++this.reads;
    try {
      const [overview, blocks] = await Promise.all([firstValueFrom(this.api.get<Overview>('/social/friends')), firstValueFrom(this.api.get<PlayerRef[]>('/social/blocks'))]);
      if (read !== this.reads) return;
      this.show(overview); this.blocks.set(blocks ?? []);
    } catch { /* kept as it was; read again on the next change or connection */ }
  }

  addFriend(name: string): Promise<boolean> {
    return this.change(name, () => this.api.post<Overview>('/social/friends', { name }), (overview) => {
      this.show(overview);
      if (!this._friends().some((friend) => friend.name.toLowerCase() === name.trim().toLowerCase())) this.say('Friend request sent to {name}.', name.trim(), true);
    });
  }
  removeFriend(friend: PlayerRef): Promise<boolean> {
    return this.change(friend.name, () => this.api.delete<Overview>(`/social/friends/${encodeURIComponent(friend.characterId)}`), (overview) => this.show(overview));
  }
  async answer(accept: boolean): Promise<void> {
    const request = this.request();
    if (!request) return;
    await this.change(request.name, () => this.api.post<Overview>(`/social/friends/${encodeURIComponent(request.id)}/answer`, { accept }), (overview) => this.show(overview));
    if (this.request()?.id === request.id) this.request.set(null);
  }
  block(name: string): Promise<boolean> {
    return this.change(name, () => this.api.post<PlayerRef[]>('/social/blocks', { name }), (blocks) => {
      this.blocks.set(blocks);
      this._friends.update((friends) => friends.filter((friend) => !this.isBlocked(friend.characterId)));
      this.say('You blocked {name}.', name.trim(), true);
    });
  }
  unblock(characterId: string): Promise<boolean> {
    const name = this.blocks().find((row) => row.characterId === characterId)?.name;
    return this.change(name, () => this.api.delete<PlayerRef[]>(`/social/blocks/${encodeURIComponent(characterId)}`), (blocks) => this.blocks.set(blocks));
  }

  private show(overview: Overview | null | undefined): void {
    this._friends.set(overview?.friends ?? []);
    this.request.set(overview?.request ?? null);
  }

  private async change<T>(name: string | undefined, request: () => Observable<T>, done: (answer: T) => void): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    this.reads++; // a list read before this change is old news
    try { done(await firstValueFrom(request())); return true; }
    catch (error) { this.notices.error(socialText(this.locale, errorCode(error), name?.trim()) ?? this.locale.t('Could not do that. Try again.')); return false; }
    finally { this.busy.set(false); }
  }

  private say(text: string, name: string | undefined, good: boolean): void {
    const message = this.locale.t(text).replace('{name}', name || '?');
    if (good) this.notices.info(message); else this.notices.error(message);
  }
}
