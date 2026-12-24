import { IsUUID } from 'class-validator';

export class EssenceSocketDto {
  @IsUUID()
  essenceInventoryItemId!: string;

  @IsUUID()
  equipmentInventoryItemId!: string;
}
