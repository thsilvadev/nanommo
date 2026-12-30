import { AfterViewInit, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, untracked } from '@angular/core';
import type { MapPlayer } from '@nanommo/shared';
import { ChatNoticeService } from '../../../core/chat-notice.service';
import { CharacterStore } from '../../../core/game.store';
import { LocaleService } from '../../../core/locale.service';
import { MapPlayersStore } from '../../../core/map-players.store';
import { PartyStore } from '../../../core/party.store';
import { socialText } from '../../../core/social-text';
import { weaponTypeIcon } from '../../../shared/weapon-type-icon';
import { ChatDraftStore } from '../chat/chat-draft.store';
import { InviteState, inviteState } from './invite-state';

/** While the list is open: who went offline, who joined a group. */
const REFRESH_MS = 10_000;

/**
 * The other players on my map, under their button. Exists only while it is open, as a popover: the open windows (the bag
 * starts right there) would cover it otherwise.
 */
@Component({
  selector: 'app-players-panel', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section role="dialog" [attr.aria-label]="locale.t('Players on this map')">
      <h2>{{ locale.t('Players on this map') }}</h2>
      <ul>
        @for (row of rows(); track row.player.characterId) {
          <li [class.offline]="!row.player.online" [class.with-previous]="row.withPrevious">
            <img [src]="weaponIcon(row.player.weaponType)" alt="" width="28" height="28">
            <div><strong>{{ row.player.name }}</strong><small>{{ locale.t('Lv') }} {{ row.player.level }} · {{ locale.t(row.player.partyId ? 'In a group' : 'Solo') }}{{ row.player.online ? '' : ' · ' + locale.t('offline') }}</small></div>
            @if (row.player.online) {
              <button type="button" class="whisper" [attr.aria-label]="named('Send {name} a private message', row.player)" [title]="named('Send {name} a private message', row.player)" (click)="whisper(row.player)">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.500h16v10.500h-8.500L7 20v-4H4z"/><path d="M8 9.300h8M8 12.300h5"/></svg>
              </button>
              <button type="button" class="invite" [class.off]="row.invite.kind === 'disabled'" [attr.aria-disabled]="row.invite.kind === 'disabled'" [disabled]="party.busy()" [attr.aria-label]="inviteLabel(row)" [title]="inviteLabel(row)" (click)="invite(row)">
                <img src="/assets/ui/handshake.svg" alt="" width="30" height="30">
              </button>
            }
          </li>
        } @empty { <li class="empty" role="status">{{ locale.t(list.failed() ? 'Could not load the players. Trying again.' : list.players() ? 'Nobody else to show here.' : 'Loading…') }}</li> }
      </ul>
    </section>`,
  styles: [`
    :host { position: fixed; inset: auto; width: min(330px, calc(100vw - 24px)); margin: 0; padding: 0; border: 0; overflow: visible; background: none; color: inherit; cursor: default; }
    section { display: flex; flex-direction: column; max-height: min(430px, calc(100vh - 260px)); border: 1px solid #b99653; border-radius: 6px; background: #17110df5; box-shadow: 0 8px 26px #000b; }
    h2 { margin: 0; padding: 9px 12px 7px; border-bottom: 1px solid #3d2b1b; color: #f1d69a; font: 17px Georgia; }
    ul { margin: 0; padding: 2px 10px 6px; list-style: none; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: #76552d transparent; }
    li { display: flex; align-items: center; gap: 9px; min-height: 46px; border-top: 1px solid #2c1f14; }
    li:first-child { border-top-color: transparent; }
    /* A group reads as one block. */
    li.with-previous { border-top-color: transparent; box-shadow: -4px 0 0 -2px #8a6a3e; }
    li > div { flex: 1; min-width: 0; display: grid; gap: 1px; }
    strong { overflow: hidden; color: #fff; font: 600 15px/1.25 system-ui, sans-serif; text-overflow: ellipsis; white-space: nowrap; }
    small { color: #c5ae84; font: 12px/1.25 system-ui, sans-serif; }
    .offline { opacity: .55; }
    .offline strong { color: #b5aa9a; font-weight: 400; }
    button { flex: 0 0 auto; display: grid; place-items: center; width: 38px; height: 36px; padding: 0; border: 1px solid #76552d; border-radius: 4px; background: #2c1f14; cursor: pointer; }
    button:hover:not(:disabled):not(.off) { border-color: #d9a441; background: #432f1c; }
    button:focus-visible { outline: 2px solid #ffd36a; outline-offset: 1px; }
    button.off, button:disabled { opacity: .38; cursor: default; }
    svg { width: 23px; height: 23px; fill: none; stroke: #f29ad2; stroke-width: 1.7; stroke-linejoin: round; stroke-linecap: round; }
    .empty { color: #a8926f; font: 14px system-ui, sans-serif; }
  `],
  host: { popover: 'manual', '(window:resize)': 'place()', '(document:keydown.escape)': 'list.close()', '(pointerdown)': '$event.stopPropagation()', '(wheel)': '$event.stopPropagation()' },
})
export class PlayersPanelComponent implements AfterViewInit {
  readonly count = input.required<number>();
  readonly mapId = input.required<string>();
  protected readonly locale = inject(LocaleService);
  protected readonly list = inject(MapPlayersStore);
  protected readonly party = inject(PartyStore);
  private readonly me = inject(CharacterStore);
  private readonly draft = inject(ChatDraftStore);
  private readonly notices = inject(ChatNoticeService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly weaponIcon = weaponTypeIcon;

  protected readonly rows = computed(() => {
    const party = this.party.party();
    const mine = { partyId: party?.id ?? null, leader: party?.leaderCharacterId === this.me.character()?.id, size: party?.members.length ?? 0 };
    const players = this.list.players() ?? [];
    return players.map((player, index) => ({
      player, invite: inviteState(player, mine),
      withPrevious: !!player.partyId && players[index - 1]?.partyId === player.partyId && players[index - 1].online === player.online,
    }));
  });

  constructor() {
    let opened: string | null = null;
    // Read on opening and whenever somebody comes or leaves; on another map the list closes.
    effect(() => {
      const mapId = this.mapId(); this.count();
      untracked(() => {
        if (opened && opened !== mapId) { this.list.close(); return; }
        opened = mapId;
        void this.list.refresh(mapId);
      });
    }, { allowSignalWrites: true });
    const timer = setInterval(() => void this.list.refresh(this.mapId()), REFRESH_MS);
    // Capture: the canvas and the windows keep their pointer events to themselves.
    const outside = (event: Event) => {
      const target = event.target as Element;
      if (!this.host.contains(target) && !target.closest?.('app-players-button')) this.list.close();
    };
    document.addEventListener('pointerdown', outside, true);
    inject(DestroyRef).onDestroy(() => { clearInterval(timer); document.removeEventListener('pointerdown', outside, true); this.list.close(); });
  }

  ngAfterViewInit(): void { this.place(); this.host.showPopover?.(); }

  protected place(): void {
    const button = document.querySelector('app-players-button button')?.getBoundingClientRect();
    this.host.style.top = `${(button?.bottom ?? 60) + 9}px`;
    this.host.style.right = `${Math.max(12, document.documentElement.clientWidth - (button?.right ?? 0))}px`;
  }

  protected named(text: string, player: MapPlayer): string { return this.locale.t(text).replace('{name}', player.name); }

  protected inviteLabel({ player, invite }: { player: MapPlayer; invite: InviteState }): string {
    if (invite.kind === 'disabled') return this.locale.t(invite.reason);
    return this.named(invite.kind === 'invite' ? 'Invite {name} to your group' : 'Ask to join the group of {name}', player);
  }

  protected whisper(player: MapPlayer): void { this.draft.whisperTo(player.name); this.list.close(); }

  protected async invite({ player, invite }: { player: MapPlayer; invite: InviteState }): Promise<void> {
    if (invite.kind === 'disabled') { this.notices.error(this.locale.t(invite.reason)); return; }
    const mapId = this.mapId();
    if (invite.kind === 'request') {
      // Who answers, and may be busy, is the leader.
      const leader = this.list.players()?.find((row) => row.characterId === player.partyLeaderId)?.name;
      if (await this.party.requestJoin(player.characterId)) this.notices.info(this.named('You asked to join the group of {name}. Its leader has a minute to answer.', player));
      else this.refused(leader);
    } else if (await this.party.invite({ candidateId: player.characterId })) this.notices.info(this.named('Group invitation sent to {name}.', player));
    else this.refused(player.name);
    if (this.list.open()) void this.list.refresh(mapId);
  }

  private refused(name: string | undefined): void {
    this.notices.error(socialText(this.locale, this.party.lastErrorCode(), name) ?? this.locale.t('Could not do that. Try again.'));
  }
}
