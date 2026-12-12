const assert=require('node:assert/strict');
const {InventoryService}=require('../dist/apps/api/src/modules/inventory/inventory.service');
const {Character}=require('../dist/apps/api/src/database/entities/character.entity');
const svc=Object.create(InventoryService.prototype);const rows=[];let locked=false,transactions=0,known=false;
const inventory={count:async()=>rows.length,find:async()=>rows,create:r=>r,save:async r=>(rows.push(r),r)};
const chars={findOne:async opts=>{locked=opts.lock?.mode==='pessimistic_write';return {id:'char',userId:'user',knownItemIds:[]}},save:async c=>c};
const manager={getRepository:e=>e===Character?chars:inventory,query:async sql=>{if(sql.includes('knownItemIds'))known=true;return sql.includes('inventory_extra_slots')?[{inventory_extra_slots:0,warehouse_extra_slots:0,gambit_extra_pages:0}]:[]}};
inventory.manager={transaction:async fn=>{transactions++;return fn(manager)},query:manager.query};svc.inventoryItemRepo=inventory;svc.characterRepo=chars;svc.dataService={getItemById:()=>({id:'ore',stackable:false})};
(async()=>{await svc.addItem('char','ore',1);assert.equal(transactions,1);assert.ok(locked,'standalone grants lock the character before selecting a slot');assert.equal(rows.length,1);assert.ok(known,'standalone grant records the item for Gambits');console.log('inventory-grant-lock: passed')})().catch(e=>{console.error(e);process.exitCode=1});
