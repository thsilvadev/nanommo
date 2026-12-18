// /admin guard: role read from the DB on every request, 404 for anyone but a GM, no-store, access logged.
const assert = require('node:assert/strict');
const { NotFoundException } = require('@nestjs/common');
const { AdminGuard } = require('../dist/apps/api/src/modules/admin/admin.guard');

function ctx(user, path = '/admin/overview') {
  const headers = {};
  const res = { setHeader: (k, v) => { headers[k.toLowerCase()] = v; } };
  const req = { user, originalUrl: path, ip: '1.2.3.4' };
  return { headers, context: { switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) } };
}
function guard(isGm) {
  const lines = [];
  const g = new AdminGuard({ isGm: async (id) => isGm(id) });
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

  const { g: broken } = guard(() => { throw new Error('db down'); });
  await assert.rejects(broken.canActivate(ctx({ userId: 'gm-1' }).context), NotFoundException);

  console.log('admin-guard: ok');
})().catch((e) => { console.error(e); process.exit(1); });
