import { IsIn, IsObject, IsOptional, IsString, IsUUID } from 'class-validator';

/** The bag row, what the player saw in it (an equip swaps in place, so it can hold something else by now) and what to keep. */
export class EssenceSplitDto {
  @IsUUID()
  inventoryItemId!: string;

  @IsString()
  itemId!: string;

  /** The piece's instanceData as shown (essences, refinement, rolls). */
  @IsOptional()
  @IsObject()
  instanceData?: Record<string, any> | null;

  @IsIn(['equipment', 'essence'])
  keep!: 'equipment' | 'essence';

  /** Keeping the equipment: the essence to destroy. Required when the piece holds two. */
  @IsOptional()
  @IsString()
  essenceId?: string;
}
