'use strict';

/**
 * Creates — or repairs — the local seed accounts through the real API, so they
 * get the same starter kit as real players. Runs on every `pnpm dev:local`:
 * - missing account   → register, verify email + role (SQL), create character
 * - no character yet  → verify + role, log in, create character
 * - complete          → only re-applies verification + role (no HTTP)
 */
const path = require('node:path');
const { SEED_ACCOUNTS } = require('./dev-lib');

const sqlString = (value) => `'${String(value).replace(/'/g, "''")}'`;

function accountState(psql, email) {
  return psql(
    `SELECT COALESCE((SELECT CASE WHEN EXISTS (SELECT 1 FROM characters c WHERE c."userId" = u.id) THEN 'complete' ELSE 'nochar' END FROM users u WHERE email = ${sqlString(email)}), 'missing')`,
  ) || 'missing';
}

/** @param {{ apiUrl: string, psql: (sql: string) => string, fetchImpl?: typeof fetch, log?: (msg: string) => void }} deps */
async function seed({ apiUrl, psql, fetchImpl = fetch, log = console.log }) {
  const call = async (method, route, body, token) => {
    const response = await fetchImpl(apiUrl + route, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (response.status >= 300) throw new Error(`${method} ${route} → ${response.status} ${JSON.stringify(data)}`);
    return data;
  };
  const { defaultAppearance } = require(path.join(__dirname, '../../packages/shared/dist'));

  let changed = 0;
  for (const account of SEED_ACCOUNTS) {
    const state = accountState(psql, account.email);
    let token = null;
    if (state === 'missing') {
      token = (await call('POST', '/auth/register', { email: account.email, password: account.password })).accessToken;
    }
    psql(`UPDATE users SET "emailVerified" = true, role = ${sqlString(account.role)} WHERE email = ${sqlString(account.email)};`);
    if (state === 'complete') continue;
    token ??= (await call('POST', '/auth/login', { identifier: account.email, password: account.password })).accessToken;
    await call('POST', '/characters', {
      name: account.name,
      dominantHand: 'right',
      sex: account.sex,
      heightCm: 175,
      appearance: defaultAppearance(),
    }, token);
    changed += 1;
    log(`[seed] ${account.email} / ${account.password} → ${account.name} (${account.role})`);
  }
  log(`[seed] ${changed} account(s) created or repaired, ${SEED_ACCOUNTS.length} accounts ready`);
}

module.exports = { seed };
