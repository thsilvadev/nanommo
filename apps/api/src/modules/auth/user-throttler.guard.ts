import { ExecutionContext, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerGuard, type ThrottlerLimitDetail } from '@nestjs/throttler';
import { jwtSecret } from '@/config/jwt-secret';
import { securityLog } from '@/security/security-log';

/**
 * Global throttler keyed by player instead of IP for authenticated requests.
 *
 * The global APP_GUARD runs before the route's JwtAuthGuard, so req.user does not exist yet.
 * The bearer token is verified here with the same secret JwtStrategy uses: a forged or expired
 * token cannot choose its own bucket and falls back to the IP tracker, exactly like anonymous
 * routes (login, register, password reset), which keep their per-IP @Throttle limits.
 *
 * Why: per-IP buckets made every tab, every player behind one NAT, and every client behind a
 * proxy that hides the real address share one budget per route.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  private static verifier: JwtService | null = null;

  protected async getTracker(req: Record<string, any>): Promise<string> {
    const userId = UserThrottlerGuard.authenticatedUserId(req);
    return userId ? `user:${userId}` : super.getTracker(req);
  }

  /** A player clicking fast is ordinary; whoever insists on the auth routes is worth a line. */
  protected async throwThrottlingException(context: ExecutionContext, detail: ThrottlerLimitDetail): Promise<void> {
    const req = context.switchToHttp().getRequest();
    const path = String(req?.originalUrl ?? req?.url ?? '').split('?')[0];
    if (path.startsWith('/auth/')) securityLog.record('rate_limited', { ip: req?.ip, detail: path });
    return super.throwThrottlingException(context, detail);
  }

  static authenticatedUserId(req: Record<string, any>): string | null {
    const header = req?.headers?.authorization;
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
    try {
      // Same secret and fallback as JwtStrategy, the authority that accepts these tokens.
      UserThrottlerGuard.verifier ??= new JwtService({ secret: jwtSecret() });
      const payload: any = UserThrottlerGuard.verifier.verify(header.slice('Bearer '.length));
      if (payload?.type !== 'access') return null;
      return typeof payload.userId === 'string' && payload.userId ? payload.userId : null;
    } catch {
      return null;
    }
  }
}
