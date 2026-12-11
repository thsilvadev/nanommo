const assert = require('node:assert/strict');
const { Client } = require('pg');
let purchase;
try { ({ purchaseExpansion: purchase }=require('../dist/apps/api/src/modules/character/account-expansions')); } catch(e) { if(e.code!=='MODULE_NOT_FOUND')throw e; }
assert.equal(typeof purchase,'function','account expansion purchase must exist');
(async()=>{
 const db=new Client({host:'/tmp',port:55439,user:process.env.USER,database:'postgres'});await db.connect();const schema=`expansion_test_${process.pid}`;
 try {
  await db.query(`CREATE SCHEMA "${schema}"`);await db.query(`SET search_path TO "${schema}"`);
  await db.query('CREATE TABLE users (id uuid PRIMARY KEY, soul_tokens integer NOT NULL, inventory_extra_slots integer NOT NULL DEFAULT 0, warehouse_extra_slots integer NOT NULL DEFAULT 0, gambit_extra_pages integer NOT NULL DEFAULT 0)');
  await db.query('CREATE TABLE characters (id uuid PRIMARY KEY, "userId" uuid NOT NULL, "stateVersion" integer NOT NULL DEFAULT 1)');
  const uid='00000000-0000-4000-8000-000000000001',cid='00000000-0000-4000-8000-000000000002';
  await db.query('INSERT INTO users(id,soul_tokens) VALUES ($1,27000)',[uid]);await db.query('INSERT INTO characters(id,"userId") VALUES ($1,$2)',[cid,uid]);
  await db.query('CREATE TABLE gambit_pages (id uuid PRIMARY KEY, "characterId" uuid NOT NULL, "slotIndex" integer NOT NULL, title text, lines jsonb NOT NULL)');
  await db.query('CREATE TABLE account_purchases (user_id uuid NOT NULL, request_id uuid NOT NULL, kind text NOT NULL, PRIMARY KEY(user_id,request_id))');
  const m={query:async(sql,args)=>(await db.query(sql,args)).rows};
  const requestId='00000000-0000-4000-8000-000000000010';
  await db.query('BEGIN');await purchase(m,cid,'inventory',requestId);await db.query('COMMIT');
  await db.query('BEGIN');await purchase(m,cid,'inventory',requestId);await db.query('COMMIT');
  await db.query('BEGIN');await purchase(m,cid,'warehouse','00000000-0000-4000-8000-000000000011');await db.query('COMMIT');
  await db.query('BEGIN');await purchase(m,cid,'gambit','00000000-0000-4000-8000-000000000012');await db.query('COMMIT');
  let row=(await db.query('SELECT * FROM users')).rows[0];assert.equal(row.soul_tokens,15000);assert.equal(row.inventory_extra_slots,5);assert.equal(row.warehouse_extra_slots,5);assert.equal(row.gambit_extra_pages,1);
  assert.equal((await db.query('SELECT "stateVersion" FROM characters')).rows[0].stateVersion,4,'each successful purchase increments the snapshot revision, retries do not');
  assert.equal((await db.query(`SELECT count(*)::int AS n FROM gambit_pages WHERE "slotIndex"=3`)).rows[0].n,1);
  await db.query('UPDATE users SET inventory_extra_slots=25');await db.query('BEGIN');await assert.rejects(purchase(m,cid,'inventory','00000000-0000-4000-8000-000000000013'));await db.query('ROLLBACK');
  row=(await db.query('SELECT * FROM users')).rows[0];assert.equal(row.soul_tokens,15000);
  await db.query('BEGIN');await purchase(m,cid,'gambit','00000000-0000-4000-8000-000000000016');await db.query('ROLLBACK');row=(await db.query('SELECT * FROM users')).rows[0];assert.equal(row.soul_tokens,15000);assert.equal(row.gambit_extra_pages,1);
  await db.query('UPDATE users SET soul_tokens=5000, inventory_extra_slots=0, warehouse_extra_slots=0');
  const makeClient=async()=>{const c=new Client({host:'/tmp',port:55439,user:process.env.USER,database:'postgres'});await c.connect();await c.query(`SET search_path TO "${schema}"`);return c;};
  const clients=await Promise.all([makeClient(),makeClient()]);
  try {
    const attempts=clients.map(async c=>{await c.query('BEGIN');try{await purchase({query:async(sql,args)=>(await c.query(sql,args)).rows},cid,'inventory',c===clients[0]?'00000000-0000-4000-8000-000000000014':'00000000-0000-4000-8000-000000000015');await c.query('COMMIT');return 'ok';}catch(e){await c.query('ROLLBACK');return 'rejected';}});
    const outcomes=await Promise.all(attempts);assert.deepEqual(outcomes.sort(),['ok','rejected']);
    row=(await db.query('SELECT * FROM users')).rows[0];assert.equal(row.soul_tokens,0);assert.equal(row.inventory_extra_slots,5);
  } finally {await Promise.all(clients.map(c=>c.end()));}
  console.log('account-expansions: passed');
 } finally {await db.query(`DROP SCHEMA "${schema}" CASCADE`);await db.end();}
})().catch(e=>{console.error(e);process.exitCode=1});
