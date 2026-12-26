import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { securityLog } from '../../security/security-log';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export type HumanAction = 'register' | 'login' | 'forgot-password';
export interface HumanCheckConfig { provider: 'turnstile' | null; siteKey: string | null }

/**
 * Anti-bot check of the public auth forms: Cloudflare Turnstile (free, usually invisible to a person). It is on only
 * with both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY set; the page asks GET /auth/human-check for the site key, so
 * turning it on needs no frontend build.
 */
@Injectable()
export class HumanCheckService {
  private readonly logger = new Logger(HumanCheckService.name);

  config(): HumanCheckConfig {
    const siteKey = process.env.TURNSTILE_SITE_KEY?.trim();
    return siteKey && process.env.TURNSTILE_SECRET_KEY?.trim() ? { provider: 'turnstile', siteKey } : { provider: null, siteKey: null };
  }

  /** Throws HUMAN_CHECK_FAILED unless Cloudflare confirms the token was earned on this form. */
  async assertHuman(token: string | undefined, action: HumanAction, ip?: string): Promise<void> {
    if (!this.config().provider) return;
    if (!token) return this.refuse(action, 'missing', ip);
    let result: { success?: boolean; action?: string; 'error-codes'?: string[] };
    try {
      const response = await fetch(VERIFY_URL, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ secret: process.env.TURNSTILE_SECRET_KEY!.trim(), response: token, ...(ip ? { remoteip: ip } : {}) }),
        signal: AbortSignal.timeout(5_000),
      });
      if (response.status >= 500) throw new Error(`HTTP ${response.status}`);
      result = await response.json() as typeof result;
    } catch (error) {
      // Cloudflare down must not lock every player out: the rate limits and the account lock still stand, and it is alerted.
      this.logger.warn(`Turnstile unreachable: ${error instanceof Error ? error.message : String(error)}`);
      securityLog.record('human_check_down', { ip, detail: action });
      return;
    }
    const codes = result['error-codes'] ?? [];
    if (codes.some((code) => code.includes('input-secret'))) this.logger.error('TURNSTILE_SECRET_KEY is refused by Cloudflare: nobody can sign in until it is fixed.');
    // Cloudflare's test keys answer without an action.
    if (result.success !== true || (result.action && result.action !== action)) this.refuse(action, codes.join(',') || 'wrong action', ip);
  }

  private refuse(action: HumanAction, why: string, ip?: string): never {
    securityLog.record('bot_refused', { ip, detail: `${action} (${why})` });
    throw new ForbiddenException('HUMAN_CHECK_FAILED');
  }
}
