// A database of its own with the real schema, in the isolated, throwaway PostgreSQL 16 of TEST_PG_SOCKET / TEST_PG_PORT
// (psql on the PATH). It is left there: the whole server is thrown away.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { DataSource } = require('typeorm');

const LONG_AGO = '2026-12-01T00:00:00.000Z';

/** The schema as the code of today expects it: every entity, and every migration newer than the snapshot applied. */
async function currentDb(label) {
  const src = path.resolve(__dirname, '../../dist/apps/api/src/database');
  const db = await disposableDb(label, { migrations: [`${src}/migrations/*.js`], entities: Object.values(require(`${src}/entities`)).filter(entity => typeof entity === 'function') });
  await db.runMigrations({ transaction: 'each' });
  return db;
}

/** `migrations` are registered, not run: call `db.runMigrations()`. */
async function disposableDb(label, { migrations = [], entities = [] } = {}) {
  const { TEST_PG_SOCKET: host, TEST_PG_PORT: port } = process.env;
  assert.ok(host && port, 'Supply an isolated PostgreSQL socket and port');
  const options = { type: 'postgres', host, port: Number(port), username: 'postgres' };
  const name = `${label}_${randomUUID().replace(/-/g, '')}`;
  const admin = await new DataSource({ ...options, database: 'postgres' }).initialize();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.destroy();
  execFileSync('psql', ['-h', host, '-p', port, '-U', 'postgres', '-d', name, '-q', '-v', 'ON_ERROR_STOP=1', '-f', path.resolve(__dirname, '../../src/database/dev-schema.sql')], { stdio: ['ignore', 'ignore', 'pipe'] });
  return new DataSource({ ...options, database: name, migrations, entities }).initialize();
}

/** A neutral value for the columns the table insists on and the test does not care about. */
function neutral(type) {
  if (type === 'uuid') return randomUUID();
  if (type === 'jsonb') return '{}';
  if (type.startsWith('timestamp')) return LONG_AGO;
  if (/int|numeric|double|real/.test(type)) return 1;
  if (type === 'boolean') return false;
  return randomUUID().slice(0, 16);
}

async function insert(db, table, values) {
  const required = await db.query(`SELECT column_name AS n, data_type AS t FROM information_schema.columns
    WHERE table_name=$1 AND table_schema='public' AND is_nullable='NO' AND column_default IS NULL AND is_identity='NO' AND is_generated='NEVER'`, [table]);
  const row = Object.fromEntries(required.map(({ n, t }) => [n, neutral(t)]));
  for (const [key, value] of Object.entries(values)) row[key] = value !== null && typeof value === 'object' && !(value instanceof Date) ? JSON.stringify(value) : value;
  const keys = Object.keys(row);
  const [saved] = await db.query(`INSERT INTO "${table}" (${keys.map(key => `"${key}"`).join(',')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`, keys.map(key => row[key]));
  return saved;
}

/** A character with its account, ready to be invited: it has an appearance and stands in Sierra Village. */
async function player(db, name, values = {}) {
  const user = await insert(db, 'users', {});
  return insert(db, 'characters', { userId: user.id, name, currentMapId: 'map_town', appearance: { v: 1 }, ...values });
}

module.exports = { disposableDb, currentDb, insert, player, LONG_AGO };
