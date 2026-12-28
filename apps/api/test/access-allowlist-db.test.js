// Migration 1801900000000 and the list/remove queries, against a disposable schema of the local dev Postgres.
const assert = require('node:assert/strict');
const { Client } = require('pg');
const src = '../dist/apps/api/src';
const { AccessAllowlist1801900000000 } = require(`${src}/database/migrations/1801900000000-AccessAllowlist`);
const { AccessAllowlistService } = require(`${src}/modules/access/access-allowlist.service`);

(async () => {
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL || 'postgres://nanommo:nanommo_dev_password@127.0.0.1:5434/nanommo' });
  await client.connect();
  const schema = `access_test_${process.pid}`;
  const db = { query: async (sql, args) => (await client.query(sql, args)).rows, transaction: (fn) => fn(db) };
  try {
    await db.query(`CREATE SCHEMA ${schema}`);
    await db.query(`SET search_path TO ${schema}`);
    await db.query(`CREATE TABLE users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email varchar NOT NULL, provider varchar DEFAULT 'local', role varchar DEFAULT 'player', "activeSessionId" varchar)`);
    await db.query('CREATE TABLE characters (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "userId" uuid REFERENCES users(id), name varchar)');
    const [gm] = await db.query(`INSERT INTO users (email, role, "activeSessionId") VALUES ('gm@x.test', 'gm', 's') RETURNING id`);
    const [ana] = await db.query(`INSERT INTO users (email, "activeSessionId") VALUES ('Ana@x.test', 's') RETURNING id`);
    await db.query(`INSERT INTO users (email, provider) VALUES ('ana@x.test', 'google')`);
    await db.query(`INSERT INTO characters ("userId", name) VALUES ($1, 'Aninha')`, [ana.id]);

    await new AccessAllowlist1801900000000().up(db);
    process.env.ACCESS_ALLOWLIST_ENABLED = 'true';
    const access = new AccessAllowlistService(db);
    assert.deepEqual((await access.list()).entries.map((e) => e.email).sort(), ['ana@x.test', 'gm@x.test'], 'existing accounts are seeded once');

    assert.deepEqual(await access.add(['New@x.test', 'ana@x.test'], gm.id), { added: 1, alreadyListed: 1 });
    const list = await access.list();
    assert.equal(list.enabled, true);
    assert.deepEqual(list.entries.map(({ email, hasAccount, characters }) => [email, hasAccount, characters]).sort(), [
      ['ana@x.test', true, 'Aninha'], ['gm@x.test', true, null], ['new@x.test', false, null],
    ]);

    await access.remove('ANA@x.test');
    assert.equal(await access.allowed('ana@x.test'), false);
    assert.equal((await db.query('SELECT "activeSessionId" s FROM users WHERE id = $1', [ana.id]))[0].s, null, 'removing ends the session');
    await assert.rejects(access.remove('gm@x.test'), /GM account/);
    assert.equal(await access.allowed('gm@x.test'), true);
    console.log('access-allowlist-db: ok');
  } finally {
    await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await client.end();
  }
})().catch((error) => { console.error(error); process.exit(1); });
