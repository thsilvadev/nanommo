import { InjectQueue } from '@nestjs/bull';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import type {
  AdminDonationRow, AdminDonations, AdminHealth, AdminMoneyTotal, AdminOnline, AdminOverview, AdminSection,
} from '@nanommo/shared';
import type { Queue } from 'bull';
import { Redis } from 'ioredis';
import { DataSource } from 'typeorm';
import { REDIS_CLIENT } from '../../config/redis.provider';
import { RecentLogBuffer } from '../../logging/recent-log-buffer';

export const RECENT_LOGS = Symbol('RECENT_LOGS');

type Db = Pick<DataSource, 'query'>;
type RedisLike = Pick<Redis, 'smembers' | 'ping'>;
type QueueLike = Pick<Queue, 'getJobCounts'>;
type ConfigLike = Pick<ConfigService, 'get'>;

const ONLINE_SET = 'players:online';
const ALERT_STATUSES = `('credit_failed','refunded')`;
const DONATION_COLUMNS = `p.id, p.created_at, p.credited_at, p.status, p.package_id, p.amount_cents, p.soul_tokens,
  p.provider_payment_id, p.last_provider_status, c.name AS character_name, u.email`;
const DONATION_FROM = `FROM pix_payments p LEFT JOIN characters c ON c.id = p.character_id LEFT JOIN users u ON u.id = p.user_id`;
/** Start of today in Brazil (where donations are paid), as a timestamptz. */
const TODAY_BR = `(date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')`;

/** Read-only data for the GM admin panel. Each section fails on its own. */
@Injectable()
export class AdminService {
  constructor(
    @InjectDataSource() private readonly db: Db,
    @Inject(REDIS_CLIENT) private readonly redis: RedisLike,
    @InjectQueue('battle-queue') private readonly queue: QueueLike,
    @Inject(ConfigService) private readonly config: ConfigLike,
    @Inject(RECENT_LOGS) private readonly logs: RecentLogBuffer,
  ) {}

  async overview(): Promise<AdminOverview> {
    const [donations, online, health] = await Promise.all([
      section(() => this.donations()),
      section(() => this.online()),
      section(() => this.health()),
    ]);
    return { generatedAt: new Date().toISOString(), donations, online, health };
  }

  private async donations(): Promise<AdminDonations> {
    const [totals] = await this.db.query(`
      SELECT
        count(*) FILTER (WHERE credited_at >= ${TODAY_BR})::int AS today_count,
        coalesce(sum(amount_cents) FILTER (WHERE credited_at >= ${TODAY_BR}), 0)::int AS today_cents,
        coalesce(sum(soul_tokens) FILTER (WHERE credited_at >= ${TODAY_BR}), 0)::int AS today_tokens,
        count(*) FILTER (WHERE credited_at >= now() - interval '30 days')::int AS d30_count,
        coalesce(sum(amount_cents) FILTER (WHERE credited_at >= now() - interval '30 days'), 0)::int AS d30_cents,
        coalesce(sum(soul_tokens) FILTER (WHERE credited_at >= now() - interval '30 days'), 0)::int AS d30_tokens,
        count(*)::int AS all_count,
        coalesce(sum(amount_cents), 0)::bigint AS all_cents,
        coalesce(sum(soul_tokens), 0)::bigint AS all_tokens
      FROM pix_payments WHERE status = 'credited'`);
    const statusRows: Array<{ status: string; n: number }> = await this.db.query(
      `SELECT status, count(*)::int AS n FROM pix_payments GROUP BY status`);
    const [open] = await this.db.query(
      `SELECT count(*)::int AS n FROM pix_payments WHERE status = 'pending' AND expires_at > now()`);
    const alerts = await this.db.query(
      `SELECT ${DONATION_COLUMNS} ${DONATION_FROM} WHERE p.status IN ${ALERT_STATUSES} ORDER BY p.created_at DESC LIMIT 50`);
    const recent = await this.db.query(
      `SELECT ${DONATION_COLUMNS} ${DONATION_FROM} ORDER BY p.created_at DESC LIMIT 50`);
    const total = (prefix: string): AdminMoneyTotal => ({
      count: Number(totals[`${prefix}_count`]),
      amountCents: Number(totals[`${prefix}_cents`]),
      soulTokens: Number(totals[`${prefix}_tokens`]),
    });
    return {
      totals: { today: total('today'), last30Days: total('d30'), allTime: total('all') },
      byStatus: Object.fromEntries(statusRows.map((r) => [r.status, Number(r.n)])),
      openPending: Number(open?.n ?? 0),
      alerts: alerts.map(toDonationRow),
      recent: recent.map(toDonationRow),
    };
  }

