const assert=require('node:assert/strict');
const {InventoryService}=require('../dist/apps/api/src/modules/inventory/inventory.service');
const svc=Object.create(InventoryService.prototype);
const rows=Array.from({length:50},(_,slotIndex)=>({slotIndex}));
const m={getRepository:()=>({find:async()=>rows,count:async()=>rows.length}),query:async()=>[{inventory_extra_slots:5,warehouse_extra_slots:10,gambit_extra_pages:0}]};
(async()=>{assert.equal(await svc.getFreeSlots('char','inventory',m),5);assert.equal(await svc.getNextSlot('char','inventory',m),50);console.log('expanded-inventory-slots: passed')})().catch(e=>{console.error(e);process.exitCode=1});
