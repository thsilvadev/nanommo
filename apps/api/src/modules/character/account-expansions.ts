import { randomUUID } from 'crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { debitSoulTokens } from './account-wallet';

export type ExpansionKind = 'inventory' | 'warehouse' | 'gambit';
const EXPANSIONS: Record<ExpansionKind, { column: string; increment: number; max: number; price: number }> = {
  inventory: { column: 'inventory_extra_slots', increment: 5, max: 25, price: 5000 },
  warehouse: { column: 'warehouse_extra_slots', increment: 5, max: 25, price: 5000 },
  gambit: { column: 'gambit_extra_pages', increment: 1, max: 22, price: 2000 },
};

/** Call inside a transaction; character-first locking matches item and combat mutations. */
export async function purchaseExpansion(manager: EntityManager, characterId: string, kind: ExpansionKind, requestId: string): Promise<void> {
  const definition = typeof kind === 'string' && Object.prototype.hasOwnProperty.call(EXPANSIONS, kind) ? EXPANSIONS[kind] : null;
  if (!definition) throw new BadRequestException('Invalid expansion');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId ?? '')) throw new BadRequestException('Invalid purchase request ID');
  const characters = await manager.query('SELECT "userId" FROM "characters" WHERE id=$1 FOR UPDATE', [characterId]);
  if (!characters.length) throw new NotFoundException('Character not found');
  const userId = characters[0].userId;
  const accounts = await manager.query(`SELECT "${definition.column}" AS amount FROM "users" WHERE id=$1 FOR UPDATE`, [userId]);
  if (!accounts.length) throw new NotFoundException('User not found');
  const prior = await manager.query('SELECT kind FROM account_purchases WHERE user_id=$1 AND request_id=$2', [userId, requestId]);
  if (prior.length) {
    if (prior[0].kind !== kind) throw new BadRequestException('Purchase request ID already used');
    return;
  }
  if (Number(accounts[0].amount) + definition.increment > definition.max) throw new BadRequestException('Expansion limit reached');
  await manager.query('INSERT INTO account_purchases(user_id,request_id,kind) VALUES ($1,$2,$3)', [userId, requestId, kind]);
  await debitSoulTokens(manager, userId, definition.price);
  if (kind === 'gambit') {
    const slot = 3 + Number(accounts[0].amount);
    await manager.query('INSERT INTO gambit_pages(id,"characterId","slotIndex",title,lines) VALUES ($1,$2,$3,$4,$5::jsonb)', [randomUUID(), characterId, slot, `Page ${slot + 1}`, '[]']);
  }
  await manager.query(`UPDATE "users" SET "${definition.column}" = "${definition.column}" + $2 WHERE id=$1`, [userId, definition.increment]);
  await manager.query('UPDATE characters SET "stateVersion"="stateVersion"+1 WHERE id=$1', [characterId]);
}
