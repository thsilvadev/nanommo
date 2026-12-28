// Security review of 2026-12-26 (docs/security/2026-12-26-review.md).
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { ValidationPipe, BadRequestException, UnauthorizedException, NotFoundException } = require('@nestjs/common');
const argon2 = require('argon2');
const src = '../dist/apps/api/src';
const root = path.resolve(__dirname, '../../..');
const { RegisterBody, LoginBody, RefreshBody, ForgotPasswordBody, ResetPasswordBody } = require(`${src}/modules/auth/dto/auth.dto`);
const { AuthService } = require(`${src}/modules/auth/auth.service`);
const { HumanCheckService } = require(`${src}/modules/auth/human-check.service`);
const { ChatController } = require(`${src}/modules/chat/chat.controller`);
const { AdminGuard } = require(`${src}/modules/admin/admin.guard`);
const { SecurityLog } = require(`${src}/security/security-log`);
const { publicErrorMessage, GENERIC_ERROR } = require(`${src}/security/public-error`);
const { corsOrigin } = require(`${src}/security/http-security`);
const { socketFloodMeter, SOCKET_MAX_EVENTS, SOCKET_WINDOW_MS } = require(`${src}/security/socket-flood`);
const { jwtSecret } = require(`${src}/config/jwt-secret`);

const pipe = new ValidationPipe({ whitelist: false, transform: true });
const body = (metatype, value) => pipe.transform(value, { type: 'body', metatype });

test('no auth route accepts a missing, non-text or endless field', async () => {
  for (const [dto, value] of [
    [ForgotPasswordBody, {}], [ForgotPasswordBody, { email: { $ne: null } }], [LoginBody, {}], [LoginBody, { identifier: 'a' }],
    [LoginBody, { identifier: { a: 1 }, password: 'x' }], [RefreshBody, {}], [RegisterBody, { email: 'a@b.co', password: 'short' }],
    [RegisterBody, { email: 'nope', password: 'long enough' }], [RegisterBody, { email: 'a@b.co', password: 'x'.repeat(129) }],
    [ResetPasswordBody, { newPassword: 'long enough' }], [ResetPasswordBody, { token: 'a'.repeat(64), newPassword: 'short' }],
  ]) await assert.rejects(body(dto, value), BadRequestException, `${dto.name} ${JSON.stringify(value).slice(0, 60)}`);
  assert.equal((await body(RegisterBody, { email: ' a@b.co ', password: ' spaces kept ' })).email, 'a@b.co');
  assert.equal((await body(LoginBody, { identifier: 'Hero', password: ' spaces kept ' })).password, ' spaces kept ');
});

/** A users table of one, with the few calls AuthService makes. */
function service(user) {
  const saved = [], updates = [], mails = [];
  const users = {
    findOne: async ({ where }) => (user && Object.entries(where).every(([k, v]) => user[k] === v) ? user : null),
    save: async (u) => { saved.push({ ...u }); return u; }, create: (u) => ({ id: 'new', ...u }),
    createQueryBuilder: () => { const q = { params: {} }; const chain = { update: () => chain, set: (v) => { q.set = v; return chain; }, where: (_s, p) => { Object.assign(q.params, p); return chain; }, andWhere: (_s, p) => { Object.assign(q.params, p); return chain; }, execute: async () => { updates.push(q); return { affected: 1 }; } }; return chain; },
  };
  const jwt = { sign: () => 'token', verifyAsync: async () => { throw new Error('bad'); } };
  const mailer = { sendPasswordResetEmail: async (_to, token) => mails.push(token), sendVerificationEmail: async (_to, token) => mails.push(token) };
  return { auth: new AuthService(users, { findOne: async () => null }, {}, jwt, mailer, {}, { assertAllowed: async () => {}, allowed: async () => true }), saved, updates, mails };
}
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

test('e-mailed tokens are stored hashed, and the e-mailed value still works', async () => {
  const user = { id: 'u1', email: 'a@b.co', provider: 'local' };
  const s = service(user);
  await s.auth.forgotPassword({ email: 'a@b.co' });
  const [token] = s.mails;
  assert.equal(user.passwordResetToken, sha(token));
  await s.auth.resetPassword({ token, newPassword: 'new password' });
  assert.equal(s.updates[0].params.token, sha(token));
  assert.equal(s.updates[0].set.lockedUntil, null);
  await s.auth.resendVerificationEmail('a@b.co');
  assert.equal(user.emailVerificationToken, sha(s.mails[1]));
  assert.equal((await s.auth.verifyEmail(s.mails[1])).success, true);
});

test('an account without a password (Google) is refused like an unknown one', async () => {
  for (const user of [null, { id: 'g', email: 'a@b.co', provider: 'local', passwordHash: null }])
    await assert.rejects(service(user).auth.login({ identifier: 'a@b.co', password: 'x' }), UnauthorizedException);
  const ok = service({ id: 'u', email: 'a@b.co', provider: 'local', passwordHash: await argon2.hash('right') });
  assert.equal((await ok.auth.login({ identifier: 'a@b.co', password: 'right' })).accessToken, 'token');
});

test('signing out ends only the session that asked', async () => {
  const s = service(null);
  await s.auth.logout('u1', 's1');
  assert.deepEqual(s.updates[0].params, { userId: 'u1', sessionId: 's1' });
  assert.equal(s.updates[0].set.activeSessionId, null);
});

