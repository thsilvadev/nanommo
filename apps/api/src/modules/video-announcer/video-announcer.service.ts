import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../../config/redis.provider';

const CHECK_MS = 5 * 60_000;
const FIRST_CHECK_MS = 15_000;
/** Older videos can come back into the feed (it holds the latest 15, and one was deleted): they are not news. */
const MAX_AGE_MS = 7 * 24 * 60 * 60_000;

export interface FeedVideo { id: string; publishedAt: number }

/** Videos of a YouTube channel feed, oldest first. */
export function parseFeed(xml: string): FeedVideo[] {
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)]
    .map(([, entry]) => ({
      id: /<yt:videoId>([\w-]{6,20})<\/yt:videoId>/.exec(entry)?.[1] ?? '',
      publishedAt: Date.parse(/<published>([^<]+)<\/published>/.exec(entry)?.[1] ?? ''),
    }))
    .filter((video) => video.id && Number.isFinite(video.publishedAt))
    .sort((a, b) => a.publishedAt - b.publishedAt);
}

/**
 * Posts each new video of YOUTUBE_CHANNEL_ID to the Discord channel behind DISCORD_VIDEO_WEBHOOK. Off while either is
 * empty. Redis remembers what was seen; the first check only takes note of what the channel already has.
 */
@Injectable()
export class VideoAnnouncerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VideoAnnouncerService.name);
  private timers: NodeJS.Timeout[] = [];
  private checking = false;
  /** Replaced in tests. */
  request: typeof fetch = (...args) => fetch(...args);

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Pick<Redis, 'exists' | 'sadd' | 'srem'>) {}

  onModuleInit(): void {
    const channel = process.env.YOUTUBE_CHANNEL_ID?.trim();
    const webhook = process.env.DISCORD_VIDEO_WEBHOOK?.trim();
    if (!channel || !webhook) return;
    if (!/^UC[\w-]{22}$/.test(channel)) {
      this.logger.warn('YOUTUBE_CHANNEL_ID must be the channel id (UC…), not its name or link: videos are not announced');
      return;
    }
    const run = () => void this.check(channel, webhook).catch((error) => this.logger.warn(`Video check failed: ${(error as Error).message}`));
    this.timers = [setTimeout(run, FIRST_CHECK_MS), setInterval(run, CHECK_MS)];
    this.timers.forEach((timer) => timer.unref());
  }

  onModuleDestroy(): void {
    this.timers.forEach((timer) => clearTimeout(timer));
  }

  async check(channel: string, webhook: string, now = Date.now()): Promise<void> {
    if (this.checking) return;
    this.checking = true;
    try {
      const response = await this.request(`https://www.youtube.com/feeds/videos.xml?channel_id=${channel}`, { signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new Error(`YouTube answered ${response.status}`);
      const videos = parseFeed(await response.text());
      const key = `youtube:seen:${channel}`;
      if (!(await this.redis.exists(key))) {
        await this.redis.sadd(key, 'ready', ...videos.map((video) => video.id));
        return;
      }
      for (const { id, publishedAt } of videos) {
        // SADD is the claim: a second API process, or a restart, never posts the same video again.
        if ((await this.redis.sadd(key, id)) !== 1 || now - publishedAt > MAX_AGE_MS) continue;
        try {
          await this.post(webhook, id);
        } catch (error) {
          await this.redis.srem(key, id); // tried again at the next check
          throw error;
        }
      }
    } finally {
      this.checking = false;
    }
  }

  private async post(webhook: string, id: string): Promise<void> {
    let status: number;
    try {
      ({ status } = await this.request(webhook, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ content: `🎬 **Saiu vídeo novo no canal!**\nhttps://www.youtube.com/watch?v=${id}`, allowed_mentions: { parse: [] } }),
        signal: AbortSignal.timeout(10_000),
      }));
    } catch {
      throw new Error('Discord could not be reached'); // the original error may carry the secret webhook URL
    }
    if (status >= 300) throw new Error(`Discord answered ${status}`);
  }
}
