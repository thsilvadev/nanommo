import { IsString, MaxLength } from 'class-validator';

export class TownTeleportDto {
  @IsString()
  @MaxLength(80)
  destinationMapId!: string;
}
