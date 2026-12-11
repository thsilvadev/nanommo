import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { containsProhibitedLanguage } from '../moderation/language-filter';
import { debitSoulTokens } from './account-wallet';

/** Character and account rows are locked before the name and debit change together. */
export async function paidRename(manager: EntityManager, characterId: string, name: string, requestId: string): Promise<void> {
  if (typeof name !== 'string' || !/^[a-zA-Z0-9]{3,16}$/.test(name)) throw new BadRequestException('Character name must be 3-16 alphanumeric characters');
  if (containsProhibitedLanguage(name, true)) throw new BadRequestException('PROHIBITED_CHARACTER_NAME');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId ?? '')) throw new BadRequestException('Invalid purchase request ID');
  const [character] = await manager.query('SELECT "userId",name FROM characters WHERE id=$1 FOR UPDATE', [characterId]);
  if (!character) throw new NotFoundException('Character not found');
  const [account] = await manager.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [character.userId]);
  if (!account) throw new NotFoundException('User not found');
  const kind = `rename:${name}`;
  const [previous] = await manager.query('SELECT kind FROM account_purchases WHERE user_id=$1 AND request_id=$2', [character.userId, requestId]);
  if (previous) { if (previous.kind !== kind) throw new BadRequestException('Purchase request ID already used'); return; }
  if (character.name === name) throw new BadRequestException('Name is unchanged');
  if ((await manager.query('SELECT id FROM characters WHERE name=$1', [name])).length) throw new ConflictException('Character name already in use');
  await manager.query('INSERT INTO account_purchases(user_id,request_id,kind) VALUES ($1,$2,$3)', [character.userId, requestId, kind]);
  await debitSoulTokens(manager, character.userId, 25000);
  try { await manager.query('UPDATE characters SET name=$2, "stateVersion"="stateVersion"+1 WHERE id=$1', [characterId, name]); }
  catch (error) { if ((error as any)?.code === '23505') throw new ConflictException('Character name already in use'); throw error; }
}