test('the human check: off without keys, strict with them, open while Cloudflare is down', async (t) => {
  const human = new HumanCheckService();
  const realFetch = global.fetch;
  t.after(() => { global.fetch = realFetch; delete process.env.TURNSTILE_SITE_KEY; delete process.env.TURNSTILE_SECRET_KEY; });
  delete process.env.TURNSTILE_SITE_KEY; delete process.env.TURNSTILE_SECRET_KEY;
  global.fetch = async () => assert.fail('no call while it is off');
  assert.deepEqual(human.config(), { provider: null, siteKey: null });
  await human.assertHuman(undefined, 'login');

  process.env.TURNSTILE_SITE_KEY = 'site'; process.env.TURNSTILE_SECRET_KEY = 'secret';
  assert.deepEqual(human.config(), { provider: 'turnstile', siteKey: 'site' });
  await assert.rejects(human.assertHuman(undefined, 'login'), /HUMAN_CHECK_FAILED/);
  let answer, sent;
  global.fetch = async (_url, init) => { sent = JSON.parse(init.body); return { status: 200, json: async () => answer }; };
  answer = { success: true, action: 'login' };
  await human.assertHuman('tok', 'login', '1.2.3.4');
  assert.deepEqual(sent, { secret: 'secret', response: 'tok', remoteip: '1.2.3.4' });
  await assert.rejects(human.assertHuman('tok', 'register'), /HUMAN_CHECK_FAILED/, 'a token earned on another form');
  answer = { success: false, 'error-codes': ['timeout-or-duplicate'] };
  await assert.rejects(human.assertHuman('tok', 'login'), /HUMAN_CHECK_FAILED/);
  global.fetch = async () => { throw new Error('network'); };
  await human.assertHuman('tok', 'login');
});

test('security log: one clean line per event, one alert per flood, no address sent outside', async () => {
  const lines = [], errors = [], sent = []; let now = 0;
  const log = new SecurityLog({ log: (l) => lines.push(l), error: (l) => errors.push(l), warn() {} }, () => now, async (t) => sent.push(t));
  log.record('login_failed', { ip: '9.9.9.9', userId: 'u1', detail: 'a\nERROR forged' });
  assert.equal(lines[0], '[security] login_failed ip=9.9.9.9 user=u1 a ERROR forged');
  for (let i = 0; i < 40; i++) log.record('login_failed', { ip: '9.9.9.9' });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /security-alert.*9\.9\.9\.9/);
  assert.doesNotMatch(sent[0], /9\.9\.9\.9/);
  now += 31 * 60_000;
  log.record('login_failed', { ip: '9.9.9.9' });
  assert.equal(errors.length, 1, 'the count starts again');
});

test('a socket client sees our refusals, never an internal error', () => {
  assert.equal(publicErrorMessage(new BadRequestException('Not enough gold')), 'Not enough gold');
  assert.equal(publicErrorMessage(new Error('INVALID_TARGET')), 'INVALID_TARGET');
  assert.equal(publicErrorMessage(new Error('relation "users" does not exist')), GENERIC_ERROR);
});

test('a flooding socket is cut to its budget and gets it back', () => {
  let now = 0; const meter = socketFloodMeter(() => now);
  const seen = Array.from({ length: SOCKET_MAX_EVENTS + 3 }, () => meter());
  assert.deepEqual(seen.slice(-4), ['ok', 'first-drop', 'drop', 'drop']);
  now += SOCKET_WINDOW_MS;
  assert.equal(meter(), 'ok');
});

test('production has no development secret and no open CORS', () => {
  assert.throws(() => jwtSecret({ NODE_ENV: 'production' }), /JWT_SECRET/);
  assert.equal(jwtSecret({ NODE_ENV: 'production', JWT_SECRET: 'x' }), 'x');
  assert.equal(corsOrigin({ NODE_ENV: 'production' }), false);
  assert.equal(corsOrigin({ NODE_ENV: 'production', FRONTEND_URL: 'https://game' }), 'https://game');
  const files = ['modules/auth', 'modules/gateway'].flatMap((d) => fs.readdirSync(path.join(root, 'apps/api/src', d), { recursive: true }).filter((f) => f.endsWith('.ts')).map((f) => path.join(root, 'apps/api/src', d, f)));
  for (const f of files) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /JWT_SECRET/, `${f} must use jwtSecret()`);
});

test('only GMs read chat reports', () => {
  for (const method of ['getChatReports', 'resolveChatReport']) assert.deepEqual(Reflect.getMetadata('__guards__', ChatController.prototype[method]), [AdminGuard]);
});

/** Every REST route is behind a guard unless it is on this list: a new open route has to be put here on purpose. */
test('no route is open by accident', () => {
  const OPEN = new Set(['AuthController.humanCheck', 'AuthController.register', 'AuthController.login', 'AuthController.refresh', 'AuthController.verifyEmail', 'AuthController.forgotPassword', 'AuthController.resetPassword',
    'GoogleOAuthController.begin', 'GoogleOAuthController.callback', 'GoogleOAuthController.redeem', 'PaymentsController.mercadoPagoWebhook', 'NotificationsController.displayed']);
  const dir = path.join(__dirname, src, 'modules'), open = [];
  for (const f of fs.readdirSync(dir, { recursive: true }).filter((x) => x.endsWith('.controller.js'))) {
    for (const [name, C] of Object.entries(require(path.join(dir, f)))) {
      if (typeof C !== 'function' || !Reflect.hasMetadata('path', C) || Reflect.getMetadata('__guards__', C)) continue;
      for (const m of Object.getOwnPropertyNames(C.prototype)) {
        const fn = C.prototype[m];
        if (typeof fn === 'function' && Reflect.hasMetadata('method', fn) && !Reflect.getMetadata('__guards__', fn)) open.push(`${name}.${m}`);
      }
    }
  }
  assert.deepEqual(open.sort(), [...OPEN].sort());
});
