const assert = require('node:assert/strict');
const { InventoryService } = require('../dist/apps/api/src/modules/inventory/inventory.service');
const { Character } = require('../dist/apps/api/src/database/entities/character.entity');
const { InventoryItem } = require('../dist/apps/api/src/database/entities/inventory-item.entity');

const definitions = {
  potion: { id:'potion', type:'consumable', stackable:true, maxStack:20 },
  quest_spring_flask: { id:'quest_spring_flask', type:'consumable', stackable:true, maxStack:20, questOnly:true },
  quest_ring: { id:'quest_ring', type:'equipment', stackable:false, maxStack:1 },
  sword: { id:'sword', type:'equipment', stackable:false, maxStack:1 },
};
function harness(initialRows=[], character={id:'c1',currentMapId:'map_town',status:'town',pendingMapTransition:null}) {
  const rows=initialRows.map(row=>({...row,instanceData:row.instanceData??null}));
  const charRepo={findOne:async({where})=>where.id===character.id?character:null,save:async row=>row};
  const repo={
    find:async({where,order}={})=>{let result=rows.filter(row=>Object.entries(where??{}).every(([key,value])=>row[key]===value));if(order?.slotIndex)result.sort((a,b)=>a.slotIndex-b.slotIndex);return result;},
    findOne:async({where}={})=>rows.find(row=>Object.entries(where??{}).every(([key,value])=>row[key]===value))??null,
    save:async row=>{const i=rows.findIndex(old=>old.id===row.id);if(i<0)rows.push(row);else rows[i]={...row};return row;},
    remove:async row=>{const i=rows.findIndex(old=>old.id===row.id);if(i>=0)rows.splice(i,1);return row;},
    create:row=>({...row,id:row.id??`new-${rows.length}`}),
  };
  const manager={getRepository:entity=>entity===Character?charRepo:repo,query:async sql=>sql.includes('inventory_extra_slots')?[{inventory_extra_slots:character.inventoryExtra??0,warehouse_extra_slots:character.warehouseExtra??0,gambit_extra_pages:0}]:[]};
  let transactionTail=Promise.resolve();
  repo.manager={transaction:async fn=>{const prior=transactionTail;let release;transactionTail=new Promise(resolve=>release=resolve);await prior;try{return await fn(manager)}finally{release()}}};
  const data={getMapById:id=>id==='map_town'?{id,type:'town'}:{id,type:'grind'},getItemById:id=>definitions[id]??null};
  return {service:new InventoryService(repo,charRepo,data),rows,character,repo,manager};
}
const row=(id,location,slotIndex,itemId='potion',quantity=5,characterId='c1',instanceData=null)=>({id,characterId,location,slotIndex,itemId,quantity,instanceData});
async function run(){
  let h=harness([row('quest-only','inventory',0,'quest_spring_flask',3)]);
  await assert.rejects(()=>h.service.transferInventoryRow('c1','quest-only','inventory','warehouse'),/Quest-only items/);
  await assert.rejects(()=>h.service.transferToWarehouse('c1','quest_spring_flask',3),/Quest-only items/);
  await assert.rejects(()=>h.service.splitStack('c1','quest-only',1),/Quest-only items/);
  await assert.rejects(()=>h.service.discardStack('c1','quest-only'),/Quest-only items/);
  await assert.rejects(()=>h.service.removeItem('c1','quest_spring_flask',1),/Quest-only items/);
  assert.equal(h.rows[0].quantity,3);
  assert.equal(h.rows[0].location,'inventory');
  h=harness([row('quest-only','warehouse',0,'quest_spring_flask',3)]);
  await h.service.transferInventoryRow('c1','quest-only','warehouse','inventory');
  assert.equal(h.rows[0].location,'inventory','legacy quest-only stacks can be recovered');

  h=harness([row('quest-reward','inventory',0,'quest_ring',1,'c1',{questReward:{questId:'quest-a',marketTradable:false}})]);
  const rewardMoved=await h.service.transferInventoryRow('c1','quest-reward','inventory','warehouse');
  assert.equal(rewardMoved.location,'warehouse','non-player-tradable quest rewards can be stored');
  assert.deepEqual(rewardMoved.instanceData,{questReward:{questId:'quest-a',marketTradable:false}});

  h=harness([row('source','inventory',2,'sword',1,'c1',{rolledAttribute:'STR',rolledValue:4})]);
  const moved=await h.service.transferInventoryRow('c1','source','inventory','warehouse');
  assert.equal(moved.location,'warehouse'); assert.equal(moved.slotIndex,0); assert.deepEqual(moved.instanceData,{rolledAttribute:'STR',rolledValue:4}); assert.equal(h.rows.length,1);

  h=harness([row('mine','inventory',0),row('other','warehouse',0,'potion',5,'c2')]);
  await assert.rejects(()=>h.service.transferInventoryRow('c1','other','warehouse','inventory'),/Source stack not found/);
  assert.equal(h.rows.find(x=>x.id==='other').characterId,'c2');

  h=harness([...Array.from({length:14},(_,i)=>row('w'+i,'warehouse',i,'sword',1)),row('source','inventory',0,'sword',1)]);
  await h.service.transferInventoryRow('c1','source','inventory','warehouse');
  assert.equal(h.rows.find(x=>x.id==='source').slotIndex,14);
  await h.service.transferInventoryRow('c1','source','warehouse','inventory');
  assert.equal(h.rows.find(x=>x.id==='source').location,'inventory');
  h=harness([row('bad','warehouse',15,'sword',1)]);
  await assert.rejects(()=>h.service.transferInventoryRow('c1','bad','warehouse','inventory'),/invalid slot index/);

  h=harness([...Array.from({length:15},(_,i)=>row('w'+i,'warehouse',i,'sword',1)),row('extra','inventory',50,'sword',1)],{id:'c1',currentMapId:'map_town',status:'town',pendingMapTransition:null,inventoryExtra:5,warehouseExtra:5});
  await h.service.transferInventoryRow('c1','extra','inventory','warehouse');
  assert.equal(h.rows.find(x=>x.id==='extra').slotIndex,15,'unlocked warehouse slot is usable');
  await h.service.transferInventoryRow('c1','extra','warehouse','inventory');
  assert.equal(h.rows.find(x=>x.id==='extra').location,'inventory');

  const full=Array.from({length:15},(_,i)=>row('w'+i,'warehouse',i,'sword',1));
  full.push(row('source','inventory',0)); h=harness(full);
  const before=JSON.stringify(h.rows);
  await assert.rejects(()=>h.service.transferInventoryRow('c1','source','inventory','warehouse'),/Warehouse is full/);
  assert.equal(JSON.stringify(h.rows),before,'failed capacity check leaves every source/destination row unchanged');

  h=harness([row('source','inventory',0,'potion',5),row('merge','warehouse',0,'potion',10)]);
  await h.service.transferInventoryRow('c1','source','inventory','warehouse');
  assert.equal(h.rows.length,1); assert.equal(h.rows[0].id,'merge'); assert.equal(h.rows[0].quantity,15);

  h=harness([row('source','inventory',0,'potion',5),row('partial','warehouse',0,'potion',18),...Array.from({length:14},(_,i)=>row('w'+(i+1),'warehouse',i+1,'sword',1))]);
  const noRoom=JSON.stringify(h.rows);
  await assert.rejects(()=>h.service.transferInventoryRow('c1','source','inventory','warehouse'),/Warehouse is full/);
  assert.equal(JSON.stringify(h.rows),noRoom,'insufficient compatible merge room plus no free slot rejects without partial merge');

  h=harness([row('source','inventory',0,'potion',5),row('bad-a','warehouse',0,'sword',1),row('bad-b','warehouse',0,'sword',1)]);
  const collision=JSON.stringify(h.rows);
  await assert.rejects(()=>h.service.transferInventoryRow('c1','source','inventory','warehouse'),/Destination slot layout is invalid/);
  assert.equal(JSON.stringify(h.rows),collision,'duplicate destination slot collision is rejected without source mutation');

  h=harness([row('bad-source','inventory',50,'sword',1)]);
  await assert.rejects(()=>h.service.transferInventoryRow('c1','bad-source','inventory','warehouse'),/invalid slot index/);
  assert.equal(h.rows[0].location,'inventory');

  h=harness([row('source','inventory',0,'potion',5),row('partial','warehouse',0,'potion',18),...Array.from({length:13},(_,i)=>row('w'+(i+1),'warehouse',i+1,'sword',1))]);
  await h.service.transferInventoryRow('c1','source','inventory','warehouse');
  assert.equal(h.rows.find(x=>x.id==='partial').quantity,18,'must not partially merge into an incompatible partial room');
  assert.equal(h.rows.find(x=>x.id==='source').location,'warehouse'); assert.equal(h.rows.find(x=>x.id==='source').slotIndex,14);

  h=harness([row('a','inventory',0,'potion',5),row('b','inventory',1,'potion',5)]);
  await assert.rejects(()=>h.service.transferItem('c1','potion',5,'inventory','warehouse'),/Ambiguous source stack/);
  assert.equal(h.rows.length,2);

  h=harness([row('source','inventory',2,'potion',7),row('target','inventory',5,'potion',18)]);
  await h.service.moveItemToSlot('c1','source',5);
  assert.equal(h.rows.find(x=>x.id==='target').quantity,20,'merge fills the target stack to maxStack');
  assert.equal(h.rows.find(x=>x.id==='source').quantity,5,'overflow remains in the source stack');
  assert.equal(h.rows.find(x=>x.id==='source').slotIndex,2,'overflow remains in the source slot');
  assert.equal(h.rows.find(x=>x.id==='target').slotIndex,5,'target stack keeps its slot');

  h=harness([row('source','inventory',2,'potion',5),row('target','inventory',5,'potion',10)]);
  await h.service.moveItemToSlot('c1','source',5);
  assert.equal(h.rows.length,1,'fully merged source row is removed');
  assert.equal(h.rows[0].id,'target'); assert.equal(h.rows[0].quantity,15);

  h=harness([row('source','inventory',2,'potion',7),row('target','inventory',5,'potion',20)]);
  await h.service.moveItemToSlot('c1','source',5);
  assert.equal(h.rows.find(x=>x.id==='source').slotIndex,2,'a full compatible target does not swap same-item stacks');
  assert.equal(h.rows.find(x=>x.id==='source').quantity,7);
  assert.equal(h.rows.find(x=>x.id==='target').slotIndex,5);

  h=harness([row('source','inventory',0)],{id:'c1',currentMapId:'map_lv_1',status:'grinding',pendingMapTransition:null});
  await assert.rejects(()=>h.service.transferInventoryRow('c1','source','inventory','warehouse'),/settled in Town/);
  assert.equal(h.rows[0].location,'inventory');
  await assert.rejects(()=>h.service.getWarehouse('c1'),/only available while settled in Town/,'Warehouse read is denied outside Town');
  await assert.rejects(()=>h.service.addItem('c1','potion',1,'warehouse'),/only be created by an explicit Storage transfer/,'generic grants cannot write Warehouse directly');
  const pendingCharacter={id:'c1',currentMapId:'map_town',status:'town',pendingMapTransition:{destinationMapId:'map_town',reason:'town_request'}};
  h=harness([row('source','inventory',0)],pendingCharacter);
  await assert.rejects(()=>h.service.getWarehouse('c1'),/only available while settled in Town/,'Warehouse reads are denied while a battle return is pending');
  await assert.rejects(()=>h.service.transferInventoryRow('c1','source','inventory','warehouse'),/settled in Town/,'Warehouse writes are denied while a battle return is pending');
  // Two simultaneous transfer attempts serialize at the Character transaction
  // boundary: exactly one moves the row, the other observes the missing source.
  h=harness([row('race-source','inventory',0,'potion',20)]);
  const race=await Promise.allSettled([
    h.service.transferInventoryRow('c1','race-source','inventory','warehouse'),
    h.service.transferInventoryRow('c1','race-source','inventory','warehouse'),
  ]);
  assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(race.filter(x=>x.status==='rejected').length,1);
  assert.equal(h.rows.reduce((sum,x)=>sum+x.quantity,0),20,'concurrent transfer cannot duplicate or lose quantity');
  assert.equal(h.rows.length,1); assert.equal(h.rows[0].location,'warehouse');

  h=harness([row('source','inventory',0,'potion',6),...Array.from({length:49},(_,i)=>row(`occupied-${i}`,'inventory',i+1,'sword',1))],{id:'c1',inventoryExtra:5});
  await h.service.splitStack('c1','source',2,h.manager);
  assert.ok(h.rows.some(x=>x.id!=='source' && x.itemId==='potion' && x.slotIndex===50),'split can use an unlocked inventory slot');

  h=harness([row('source','inventory',4,'potion',6,'c1',{origin:'original'})]);
  const intent=await h.service.validateQueuedSplit('c1','source',2,h.manager);
  assert.deepEqual(intent,{inventoryItemId:'source',itemId:'potion',quantity:2});
  assert.equal(h.rows.length,1,'submit validation leaves the stack intact');
  const apply=()=>h.service.splitStack('c1',intent.inventoryItemId,intent.quantity,h.manager,intent.itemId);
  h.rows.push(...Array.from({length:49},(_,index)=>row(`drop-${index}`,'inventory',index<4?index:index+1,'sword',1)));
  await assert.rejects(apply,/Inventory is full/);
  assert.equal(h.rows.find(x=>x.id==='source').quantity,6,'a drop that fills the last slot wins over the split');
  h.rows.splice(1);
  h.rows[0].itemId='sword';
  h.rows.push(row('other-stack','inventory',0));
  await assert.rejects(apply,/Inventory stack not found/);
  assert.equal(h.rows[1].quantity,5,'a different row of the right type cannot substitute for the source');
  h.rows[0].itemId='potion';
  h.rows[0].quantity=8;
  await apply();
  assert.equal(h.rows[0].quantity,6,'the same source can receive battle loot before applying');
  assert.deepEqual(h.rows.find(x=>x.slotIndex===1).instanceData,{origin:'original'});

  // Storage arranges itself like the bag, and one never touches the rows of the other.
  h=harness([row('w1','warehouse',0,'potion',15),row('w2','warehouse',3,'potion',9),row('w3','warehouse',5,'sword',1),row('bag','inventory',0,'potion',2)]);
  await h.service.moveItemToSlot('c1','w2',0,'warehouse');
  assert.deepEqual([h.rows.find(x=>x.id==='w1').quantity,h.rows.find(x=>x.id==='w2').quantity],[20,4],'equal stacks join up to the limit');
  await h.service.moveItemToSlot('c1','w3',0,'warehouse');
  assert.deepEqual([h.rows.find(x=>x.id==='w3').slotIndex,h.rows.find(x=>x.id==='w1').slotIndex],[0,5],'different items change places');
  await assert.rejects(()=>h.service.moveItemToSlot('c1','w3',15,'warehouse'),'the 16th slot was not bought');
  await assert.rejects(()=>h.service.moveItemToSlot('c1','bag',1,'warehouse'),'a row of the bag is not in Storage');
  await h.service.sortInventory('c1',['w1','w2','w3'],'warehouse');
  assert.deepEqual(['w1','w2','w3'].map(id=>h.rows.find(x=>x.id===id).slotIndex),[0,1,2]);
  assert.equal(h.rows.find(x=>x.id==='bag').slotIndex,0);

  const capacity = async (rows, quantity, itemId='potion') => h.service.canFitInventoryDrop('c1',itemId,quantity,{query:async()=>[{inventory_extra_slots:0,warehouse_extra_slots:0,gambit_extra_pages:0}],getRepository:()=>({find:async({where})=>rows.filter(row=>Object.entries(where??{}).every(([key,value])=>row[key]===value))})});
  assert.equal(await capacity([row('merge','inventory',0,'potion',15)],5),true,'compatible stack can take the entire drop');
  assert.equal(await capacity([row('partial','inventory',0,'potion',18),...Array.from({length:48},(_,i)=>row('f'+i,'inventory',i+1,'sword',1))],5),true,'insufficient merge space uses one free slot for the whole drop');
  assert.equal(await capacity([row('partial','inventory',0,'potion',18),...Array.from({length:49},(_,i)=>row('f'+i,'inventory',i+1,'sword',1))],5),false,'partial merge without a free slot rejects the whole drop');
  assert.equal(await capacity(Array.from({length:47},(_,i)=>row('f'+i,'inventory',i,'sword',1)),45),true,'a multi-slot drop can split across all required free slots');
  assert.equal(await capacity(Array.from({length:47},(_,i)=>row('f'+i,'inventory',i,'sword',1)),61),false,'drop requiring four slots is rejected when only three remain');
  assert.equal(await capacity(Array.from({length:50},(_,i)=>row('f'+i,'inventory',i,'sword',1)),1,'sword'),false,'a full Inventory rejects non-stackable drops');
  assert.equal(await capacity(Array.from({length:50},(_,i)=>row('warehouse-'+i,'warehouse',i,'sword',1)),1),true,'even a full Warehouse does not consume an Inventory slot');
  console.log('inventory-warehouse-transfer: passed transfer atomicity/concurrency, row isolation, instanceData, merge, free-slot fallback, legacy ambiguity, Town guard and drop-capacity boundary matrix');
}
run().catch(error=>{console.error(error);process.exit(1)});
