const assert=require('node:assert/strict');
const {InventoryService}=require('../dist/apps/api/src/modules/inventory/inventory.service');
const svc=Object.create(InventoryService.prototype);
svc.dataService={getItemById:()=>({id:'ore',stackable:false})};
const rows=Array.from({length:50},(_,slotIndex)=>({itemId:'filled',slotIndex,quantity:1}));
let extra=0;
const manager={getRepository:()=>({find:async()=>rows}),query:async()=>[{inventory_extra_slots:extra,warehouse_extra_slots:0,gambit_extra_pages:0}]};
(async()=>{assert.equal(await svc.canFitInventoryDrop('char','ore',1,manager),false);extra=5;assert.equal(await svc.canFitInventoryDrop('char','ore',1,manager),true);assert.equal(await svc.canFitInventoryDrop('char','ore',6,manager),false);console.log('expanded-drop-capacity: passed')})().catch(e=>{console.error(e);process.exitCode=1});
