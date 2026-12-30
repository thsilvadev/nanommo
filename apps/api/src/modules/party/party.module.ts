import { Module } from '@nestjs/common';
import { GambitModule } from '../gambit/gambit.module';
import { CharacterModule } from '../character/character.module';
import { BattleModule } from '../battle/battle.module';
import { DataModule } from '../data/data.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PresenceModule } from '../presence/presence.module';
import { EquipmentModule } from '../equipment/equipment.module';
import { InventoryModule } from '../inventory/inventory.module';
import { BestiaryModule } from '../bestiary/bestiary.module';
import { QuestModule } from '../quests/quest.module';
import { RedisModule } from '../../config/redis.module';
import { SocialModule } from '../social/social.module';
import { PartyController } from './party.controller';
import { PartyService } from './party.service';
import { SharedBattleService } from './shared-battle.service';
import { PartyWorkerService } from './party-worker.service';
@Module({imports:[GambitModule,CharacterModule,BattleModule,DataModule,InventoryModule,EquipmentModule,QuestModule,BestiaryModule,RedisModule,PresenceModule,SocialModule,NotificationsModule],controllers:[PartyController],providers:[PartyService,SharedBattleService,PartyWorkerService],exports:[PartyService,SharedBattleService]})
export class PartyModule{}
