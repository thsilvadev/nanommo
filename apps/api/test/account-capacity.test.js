const assert=require('node:assert/strict');
let capacities;
try { ({getAccountCapacities:capacities}=require('../dist/apps/api/src/modules/character/account-capacity')); } catch(e) { if(e.code!=='MODULE_NOT_FOUND')throw e; }
assert.equal(typeof capacities,'function','account capacities must exist');
(async()=>{
 const manager={query:async()=>[{inventory_extra_slots:25,warehouse_extra_slots:15,gambit_extra_pages:22}]};
 assert.deepEqual(await capacities(manager,'character'),{inventory:75,warehouse:30,gambit:25});
 console.log('account-capacity: passed');
})().catch(e=>{console.error(e);process.exitCode=1});
