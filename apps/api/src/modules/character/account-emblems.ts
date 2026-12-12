import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

/** Select one account-owned emblem, or clear selection. */
export async function selectEmblem(manager: EntityManager, characterId: string, emblem: string | null): Promise<void> {
  if (emblem !== null && (typeof emblem !== 'string' || emblem.length > 64)) throw new BadRequestException('Invalid emblem');
  const [character] = await manager.query('SELECT "userId",selected_emblem FROM characters WHERE id=$1 FOR UPDATE', [characterId]);
  if (!character) throw new NotFoundException('Character not found');
  const [account] = await manager.query('SELECT emblems FROM users WHERE id=$1 FOR UPDATE', [character.userId]);
  if (!account) throw new NotFoundException('User not found');
  if (emblem !== null && (!Array.isArray(account.emblems) || !account.emblems.includes(emblem))) throw new BadRequestException('Emblem is not owned');
  if (character.selected_emblem === emblem) return;
  await manager.query('UPDATE characters SET selected_emblem=$2,"stateVersion"="stateVersion"+1 WHERE id=$1', [characterId, emblem]);
}
