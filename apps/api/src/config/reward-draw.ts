import { createHmac } from 'crypto';

const DEVELOPMENT_SECRET = 'dev_secret_key';
/** The value of .env.example, which is not in the production image; the test compares the two. */
const PUBLISHED_SECRET = 'super_secret_key_change_in_production_12345';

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
  else if (secret === PUBLISHED_SECRET) warn('JWT_SECRET is the public value of .env.example: anyone can compute reward draws and sign tokens. Change it.');
}
