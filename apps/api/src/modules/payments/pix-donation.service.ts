import { BadGatewayException, BadRequestException, Inject, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, forwardRef } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, QueryRunner } from 'typeorm';
import { PIX_PACKAGES, PixConfigView, PixPackageId, PixPaymentStatus, PixPaymentView, findPixPackage } from '@nanommo/shared';
import { BattleService } from '../battle/battle.service';
import { MercadoPagoClient, MercadoPagoError, MpPayment } from './mercadopago.client';
import { SettleLogger, SettleOutcome, settlePixPayment } from './pix-settlement';

export const MERCADOPAGO_CLIENT = Symbol('MERCADOPAGO_CLIENT');

const CHARGE_TTL_MINUTES = 30;
/** Mercado Pago gets a little more time than the player sees, so a charge is never refused for sitting at MP's PIX minimum. */
const PROVIDER_EXPIRY_MARGIN_MS = 2 * 60_000;
const MAX_OPEN_CHARGES = 3;
const RECONCILE_MIN_INTERVAL = `interval '5 seconds'`;
const RECONCILE_INTERVAL_MS = 5 * 60_000;
const RECONCILE_BATCH = 50;
/** A pending row with no provider id this old lost its process between the commit and the Mercado Pago call. */
const DEAD_CHARGE = `status = 'pending' AND provider_payment_id IS NULL AND created_at < now() - interval '60 seconds'`;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Mercado Pago payment ids are numeric; anything else in a notification is not ours to look up. */
const PROVIDER_ID_RE = /^\d{1,32}$/;
const CREATE_FAILED_MESSAGE = 'Could not create the PIX charge. Please try again in a moment.';

interface PixRow {
  id: string;
  package_id: PixPackageId;
  amount_cents: number;
  soul_tokens: number;
  status: PixPaymentStatus;
  provider_payment_id: string | null;
  qr_code: string | null;
  qr_code_base64: string | null;
  ticket_url: string | null;
  expires_at: Date;
  credited_at: Date | null;
}

const ROW_COLUMNS = 'id, package_id, amount_cents, soul_tokens, status, provider_payment_id, qr_code, qr_code_base64, ticket_url, expires_at, credited_at';
const OPEN = `status = 'pending' AND expires_at > now()`;
const EXPIRE_IF_PAST = `UPDATE pix_payments SET status = 'expired', updated_at = now() WHERE id = $1 AND status = 'pending' AND expires_at < now()`;
/** Statuses after which Mercado Pago never changes its mind about approval; such rows leave the sweep. */
const MP_FINAL = `('approved','cancelled','rejected','expired','refunded','charged_back')`;

/** PIX donations that buy Soul Tokens. Off (404 for players, webhook ignored) when MERCADOPAGO_ACCESS_TOKEN is unset. */
@Injectable()
export class PixDonationService implements OnModuleInit, OnModuleDestroy {
  private logger: SettleLogger = new Logger(PixDonationService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly configService: ConfigService,
    @Inject(MERCADOPAGO_CLIENT) private readonly client: MercadoPagoClient | null,
    @Inject(forwardRef(() => BattleService)) private readonly battle: Pick<BattleService, 'publishQueueUpdated'>,
  ) {}

