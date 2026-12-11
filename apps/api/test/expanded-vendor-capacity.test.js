const assert=require('node:assert/strict');
const {TownService}=require('../dist/apps/api/src/modules/town/town.service');
const svc=Object.create(TownService.prototype);svc.item=()=>({id:'ore',stackable:false});
let extra=0;
const manager={getRepository:()=>({find:async()=>[],count:async()=>50}),query:async()=>[{inventory_extra_slots:extra,warehouse_extra_slots:0,gambit_extra_pages:0}]};
(async()=>{assert.equal(await svc.inventoryCapacity(manager,'char','ore',1),false);extra=5;assert.equal(await svc.inventoryCapacity(manager,'char','ore',1),true);console.log('expanded-vendor-capacity: passed')})().catch(e=>{console.error(e);process.exitCode=1});
