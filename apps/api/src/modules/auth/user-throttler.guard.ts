import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerGuard } from '@nestjs/throttler';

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

  static authenticatedUserId(req: Record<string, any>): string | null {
    const header = req?.headers?.authorization;
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
    try {
      // Same secret and fallback as JwtStrategy, the authority that accepts these tokens.
      UserThrottlerGuard.verifier ??= new JwtService({ secret: process.env.JWT_SECRET || 'dev_secret_key' });
      const payload: any = UserThrottlerGuard.verifier.verify(header.slice('Bearer '.length));
      if (payload?.type !== 'access') return null;
      return typeof payload.userId === 'string' && payload.userId ? payload.userId : null;
    } catch {
      return null;
    }
  }
}