  onModuleInit(): void {
    if (!this.client) return;
    if (!(this.configService.get<string>('MERCADOPAGO_WEBHOOK_SECRET') ?? '').trim()) {
      this.logger.warn('[pix] MERCADOPAGO_WEBHOOK_SECRET is not set: webhook signatures are not verified');
    }
    this.timer = setInterval(() => {
      this.reconcilePending().catch((err) => this.logger.error(`[pix] sweep failed: ${describe(err)}`));
    }, RECONCILE_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  isEnabled(): boolean {
    return this.client !== null;
  }

  config(): PixConfigView {
    return { enabled: this.isEnabled(), packages: PIX_PACKAGES };
  }

  async create(userId: string, packageId: unknown): Promise<PixPaymentView> {
    const client = this.requireClient();
    const pkg = findPixPackage(packageId);
    if (!pkg) throw new BadRequestException('Unknown package');

    // Locking the user's row serializes a double click: the second call waits, then finds the first call's row.
    const prepared = await this.db.transaction(async (m) => {
      const [user] = await m.query('SELECT email FROM users WHERE id = $1 FOR UPDATE', [userId]);
      if (!user) throw new NotFoundException('Account not found');
      // A charge that never reached Mercado Pago has no QR code to hand back: retire it and start fresh.
      await m.query(`UPDATE pix_payments SET status = 'cancelled', updated_at = now() WHERE user_id = $1 AND ${DEAD_CHARGE}`, [userId]);
      const [existing] = (await m.query(
        `SELECT ${ROW_COLUMNS} FROM pix_payments WHERE user_id = $1 AND package_id = $2 AND ${OPEN} ORDER BY created_at DESC LIMIT 1`,
        [userId, pkg.id],
      )) as PixRow[];
      if (existing) return { row: existing, email: null };
      const [{ open }] = await m.query(`SELECT count(*)::int AS open FROM pix_payments WHERE user_id = $1 AND ${OPEN}`, [userId]);
      if (open >= MAX_OPEN_CHARGES) throw new BadRequestException('Too many open PIX charges');
      const [character] = await m.query('SELECT id FROM characters WHERE "userId" = $1', [userId]);
      const [row] = (await m.query(
        `INSERT INTO pix_payments (id, user_id, character_id, package_id, amount_cents, soul_tokens, status, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending', now() + make_interval(mins => $7)) RETURNING ${ROW_COLUMNS}`,
        [randomUUID(), userId, character?.id ?? null, pkg.id, pkg.amountCents, pkg.soulTokens, CHARGE_TTL_MINUTES],
      )) as PixRow[];
      return { row, email: user.email as string };
    });
    if (prepared.email === null) return toView(prepared.row);

    const { row, email } = prepared;
    let payment: MpPayment;
    try {
      payment = await client.createPixPayment({
        idempotencyKey: row.id,
        amountCents: pkg.amountCents,
        description: `Idle Lords — ${pkg.soulTokens.toLocaleString('en-US')} Soul Tokens`,
        payerEmail: email,
        externalReference: row.id,
        notificationUrl: this.webhookUrl(),
        expiresAt: new Date(new Date(row.expires_at).getTime() + PROVIDER_EXPIRY_MARGIN_MS),
      });
    } catch (err) {
      await this.db.query(`UPDATE pix_payments SET status = 'cancelled', updated_at = now() WHERE id = $1 AND status = 'pending'`, [row.id]);
      this.logger.error(`[pix] create failed ${describe(err)} payment ${row.id}`);
      throw new BadGatewayException(CREATE_FAILED_MESSAGE);
    }

    const tx = payment.point_of_interaction?.transaction_data;
    const [stored] = (await this.db.query(
      `WITH stored AS (UPDATE pix_payments SET provider_payment_id = $2, qr_code = $3, qr_code_base64 = $4, ticket_url = $5,
         last_provider_status = $6, updated_at = now() WHERE id = $1 AND status = 'pending' RETURNING ${ROW_COLUMNS}) SELECT * FROM stored`,
      [row.id, String(payment.id), tx?.qr_code ?? null, tx?.qr_code_base64 ?? null, tx?.ticket_url ?? null, payment.status],
    )) as PixRow[];
    // Cancelled meanwhile (dead-charge sweep): leave it cancelled; a later approval still credits through settle.
    if (!stored) return toView((await this.db.query(`SELECT ${ROW_COLUMNS} FROM pix_payments WHERE id = $1`, [row.id]))[0]);
    return toView(stored);
  }

  async get(userId: string, paymentId: string): Promise<PixPaymentView> {
    const client = this.requireClient();
    const row = await this.findOwned(userId, paymentId);

    if (row.status === 'pending' && row.provider_payment_id !== null) {
      // The claim limits a polling player to one Mercado Pago lookup per 5 s, however many tabs poll.
      const [claimed] = await this.db.query(
        `WITH claimed AS (UPDATE pix_payments SET last_reconciled_at = now()
           WHERE id = $1 AND status = 'pending' AND (last_reconciled_at IS NULL OR last_reconciled_at < now() - ${RECONCILE_MIN_INTERVAL})
         RETURNING provider_payment_id) SELECT * FROM claimed`,
        [row.id],
      );
      if (claimed) {
        try {
          await this.settle(await client.getPayment(claimed.provider_payment_id));
          // Only a fresh Mercado Pago answer may expire the row: a throttled or failed check leaves it pending for the sweep.
          await this.db.query(EXPIRE_IF_PAST, [row.id]);
        } catch (err) {
          // MP down or a transient settle error: the webhook or the sweep retries; the player still gets an answer.
          this.logger.warn(`[pix] reconcile failed payment ${row.id}: ${describe(err)}`);
        }
      }
    }

    return toView(await this.findOwned(userId, paymentId));
  }

  /** A Mercado Pago notification: the payment is re-read from MP, never taken from the notification body. */
  async handleWebhook(dataId: string): Promise<void> {
    if (!this.client) return;
    if (!PROVIDER_ID_RE.test(dataId)) return;
    let payment: MpPayment;
    try {
      payment = await this.client.getPayment(dataId);
    } catch (err) {
      if (err instanceof MercadoPagoError && err.httpStatus === 404) {
        this.logger.warn(`[pix] webhook for unknown payment ${dataId}`);
        return;
      }
      // Surfaces as HTTP 500 so Mercado Pago retries the notification.
      throw err;
    }
    await this.settle(payment);
  }

  /** Settles charges whose webhook was lost. One instance at a time (advisory lock); returns how many rows were credited. */
  async reconcilePending(): Promise<number> {
    const client = this.client;
    if (!client) return 0;
    const runner = this.db.createQueryRunner();
    await runner.connect();
    let locked = false;
    try {
      const [{ locked: got }] = await runner.query(`SELECT pg_try_advisory_lock(hashtext('pix_reconcile')) AS locked`);
      locked = got === true;
      if (!locked) {
        this.logger.log('[pix] sweep skipped: another instance holds the lock');
        return 0;
      }

      await this.db.query(`UPDATE pix_payments SET status = 'cancelled', updated_at = now() WHERE ${DEAD_CHARGE}`);
      // Expired and our-cancelled rows stay in until Mercado Pago gives a final answer: a late payment whose webhook was lost still credits.
      const rows = (await this.db.query(
        `SELECT id, provider_payment_id FROM pix_payments
         WHERE status IN ('pending','expired','cancelled') AND provider_payment_id IS NOT NULL AND created_at > now() - interval '24 hours'
           AND (last_provider_status IS NULL OR last_provider_status NOT IN ${MP_FINAL})
         ORDER BY created_at ASC LIMIT ${RECONCILE_BATCH}`,
      )) as Array<{ id: string; provider_payment_id: string }>;

      let credited = 0;
      for (const row of rows) {
        try {
          const outcome = await this.settle(await client.getPayment(row.provider_payment_id));
          if (outcome.kind === 'credited') credited += 1;
          // MP still says pending (or similar) past the expiry: the charge is dead.
          await this.db.query(EXPIRE_IF_PAST, [row.id]);
        } catch (err) {
          this.logger.warn(`[pix] sweep failed payment ${row.id}: ${describe(err)}`);
        }
      }
      return credited;
    } finally {
      let unlockError: Error | null = null;
      try {
        if (locked) await runner.query(`SELECT pg_advisory_unlock(hashtext('pix_reconcile'))`);
      } catch (err) {
        unlockError = err instanceof Error ? err : new Error(String(err));
        this.logger.error(`[pix] sweep unlock failed: ${describe(err)}`);
      }
      await releaseRunner(runner, unlockError);
    }
  }

  private async settle(payment: MpPayment): Promise<SettleOutcome> {
    const outcome = await settlePixPayment(this.db, payment, this.logger);
    if (outcome.kind === 'credited' && outcome.characterId) {
      try {
        await this.battle.publishQueueUpdated(outcome.characterId);
      } catch (err) {
        this.logger.warn(`[pix] push failed character ${outcome.characterId} payment ${outcome.paymentId}: ${describe(err)}`);
      }
    }
    return outcome;
  }

  private requireClient(): MercadoPagoClient {
    if (!this.client) throw new NotFoundException();
    return this.client;
  }

  private async findOwned(userId: string, paymentId: string): Promise<PixRow> {
    if (typeof paymentId !== 'string' || !UUID_RE.test(paymentId)) throw new NotFoundException('Payment not found');
    const [row] = (await this.db.query(`SELECT ${ROW_COLUMNS} FROM pix_payments WHERE id = $1 AND user_id = $2`, [paymentId, userId])) as PixRow[];
    if (!row) throw new NotFoundException('Payment not found');
    return row;
  }

  private webhookUrl(): string | null {
    const base = (this.configService.get<string>('PUBLIC_API_URL') ?? '').trim().replace(/\/+$/, '');
    return base ? `${base}/payments/mercadopago/webhook` : null;
  }
}

/**
 * Returns the runner's connection to the pool, or, after `err`, destroys it so the session advisory lock it may still
 * hold dies with it. TypeORM 0.3's public `release()` drops the error; `releasePostgresConnection(err)` hands it to pg-pool.
 */
async function releaseRunner(runner: QueryRunner, err: Error | null): Promise<void> {
  const pg = runner as QueryRunner & { releasePostgresConnection?: (err?: Error) => Promise<void> };
  if (err && typeof pg.releasePostgresConnection === 'function') await pg.releasePostgresConnection(err);
  else await runner.release();
}

function toView(row: PixRow): PixPaymentView {
  return {
    id: row.id,
    packageId: row.package_id,
    amountCents: Number(row.amount_cents),
    soulTokens: Number(row.soul_tokens),
    status: row.status,
    qrCode: row.qr_code,
    qrCodeBase64: row.qr_code_base64,
    ticketUrl: row.ticket_url,
    expiresAt: new Date(row.expires_at).toISOString(),
    creditedAt: row.credited_at ? new Date(row.credited_at).toISOString() : null,
  };
}

function describe(err: unknown): string {
  return err instanceof MercadoPagoError ? `${err.httpStatus} ${err.detail}` : err instanceof Error ? `${err.name} ${err.message}` : String(err);
}
