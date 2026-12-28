import { Module } from '@nestjs/common';
import { AccessAllowlistService } from './access-allowlist.service';

@Module({ providers: [AccessAllowlistService], exports: [AccessAllowlistService] })
export class AccessModule {}
