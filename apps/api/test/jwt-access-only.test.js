// The JWT strategy guarding every REST route accepts access tokens only: a refresh token (7 days) is refused.
const assert = require('node:assert/strict');
const { UnauthorizedException } = require('@nestjs/common');
const { JwtStrategy } = require('../dist/apps/api/src/modules/auth/strategies/jwt.strategy');

(async () => {
  const user = { id: 'u1', activeSessionId: 's1' };
  const s = new JwtStrategy({ findOne: async () => user });
  const ok = await s.validate({ userId: 'u1', sessionId: 's1', type: 'access' });
  assert.equal(ok.userId, 'u1');
  await assert.rejects(s.validate({ userId: 'u1', sessionId: 's1', type: 'refresh' }), UnauthorizedException);
  await assert.rejects(s.validate({ userId: 'u1', sessionId: 's1' }), UnauthorizedException);
  console.log('jwt-access-only: ok');
})().catch((e) => { console.error(e); process.exit(1); });
