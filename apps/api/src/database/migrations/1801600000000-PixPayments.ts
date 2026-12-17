import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * PIX donations: one row per Mercado Pago PIX charge that buys Soul Tokens. user_id is nullable so the payment record
 * survives account deletion. Forward-only.
 */
export class PixPayments1801600000000 implements MigrationInterface {
  name = 'PixPayments1801600000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE pix_payments (
      id uuid PRIMARY KEY,
      user_id uuid NULL REFERENCES users(id) ON DELETE SET NULL,
      character_id uuid NULL,
      package_id varchar(32) NOT NULL,
      amount_cents int NOT NULL CHECK (amount_cents > 0),
      soul_tokens int NOT NULL CHECK (soul_tokens > 0),
      provider varchar(16) NOT NULL DEFAULT 'mercadopago',
      provider_payment_id varchar(64) NULL UNIQUE,
      status varchar(16) NOT NULL CHECK (status IN ('pending','credited','expired','cancelled','rejected','refunded','credit_failed')),
      qr_code text NULL,
      qr_code_base64 text NULL,
      ticket_url text NULL,
      expires_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      credited_at timestamptz NULL,
      last_provider_status varchar(32) NULL,
      last_reconciled_at timestamptz NULL
    )`);
    await runner.query('CREATE INDEX pix_payments_user_created ON pix_payments(user_id, created_at DESC)');
    await runner.query(`CREATE INDEX pix_payments_pending_created ON pix_payments(created_at) WHERE status = 'pending'`);
  }

  async down(): Promise<void> {
    throw new Error('PixPayments1801600000000 is forward-only');
  }
}
