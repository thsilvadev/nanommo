import { BadRequestException, Logger } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { PixPaymentStatus } from '@nanommo/shared';
import { creditSoulTokens } from '../character/account-wallet';
import { MpPayment } from './mercadopago.client';

export type SettleOutcome =
  | { kind: 'credited'; paymentId: string; userId: string; characterId: string | null; soulTokens: number; balance: number }
  | { kind: 'unchanged' | 'unknown' | 'updated'; paymentId: string | null; status?: PixPaymentStatus; reason: string };

export interface SettleDb {
  query: EntityManager['query'];
  transaction: <T>(fn: (m: EntityManager) => Promise<T>) => Promise<T>;
}

export interface SettleLogger {
  log(msg: string): void;
  warn(msg: string): void;
  error(msg: string): void;
}

interface PixRow {
  id: string;
  user_id: string | null;
  amount_cents: number;
  soul_tokens: number;
  status: PixPaymentStatus;
  provider_payment_id: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNSETTLED = `status IN ('pending','expired')`;
/** MP never approves a payment it cancelled, so a row we cancelled ourselves (gave up on) that MP approves still owes the credit. */
const APPROVABLE = `status IN ('pending','expired','cancelled')`;
const MP_TERMINAL: Record<string, PixPaymentStatus> = { cancelled: 'cancelled', rejected: 'rejected', expired: 'expired' };

/** The account was deleted between the read and the claim. */
class OrphanedAtClaimError extends Error {}

/**
 * Applies a Mercado Pago payment (as fetched from MP, never from the webhook body) to its pix_payments row.
 * Exactly-once credit: the conditional UPDATE that moves the row to `credited` is the claim, and the Soul Token credit
 * runs in the same transaction, so concurrent or repeated settles of one payment credit it at most once.
 */
export async function settlePixPayment(
  db: SettleDb,
  payment: MpPayment,
  logger: SettleLogger = new Logger('PixSettlement'),
): Promise<SettleOutcome> {
  const ref = payment.external_reference;
  if (typeof ref !== 'string' || !UUID_RE.test(ref)) return { kind: 'unknown', paymentId: null, reason: 'external_reference is not a payment id' };
  const [row] = (await db.query(
    'SELECT id, user_id, amount_cents, soul_tokens, status, provider_payment_id FROM pix_payments WHERE id = $1',
    [ref],
  )) as PixRow[];
  if (!row) return { kind: 'unknown', paymentId: null, reason: 'no payment with this reference' };

  const id = row.id;
  const providerId = String(payment.id);
  if (row.provider_payment_id !== null && row.provider_payment_id !== providerId) {
    logger.error(`[pix] provider id mismatch payment ${id}: row has ${row.provider_payment_id}, got ${providerId}`);
    return { kind: 'unchanged', paymentId: id, status: row.status, reason: 'payment belongs to a different provider payment' };
  }

  // UPDATE ... RETURNING always goes through a CTE: bare, TypeORM resolves it to [rows, rowCount], not rows.
  /** Moves an unsettled (or, for refunds, credited) row to `next`; a row that moved meanwhile is left alone. */
  const transition = async (next: PixPaymentStatus, guard: string, reason: string): Promise<SettleOutcome> => {
    const rows = await db.query(
      `WITH moved AS (UPDATE pix_payments SET status = $2, updated_at = now(), last_provider_status = $3, provider_payment_id = COALESCE(provider_payment_id, $4)
       WHERE id = $1 AND ${guard} RETURNING id) SELECT id FROM moved`,
      [id, next, payment.status, providerId],
    );
    return rows.length
      ? { kind: 'updated', paymentId: id, status: next, reason }
      : { kind: 'unchanged', paymentId: id, reason: 'payment changed status meanwhile' };
  };

  const unsettled = row.status === 'pending' || row.status === 'expired';
  const approvable = unsettled || row.status === 'cancelled';

  if (payment.status === 'approved') {
    if (!approvable) return { kind: 'unchanged', paymentId: id, status: row.status, reason: 'payment already settled' };
    if (payment.currency_id !== 'BRL' || Math.round(payment.transaction_amount * 100) !== Number(row.amount_cents)) {
      logger.error(`[pix] amount mismatch payment ${id}: expected ${row.amount_cents} BRL cents, got ${payment.transaction_amount} ${payment.currency_id}`);
      return transition('credit_failed', APPROVABLE, 'amount mismatch');
    }
    if (row.user_id === null) {
      logger.error(`[pix] orphan payment ${id}`);
      return transition('credit_failed', APPROVABLE, 'account no longer exists');
    }

    let credited: { userId: string; characterId: string | null; soulTokens: number; balance: number } | null;
    try {
      credited = await db.transaction(async (m) => {
        const [claimed] = await m.query(
          `WITH claimed AS (UPDATE pix_payments SET status = 'credited', credited_at = now(), updated_at = now(),
             provider_payment_id = COALESCE(provider_payment_id, $2), last_provider_status = 'approved'
           WHERE id = $1 AND ${APPROVABLE} RETURNING user_id, soul_tokens) SELECT * FROM claimed`,
          [id, providerId],
        );
        if (!claimed) return null;
        // The account was deleted after the read above: throwing rolls the claim back so the row ends credit_failed.
        if (claimed.user_id === null) throw new OrphanedAtClaimError('account no longer exists');
        const soulTokens = Number(claimed.soul_tokens);
        const balance = await creditSoulTokens(m, claimed.user_id, soulTokens);
        // The push goes to the account's current character, not the one captured at create (it may have been recreated).
        const [character] = await m.query(
          'WITH v AS (UPDATE characters SET "stateVersion" = "stateVersion" + 1 WHERE "userId" = $1 RETURNING id) SELECT id FROM v',
          [claimed.user_id],
        );
        return { userId: claimed.user_id as string, characterId: (character?.id as string | undefined) ?? null, soulTokens, balance };
      });
    } catch (err) {
      // Only a definitive refusal is permanent; anything else (deadlock, lost connection, failed COMMIT) is rethrown
      // with the claim rolled back, so the row stays unsettled and a redelivery or sweep can retry it.
      if (!(err instanceof BadRequestException) && !(err instanceof OrphanedAtClaimError)) throw err;
      logger.error(`[pix] credit failed payment ${id} user ${row.user_id}: ${err instanceof Error ? err.message : String(err)}`);
      return transition('credit_failed', APPROVABLE, 'credit refused');
    }
    if (!credited) return { kind: 'unchanged', paymentId: id, reason: 'payment already settled' };
    logger.log(`[pix] credited ${credited.userId} +${credited.soulTokens} payment ${id}`);
    return { kind: 'credited', paymentId: id, ...credited };
  }

  const terminal = MP_TERMINAL[payment.status];
  if (terminal && unsettled) return transition(terminal, UNSETTLED, `provider status ${payment.status}`);

  if ((payment.status === 'refunded' || payment.status === 'charged_back') && row.status === 'credited') {
    const outcome = await transition('refunded', `status = 'credited'`, `provider status ${payment.status}`);
    if (outcome.kind === 'updated') logger.warn(`[pix] refunded after credit ${id} user ${row.user_id} st ${row.soul_tokens}`);
    return outcome;
  }

  await db.query('UPDATE pix_payments SET last_provider_status = $2, updated_at = now() WHERE id = $1', [id, payment.status]);
  return { kind: 'unchanged', paymentId: id, status: row.status, reason: `provider status ${payment.status}` };
}
