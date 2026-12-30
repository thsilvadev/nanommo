import { Injectable, inject } from '@angular/core';
import type { MapPlayer } from '@nanommo/shared';
import { ChatNoticeService } from '../../../core/chat-notice.service';
import { CharacterStore } from '../../../core/game.store';
import { LocaleService } from '../../../core/locale.service';
import { PartyStore } from '../../../core/party.store';
import { socialText } from '../../../core/social-text';
import { InviteState, inviteState } from './invite-state';

type Someone = Pick<MapPlayer, 'characterId' | 'name' | 'partyId'>;

/** My invitation to somebody on my map, or my request to join their group; what came of it is told in the chat. */
@Injectable({ providedIn: 'root' })
export class PartyInvites {
  private readonly party = inject(PartyStore);
  private readonly me = inject(CharacterStore);
  private readonly locale = inject(LocaleService);
  private readonly notices = inject(ChatNoticeService);

  state(player: Pick<MapPlayer, 'partyId'>): InviteState {
    const party = this.party.party();
    return inviteState(player, { partyId: party?.id ?? null, leader: party?.leaderCharacterId === this.me.character()?.id, size: party?.members.length ?? 0 });
  }

  label(player: Someone, invite = this.state(player)): string {
    if (invite.kind === 'disabled') return this.locale.t(invite.reason);
    return this.named(invite.kind === 'invite' ? 'Invite {name} to your group' : 'Ask to join the group of {name}', player.name);
  }

  /** `leader`: who answers a request, and may be busy. False: nothing was asked of the server. */
  async send(player: Someone, leader?: string): Promise<boolean> {
    const invite = this.state(player);
    if (invite.kind === 'disabled') { this.notices.error(this.locale.t(invite.reason)); return false; }
    const request = invite.kind === 'request';
    if (request ? await this.party.requestJoin(player.characterId) : await this.party.invite({ candidateId: player.characterId })) {
      this.notices.info(this.named(request ? 'You asked to join the group of {name}. Its leader has a minute to answer.' : 'Group invitation sent to {name}.', player.name));
    } else this.notices.error(socialText(this.locale, this.party.lastErrorCode(), request ? leader : player.name) ?? this.locale.t('Could not do that. Try again.'));
    return true;
  }

  private named(text: string, name: string): string { return this.locale.t(text).replace('{name}', name); }
}
