import { BadRequestException, Injectable, Logger, NotFoundException, HttpException, HttpStatus } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ChatReport } from '../../database/entities/chat-report.entity';
import { Character } from '../../database/entities/character.entity';
import { DataService } from '../data/data.service';
import { GlobalChatHistoryService, TransientChatHistoryService } from './chat-history.service';
import { Inject } from '@nestjs/common';
import { REDIS_CLIENT } from '../../config/redis.provider';
import { Redis } from 'ioredis';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SocialService } from '../social/social.service';
import { chatText, resolveChatItems } from './chat-items';
import { PrivateChatService } from './private-chat.service';

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);
  constructor(
    @InjectRepository(ChatReport) private readonly chatReportRepo: Repository<ChatReport>,
    @InjectRepository(Character) private readonly characterRepo: Repository<Character>,
    private readonly dataService: DataService,
    private readonly globalHistory: GlobalChatHistoryService,
    private readonly transientHistory: TransientChatHistoryService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly social: SocialService,
    private readonly privateChat: PrivateChatService,
    @InjectDataSource() private readonly db: DataSource,
  ) {}

  /** `target`: who a private message is for. `items`: the writer's rows behind the marks in the text. */
  async sendChatMessage(characterId: string, channel: string, message: string, { target, items: rowIds }: { target?: unknown; items?: unknown } = {}): Promise<any> {
    if (channel === 'whisper') return this.privateChat.whisper(characterId, message, target, rowIds);
    if (channel === 'party') return this.privateChat.party(characterId, message, rowIds);
    if (channel !== 'global') throw new BadRequestException('Only the Global, private and party channels accept player messages');
    const text = chatText(message);
    const character = await this.characterRepo.findOne({ where: { id: characterId } });
    if (!character) throw new NotFoundException('Character not found');
    const items = await resolveChatItems(this.db, characterId, text, rowIds);
    // Limit the account rather than the selected Character, so switching Characters cannot bypass the throttle.
    const rateLimitIdentity = String(character.userId ?? character.id);
    const limited = await this.redis.set(`chat:rate:${rateLimitIdentity}`, '1', 'EX', 5, 'NX');
    if (limited !== 'OK') throw new HttpException('You can send one message every five seconds', HttpStatus.TOO_MANY_REQUESTS);
    const saved = await this.globalHistory.append(character.id, character.name, text, items);
    const dto = { id: saved.id, channel: 'global', senderCharacterId: saved.senderCharacterId, username: saved.senderNameSnapshot, message: saved.message, sentAt: new Date(saved.sentAt).toISOString(), ...(items.length ? { items } : {}) };
    this.logger.log(`Global chat message accepted character=${character.id} messageId=${saved.id}`);
    try {
      // The gateway leaves out whoever blocked the writer.
      await this.redis.publish('gateway:chat:global', JSON.stringify({ ...dto, exceptCharacterIds: await this.social.blockersOf(character.id) }));
    } catch (error) {
      this.logger.error(`Global message committed but live fan-out failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    return dto;
  }

  async getChatHistory(channel: string, limit = 20, characterId?: string): Promise<any[]> {
    if (channel === 'global') {
      const [messages, finds, blocked] = await Promise.all([this.globalHistory.list(limit), this.redis.lrange('chat:essences', 0, 39).catch(() => [] as string[]), characterId ? this.social.blockedBy(characterId) : new Set<string>()]);
      const rows = messages.filter(row => !row.senderCharacterId || !blocked.has(row.senderCharacterId)).map(row => ({ id: row.id, channel: 'global', senderCharacterId: row.senderCharacterId, username: row.senderNameSnapshot, message: row.message, sentAt: new Date(row.sentAt).toISOString(), ...(row.items?.length ? { items: row.items } : {}) }));
      return [...rows, ...finds.map(row => JSON.parse(row))].sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt)).slice(-Math.max(1, Math.floor(Number(limit)) || 40));
    }
    if (channel === 'whisper' || channel === 'party') {
      if (!characterId) throw new BadRequestException('Character context is required for private messages');
      return channel === 'whisper' ? this.privateChat.whispers(characterId) : this.privateChat.partyLines(characterId);
    }
    if (channel === 'crafts') {
      const safe = Math.max(1, Math.min(40, Math.floor(Number(limit) || 40)));
      return (await this.redis.lrange('chat:crafts', 0, safe - 1)).map(row => JSON.parse(row)).reverse();
    }
    if (channel === 'market') {
      const safe = Math.max(1, Math.min(40, Math.floor(Number(limit) || 40)));
      return (await this.redis.lrange('chat:market', 0, safe - 1)).map(row => JSON.parse(row)).reverse();
    }
    if (channel === 'journal') {
      if (!characterId) throw new BadRequestException('Character context is required for Idle Journal');
      const [journal, announces] = await Promise.all([this.transientHistory.listJournal(characterId, limit), this.redis.lrange('chat:server-announces', 0, 39)]);
      return [...journal, ...announces.map(row => JSON.parse(row))].sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt)).slice(-Math.max(1, Math.min(40, Number(limit) || 40)));
    }
    throw new BadRequestException('Unsupported chat channel');
  }

  async recordJournal(characterId: string, text: string, dedupeKey?: string): Promise<void> {
    // Journal payloads are transient, bounded and never stored by PostgreSQL.
    const key = dedupeKey ? `chat:journal:dedupe:${characterId}:${dedupeKey}` : undefined;
    if (key) {
      const acquired = await this.redis.set(key, '1', 'EX', 60 * 60 * 24 * 7, 'NX');
      if (acquired !== 'OK') return;
    }
    const row = { id: dedupeKey ?? require('crypto').randomUUID(), channel: 'journal' as const, message: text, sentAt: new Date().toISOString() };
    await this.transientHistory.appendJournal(characterId, row);
  }

  async announceCraft(characterId: string, characterName: string, itemId: string, completionId: string): Promise<void> {
    if (!this.dataService.getCraftAnnouncementItemIds().includes(itemId)) return;
    const item = this.dataService.getItemById(itemId);
    const row = { id: `craft:${completionId}`, channel: 'crafts', senderCharacterId: characterId,
      message: `${characterName} crafted ${item?.name ?? itemId}.`, sentAt: new Date().toISOString() };
    try {
      const accepted = await this.redis.set(`chat:crafts:dedupe:${completionId}`, '1', 'EX', 604800, 'NX');
      if (accepted !== 'OK') return;
      const serialized = JSON.stringify(row);
      await this.redis.multi().lpush('chat:crafts', serialized).ltrim('chat:crafts', 0, 39).exec();
      await this.redis.publish('gateway:chat:global', serialized);
    } catch (error) {
      this.logger.error(`Craft announcement failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** World chat line of an essence find, once per `findId`. The line belongs to the server: it carries no sender. */
  async announceEssenceFind(characterName: string, itemId: string, findId: string): Promise<void> {
    const row = { id: `essence:${findId}`, channel: 'global', type: 'essence_find', key: 'essence.found', params: { name: characterName, itemId },
      message: `${characterName} found ${this.dataService.getItemById(itemId)?.name ?? itemId}!`, sentAt: new Date().toISOString() };
    try {
      const accepted = await this.redis.set(`chat:essences:dedupe:${findId}`, '1', 'EX', 604800, 'NX');
      if (accepted !== 'OK') return;
      const serialized = JSON.stringify(row);
      await this.redis.multi().lpush('chat:essences', serialized).ltrim('chat:essences', 0, 39).exec();
      await this.redis.publish('gateway:chat:global', serialized);
    } catch (error) {
      this.logger.error(`Essence announcement failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async announceMarketListing(characterName: string, itemId: string, quantity: number, pricePerUnit: number, listingId: string): Promise<void> {
    const item = this.dataService.getItemById(itemId);
    const row = { id: `market:${listingId}`, channel: 'market', message: `${characterName} posted ${quantity}x ${item?.name ?? itemId} for ${pricePerUnit} gold each.`, sentAt: new Date().toISOString() };
    try {
      const accepted = await this.redis.set(`chat:market:dedupe:${listingId}`, '1', 'EX', 604800, 'NX');
      if (accepted !== 'OK') return;
      const serialized = JSON.stringify(row);
      await this.redis.multi().lpush('chat:market', serialized).ltrim('chat:market', 0, 39).exec();
      await this.redis.publish('gateway:chat:global', serialized);
    } catch (error) {
      this.logger.error(`Market announcement failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Yellow server announcement (chat System channel + on-screen band). `key`/`params` let clients localize; `message` is the English fallback. False when it could not be sent. */
  async announceServerMessage(message: string, id: string, key?: string, params?: Record<string, unknown>): Promise<boolean> {
    const row = { id: `server:${id}`, channel: 'journal', type: 'server_announce', message, ...(key ? { key, params: params ?? {} } : {}), sentAt: new Date().toISOString() };
    try { const serialized = JSON.stringify(row); await this.redis.multi().lpush('chat:server-announces', serialized).ltrim('chat:server-announces', 0, 39).exec(); await this.redis.publish('gateway:chat:global', serialized); return true; }
    catch (error) { this.logger.error(`Server message fan-out failed: ${error instanceof Error ? error.message : String(error)}`); return false; }
  }

  /** Chat-only line (no on-screen popup) when a Smashing Spree vase held a gem. */
  async announceEventFind(characterName: string, itemId: string, mapId: string, id: string): Promise<void> {
    const item = this.dataService.getItemById(itemId);
    const map = this.dataService.getMaps().find((m: any) => m?.id === mapId);
    const row = {
      id: `event-find:${id}`, channel: 'journal', type: 'event_find', key: 'event.smashingSpree.found',
      params: { name: characterName, itemId, mapId },
      message: `${characterName} found ${item?.name ?? itemId} in ${map?.name ?? mapId}!`, sentAt: new Date().toISOString(),
    };
    try {
      const serialized = JSON.stringify(row);
      await this.redis.multi().lpush('chat:server-announces', serialized).ltrim('chat:server-announces', 0, 39).exec();
      await this.redis.publish('gateway:chat:global', serialized);
    } catch (error) { this.logger.error(`Event find announcement failed: ${error instanceof Error ? error.message : String(error)}`); }
  }

  async getAvailableChannels(): Promise<any[]> { return ['global', 'whisper', 'party', 'journal', 'crafts', 'market']; }

  async mutePlayer(_characterId: string, _playerId: string, _durationMinutes?: number): Promise<void> { throw new BadRequestException('Player mute is not supported'); }
  async unmutePlayer(_characterId: string, _playerId: string): Promise<void> { throw new BadRequestException('Player mute is not supported'); }
  async getMutedPlayers(_characterId?: string): Promise<string[]> { return []; }
  async reportChatMessage(_reporterId: string, _reportedPlayerId: string, _messageText: string, _reason: string): Promise<ChatReport> {
    throw new BadRequestException('Chat reporting is not supported');
  }
  async getChatReports(limit = 20): Promise<ChatReport[]> {
    return this.chatReportRepo.find({ order: { createdAt: 'DESC' }, take: Math.max(1, Math.min(100, Number(limit) || 20)) });
  }
  async resolveChatReport(_reportId: string, _action: string, _notes?: string): Promise<void> { throw new BadRequestException('Chat report resolution is not supported'); }
  async isPlayerMuted(): Promise<boolean> { return false; }
}
