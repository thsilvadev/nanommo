import { Injectable, Logger, BadRequestException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, MoreThan, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import * as webpush from 'web-push';
import { Character } from '../../database/entities/character.entity';
import { PushSubscription } from '../../database/entities/push-subscription.entity';

export const GAME_PUSH_KINDS = ['town_event', 'tournament', 'party_invite', 'friend_request', 'market_sale', 'level_up', 'inventory_full', 'rare_drop_discarded'] as const;
export type GamePushKind = typeof GAME_PUSH_KINDS[number];
export interface GamePushEvent {
  kind: GamePushKind;
  title: { 'pt-BR': string; 'en-US': string };
  body: { 'pt-BR': string; 'en-US': string };
  target: 'inventory' | 'character' | 'inbox' | 'town' | 'tournament' | 'play';
  data?: Record<string, unknown>;
  expiresAt?: number;
}
interface PendingPush { id: string; token: string; event: GamePushEvent; createdAt: string; }
/** `muted`: the kinds the player switched off. A kind that is not there is on, so a new kind starts on for everybody. */
interface CharacterNotificationState { acknowledged: string[]; pendingPush: PendingPush | null; muted: GamePushKind[]; }
/** A notice that is only worth showing until a moment: it never takes the durable pendingPush slot. */
export interface TimedNotice { id: string; expiresAt: number }

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private vapidReady = false;
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Character) private readonly characters: Repository<Character>,
    @InjectRepository(PushSubscription) private readonly subscriptions: Repository<PushSubscription>,
  ) {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT;
    if (publicKey && privateKey && subject) {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      this.vapidReady = true;
    } else {
      this.logger.warn('Web Push is disabled: configure VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT.');
    }
  }
  private state(value: any): CharacterNotificationState {
    const raw = value && typeof value === 'object' ? value : {};
    return { acknowledged: Array.isArray(raw.acknowledged) ? raw.acknowledged.filter((x: any) => typeof x === 'string') : [], pendingPush: raw.pendingPush ?? null,
      muted: Array.isArray(raw.muted) ? GAME_PUSH_KINDS.filter(kind => raw.muted.includes(kind)) : [] };
  }
  async getState(characterId: string): Promise<any> {
    const character = await this.characters.findOne({ where: { id: characterId }, select: ['id', 'notificationState'] as any });
    if (!character) throw new NotFoundException('Character not found');
    const state = this.state((character as any).notificationState);
    return { acknowledged: state.acknowledged, muted: state.muted, push: { enabled: this.vapidReady, publicKey: this.vapidReady ? process.env.VAPID_PUBLIC_KEY : null }, pending: !!state.pendingPush };
  }
  async acknowledge(characterId: string, keys: string[]): Promise<{ acknowledged: string[] }> {
    if (!Array.isArray(keys) || keys.length < 1 || keys.length > 100 || keys.some(key => typeof key !== 'string' || !key || key.length > 180)) throw new BadRequestException('Provide 1-100 valid acknowledgement keys');
    return this.dataSource.transaction(async manager => {
      const repo = manager.getRepository(Character);
      const character = await repo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) throw new NotFoundException('Character not found');
      const state = this.state((character as any).notificationState);
      state.acknowledged = [...new Set([...state.acknowledged, ...keys])].slice(-5000);
      (character as any).notificationState = state;
      await repo.save(character);
      return { acknowledged: state.acknowledged };
    });
  }
  /** The whole list of switched-off kinds. */
  async setMuted(characterId: string, kinds: unknown): Promise<{ muted: GamePushKind[] }> {
    if (!Array.isArray(kinds) || kinds.some(kind => !GAME_PUSH_KINDS.includes(kind))) throw new BadRequestException('Unknown notification type');
    const muted = GAME_PUSH_KINDS.filter(kind => kinds.includes(kind));
    return this.dataSource.transaction(async manager => {
      const repo = manager.getRepository(Character);
      const character = await repo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) throw new NotFoundException('Character not found');
      const state = this.state((character as any).notificationState);
      state.muted = muted;
      if (state.pendingPush && muted.includes(state.pendingPush.event.kind)) state.pendingPush = null;
      (character as any).notificationState = state;
      await repo.save(character);
      return { muted };
    });
  }
  async registerSubscription(characterId: string, subscription: any, locale: string): Promise<void> {
    if (!this.vapidReady) throw new BadRequestException('Browser push notifications are not configured on this server');
    const endpoint = String(subscription?.endpoint ?? '');
    const p256dh = String(subscription?.keys?.p256dh ?? '');
    const auth = String(subscription?.keys?.auth ?? '');
    if (!endpoint.startsWith('https://') || endpoint.length > 3000 || !p256dh || !auth) throw new BadRequestException('Invalid browser push subscription');
    if (!(await this.characters.exist({ where: { id: characterId } }))) throw new NotFoundException('Character not found');
    const row = await this.subscriptions.findOne({ where: { endpoint } });
    await this.subscriptions.save(this.subscriptions.create({ ...(row ?? {}), characterId, endpoint, p256dh, auth, locale: locale === 'pt-BR' ? 'pt-BR' : 'en-US' }));
    await this.deliverPending(characterId);
  }
  async removeSubscription(characterId: string, endpoint: string): Promise<void> { await this.subscriptions.delete({ characterId, endpoint }); }
  async publish(characterId: string, event: GamePushEvent): Promise<void> {
    const pending: PendingPush = { id: randomUUID(), token: randomUUID(), event, createdAt: new Date().toISOString() };
    await this.dataSource.transaction(async manager => {
      const repo = manager.getRepository(Character);
      const character = await repo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) return;
      const state = this.state((character as any).notificationState);
      if (state.muted.includes(event.kind)) return;
      state.pendingPush = pending;
      (character as any).notificationState = state;
      await repo.save(character);
    });
    await this.deliverPending(characterId);
  }
  /** Time-limited global notices bypass the single durable character pendingPush slot. */
  async broadcast(event: GamePushEvent, notice: TimedNotice): Promise<void> {
    if (!this.vapidReady || !Number.isFinite(notice.expiresAt) || notice.expiresAt <= Date.now()) return;
    const token = randomUUID();
    let afterId: string | undefined;
    // Keyset pagination remains correct when expired subscriptions are removed during delivery.
    while (Date.now() < notice.expiresAt) {
      const rows = await this.subscriptions.find({
        where: afterId ? { id: MoreThan(afterId) } : {}, order: { id: 'ASC' }, take: 100,
      });
      if (!rows.length) return;
      await this.deliverTimed(rows, event, notice, token);
      afterId = rows[rows.length - 1].id;
      if (rows.length < 100) return;
    }
  }
  /** A timed notice for one player (an invitation, a friend request). Never throws: the game goes on without it. */
  async notify(characterId: string, event: GamePushEvent, notice: TimedNotice): Promise<void> {
    if (!this.vapidReady || notice.expiresAt <= Date.now()) return;
    try { await this.deliverTimed(await this.subscriptions.find({ where: { characterId } }), event, notice, randomUUID()); }
    catch (error: any) { this.logger.warn(`Push failed for character ${characterId}: ${error?.message ?? error}`); }
  }
  /** To every subscription whose player has this kind on. */
  private async deliverTimed(rows: PushSubscription[], event: GamePushEvent, notice: TimedNotice, token: string): Promise<void> {
    if (!rows.length) return;
    const owners = await this.characters.find({ where: { id: In([...new Set(rows.map(row => row.characterId))]) }, select: ['id', 'notificationState'] as any });
    const muted = new Set(owners.filter(owner => this.state((owner as any).notificationState).muted.includes(event.kind)).map(owner => owner.id));
    await Promise.all(rows.filter(row => !muted.has(row.characterId)).map(async row => {
      const ttl = Math.floor((notice.expiresAt - Date.now()) / 1000);
      if (ttl <= 0) return;
      try {
        const locale = row.locale === 'pt-BR' ? 'pt-BR' : 'en-US';
        const payload = JSON.stringify({ characterId: row.characterId, id: notice.id, token,
          title: event.title[locale], body: event.body[locale], target: event.target, data: event.data ?? {},
          expiresAt: notice.expiresAt, receiptRequired: false });
        await webpush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload,
          { TTL: ttl, urgency: 'high', timeout: 10000 });
      } catch (error: any) {
        if (error?.statusCode === 404 || error?.statusCode === 410) await this.subscriptions.delete({ id: row.id });
        else this.logger.warn(`Push delivery failed for character ${row.characterId}: ${error?.statusCode ?? error?.message ?? error}`);
      }
    }));
  }
  async deliverPending(characterId: string): Promise<void> {
    if (!this.vapidReady) return;
    const character = await this.characters.findOne({ where: { id: characterId }, select: ['id', 'notificationState'] as any });
    if (!character) return;
    const pending = this.state((character as any).notificationState).pendingPush;
    if (!pending || (pending.event.expiresAt != null && pending.event.expiresAt <= Date.now())) return;
    const subscriptions = await this.subscriptions.find({ where: { characterId } });
    await Promise.all(subscriptions.map(async row => {
      try {
        const locale = row.locale === 'pt-BR' ? 'pt-BR' : 'en-US';
        const payload = JSON.stringify({ characterId, id: pending.id, token: pending.token,
          title: pending.event.title[locale], body: pending.event.body[locale], target: pending.event.target, expiresAt: pending.event.expiresAt, data: pending.event.data ?? {} });
        await webpush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload, { TTL: 0, urgency: 'high' });
      } catch (error: any) {
        if (error?.statusCode === 404 || error?.statusCode === 410) await this.subscriptions.delete({ id: row.id });
        else this.logger.warn(`Push delivery failed for character ${characterId}: ${error?.statusCode ?? error?.message ?? error}`);
      }
    }));
  }
  async confirmDisplayed(characterId: string, notificationId: string, token: string): Promise<void> {
    if (!characterId || !notificationId || !token) throw new BadRequestException('Invalid display receipt');
    await this.dataSource.transaction(async manager => {
      const repo = manager.getRepository(Character);
      const character = await repo.findOne({ where: { id: characterId }, lock: { mode: 'pessimistic_write' } });
      if (!character) return;
      const state = this.state((character as any).notificationState);
      if (state.pendingPush?.id === notificationId && state.pendingPush.token === token) {
        state.pendingPush = null;
        (character as any).notificationState = state;
        await repo.save(character);
      }
    });
  }
}
