import { Controller, Get, UseGuards } from '@nestjs/common';
import type { AdminOverview } from '@nanommo/shared';
import { AllowWithoutAppearance } from '../character/appearance-required.interceptor';
import { AdminGuard } from './admin.guard';
import { AdminService } from './admin.service';

/** GM admin panel. Read-only; every route answers 404 to anyone but a GM (see AdminGuard). */
@Controller('admin')
@UseGuards(AdminGuard)
@AllowWithoutAppearance()
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('overview')
  overview(): Promise<AdminOverview> {
    return this.admin.overview();
  }
}
