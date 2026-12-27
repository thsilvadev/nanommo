import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ACCESS_REQUIRED, type AdminAllowlist, type AdminAllowlistAdded } from '@nanommo/shared';
import { DataSource } from 'typeorm';
import { securityLog } from '../../security/security-log';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const normalize = (email: string) => email.trim().toLowerCase();

/** The list of e-mails that may create an account and enter while ACCESS_ALLOWLIST_ENABLED=true. */
@Injectable()
export class AccessAllowlistService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  enabled(): boolean {
    return process.env.ACCESS_ALLOWLIST_ENABLED?.trim() === 'true';
  }

  async allowed(email: string): Promise<boolean> {
    if (!this.enabled()) return true;
    const rows = await this.db.query('SELECT 1 FROM access_allowlist WHERE email = $1', [normalize(email)]);
    return rows.length > 0;
  }

  async assertAllowed(email: string, ip?: string): Promise<void> {
    if (await this.allowed(email)) return;
    securityLog.record('access_not_listed', { ip });
    throw new ForbiddenException(ACCESS_REQUIRED);
  }

  async list(): Promise<AdminAllowlist> {
    const rows: any[] = await this.db.query(`
      SELECT a.email, a.added_at,
             EXISTS (SELECT 1 FROM users u WHERE lower(btrim(u.email)) = a.email) AS has_account,
             (SELECT string_agg(c.name, ', ' ORDER BY c.name) FROM users u JOIN characters c ON c."userId" = u.id
               WHERE lower(btrim(u.email)) = a.email) AS characters
        FROM access_allowlist a ORDER BY a.added_at DESC, a.email`);
    return {
      enabled: this.enabled(),
      entries: rows.map((r) => ({
        email: r.email, addedAt: new Date(r.added_at).toISOString(), hasAccount: r.has_account, characters: r.characters ?? null,
      })),
    };
  }

  async add(emails: string[], adminId: string): Promise<AdminAllowlistAdded> {
    const wanted = [...new Set(emails.map(normalize))];
    const invalid = wanted.find((email) => !EMAIL_RE.test(email) || email.length > 320);
    if (invalid !== undefined) throw new BadRequestException(`Invalid e-mail: ${invalid.slice(0, 80)}`);
    const rows = await this.db.query(
      `INSERT INTO access_allowlist (email, added_by) SELECT e, $2::uuid FROM unnest($1::text[]) AS e
       ON CONFLICT (email) DO NOTHING RETURNING email`, [wanted, adminId]);
    return { added: rows.length, alreadyListed: wanted.length - rows.length };
  }

  /** Takes the e-mail out and, while the list is on, ends its sessions. A GM cannot be removed (nobody locks themselves out). */
  async remove(raw: string): Promise<void> {
    const email = normalize(raw);
    await this.db.transaction(async (tx) => {
      const gms = await tx.query(`SELECT 1 FROM users WHERE lower(btrim(email)) = $1 AND role = 'gm'`, [email]);
      if (gms.length) throw new BadRequestException('A GM account cannot be removed from the list');
      await tx.query('DELETE FROM access_allowlist WHERE email = $1', [email]);
      if (this.enabled()) await tx.query('UPDATE users SET "activeSessionId" = NULL WHERE lower(btrim(email)) = $1', [email]);
    });
  }
}
