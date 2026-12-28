import { ArrayMaxSize, ArrayMinSize, IsArray, IsString, MaxLength } from 'class-validator';
import { ALLOWLIST_BATCH } from '@nanommo/shared';

export class AllowlistAddBody {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(ALLOWLIST_BATCH) @IsString({ each: true }) @MaxLength(320, { each: true }) emails!: string[];
}

export class AllowlistRemoveBody {
  @IsString() @MaxLength(320) email!: string;
}
