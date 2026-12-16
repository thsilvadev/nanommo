import { Body, Controller, Get, Module, NotFoundException, Post, Put, Query, Req, Res, Logger, UseGuards } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Character } from '../../database/entities';
import { RedisModule } from '../../config/redis.module';
import { DataModule } from '../data/data.module';
import { ChatModule } from '../chat/chat.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TournamentService } from './tournament.service';
import { TournamentDiagnostics } from './tournament-diagnostics';
import { randomUUID } from 'node:crypto';

@Controller('tournament')
@UseGuards(JwtAuthGuard)
class TournamentController {
  private readonly log = new Logger(TournamentController.name);
  constructor(private readonly service: TournamentService, private readonly db: DataSource) {}

  private async character(req: any) {
    const character = await this.db.getRepository(Character).findOneBy({ userId: req.user.userId });
    if (!character) throw new NotFoundException('Character not found');
    return character.id;
  }

  @Get()
  async view(@Req() req: any, @Res({ passthrough: true }) res: any, @Query('afterTick') afterTick?: string, @Query('matchId') matchId?: string) {
    const id = randomUUID();
    const timing = new TournamentDiagnostics(id, line => this.log.log(line));
    res.setHeader('X-Tournament-Request-Id', id);
    res.once('close', () => timing.closed(res.writableFinished));
    try {
      const start = timing.now();
      const characterId = await this.character(req);
      timing.markCharacter(timing.now() - start);
      const result = await this.service.view(characterId, Number(afterTick ?? -1), matchId, timing);
      timing.complete('ok');
      return result;
    } catch (error) {
      timing.complete('error');
      throw error;
    }
  }

  @Post('bet')
  async bet(@Req() req: any, @Body() body: any) {
    return this.service.bet(await this.character(req), body?.matchId, body?.side, body?.amount);
  }

  @Get('setup')
  async setup(@Req() req: any) {
    return this.service.getSetup(await this.character(req));
  }

  @Put('setup')
  async saveSetup(@Req() req: any, @Body() body: any) {
    return this.service.saveSetup(await this.character(req), body ?? {});
  }

  @Get('rankings')
  async rankings() {
    return this.service.rankings();
  }

  @Post('prepare')
  async prepare(@Req() req: any, @Body() body: any) {
    return this.service.prepare(await this.character(req), body);
  }
}

@Module({ imports: [RedisModule, DataModule, ChatModule, NotificationsModule], providers: [TournamentService], controllers: [TournamentController] })
export class TournamentModule {}
