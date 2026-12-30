import { Module } from '@nestjs/common';
import { RedisModule } from '../../config/redis.module';
import { DataModule } from '../data/data.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PresenceModule } from '../presence/presence.module';
import { DirectMessenger } from './direct-messenger';
import { PopupLockService } from './popup-lock.service';
import { SocialController } from './social.controller';
import { SocialService } from './social.service';

@Module({
  // Not CharacterModule: it reaches the chat through the battles, and the chat needs this module.
  imports: [RedisModule, DataModule, PresenceModule, NotificationsModule],
  controllers: [SocialController],
  providers: [SocialService, PopupLockService, DirectMessenger],
  exports: [SocialService, PopupLockService, DirectMessenger],
})
export class SocialModule {}
