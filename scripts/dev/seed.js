'use strict';

/**
 * Creates the local seed accounts through the real API (register → verify
 * email + role via SQL → create character), so they get the same starter kit
 * as real players. Re-running skips accounts that already exist.
 */
const path = require('node:path');
const { SEED_ACCOUNTS } = require('./dev-lib');

const { defaultAppearance } = require(path.join(__dirname, '../../packages/shared/dist'));

async function call(apiUrl, method, route, body, token) {
  const response = await fetch(apiUrl + route, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: response.status, data };
}

const sqlString = (value) => `'${String(value).replace(/'/g, "''")}'`;

/** @param {{ apiUrl: string, psql: (sql: string) => string }} deps */
async function seed({ apiUrl, psql }) {
  let created = 0;
  for (const account of SEED_ACCOUNTS) {
    const register = await call(apiUrl, 'POST', '/auth/register', { email: account.email, password: account.password });
    if (register.status === 409 || /already/i.test(JSON.stringify(register.data))) {
      console.log(`[seed] ${account.email} already exists, skipping`);
      continue;
    }
    if (register.status >= 300 || !register.data?.accessToken) {
      throw new Error(`register ${account.email} failed: ${register.status} ${JSON.stringify(register.data)}`);
    }
    psql(`UPDATE users SET "emailVerified" = true, role = ${sqlString(account.role)} WHERE email = ${sqlString(account.email)};`);
    const character = await call(apiUrl, 'POST', '/characters', {
      name: account.name,
      dominantHand: 'right',
      sex: account.sex,
      heightCm: 175,
      appearance: defaultAppearance(),
    }, register.data.accessToken);
    if (character.status >= 300) {
      throw new Error(`character ${account.name} failed: ${character.status} ${JSON.stringify(character.data)}`);
    }
    created += 1;
    console.log(`[seed] ${account.email} / ${account.password} → ${account.name} (${account.role})`);
  }
  console.log(`[seed] ${created} account(s) created, ${SEED_ACCOUNTS.length} accounts ready`);
}

module.exports = { seed };
