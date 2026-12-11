const assert=require('node:assert/strict');const {Client}=require('pg');
let rename;try{({paidRename:rename}=require('../dist/apps/api/src/modules/character/account-paid-rename'))}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e}
assert.equal(typeof rename,'function','paid rename must exist');
(async()=>{const db=new Client({host:'/tmp',port:55439,user:process.env.USER,database:'postgres'});await db.connect();const schema=`rename_${process.pid}`;
try{await db.query(`CREATE SCHEMA "${schema}"`);await db.query(`SET search_path TO "${schema}"`);
await db.query('CREATE TABLE users(id uuid PRIMARY KEY,soul_tokens integer NOT NULL)');await db.query('CREATE TABLE characters(id uuid PRIMARY KEY,"userId" uuid NOT NULL,name text UNIQUE NOT NULL,"stateVersion" integer NOT NULL DEFAULT 1)');await db.query('CREATE TABLE account_purchases(user_id uuid,request_id uuid,kind text,PRIMARY KEY(user_id,request_id))');
const u='00000000-0000-4000-8000-000000000001',c='00000000-0000-4000-8000-000000000002',r='00000000-0000-4000-8000-000000000003';await db.query('INSERT INTO users VALUES ($1,50000)',[u]);await db.query(`INSERT INTO characters(id,"userId",name) VALUES($1,$2,'Original'),('00000000-0000-4000-8000-000000000004',$2,'Occupied')`,[c,u]);
const m={query:async(sql,args)=>(await db.query(sql,args)).rows};
for(const name of ['Original','Occupied','a','bad name','Fuck']){await db.query('BEGIN');await assert.rejects(rename(m,c,name,'00000000-0000-4000-8000-000000000005'));await db.query('ROLLBACK')}
assert.equal((await db.query('SELECT soul_tokens FROM users')).rows[0].soul_tokens,50000);
await db.query('BEGIN');await rename(m,c,'NewName',r);await db.query('COMMIT');await db.query('BEGIN');await rename(m,c,'NewName',r);await db.query('COMMIT');
const user=(await db.query('SELECT soul_tokens FROM users')).rows[0],character=(await db.query('SELECT name,"stateVersion" FROM characters WHERE id=$1',[c])).rows[0];assert.equal(user.soul_tokens,25000);assert.equal(character.name,'NewName');assert.equal(character.stateVersion,2);
console.log('account-paid-rename: passed');}finally{await db.query(`DROP SCHEMA "${schema}" CASCADE`);await db.end()}})().catch(e=>{console.error(e);process.exitCode=1});
