const assert = require('node:assert/strict');
const { Client } = require('pg');
let debit;
try { ({ debitSoulTokens: debit } = require('../dist/apps/api/src/modules/character/account-wallet')); } catch (err) { if (err.code !== 'MODULE_NOT_FOUND') throw err; }
assert.equal(typeof debit,'function','account debit must exist');
(async()=>{
 const db=new Client({host:'/tmp',port:55439,user:process.env.USER,database:'postgres'});await db.connect();const schema=`debit_test_${process.pid}`;
 try { await db.query(`CREATE SCHEMA "${schema}"`);await db.query(`SET search_path TO "${schema}"`);await db.query('CREATE TABLE users (id uuid PRIMARY KEY, soul_tokens integer NOT NULL)');const id='00000000-0000-4000-8000-000000000001';await db.query('INSERT INTO users VALUES ($1,1000)',[id]);
 const m={query:async(sql,args)=>(await db.query(sql,args)).rows};
 await assert.rejects(debit(m,id,1001)); assert.equal((await db.query('SELECT soul_tokens FROM users')).rows[0].soul_tokens,1000);
 await db.query('BEGIN');assert.equal(await debit(m,id,600),400);await db.query('ROLLBACK');assert.equal((await db.query('SELECT soul_tokens FROM users')).rows[0].soul_tokens,1000);
 assert.equal(await debit(m,id,600),400);await assert.rejects(debit(m,id,600));
 console.log('account-wallet-debit: passed');
 } finally {await db.query(`DROP SCHEMA "${schema}" CASCADE`);await db.end()}
})().catch(e=>{console.error(e);process.exitCode=1});
