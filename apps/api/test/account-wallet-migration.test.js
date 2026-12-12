const assert = require('node:assert/strict');
const { Client } = require('pg');
let migration;
try { migration = require('../dist/apps/api/src/database/migrations/1801300000000-AccountEntitlements'); } catch (err) { if (err.code !== 'MODULE_NOT_FOUND') throw err; }
assert.ok(migration, 'account entitlement migration must exist');
(async () => {
  const db = new Client({host:'/tmp', port:55439, user:process.env.USER, database:'postgres'});
  await db.connect();
  const schema = `wallet_test_${process.pid}`;
  try {
    await db.query(`CREATE SCHEMA "${schema}"`);
    await db.query(`SET search_path TO "${schema}"`);
    await db.query('CREATE TABLE users (id uuid PRIMARY KEY)');
    await db.query('CREATE TABLE characters (id uuid PRIMARY KEY, "userId" uuid UNIQUE, soul_tokens integer NOT NULL, "currentMapId" text, "travelIntent" jsonb, "pendingMapTransition" jsonb)');
    await db.query('CREATE TABLE party_outbox(id uuid PRIMARY KEY, "characterId" uuid, event text, payload jsonb)');
    await db.query('CREATE TABLE party_invites(id uuid PRIMARY KEY, "inviterId" uuid, "candidateId" uuid, mode text, status text, revision int DEFAULT 1)');
    await db.query('CREATE TABLE gambit_pages(id uuid PRIMARY KEY, "characterId" uuid NOT NULL, "slotIndex" integer NOT NULL)');
    await db.query("INSERT INTO users VALUES ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002')");
    await db.query(`INSERT INTO characters(id,"userId",soul_tokens,"currentMapId") VALUES ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', 375, 'field')`);
    await new migration.AccountEntitlements1801300000000().up({ query:(sql, args) => db.query(sql,args) });
    const rows = (await db.query('SELECT * FROM users ORDER BY id')).rows;
    assert.equal(rows[0].soul_tokens, 375);
    assert.equal(rows[1].soul_tokens, 0);
    assert.equal(rows[0].intro_tokens_granted, true);
    assert.equal(rows[1].intro_tokens_granted, true);
    assert.equal(rows[0].inventory_extra_slots, 0);
    assert.equal(rows[0].warehouse_extra_slots, 0);
    assert.equal(rows[0].gambit_extra_pages, 0);
    assert.deepEqual(rows[0].emblems, ['pre_alpha']);
    assert.deepEqual(rows[1].emblems, []);
    assert.equal((await db.query('SELECT selected_emblem FROM characters')).rows[0].selected_emblem, 'pre_alpha');
    await db.query(`INSERT INTO party_invites VALUES ('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000041','auto','accepted',1), ('00000000-0000-4000-8000-000000000042','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000041','manual','accepted',1)`);
    await db.query(`UPDATE characters SET "travelIntent"='{"kind":"route"}'::jsonb WHERE id='00000000-0000-4000-8000-000000000003'`);
    await db.query(`UPDATE characters SET "travelIntent"=null WHERE id='00000000-0000-4000-8000-000000000003'`);
    const invitations=(await db.query('SELECT mode,status FROM party_invites ORDER BY mode')).rows;
    assert.deepEqual(invitations,[{mode:'auto',status:'cancelled'},{mode:'manual',status:'accepted'}], 'starting and cancelling travel invalidates only automatic offers');
    assert.equal((await db.query('SELECT count(*)::int n FROM party_outbox')).rows[0].n,2,'both players receive a refresh');
    await db.query(`INSERT INTO party_invites VALUES ('00000000-0000-4000-8000-000000000043','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000041','auto','accepted',1)`);
    await db.query(`UPDATE characters SET "currentMapId"='other-field' WHERE id='00000000-0000-4000-8000-000000000003'`);
    assert.equal((await db.query(`SELECT status FROM party_invites WHERE id='00000000-0000-4000-8000-000000000043'`)).rows[0].status,'cancelled','map changes invalidate stale automatic offers');

    await db.query(`INSERT INTO gambit_pages VALUES ('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000003',0)`);
    await assert.rejects(db.query(`INSERT INTO gambit_pages VALUES ('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000003',0)`));
    const duplicateSchema = `${schema}_duplicates`;
    await db.query(`CREATE SCHEMA "${duplicateSchema}"`);
    try {
      await db.query(`SET search_path TO "${duplicateSchema}"`);
      await db.query('CREATE TABLE users(id uuid PRIMARY KEY)');
      await db.query('CREATE TABLE characters(id uuid PRIMARY KEY, "userId" uuid, soul_tokens integer NOT NULL)');
      await db.query('CREATE TABLE gambit_pages(id uuid PRIMARY KEY, "characterId" uuid NOT NULL, "slotIndex" integer NOT NULL)');
      await db.query(`INSERT INTO gambit_pages VALUES ('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000003',0), ('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000003',0)`);
      await assert.rejects(new migration.AccountEntitlements1801300000000().up({query:(sql,args)=>db.query(sql,args)}), /duplicate Gambit slots/);
      assert.equal((await db.query('SELECT count(*)::int AS n FROM gambit_pages')).rows[0].n, 2, 'preflight preserves both pages');
      await db.query('DELETE FROM gambit_pages');
      await db.query(`INSERT INTO characters VALUES ('00000000-0000-4000-8000-000000000030','00000000-0000-4000-8000-000000000031',100),('00000000-0000-4000-8000-000000000032','00000000-0000-4000-8000-000000000031',200)`);
      await assert.rejects(new migration.AccountEntitlements1801300000000().up({query:(sql,args)=>db.query(sql,args)}), /multiple characters per account/);
      assert.equal((await db.query('SELECT count(*)::int AS n FROM characters')).rows[0].n,2,'ambiguous balances are not silently combined or discarded');
    } finally { await db.query(`DROP SCHEMA "${duplicateSchema}" CASCADE`); }
    console.log('account-wallet-migration: passed');
  } finally { await db.query(`DROP SCHEMA "${schema}" CASCADE`); await db.end(); }
})().catch(e => { console.error(e); process.exitCode=1; });
