import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

/** Debits under PostgreSQL's row lock; call inside the same transaction as the benefit. */
export async function debitSoulTokens(manager: EntityManager, userId: string, amount: number): Promise<number> {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new BadRequestException('Invalid Soul Token amount');
  const rows = await manager.query(`WITH debited AS (UPDATE "users" SET "soul_tokens" = "soul_tokens" - $2 WHERE id = $1 AND "soul_tokens" >= $2 RETURNING "soul_tokens") SELECT "soul_tokens" FROM debited`, [userId, amount]);
  if (!rows.length) throw new BadRequestException('Not enough Soul Tokens');
  return Number(rows[0].soul_tokens);
}

/** The largest balance the `int` column holds. */
export const SOUL_TOKEN_BALANCE_MAX = 2147483647;

/**
 * Credits in one UPDATE, so it adds to whatever the row holds at that moment: nothing in memory to be saved over it
 * (`User.soulTokens` is `update: false`) and no window for a concurrent debit or credit to be lost or doubled.
 * Refused (nothing changes) when the balance would pass the column's limit.
 */
export async function creditSoulTokens(manager: EntityManager, userId: string, amount: number): Promise<number> {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new BadRequestException('Invalid Soul Token amount');
  // CTE form: a bare UPDATE ... RETURNING resolves to [rows, rowCount] under TypeORM, not rows.
  const rows = await manager.query(`WITH credited AS (UPDATE "users" SET "soul_tokens" = "soul_tokens" + $2::int WHERE id = $1 AND "soul_tokens"::bigint + $2::bigint <= $3 RETURNING "soul_tokens") SELECT "soul_tokens" FROM credited`, [userId, amount, SOUL_TOKEN_BALANCE_MAX]);
  if (!rows.length) throw new BadRequestException('Soul Token balance limit reached');
  return Number(rows[0].soul_tokens);
}
