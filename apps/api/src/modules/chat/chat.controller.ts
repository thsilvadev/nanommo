import { Controller, Get, Post, UseGuards, Request, Body, Param, Query, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChatService } from './chat.service';
import { AdminGuard } from '../admin/admin.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Character } from '../../database/entities/character.entity';

@Controller('chat')
@UseGuards(JwtAuthGuard)
export class ChatController {
  private readonly logger = new Logger(ChatController.name);

  constructor(
    private readonly chatService: ChatService,
    @InjectRepository(Character) private readonly characterRepo: Repository<Character>,
  ) {}

  /** REST JWTs identify the account (userId); Socket.IO resolves the same account to its Character. */
  private async resolveCharacterId(req: any): Promise<string> {
    const userId = String(req?.user?.userId ?? '');
    if (!userId) throw new NotFoundException('Authenticated account was not found');
    const character = await this.characterRepo.findOne({ where: { userId } });
    if (!character) throw new NotFoundException('Character not found');
    return character.id;
  }

  private describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  /**
   * Get available chat channels
   */
  @Get('channels')
  async getAvailableChannels() {
    return this.chatService.getAvailableChannels();
  }

  /**
   * Get chat history for a channel
   */
  @Get('history/:channel')
  async getChatHistory(
    @Request() req: any,
    @Param('channel') channel: string,
    @Query('limit') limit: number = 20,
  ) {
    try {
      const characterId = await this.resolveCharacterId(req);
      return await this.chatService.getChatHistory(channel, limit, characterId);
    } catch (error) {
      this.logger.error(`Chat history request failed channel=${channel}: ${this.describeError(error)}`);
      throw error;
    }
  }

  /**
   * Send chat message (REST fallback - Socket.IO preferred)
   */
  @Post('send')
  async sendChatMessage(
    @Request() req: any,
    @Body() body: { channel: string; message: string; target?: string; items?: string[] },
  ) {
    try {
      const characterId = await this.resolveCharacterId(req);
      return { success: true, message: await this.chatService.sendChatMessage(characterId, body.channel, body.message, body) };
    } catch (error) {
      this.logger.warn(`REST chat send rejected: ${this.describeError(error)}`);
      throw error;
    }
  }

  /**
   * Get muted players list
   */
  @Get('muted')
  async getMutedPlayers(@Request() req: any) {
    const characterId = req.user.characterId;
    return this.chatService.getMutedPlayers(characterId);
  }

  /**
   * Mute a player
   */
  @Post('mute/:playerId')
  async mutePlayer(
    @Request() req: any,
    @Param('playerId') playerId: string,
    @Body() body: { durationMinutes?: number },
  ) {
    const characterId = req.user.characterId;
    await this.chatService.mutePlayer(characterId, playerId, body.durationMinutes);
    return { success: true };
  }

  /**
   * Unmute a player
   */
  @Post('unmute/:playerId')
  async unmutePlayer(@Request() req: any, @Param('playerId') playerId: string) {
    const characterId = req.user.characterId;
    await this.chatService.unmutePlayer(characterId, playerId);
    return { success: true };
  }

  /**
   * Report a chat message
   */
  @Post('report')
  async reportChatMessage(
    @Request() req: any,
    @Body() body: { reportedPlayerId: string; messageText: string; reason: string },
  ) {
    const reporterId = req.user.characterId;
    return this.chatService.reportChatMessage(
      reporterId,
      body.reportedPlayerId,
      body.messageText,
      body.reason,
    );
  }

  /** Reports name who reported whom: GMs only, 404 for everyone else (AdminGuard). */
  @Get('reports')
  @UseGuards(AdminGuard)
  async getChatReports(@Query('limit') limit: number = 20) {
    return this.chatService.getChatReports(limit);
  }

  @Post('reports/:reportId/resolve')
  @UseGuards(AdminGuard)
  async resolveChatReport(
    @Param('reportId') reportId: string,
    @Body() body: { action: string; notes: string },
  ) {
    await this.chatService.resolveChatReport(reportId, body.action, body.notes);
    return { success: true };
  }
}
