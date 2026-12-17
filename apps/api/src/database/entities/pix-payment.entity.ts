import { Column, Entity, PrimaryColumn } from 'typeorm';
import type { PixPaymentStatus } from '@nanommo/shared';

/** Read-only mapping of pix_payments; the PIX services write it with raw SQL (see migration 1801600000000). */
@Entity('pix_payments')
export class PixPayment {
  @PrimaryColumn({ type: 'uuid' }) id!: string;
  @Column({ name: 'user_id', type: 'uuid', nullable: true }) userId!: string | null;
  @Column({ name: 'character_id', type: 'uuid', nullable: true }) characterId!: string | null;
  @Column({ name: 'package_id', type: 'varchar', length: 32 }) packageId!: string;
  @Column({ name: 'amount_cents', type: 'int' }) amountCents!: number;
  @Column({ name: 'soul_tokens', type: 'int' }) soulTokens!: number;
  @Column({ type: 'varchar', length: 16, default: 'mercadopago' }) provider!: string;
  @Column({ name: 'provider_payment_id', type: 'varchar', length: 64, nullable: true, unique: true }) providerPaymentId!: string | null;
  @Column({ type: 'varchar', length: 16 }) status!: PixPaymentStatus;
  @Column({ name: 'qr_code', type: 'text', nullable: true }) qrCode!: string | null;
  @Column({ name: 'qr_code_base64', type: 'text', nullable: true }) qrCodeBase64!: string | null;
  @Column({ name: 'ticket_url', type: 'text', nullable: true }) ticketUrl!: string | null;
  @Column({ name: 'expires_at', type: 'timestamptz' }) expiresAt!: Date;
  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' }) createdAt!: Date;
  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' }) updatedAt!: Date;
  @Column({ name: 'credited_at', type: 'timestamptz', nullable: true }) creditedAt!: Date | null;
  @Column({ name: 'last_provider_status', type: 'varchar', length: 32, nullable: true }) lastProviderStatus!: string | null;
  @Column({ name: 'last_reconciled_at', type: 'timestamptz', nullable: true }) lastReconciledAt!: Date | null;
}
