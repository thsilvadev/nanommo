const assert=require('node:assert/strict');const {EquipmentService}=require('../dist/apps/api/src/modules/equipment/equipment.service');
const svc=Object.create(EquipmentService.prototype);const rows=Array.from({length:50},(_,slotIndex)=>({slotIndex}));
const repo={find:async()=>rows,create:r=>r,save:async r=>rows.push(r)};
const manager={getRepository:()=>repo,query:async()=>[{inventory_extra_slots:5,warehouse_extra_slots:0,gambit_extra_pages:0}]};
(async()=>{await svc.addEquipmentToInventory('char','sword',null,manager);assert.equal(rows.at(-1).slotIndex,50);console.log('expanded-equipment-capacity: passed')})().catch(e=>{console.error(e);process.exitCode=1});
