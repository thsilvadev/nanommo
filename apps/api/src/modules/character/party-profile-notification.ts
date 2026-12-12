import { randomUUID } from 'crypto';
import { EntityManager } from 'typeorm';

/** Refresh all party projections after a visible profile change, in the same transaction. */
export async function notifyPartyProfile(manager: EntityManager, characterId: string): Promise<void> {
  const members = await manager.query('SELECT "characterId" FROM party_members WHERE "partyId" IN (SELECT "partyId" FROM party_members WHERE "characterId"=$1)', [characterId]);
  for (const member of members) await manager.query('INSERT INTO party_outbox(id,"characterId",event,payload) VALUES($1,$2,$3,$4)', [randomUUID(), member.characterId, 'party:updated', JSON.stringify({ refresh: true })]);
}
