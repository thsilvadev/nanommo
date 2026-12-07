// Rate limiting must not lock a player out of their own state reads for a full minute, and players
// behind one IP (several tabs, shared NAT, a proxy that hides client IPs) must not share one budget.
// Authenticated requests are tracked by the verified JWT userId; everything else by IP as before.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JwtService } = require('@nestjs/jwt');
const { ThrottlerStorageService } = require('@nestjs/throttler');
const { UserThrottlerGuard } = require('../dist/apps/api/src/modules/auth/user-throttler.guard');

(async () => {
  const secret = process.env.JWT_SECRET || 'dev_secret_key';
  const jwt = { sign: (payload, key, options) => new JwtService({ secret: key }).sign(payload, options) };
  const guard = Object.create(UserThrottlerGuard.prototype);
  guard.ipv6SubnetPrefix = 56;
  const tracker = req => guard.getTracker(req);
  const bearer = token => ({ ip: '203.0.113.7', headers: { authorization: `Bearer ${token}` } });

  const alice = jwt.sign({ userId: 'user-alice', sessionId: 's1', type: 'access' }, secret, { expiresIn: '15m' });
  const bob = jwt.sign({ userId: 'user-bob', sessionId: 's2', type: 'access' }, secret, { expiresIn: '15m' });
  assert.equal(await tracker(bearer(alice)), 'user:user-alice', 'verified access token is tracked per user');
  assert.notEqual(await tracker(bearer(alice)), await tracker(bearer(bob)), 'two players on one IP get separate budgets');

  const ip = await tracker({ ip: '203.0.113.7', headers: {} });
  assert.equal(ip, '203.0.113.7', 'anonymous requests (login, register) keep the IP tracker');
  const forged = jwt.sign({ userId: 'someone-else', type: 'access' }, 'not-the-secret');
  assert.equal(await tracker(bearer(forged)), ip, 'a token with a wrong signature cannot pick its own bucket');
  const expired = jwt.sign({ userId: 'user-alice', type: 'access', exp: Math.floor(Date.now() / 1000) - 10 }, secret);
  assert.equal(await tracker(bearer(expired)), ip, 'an expired token falls back to the IP tracker');
  assert.equal(await tracker(bearer('garbage')), ip, 'malformed token falls back to the IP tracker');
  const refresh = jwt.sign({ userId: 'user-alice', sessionId: 's1', type: 'refresh' }, secret);
  assert.equal(await tracker(bearer(refresh)), ip, 'only access tokens identify a player');

  // Defaults: a short window, so the block (blockDuration defaults to ttl) is at most 10 s, not 60 s.
  const appModule = fs.readFileSync(path.join(__dirname, '../src/app.module.ts'), 'utf8');
  assert.match(appModule, /THROTTLE_TTL \|\| '10000'/, 'default throttle window is 10 s');
  assert.match(appModule, /THROTTLE_LIMIT \|\| '20'/, 'default limit is 20 per route per window');
  assert.match(appModule, /useClass: UserThrottlerGuard/, 'the global guard is the user-aware one');
  assert.doesNotMatch(appModule, /blockDuration\s*:/, 'auth routes keep their own 60 s windows (blockDuration follows each ttl)');

  const storage = new ThrottlerStorageService();
  const originalNow = Date.now;
  let now = 1_000_000;
  Date.now = () => now;
  try {
    let last;
    for (let i = 0; i < 21; i++) last = await storage.increment('k', 10_000, 20, 10_000, 'default');
    assert.equal(last.isBlocked, true, '21st request inside 10 s is throttled');
    assert.ok(last.timeToBlockExpire <= 10, `block lasts at most 10 s (got ${last.timeToBlockExpire})`);
    now += 10_001;
    last = await storage.increment('k', 10_000, 20, 10_000, 'default');
    assert.equal(last.isBlocked, false, 'requests are accepted again after 10 s');
  } finally {
    Date.now = originalNow;
    storage.onApplicationShutdown();
  }
  console.log('throttler tracks players by verified userId and blocks for at most 10 s');
})().catch(error => { console.error(error); process.exitCode = 1; });
