import { Module } from '@nestjs/common';
import { RedisModule } from '../../config/redis.module';
import { DataModule } from '../data/data.module';
import { PresenceModule } from '../presence/presence.module';
import { TownFaunaService } from './town-fauna.service';

@Module({
  imports: [RedisModule, DataModule, PresenceModule],
  providers: [TownFaunaService],
  exports: [TownFaunaService],
})
export class TownFaunaModule {}
