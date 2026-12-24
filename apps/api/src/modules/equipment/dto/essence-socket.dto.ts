import { IsObject, IsOptional, IsString, IsUUID } from 'class-validator';

/** The two bag rows and what the player saw in them: an equip swaps in place, so a row can hold something else by now. */
export class EssenceSocketDto {
  @IsUUID()
  essenceInventoryItemId!: string;

  @IsString()
  essenceItemId!: string;

  @IsUUID()
  equipmentInventoryItemId!: string;

  @IsString()
  equipmentItemId!: string;

  /** The piece's instanceData as shown (essences, refinement, rolls); null or absent for a plain piece. */
  @IsOptional()
  @IsObject()
  equipmentInstanceData?: Record<string, any> | null;
}
