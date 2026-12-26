import { CanActivate, ExecutionContext, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { securityLog } from '../../security/security-log';
import { GmAccessService } from '../gm/gm-access.service';

const JwtGuard = AuthGuard('jwt');

/**
 * The only gate of every /admin route: JWT, then the role read from the database on each request (revoking GM takes
 * effect at once). Anyone else, signed in or not, gets 404 so the route looks like any unknown path. Every attempt is
 * logged.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  private logger: Pick<Logger, 'log' | 'warn'> = new Logger('Admin');
  private readonly jwt = new JwtGuard();

  constructor(private readonly gmAccess: GmAccessService) {}

  /** Runs passport's JWT strategy (fills req.user or throws). Overridden in tests. */
  protected async authenticate(context: ExecutionContext): Promise<void> {
    await this.jwt.canActivate(context);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const path = String(req.originalUrl ?? req.url ?? '').split('?')[0];
    const deny = (who: string, why: string): never => {
      this.logger.warn(`[admin] access denied user ${who} ${path} ip ${req.ip ?? '-'} (${why})`);
      securityLog.record('admin_denied', { ip: req.ip, userId: who, detail: why });
      // Same body as Nest's 404 for an unknown route: the two can't be told apart.
      throw new NotFoundException({ message: `Cannot ${req.method ?? 'GET'} ${path}`, error: 'Not Found', statusCode: 404 });
    };

    try {
      await this.authenticate(context);
    } catch {
      deny('-', 'unauthenticated');
    }
    // Passport accepts refresh tokens too (7 days); /admin takes access tokens only. The signature was checked above.
    if (tokenType(req.headers?.authorization) !== 'access') deny('-', 'not an access token');
    const userId: string | undefined = typeof req.user?.userId === 'string' ? req.user.userId : undefined;
    if (!userId) deny('-', 'unauthenticated');
    let allowed = false;
    try {
      allowed = await this.gmAccess.isGm(userId);
    } catch {
      allowed = false;
    }
    if (!allowed) deny(userId!, 'not gm');
    this.logger.log(`[admin] access granted user ${userId} ${path} ip ${req.ip ?? '-'}`);
    http.getResponse().setHeader('Cache-Control', 'no-store');
    return true;
  }
}

/** `type` claim of an already verified bearer JWT, or null. */
function tokenType(header: unknown): string | null {
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
  try {
    const payload = JSON.parse(Buffer.from(header.slice(7).split('.')[1] ?? '', 'base64url').toString('utf8'));
    return typeof payload?.type === 'string' ? payload.type : null;
  } catch {
    return null;
  }
}
