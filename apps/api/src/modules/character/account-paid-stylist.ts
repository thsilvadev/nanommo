import { BadRequestException, NotFoundException } from '@nestjs/common';
import { validateAppearanceInput, type AppearanceCatalog } from '@nanommo/shared';
import { EntityManager } from 'typeorm';
import { debitSoulTokens } from './account-wallet';

export async function paidStylist(manager: EntityManager, characterId: string, input: { hair: number; hairColor: number }, requestId: string, catalog: AppearanceCatalog): Promise<void> {
  if (!input || typeof input !== 'object' || Object.keys(input).sort().join(',') !== 'hair,hairColor' || !Number.isInteger(input.hair) || !Number.isInteger(input.hairColor)) throw new BadRequestException('Only hairstyle and hair colour may be changed');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId ?? '')) throw new BadRequestException('Invalid purchase request ID');
  const [character] = await manager.query('SELECT "userId",sex,"heightCm",appearance FROM characters WHERE id=$1 FOR UPDATE', [characterId]);
  if (!character) throw new NotFoundException('Character not found');
  const [account] = await manager.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [character.userId]);
  if (!account) throw new NotFoundException('User not found');
  const kind = `style:${input.hair}:${input.hairColor}`;
  const [previous] = await manager.query('SELECT kind FROM account_purchases WHERE user_id=$1 AND request_id=$2', [character.userId, requestId]);
  if (previous) { if (previous.kind !== kind) throw new BadRequestException('Purchase request ID already used'); return; }
  if (!character.appearance) throw new BadRequestException('Character appearance is required');
  const appearance = { ...character.appearance, hair: input.hair, hairColor: input.hairColor };
  if (validateAppearanceInput({ sex: character.sex, heightCm: character.heightCm, appearance }, catalog).length) throw new BadRequestException('Invalid character appearance');
  if (character.appearance.hair === input.hair && character.appearance.hairColor === input.hairColor) throw new BadRequestException('Appearance is unchanged');
  await manager.query('INSERT INTO account_purchases(user_id,request_id,kind) VALUES ($1,$2,$3)', [character.userId, requestId, kind]);
  await debitSoulTokens(manager, character.userId, 10000);
  await manager.query('UPDATE characters SET appearance=$2::jsonb, "stateVersion"="stateVersion"+1 WHERE id=$1', [characterId, JSON.stringify(appearance)]);
}
