import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Character } from '../../database/entities/character.entity';
import { RedisModule } from '../../config/redis.module';
import { MapPresenceService } from './map-presence.service';
import { OnlinePresenceService } from './online-presence.service';
import { TownRosterService } from './town-roster.service';
import { MapPlayersService } from './map-players.service';
import { WorldPlayersService } from './world-players.service';
import { DataModule } from '../data/data.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Character]),
    RedisModule,
    DataModule,
  ],
  providers: [MapPresenceService, MapPlayersService, WorldPlayersService, OnlinePresenceService, TownRosterService],
  exports: [MapPresenceService, MapPlayersService, WorldPlayersService, OnlinePresenceService, TownRosterService],
})
export class PresenceModule {}