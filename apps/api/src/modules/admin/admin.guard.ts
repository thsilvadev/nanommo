import { CanActivate, ExecutionContext, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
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
      throw new NotFoundException();
    };

    try {
      await this.authenticate(context);
    } catch {
      deny('-', 'unauthenticated');
    }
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
