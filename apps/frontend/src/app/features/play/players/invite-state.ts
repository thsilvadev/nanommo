import type { MapPlayer } from '@nanommo/shared';

export const PARTY_LIMIT = 5;
/** My side of an invitation; `partyId` null: I play alone. */
export interface MyParty { partyId: string | null; leader: boolean; size: number }
export type InviteState = { kind: 'invite' | 'request' } | { kind: 'disabled'; reason: string };

/** What the handshake does with this player: my invitation, a request to their leader, or nothing, and why. */
export function inviteState(player: Pick<MapPlayer, 'partyId'>, me: MyParty): InviteState {
  if (!me.partyId) return { kind: player.partyId ? 'request' : 'invite' };
  if (player.partyId === me.partyId) return { kind: 'disabled', reason: 'Already in your group.' };
  if (player.partyId) return { kind: 'disabled', reason: 'You are in different groups. Leave yours to ask to join.' };
  if (!me.leader) return { kind: 'disabled', reason: 'Only the leader of your group can invite.' };
  if (me.size >= PARTY_LIMIT) return { kind: 'disabled', reason: 'Your group is full.' };
  return { kind: 'invite' };
}
