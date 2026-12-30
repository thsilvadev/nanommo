import { BadRequestException, HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { Redis } from 'ioredis';
import { DataSource } from 'typeorm';
import { REDIS_CLIENT } from '../../config/redis.provider';
import { OnlinePresenceService } from '../presence/online-presence.service';
import { DirectMessenger } from '../social/direct-messenger';
import { SocialService } from '../social/social.service';
import { ChatItem, chatText, resolveChatItems } from './chat-items';

export interface ChatLine {
  id: string; channel: 'whisper' | 'party'; message: string; sentAt: string;
  senderCharacterId: string; username: string; targetCharacterId?: string; targetName?: string; items?: ChatItem[];
}
interface Sender { id: string; userId: string; name: string }

const KEPT_LINES = 40;
const KEPT_SECONDS = 7 * 24 * 60 * 60;
const whisperKey = (characterId: string) => `chat:whisper:${characterId}`;
const partyKey = (partyId: string) => `chat:party:${partyId}`;

/** Private messages and the party's channel: kept in Redis for a week, delivered only to whom they belong. */
@Injectable()
export class PrivateChatService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly social: SocialService,
    private readonly messenger: DirectMessenger,
    private readonly online: OnlinePresenceService,
  ) {}

  async whisper(characterId: string, message: unknown, target: unknown, rowIds?: unknown): Promise<ChatLine> {
    const text = chatText(message);
    const sender = await this.sender(characterId);
    const to = await this.social.findByName(String(target ?? ''));
    if (to.characterId === characterId) throw new BadRequestException('CANNOT_WHISPER_SELF');
    if (await this.social.hasBlocked(characterId, to.characterId)) throw new BadRequestException('UNBLOCK_FIRST');
    // A player who was blocked reads the same as for anybody who is away.
    if (!(await this.online.onlineAmong([to.characterId])).has(to.characterId) || await this.social.hasBlocked(to.characterId, characterId)) throw new BadRequestException('TARGET_OFFLINE');
    const items = await resolveChatItems(this.db, characterId, text, rowIds);
    await this.throttle(sender, 'whisper');
    const line: ChatLine = { ...this.line('whisper', sender, text, items), targetCharacterId: to.characterId, targetName: to.name };
    for (const id of [characterId, to.characterId]) await this.keep(whisperKey(id), line);
    await this.messenger.send([characterId, to.characterId], 'chat:message', line);
    return line;
  }

  async party(characterId: string, message: unknown, rowIds?: unknown): Promise<ChatLine> {
    const text = chatText(message);
    const sender = await this.sender(characterId);
    const membership = await this.membership(characterId);
    if (!membership) throw new BadRequestException('NOT_IN_PARTY');
    const items = await resolveChatItems(this.db, characterId, text, rowIds);
    await this.throttle(sender, 'party');
    const line = this.line('party', sender, text, items);
    await this.keep(partyKey(membership.partyId), line);
    const members: Array<{ id: string }> = await this.db.query('SELECT "characterId" AS id FROM party_members WHERE "partyId" = $1', [membership.partyId]);
    const deaf = new Set(await this.social.blockersOf(characterId));
    await this.messenger.send(members.map(member => member.id).filter(id => !deaf.has(id)), 'chat:message', line);
    return line;
  }

  async whispers(characterId: string): Promise<ChatLine[]> {
    return this.read(whisperKey(characterId), characterId);
  }

  /** The party's lines since this character joined it; none outside a party. */
  async partyLines(characterId: string): Promise<ChatLine[]> {
    const membership = await this.membership(characterId);
    if (!membership) return [];
    const joined = new Date(membership.joinedAt).getTime();
    return (await this.read(partyKey(membership.partyId), characterId)).filter(line => Date.parse(line.sentAt) >= joined);
  }

  private line(channel: ChatLine['channel'], sender: Sender, message: string, items: ChatItem[]): ChatLine {
    return { id: randomUUID(), channel, senderCharacterId: sender.id, username: sender.name, message, sentAt: new Date().toISOString(), ...(items.length ? { items } : {}) };
  }

  private async sender(characterId: string): Promise<Sender> {
    const [row] = await this.db.query('SELECT id, "userId", name FROM characters WHERE id = $1', [characterId]);
    if (!row) throw new BadRequestException('CHARACTER_NOT_FOUND');
    return row;
  }

  private async membership(characterId: string): Promise<{ partyId: string; joinedAt: Date } | undefined> {
    return (await this.db.query('SELECT "partyId", "joinedAt" FROM party_members WHERE "characterId" = $1', [characterId]))[0];
  }

  /** One line a second in each channel, counted by account. */
  private async throttle(sender: Sender, channel: ChatLine['channel']): Promise<void> {
    if ((await this.redis.set(`chat:rate:${channel}:${sender.userId}`, '1', 'EX', 1, 'NX')) !== 'OK') throw new HttpException('CHAT_TOO_FAST', HttpStatus.TOO_MANY_REQUESTS);
  }

  private async keep(key: string, line: ChatLine): Promise<void> {
    await this.redis.multi().lpush(key, JSON.stringify(line)).ltrim(key, 0, KEPT_LINES - 1).expire(key, KEPT_SECONDS).exec();
  }

  private async read(key: string, reader: string): Promise<ChatLine[]> {
    const [rows, blocked] = await Promise.all([this.redis.lrange(key, 0, KEPT_LINES - 1), this.social.blockedBy(reader)]);
    return rows.map(row => JSON.parse(row) as ChatLine).filter(line => !blocked.has(line.senderCharacterId)).reverse();
  }
}
