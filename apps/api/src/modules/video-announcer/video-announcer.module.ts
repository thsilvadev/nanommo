import { Module } from '@nestjs/common';
import { RedisModule } from '../../config/redis.module';
import { VideoAnnouncerService } from './video-announcer.service';

@Module({ imports: [RedisModule], providers: [VideoAnnouncerService] })
export class VideoAnnouncerModule {}