  private async online(): Promise<AdminOnline> {
    const ids = (await this.redis.smembers(ONLINE_SET)).filter((id) => UUID_RE.test(id));
    const rows: any[] = ids.length
      ? await this.db.query(
        `SELECT c.id, c.name, c.level, c."currentMapId", c."lastSeenAt", u.email
           FROM characters c JOIN users u ON u.id = c."userId" WHERE c.id = ANY($1::uuid[]) ORDER BY c.name`, [ids])
      : [];
    return {
      count: ids.length,
      unknownIds: ids.length - rows.length,
      players: rows.map((r) => ({
        characterId: r.id,
        name: r.name,
        level: Number(r.level),
        mapId: r.currentMapId,
        email: r.email,
        lastSeenAt: iso(r.lastSeenAt),
      })),
    };
  }

  private async health(): Promise<AdminHealth> {
    const mem = process.memoryUsage();
    const mb = (n: number) => Math.round(n / 1048576);
    const [database, redis, jobs, entries] = await Promise.all([
      timed(() => this.db.query('SELECT 1')),
      timed(() => this.redis.ping()),
      this.queue.getJobCounts().then(
        (c) => ({ jobs: { waiting: c.waiting, active: c.active, delayed: c.delayed, failed: c.failed, completed: c.completed } }),
        (err) => ({ jobs: null, jobsError: describe(err) })),
      this.db.query(`SELECT
          count(*) FILTER (WHERE "endAt" < now() - interval '1 minute')::int AS overdue,
          count(*)::int AS pending
        FROM battle_queue_entries WHERE resolved = false`).then((r: any[]) => r[0], () => null),
    ]);
    const set = (key: string) => Boolean(this.config.get<string>(key)?.trim());
    return {
      serverTime: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      memory: { rssMb: mb(mem.rss), heapUsedMb: mb(mem.heapUsed), heapTotalMb: mb(mem.heapTotal) },
      database,
      redis,
      battleQueue: {
        ...jobs,
        overdueEntries: entries ? Number(entries.overdue) : null,
        pendingEntries: entries ? Number(entries.pending) : null,
      },
      pix: { enabled: set('MERCADOPAGO_ACCESS_TOKEN'), webhookSecretSet: set('MERCADOPAGO_WEBHOOK_SECRET'), publicApiUrlSet: set('PUBLIC_API_URL') },
      logs: { since: this.logs.since, totals: this.logs.totals(), recent: this.logs.snapshot() },
    };
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function section<T>(load: () => Promise<T>): Promise<AdminSection<T>> {
  try {
    return { ok: true, data: await load() };
  } catch (err) {
    return { ok: false, error: describe(err) };
  }
}

async function timed(probe: () => Promise<unknown>): Promise<{ ok: boolean; latencyMs: number | null; error?: string }> {
  const start = process.hrtime.bigint();
  try {
    await probe();
    return { ok: true, latencyMs: Number((process.hrtime.bigint() - start) / 1000n) / 1000 };
  } catch (err) {
    return { ok: false, latencyMs: null, error: describe(err) };
  }
}

function toDonationRow(r: any): AdminDonationRow {
  return {
    id: r.id,
    createdAt: iso(r.created_at)!,
    creditedAt: iso(r.credited_at),
    status: r.status,
    packageId: r.package_id,
    amountCents: Number(r.amount_cents),
    soulTokens: Number(r.soul_tokens),
    characterName: r.character_name ?? null,
    email: r.email ?? null,
    providerPaymentId: r.provider_payment_id ?? null,
    lastProviderStatus: r.last_provider_status ?? null,
  };
}

function iso(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString();
}

function describe(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).slice(0, 300);
}
