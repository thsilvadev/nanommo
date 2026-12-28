import { Logger } from '@nestjs/common';

/** What deserves a line in the log, so an attack can be seen and traced afterwards. */
export type SecurityEvent =
  | 'login_ok' | 'login_failed' | 'account_locked' | 'registered'
  | 'password_reset_requested' | 'password_reset' | 'refresh_refused'
  | 'bot_refused' | 'human_check_down' | 'rate_limited'
  | 'admin_denied' | 'socket_refused' | 'socket_flood' | 'webhook_refused' | 'access_not_listed';

export interface SecurityDetails { ip?: string | null; userId?: string | null; detail?: string }

const WINDOW_MS = 10 * 60_000;
/** The same alert is not repeated within this time. */
const ALERT_COOLDOWN_MS = 30 * 60_000;
/** Events within the window that make an alert: from one address, and from everyone together. */
const THRESHOLDS: Partial<Record<SecurityEvent, { perIp?: number; total?: number }>> = {
  login_failed: { perIp: 20, total: 100 },
  account_locked: { perIp: 3, total: 10 },
  registered: { perIp: 10, total: 60 },
  password_reset_requested: { perIp: 10, total: 50 },
  bot_refused: { perIp: 20, total: 200 },
  human_check_down: { total: 5 },
  rate_limited: { perIp: 50, total: 500 },
  admin_denied: { perIp: 5, total: 20 },
  socket_refused: { perIp: 100 },
  socket_flood: { perIp: 3 },
  webhook_refused: { total: 5 },
};
const MAX_KEYS = 10_000;

type Send = (text: string) => Promise<unknown>;

/**
 * Security events: one `[security]` line each, and a `[security-alert]` ERROR line (seen in the GM panel's recent errors, and
 * posted to SECURITY_ALERT_WEBHOOK_URL when set) when too many of a kind come together. No password, token or e-mail
 * is ever written. The counts live in this process: a restart starts them again.
 */
export class SecurityLog {
  private readonly counts = new Map<string, { startedAt: number; count: number }>();
  private readonly alertedAt = new Map<string, number>();

  constructor(
    private readonly logger: Pick<Logger, 'log' | 'error' | 'warn'> = new Logger('Security'),
    private readonly now: () => number = Date.now,
    private readonly send: Send = postAlert,
  ) {}

  record(event: SecurityEvent, details: SecurityDetails = {}): void {
    const ip = clean(details.ip) || '-';
    // Written at LOG level on purpose: the admin panel keeps only the last 100 warnings, and these would push them out.
    this.logger.log(`[security] ${event} ip=${ip} user=${clean(details.userId) || '-'}${details.detail ? ` ${clean(details.detail)}` : ''}`);
    const limit = THRESHOLDS[event];
    if (!limit) return;
    if (limit.perIp && ip !== '-' && this.count(`${event}|${ip}`) >= limit.perIp) this.alert(event, `${event}|${ip}`, limit.perIp, `from one address (${ip})`, 'from one address');
    if (limit.total && this.count(`${event}|*`) >= limit.total) this.alert(event, `${event}|*`, limit.total, 'in all', 'in all');
  }

  private count(key: string): number {
    const now = this.now();
    if (this.counts.size > MAX_KEYS) for (const [k, v] of this.counts) if (now - v.startedAt > WINDOW_MS) this.counts.delete(k);
    // Still full of live keys: a flood of addresses. The totals keep counting.
    if (this.counts.size > MAX_KEYS && !this.counts.has(key) && !key.endsWith('|*')) return 0;
    const entry = this.counts.get(key);
    if (!entry || now - entry.startedAt > WINDOW_MS) { this.counts.set(key, { startedAt: now, count: 1 }); return 1; }
    return ++entry.count;
  }

  private alert(event: SecurityEvent, key: string, limit: number, where: string, publicWhere: string): void {
    const now = this.now();
    for (const [k, at] of this.alertedAt) if (now - at > ALERT_COOLDOWN_MS) this.alertedAt.delete(k);
    if (this.alertedAt.has(key)) return;
    this.alertedAt.set(key, now);
    const text = `[security-alert] ${limit}+ ${event} in ${WINDOW_MS / 60_000} min`;
    this.logger.error(`${text} ${where}`);
    // The address stays in our log: the message goes to a third party.
    void this.send(`${text} ${publicWhere}`).catch((error) => this.logger.warn(`[security] alert webhook failed: ${error instanceof Error ? error.message : String(error)}`));
  }
}

/** One line, no control characters: what a client sends must not forge a log line. */
function clean(value: string | null | undefined): string {
  // eslint-disable-next-line no-control-regex
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 200);
}

async function postAlert(text: string): Promise<void> {
  const url = process.env.SECURITY_ALERT_WEBHOOK_URL;
  if (!url) return;
  // `content` is what Discord reads, `text` what Slack does.
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: text, text }), signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
}

export const securityLog = new SecurityLog();
