const assert = require('node:assert/strict');
const { Client } = require('pg');
let grant;
try { ({ grantIntroTokens: grant } = require('../dist/apps/api/src/modules/character/account-intro-grant')); } catch (err) { if (err.code !== 'MODULE_NOT_FOUND') throw err; }
assert.equal(typeof grant, 'function', 'introductory grant must exist');
(async () => {
  const db = new Client({host:'/tmp', port:55439, user:process.env.USER, database:'postgres'});
  await db.connect();
  const schema = `intro_test_${process.pid}`;
  try {
    await db.query(`CREATE SCHEMA "${schema}"`); await db.query(`SET search_path TO "${schema}"`);
    await db.query('CREATE TABLE users (id uuid PRIMARY KEY, soul_tokens integer NOT NULL DEFAULT 0, intro_tokens_granted boolean NOT NULL DEFAULT false)');
    const id='00000000-0000-4000-8000-000000000001'; await db.query('INSERT INTO users(id) VALUES ($1)',[id]);
    const manager={query:async(sql,args)=>(await db.query(sql,args)).rows};
    await db.query('BEGIN'); await grant(manager,id); await db.query('ROLLBACK');
    assert.equal((await db.query('SELECT soul_tokens FROM users WHERE id=$1',[id])).rows[0].soul_tokens, 0);
    await db.query('BEGIN'); await grant(manager,id); await db.query('COMMIT');
    await grant(manager,id);
    const row=(await db.query('SELECT soul_tokens,intro_tokens_granted FROM users WHERE id=$1',[id])).rows[0];
    assert.equal(row.soul_tokens,1000); assert.equal(row.intro_tokens_granted,true);
    console.log('account-intro-grant: passed');
  } finally { await db.query(`DROP SCHEMA "${schema}" CASCADE`); await db.end(); }
})().catch(e=>{console.error(e);process.exitCode=1});
