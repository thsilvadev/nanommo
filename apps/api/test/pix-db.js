// Shared helper for PIX DB tests (not a test itself). Runs against a disposable schema.
const { Client } = require('pg');
const path = require('path');

const DEFAULT_URL = 'postgres://nanommo:nanommo_dev_password@127.0.0.1:5434/nanommo';
let counter = 0;

function makeShim(client) {
  const shim = {
    client,
    // Mirrors TypeORM's PostgresQueryRunner.query: UPDATE/DELETE resolve to [rows, rowCount], everything else to rows.
    async query(sql, args) {
      const result = await client.query(sql, args);
      return result.command === 'UPDATE' || result.command === 'DELETE' ? [result.rows, result.rowCount] : result.rows;
    },
    // A dedicated connection (fresh client on the same schema), like TypeORM's QueryRunner.
    createQueryRunner() {
      let own = null;
      return {
        async connect() {
          own = new Client({ connectionString: shim.connectionString });
          await own.connect();
          await own.query(`SET search_path TO ${shim.schema}`);
        },
        query: (sql, args) => makeShim(own).query(sql, args),
        async release() {
          await own.end();
        },
        // TypeORM's PostgresQueryRunner hands the error to pg-pool, which destroys the connection; here: close it.
        async releasePostgresConnection() {
          await own.end();
        },
      };
    },
    async transaction(fn) {
      if (shim._inTx) return fn(shim);
      await client.query('BEGIN');
      shim._inTx = true;
      try {
        const result = await fn(shim);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        shim._inTx = false;
      }
    },
  };
  return shim;
}

async function withPixSchema(fn) {
  const { PixPayments1801600000000 } = require(
    path.join(__dirname, '../dist/apps/api/src/database/migrations/1801600000000-PixPayments'),
  );
  const connectionString = process.env.TEST_DATABASE_URL ?? DEFAULT_URL;
  const client = new Client({ connectionString });
  await client.connect();
  const schema = `pix_test_${process.pid}_${++counter}`;
  try {
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET search_path TO ${schema}`);
    await client.query(`CREATE TABLE users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email varchar NOT NULL, soul_tokens int NOT NULL DEFAULT 0)`);
    await client.query(`CREATE TABLE characters (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "userId" uuid UNIQUE, "stateVersion" int NOT NULL DEFAULT 0)`);
    const shim = Object.assign(makeShim(client), { schema, connectionString });
    await new PixPayments1801600000000().up(shim);
    await fn(shim);
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(() => {});
    await client.end();
  }
}

module.exports = { withPixSchema, makeShim };
