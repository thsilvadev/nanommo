import { Module } from '@nestjs/common';
import { RedisModule } from '../../config/redis.module';
import { CharacterModule } from '../character/character.module';
import { DataModule } from '../data/data.module';
import { PresenceModule } from '../presence/presence.module';
import { DirectMessenger } from './direct-messenger';
import { PopupLockService } from './popup-lock.service';
import { SocialController } from './social.controller';
import { SocialService } from './social.service';

@Module({
  imports: [RedisModule, CharacterModule, DataModule, PresenceModule],
  controllers: [SocialController],
  providers: [SocialService, PopupLockService, DirectMessenger],
  exports: [SocialService, PopupLockService, DirectMessenger],
})
export class SocialModule {}
