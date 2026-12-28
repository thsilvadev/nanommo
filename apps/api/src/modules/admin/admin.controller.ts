import { Body, Controller, Get, HttpCode, Post, Request, UseGuards } from '@nestjs/common';
import type { AdminAllowlist, AdminAllowlistAdded, AdminOverview } from '@nanommo/shared';
import { adminPath } from '../../config/admin-path';
import { AccessAllowlistService } from '../access/access-allowlist.service';
import { AllowWithoutAppearance } from '../character/appearance-required.interceptor';
import { AllowlistAddBody, AllowlistRemoveBody } from './admin.dto';
import { AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';

/** GM admin panel. Its only writes are the access list; every route answers 404 to anyone but a GM (see AdminGuard). */
@Controller(adminPath())
@UseGuards(AdminGuard)
@AllowWithoutAppearance()
export class AdminController {
  constructor(private readonly admin: AdminService, private readonly access: AccessAllowlistService) {}

  @Get('overview')
  overview(): Promise<AdminOverview> {
    return this.admin.overview();
  }

  @Get('allowlist')
  allowlist(): Promise<AdminAllowlist> {
    return this.access.list();
  }

  @Post('allowlist')
  addToAllowlist(@Request() req: any, @Body() body: AllowlistAddBody): Promise<AdminAllowlistAdded> {
    return this.access.add(body.emails, req.user.userId);
  }

  @Post('allowlist/remove')
  @HttpCode(204)
  removeFromAllowlist(@Body() body: AllowlistRemoveBody): Promise<void> {
    return this.access.remove(body.email);
  }
}
