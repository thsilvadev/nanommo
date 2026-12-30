import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../../config/redis.provider';

export const POPUP_SECONDS = 60;
const RELEASE = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`;
const key = (targetId: string) => `popup:${targetId}`;

/** One invitation at a time on a player's screen, whatever it asks: a party, a friendship, a place in the party. */
@Injectable()
export class PopupLockService {
  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  /** True when `ref` holds the player's screen. Asking again with the same `ref` is still true. */
  async claim(targetId: string, ref: string): Promise<boolean> {
    if ((await this.redis.set(key(targetId), ref, 'EX', POPUP_SECONDS, 'NX')) === 'OK') return true;
    return (await this.redis.get(key(targetId))) === ref;
  }

  /** Frees the screen, only if `ref` is what is on it. */
  async release(targetId: string, ref: string): Promise<void> {
    await this.redis.eval(RELEASE, 1, key(targetId), ref);
  }
}
