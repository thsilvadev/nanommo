import { Inject, Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../../config/redis.provider';

export const DIRECT_CHANNEL = 'gateway:direct';

/**
 * An event for chosen characters, on every tab they have open. One Redis channel serves everybody: the gateway hands
 * each message to the `char:<id>` rooms, so a new event needs no subscription of its own.
 */
@Injectable()
export class DirectMessenger {
  private readonly logger = new Logger(DirectMessenger.name);
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async send(characterIds: string[], event: string, payload: object): Promise<void> {
    const ids = [...new Set(characterIds)];
    if (!ids.length) return;
    try {
      await this.redis.publish(DIRECT_CHANNEL, JSON.stringify({ characterIds: ids, event, payload }));
    } catch (error) {
      this.logger.error(`${event} was not delivered: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
