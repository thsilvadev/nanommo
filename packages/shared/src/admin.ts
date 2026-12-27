/** GM admin panel (/admin): read-only overview of donations, players online and server health. */

/** A section that failed to load carries the error instead of its data; the rest of the page still renders. */
export type AdminSection<T> = { ok: true; data: T } | { ok: false; error: string };

export interface AdminMoneyTotal {
  count: number;
  amountCents: number;
  soulTokens: number;
}

export interface AdminDonationRow {
  id: string;
  createdAt: string;
  creditedAt: string | null;
  status: string;
  packageId: string;
  amountCents: number;
  soulTokens: number;
  characterName: string | null;
  email: string | null;
  providerPaymentId: string | null;
  lastProviderStatus: string | null;
}

export interface AdminDonations {
  /** Credited donations; "today" is the calendar day in America/Sao_Paulo. */
  totals: { today: AdminMoneyTotal; last30Days: AdminMoneyTotal; allTime: AdminMoneyTotal };
  byStatus: Record<string, number>;
  /** Charges still waiting for payment (pending, not expired). */
  openPending: number;
  /** credit_failed / refunded / charged-back rows: need a look. Newest first, at most 50. */
  alerts: AdminDonationRow[];
  /** Newest first, at most 50. */
  recent: AdminDonationRow[];
}

export interface AdminOnlinePlayer {
  characterId: string;
  name: string;
  level: number;
  mapId: string;
  email: string;
  lastSeenAt: string | null;
}

export interface AdminOnline {
  count: number;
  players: AdminOnlinePlayer[];
  /** Ids in the online set with no character row (deleted characters). */
  unknownIds: number;
}

export interface AdminLogLine {
  at: string;
  level: 'ERROR' | 'WARN';
  text: string;
}

export interface AdminHealth {
  serverTime: string;
  uptimeSeconds: number;
  nodeVersion: string;
  memory: { rssMb: number; heapUsedMb: number; heapTotalMb: number };
  database: { ok: boolean; latencyMs: number | null; error?: string };
  redis: { ok: boolean; latencyMs: number | null; error?: string };
  battleQueue: {
    jobs: { waiting: number; active: number; delayed: number; failed: number; completed: number } | null;
    jobsError?: string;
    /** Unresolved battle rows whose endAt passed more than a minute ago: resolution is falling behind. */
    overdueEntries: number | null;
    pendingEntries: number | null;
  };
  pix: { enabled: boolean; webhookSecretSet: boolean; publicApiUrlSet: boolean };
  logs: { since: string; totals: { ERROR: number; WARN: number }; recent: AdminLogLine[] };
}

export interface AdminOverview {
  generatedAt: string;
  donations: AdminSection<AdminDonations>;
  online: AdminSection<AdminOnline>;
  health: AdminSection<AdminHealth>;
}

/** Error message of the API when an e-mail outside the access list signs up or signs in. */
export const ACCESS_REQUIRED = 'ALPHA_ACCESS_REQUIRED';
/** Most e-mails one request may add to the access list. */
export const ALLOWLIST_BATCH = 500;

export interface AdminAllowlistEntry {
  email: string;
  addedAt: string;
  hasAccount: boolean;
  /** Character names of the account(s) with this e-mail. */
  characters: string | null;
}

export interface AdminAllowlist {
  /** False while ACCESS_ALLOWLIST_ENABLED is off: the list exists but blocks nobody. */
  enabled: boolean;
  entries: AdminAllowlistEntry[];
}

export interface AdminAllowlistAdded { added: number; alreadyListed: number }
