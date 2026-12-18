// /admin guard: role read from the DB on every request, 404 for anyone but a GM, no-store, access logged.
const assert = require('node:assert/strict');
const { NotFoundException } = require('@nestjs/common');
const { AdminGuard } = require('../dist/apps/api/src/modules/admin/admin.guard');

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const bearer = (type) => `Bearer ${b64({ alg: 'HS256' })}.${b64({ userId: 'x', type })}.sig`;
function ctx(user, path = '/admin/overview', type = 'access') {
  const headers = {};
  const res = { setHeader: (k, v) => { headers[k.toLowerCase()] = v; } };
  const req = { user, originalUrl: path, ip: '1.2.3.4', method: 'GET', headers: { authorization: bearer(type) } };
  return { headers, context: { switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) } };
}
function guard(isGm, jwtOk = true) {
  const lines = [];
  const g = new AdminGuard({ isGm: async (id) => isGm(id) });
  // Stand-in for passport's JWT check: a valid token leaves req.user; a missing/invalid one throws 401.
  g.authenticate = async (context) => {
    const req = context.switchToHttp().getRequest();
    if (!jwtOk || !req.user) { const { UnauthorizedException } = require('@nestjs/common'); throw new UnauthorizedException(); }
  };
  g.logger = { log: (m) => lines.push(['log', m]), warn: (m) => lines.push(['warn', m]) };
  return { g, lines };
}

(async () => {
  const calls = [];
  const { g, lines } = guard((id) => { calls.push(id); return id === 'gm-1'; });

  const ok = ctx({ userId: 'gm-1' });
  assert.equal(await g.canActivate(ok.context), true);
  assert.equal(ok.headers['cache-control'], 'no-store');
  assert.match(lines.at(-1)[1], /\[admin\] access granted user gm-1 \/admin\/overview/);

  const player = ctx({ userId: 'p-1' });
  await assert.rejects(g.canActivate(player.context), NotFoundException);
  assert.equal(player.headers['cache-control'], undefined);
  assert.match(lines.at(-1)[1], /\[admin\] access denied user p-1/);

  await assert.rejects(g.canActivate(ctx(undefined).context), NotFoundException);
  await assert.rejects(g.canActivate(ctx({}).context), NotFoundException);

  // Checked on every request: revoking GM takes effect at once.
  assert.deepEqual(calls.filter((c) => c === 'gm-1').length, 1);
  await g.canActivate(ctx({ userId: 'gm-1' }).context);
  assert.equal(calls.filter((c) => c === 'gm-1').length, 2);

  // No or bad token: 404 too, never 401 — the route must look like any unknown path.
  const { g: noJwt, lines: noJwtLines } = guard(() => true, false);
  const anon = ctx({ userId: 'gm-1' });
  await assert.rejects(noJwt.canActivate(anon.context), NotFoundException);
  assert.match(noJwtLines.at(-1)[1], /\[admin\] access denied user - .*unauthenticated/);

  // A refresh token (7 days) must not open /admin even though passport accepts it.
  await assert.rejects(g.canActivate(ctx({ userId: 'gm-1' }, '/admin/overview', 'refresh').context), NotFoundException);
  // The 404 body matches Nest's unknown-route 404, so the route can't be told apart.
  const e = await g.canActivate(ctx({ userId: 'p-1' }).context).catch((x) => x);
  assert.deepEqual(e.getResponse(), { message: 'Cannot GET /admin/overview', error: 'Not Found', statusCode: 404 });

  const { g: broken } = guard(() => { throw new Error('db down'); });
  await assert.rejects(broken.canActivate(ctx({ userId: 'gm-1' }).context), NotFoundException);

  console.log('admin-guard: ok');
})().catch((e) => { console.error(e); process.exit(1); });
