export type PixPackageId = 'brl_5' | 'brl_10' | 'brl_25' | 'brl_50' | 'brl_100' | 'brl_500';

export interface PixPackage {
  id: PixPackageId;
  amountCents: number;
  soulTokens: number;
  bonusPercent: number;
}

const pkg = (id: PixPackageId, amountCents: number, soulTokens: number, bonusPercent: number): PixPackage =>
  Object.freeze({ id, amountCents, soulTokens, bonusPercent });

export const PIX_PACKAGES: readonly PixPackage[] = Object.freeze([
  pkg('brl_5', 500, 5000, 0),
  pkg('brl_10', 1000, 11000, 10),
  pkg('brl_25', 2500, 30000, 20),
  pkg('brl_50', 5000, 61500, 23),
  pkg('brl_100', 10000, 125000, 25),
  pkg('brl_500', 50000, 700000, 40),
]);

export function findPixPackage(id: unknown): PixPackage | null {
  if (typeof id !== 'string') return null;
  return PIX_PACKAGES.find((p) => p.id === id) ?? null;
}

export type PixPaymentStatus =
  | 'pending'
  | 'credited'
  | 'expired'
  | 'cancelled'
  | 'rejected'
  | 'refunded'
  | 'credit_failed';

export interface PixPaymentView {
  id: string;
  packageId: PixPackageId;
  amountCents: number;
  soulTokens: number;
  status: PixPaymentStatus;
  qrCode: string | null;
  qrCodeBase64: string | null;
  ticketUrl: string | null;
  expiresAt: string;
  creditedAt: string | null;
}

export interface PixConfigView {
  enabled: boolean;
  packages: readonly PixPackage[];
}
