import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

/** Debits under PostgreSQL's row lock; call inside the same transaction as the benefit. */
export async function debitSoulTokens(manager: EntityManager, userId: string, amount: number): Promise<number> {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new BadRequestException('Invalid Soul Token amount');
  const rows = await manager.query(`WITH debited AS (UPDATE "users" SET "soul_tokens" = "soul_tokens" - $2 WHERE id = $1 AND "soul_tokens" >= $2 RETURNING "soul_tokens") SELECT "soul_tokens" FROM debited`, [userId, amount]);
  if (!rows.length) throw new BadRequestException('Not enough Soul Tokens');
  return Number(rows[0].soul_tokens);
}
