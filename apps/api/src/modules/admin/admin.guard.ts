import { CanActivate, ExecutionContext, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { GmAccessService } from '../gm/gm-access.service';

/**
 * Gate of every /admin route, after AuthGuard('jwt'). The role is read from the database on each request (revoking
 * GM takes effect at once); anyone else gets 404 so the route looks nonexistent. Every attempt is logged.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  private logger: Pick<Logger, 'log' | 'warn'> = new Logger('Admin');

  constructor(private readonly gmAccess: GmAccessService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest();
    const userId: string | undefined = typeof req.user?.userId === 'string' ? req.user.userId : undefined;
    const path = String(req.originalUrl ?? req.url ?? '').split('?')[0];
    let allowed = false;
    try {
      allowed = await this.gmAccess.isGm(userId);
    } catch {
      allowed = false;
    }
    if (!allowed) {
      this.logger.warn(`[admin] access denied user ${userId ?? '-'} ${path} ip ${req.ip ?? '-'}`);
      throw new NotFoundException();
    }
    this.logger.log(`[admin] access granted user ${userId} ${path} ip ${req.ip ?? '-'}`);
    http.getResponse().setHeader('Cache-Control', 'no-store');
    return true;
  }
}
