import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { InventoryItem } from '../../database/entities/inventory-item.entity';
import { Character } from '../../database/entities/character.entity';
import { DataModule } from '../data/data.module';
import { CharacterModule } from '../character/character.module';
import { BattleModule } from '../battle/battle.module';
import { PresenceModule } from '../presence/presence.module';
import { ChatModule } from '../chat/chat.module';

@Module({
  imports: [TypeOrmModule.forFeature([InventoryItem, Character]), DataModule, ChatModule, forwardRef(() => CharacterModule), forwardRef(() => BattleModule), PresenceModule],
  controllers: [InventoryController],
  providers: [InventoryService],
  exports: [InventoryService],
})
export class InventoryModule {}
