import { IsOptional, IsString, MaxLength } from 'class-validator';

/** The 40-character limit applies after trimming, in normalizeShopTitle; this only bounds the raw body. */
export class ShopTitleDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string | null;
}
