import { Injectable, Inject, Logger } from '@nestjs/common';
import { REDIS_CLIENT } from '../../config/redis.provider';
import { Redis } from 'ioredis';
import type { BattleQueueEntry } from '../../database/entities';
import { publicQueueEntry, type PublicQueueEntry } from '../battle/queue-entry-privacy';

export interface BattleResolvedPayload {
  entryId: string;
  startAt: string;
  endAt: string;
  tickDurationMs: number;
  cancelledAt?: string | null;
  outcome: 'win' | 'loss';
  xpGain: number;
  goldGain: number;
  drops: Array<{ itemId: string; quantity: number }>;
  cancelled?: boolean;
  cancellationReason?: string;
  stateRevision: number;
  characterAfter: any;
  inventoryAfter: any[];
  /** Worn gear at the same revision: a bag without it would leave a slot showing what is no longer there. */
  equipmentAfter: any[];
}

export interface CharacterLeveledUpPayload {
  newLevel: number;
  unspentAttributePoints: number;
}

export interface CharacterDiedPayload {
  deathLog: any;
}

export interface BattleQueueUpdatedPayload {
  entries: PublicQueueEntry[];
  stateRevision?: number;
  characterAfter?: any;
  inventoryAfter?: any[];
  equipmentAfter?: any[];
  audioCue?: 'gather';
}

/** Where an item that landed in the bag came from (the toast shows the same thing for all). */
export type ObtainedSource = 'battle' | 'party_battle' | 'gather' | 'craft' | 'vendor' | 'mail' | 'quest' | 'event';
export interface ObtainedItem { itemId: string; quantity: number }

/** Sums repeated item ids, keeping first-seen order (the client shows the first one). */
export function mergeObtained(items: ObtainedItem[]): ObtainedItem[] {
  const merged = new Map<string, number>();
  for (const item of items) {
    const quantity = Number(item?.quantity);
    if (!item?.itemId || !Number.isFinite(quantity) || quantity <= 0) continue;
    merged.set(item.itemId, (merged.get(item.itemId) ?? 0) + quantity);
  }
  return [...merged].map(([itemId, quantity]) => ({ itemId, quantity }));
}

/** Publishes `inventory:obtained` on any Redis client (for services that do not hold GatewayService). */
export async function publishItemsObtainedVia(redis: Pick<Redis, 'publish'>, characterId: string, items: ObtainedItem[], source: ObtainedSource): Promise<void> {
  const merged = mergeObtained(items);
  if (!merged.length) return;
  await redis.publish(`gateway:inventory:obtained:${characterId}`, JSON.stringify({ items: merged, source }));
}

/**
 * GatewayService — publishes server events to Redis pub/sub.
 * NanommoGateway consumes those channels and emits the corresponding Socket.IO events.
 */
@Injectable()
export class GatewayService {
  private logger = new Logger('GatewayService');

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  /**
   * Emit battle:resolved event via Redis pub/sub to all instances
   * (Actual Socket.IO emission handled by gateway listening to this channel)
   */
  async publishBattleResolved(
    characterId: string,
    payload: BattleResolvedPayload,
  ): Promise<void> {
    const channel = `gateway:battle:resolved:${characterId}`;
    await this.redis.publish(channel, JSON.stringify(payload));
    this.logger.debug(
      `Published battle:resolved for ${characterId}: ${payload.outcome}`,
    );
  }

  /**
   * Emit character:leveledUp event
   */
  async publishCharacterLeveledUp(
    characterId: string,
    payload: CharacterLeveledUpPayload,
  ): Promise<void> {
    const channel = `gateway:character:leveledUp:${characterId}`;
    await this.redis.publish(channel, JSON.stringify(payload));
    this.logger.debug(
      `Published character:leveledUp for ${characterId}: level ${payload.newLevel}`,
    );
  }

  /**
   * Emit character:died event
   */
  async publishCharacterDied(
    characterId: string,
    payload: CharacterDiedPayload,
  ): Promise<void> {
    const channel = `gateway:character:died:${characterId}`;
    await this.redis.publish(channel, JSON.stringify(payload));
    this.logger.debug(`Published character:died for ${characterId}`);
  }

  /**
   * Emit battle:queueUpdated event. The rows are cut here, so no caller can send what a fight to come will pay.
   */
  async publishBattleQueueUpdated(
    characterId: string,
    entries: BattleQueueEntry[],
    state?: Pick<BattleQueueUpdatedPayload, 'stateRevision' | 'characterAfter' | 'inventoryAfter' | 'equipmentAfter' | 'audioCue'>,
  ): Promise<void> {
    const channel = `gateway:battle:queueUpdated:${characterId}`;
    const payload: BattleQueueUpdatedPayload = { entries: entries.map(publicQueueEntry), ...state };
    await this.redis.publish(channel, JSON.stringify(payload));
    this.logger.debug(
      `Published battle:queueUpdated for ${characterId}: ${entries.length} entries`,
    );
  }


  /**
   * `inventory:obtained`: items that really landed in the bag (drops, gathering,
   * crafting, vendor, mail, quests, event prizes; never storage moves or unequip).
   * Call after the transaction commits. Nothing to show publishes nothing.
   */
  async publishItemsObtained(characterId: string, items: ObtainedItem[], source: ObtainedSource): Promise<void> {
    try {
      await publishItemsObtainedVia(this.redis, characterId, items, source);
    } catch (error) {
      this.logger.warn(`inventory:obtained publish failed for ${characterId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Emit mail:newItem event
   */
  async publishMailNewItem(
    characterId: string,
    payload: { mailId: string; itemId?: string; quantity?: number; subject: string },
  ): Promise<void> {
    const channel = `gateway:mail:newItem:${characterId}`;
    await this.redis.publish(channel, JSON.stringify(payload));
    this.logger.debug(
      `Published mail:newItem for ${characterId}: ${payload.subject}`,
    );
  }

  /**
   * Emit market:orderFilled event
   */
  async publishMarketOrderFilled(
    characterId: string,
    payload: {
      orderId: string;
      type: 'buy' | 'sell';
      itemId: string;
      quantity: number;
      pricePerUnit: number;
      matchCount: number;
    },
  ): Promise<void> {
    const channel = `gateway:market:orderFilled:${characterId}`;
    await this.redis.publish(channel, JSON.stringify(payload));
    this.logger.debug(
      `Published market:orderFilled for ${characterId}: ${payload.matchCount} matches`,
    );
  }
}
