const test = require('node:test');
const assert = require('node:assert/strict');
const { seed } = require('./seed');
const { SEED_ACCOUNTS } = require('./dev-lib');

function fakes(stateByEmail) {
  const calls = [];
  const sql = [];
  const psql = (query) => {
    sql.push(query);
    const email = (query.match(/email = '([^']+)'/) || [])[1];
    if (/^SELECT/.test(query)) return stateByEmail[email] || 'missing';
    return '';
  };
  const fetchImpl = async (url, init) => {
    const route = url.replace('http://api', '');
    calls.push(`${init.method} ${route}`);
    const status = route === '/characters' ? 201 : route === '/auth/register' ? 201 : 200;
    return { status, text: async () => JSON.stringify({ accessToken: 'tok' }) };
  };
  return { calls, sql, psql, fetchImpl };
}

test('creates every missing account: register, verify+role, character', async () => {
  const f = fakes({});
  await seed({ apiUrl: 'http://api', psql: f.psql, fetchImpl: f.fetchImpl, log: () => {} });
  assert.equal(f.calls.filter((c) => c === 'POST /auth/register').length, SEED_ACCOUNTS.length);
  assert.equal(f.calls.filter((c) => c === 'POST /characters').length, SEED_ACCOUNTS.length);
  assert.ok(f.sql.some((q) => /UPDATE users SET "emailVerified" = true, role = 'gm' WHERE email = 'gm@dev.test'/.test(q)));
});

test('repairs a half-seeded account (user exists, no character) without registering again', async () => {
  const f = fakes({ 'gm@dev.test': 'nochar' });
  await seed({ apiUrl: 'http://api', psql: f.psql, fetchImpl: f.fetchImpl, log: () => {} });
  assert.ok(f.calls.includes('POST /auth/login'));
  assert.equal(f.calls.filter((c) => c === 'POST /auth/register').length, SEED_ACCOUNTS.length - 1);
  assert.equal(f.calls.filter((c) => c === 'POST /characters').length, SEED_ACCOUNTS.length);
  assert.ok(f.sql.some((q) => /role = 'gm' WHERE email = 'gm@dev.test'/.test(q)));
});

test('complete accounts make no HTTP calls but still get role/verification enforced', async () => {
  const all = Object.fromEntries(SEED_ACCOUNTS.map((a) => [a.email, 'complete']));
  const f = fakes(all);
  await seed({ apiUrl: 'http://api', psql: f.psql, fetchImpl: f.fetchImpl, log: () => {} });
  assert.deepEqual(f.calls, []);
  assert.equal(f.sql.filter((q) => /^UPDATE users/.test(q)).length, SEED_ACCOUNTS.length);
});
