import { createHmac } from 'crypto';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const DEVELOPMENT_SECRET = 'dev_secret_key';

/** The key signs tokens too: derive one of our own, so a draw never says anything about the tokens. */
function drawKey(env: NodeJS.ProcessEnv): Buffer {
  const secret = env.JWT_SECRET?.trim();
  if (!secret && env.NODE_ENV === 'production') throw new Error('JWT_SECRET is not set: rewards would be drawn from a public seed.');
  return createHmac('sha256', secret || DEVELOPMENT_SECRET).update('nanommo:reward-draw:v1').digest();
}

/**
 * Seed of a draw that decides what a player gains. Everything in `identity` may be public (character, map, place in the
 * encounter stream); the result can only be computed here. Same identity, same draw: saving the Gambit changes nothing.
 * `domain` separates what a client watches (the fight) from what it must not work out of it (the reward).
 */
export function secretSeed(domain: 'fight' | 'reward' | 'gathering', identity: string): string {
  return createHmac('sha256', drawKey(process.env)).update(`${domain}:${identity}`).digest('hex');
}

/** At startup: no secret stops production; a missing or published one is said aloud, never its value. */
export function assertRewardDrawSecret(env: NodeJS.ProcessEnv, warn: (text: string) => void = () => {}): void {
  drawKey(env);
  const secret = env.JWT_SECRET?.trim();
  if (!secret) warn('JWT_SECRET is not set: tokens and reward draws use the development value.');
  else if (secret === publishedExample()) warn('JWT_SECRET is the public value of .env.example: anyone can compute reward draws and sign tokens. Change it.');
}

/** The value in .env.example, when that file is around (the API runs from apps/api). */
function publishedExample(): string | null {
  for (const file of ['../../.env.example', '.env.example']) {
    try { return /^JWT_SECRET=(.+)$/m.exec(readFileSync(resolve(process.cwd(), file), 'utf8'))?.[1].trim() ?? null; } catch { /* next */ }
  }
  return null;
}
