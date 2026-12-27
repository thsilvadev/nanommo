import { BullModule } from '@nestjs/bull';
import { Module } from '@nestjs/common';
import { RedisModule } from '../../config/redis.module';
import { recentLogs } from '../../logging/recent-log-buffer';
import { AccessModule } from '../access/access.module';
import { GmAccessService } from '../gm/gm-access.service';
import { AdminController } from './admin.controller';
import { AdminGuard } from './admin.guard';
import { AdminService, RECENT_LOGS } from './admin.service';

/** GM admin panel (/admin): donations, players online, server health. */
@Module({
  // Same Bull queue as BattleModule, used here only to read job counts.
  imports: [AccessModule, RedisModule, BullModule.registerQueue({ name: 'battle-queue' })],
  controllers: [AdminController],
  providers: [GmAccessService, AdminGuard, AdminService, { provide: RECENT_LOGS, useValue: recentLogs }],
})
export class AdminModule {}
