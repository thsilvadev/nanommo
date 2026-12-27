// The access list: who may sign up, sign in (password and Google) and refresh. No database needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const argon2 = require('argon2');
const src = '../dist/apps/api/src';
const { AccessAllowlistService } = require(`${src}/modules/access/access-allowlist.service`);
const { AuthService } = require(`${src}/modules/auth/auth.service`);
const { GoogleOAuthService } = require(`${src}/modules/auth/google-oauth.service`);
process.env.JWT_SECRET ||= 'test-secret-for-the-access-list-only';

const accessWith = (...emails) => new AccessAllowlistService({ query: async (_sql, [email]) => (emails.includes(email) ? [{}] : []) });
const refused = { message: 'ALPHA_ACCESS_REQUIRED' };
const on = () => { process.env.ACCESS_ALLOWLIST_ENABLED = 'true'; };
test.afterEach(() => { delete process.env.ACCESS_ALLOWLIST_ENABLED; });

function auth(user, access) {
  const saved = [];
  const users = { findOne: async () => user, create: (u) => ({ id: 'new', ...u }), save: async (u) => { saved.push(u); return u; } };
  const jwt = { sign: () => 'token', verifyAsync: async () => ({ type: 'refresh', userId: 'u1', sessionId: 's1' }) };
  return { saved, service: new AuthService(users, { findOne: async () => null }, {}, jwt, { sendVerificationEmail: async () => {} }, {}, access) };
}

test('off: nobody is checked, and the table is not even read', async () => {
  const access = new AccessAllowlistService({ query: async () => { throw new Error('no table yet'); } });
  await access.assertAllowed('anyone@x.test');
});

test('on: only listed e-mails pass, whatever the case or spaces', async () => {
  on();
  const access = accessWith('ana@x.test');
  await access.assertAllowed(' Ana@X.test ');
  await assert.rejects(access.assertAllowed('bob@x.test'), { ...refused, status: 403 });
});

test('sign-up of an unlisted e-mail creates nothing', async () => {
  on();
  const { service, saved } = auth(null, accessWith());
  await assert.rejects(service.register({ email: 'bob@x.test', password: 'long enough' }), refused);
  assert.equal(saved.length, 0);
});

test('sign-in: refused after the right password only, so a wrong one reveals nothing', async () => {
  on();
  const user = { id: 'u1', email: 'bob@x.test', passwordHash: await argon2.hash('right one') };
  const { service } = auth(user, accessWith());
  await assert.rejects(service.login({ identifier: 'bob@x.test', password: 'right one' }), refused);
  await assert.rejects(service.login({ identifier: 'bob@x.test', password: 'wrong one' }), { message: 'Invalid credentials' });
  assert.ok((await auth(user, accessWith('bob@x.test')).service.login({ identifier: 'bob@x.test', password: 'right one' })).accessToken);
});

test('an open session of an unlisted account is not renewed', async () => {
  on();
  const user = { id: 'u1', email: 'bob@x.test', activeSessionId: 's1' };
  await assert.rejects(auth(user, accessWith()).service.refresh('t'), { ...refused, status: 401 });
  assert.ok((await auth(user, accessWith('bob@x.test')).service.refresh('t')).accessToken);
});

test('Google: an unlisted e-mail is refused before any account is read or created', async () => {
  on();
  const redis = { get: async () => JSON.stringify({ state: 's', codeVerifier: 'v', createdAt: Date.now() }), del: async () => 1 };
  const users = new Proxy({}, { get: () => () => { throw new Error('touched the accounts'); } });
  const google = new GoogleOAuthService({ get: () => 'https://x.test' }, redis, users, {}, {}, accessWith());
  google.oauthClient = () => ({
    getToken: async () => ({ tokens: { id_token: 'i' } }),
    verifyIdToken: async () => ({ getPayload: () => ({ iss: 'https://accounts.google.com', sub: '1', email: 'Bob@x.test', email_verified: true }) }),
  });
  await assert.rejects(google.callback('c', 's'), refused);
});

test('add: one row per e-mail, and a bad one refuses the whole request', async () => {
  let args;
  const access = new AccessAllowlistService({ query: async (_sql, params) => { args = params; return [{ email: 'ana@x.test' }]; } });
  assert.deepEqual(await access.add(['Ana@x.test', ' ana@x.test', 'old@x.test'], 'gm'), { added: 1, alreadyListed: 1 });
  assert.deepEqual(args, [['ana@x.test', 'old@x.test'], 'gm']);
  await assert.rejects(access.add(['ok@x.test', 'nope'], 'gm'), { status: 400 });
});
