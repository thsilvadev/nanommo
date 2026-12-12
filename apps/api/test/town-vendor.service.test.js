const assert = require('node:assert/strict');
const { TownService } = require('../dist/apps/api/src/modules/town/town.service');
const { Character } = require('../dist/apps/api/src/database/entities/character.entity');
const { InventoryItem } = require('../dist/apps/api/src/database/entities/inventory-item.entity');

const items = {
  pot_hp_small: { id:'pot_hp_small', name:'Small HP Potion', type:'consumable', stackable:true, maxStack:20, sellPriceToVendor:7 },
  pot_hp_medium: { id:'pot_hp_medium', name:'Medium HP Potion', type:'consumable', stackable:true, maxStack:20, sellPriceToVendor:7 },
  sword: { id:'sword', name:'Test Sword', type:'equipment', stackable:false, sellPriceToVendor:100 },
  quest_spring_flask: { id:'quest_spring_flask', name:'Quest Flask', type:'consumable', stackable:true, maxStack:20, questOnly:true, marketBasePrice:25 },
  quest_ring: { id:'quest_ring', name:'Quest Ring', type:'equipment', stackable:false, marketBasePrice:100 },
};

function harness(character, rows=[]) {
  const state = { character, rows: rows.map(r=>({...r})), savedCharacter:false };
  const managerRepo = (entity) => {
    if (entity === Character) return {
      findOne: async()=>state.character,
      save: async(c)=>{state.character=c;state.savedCharacter=true;return c;},
    };
    return {
      find: async(opts)=>state.rows.filter(r=>r.characterId===opts.where.characterId && r.location===opts.where.location && (!opts.where.itemId || r.itemId===opts.where.itemId)).sort((a,b)=>a.slotIndex-b.slotIndex),
      count: async(opts)=>state.rows.filter(r=>r.characterId===opts.where.characterId && r.location===opts.where.location).length,
      create: (v)=>({...v,id:'new-'+Date.now()}),
      save: async(r)=>{const i=state.rows.findIndex(x=>x.id===r.id);if(i>=0)state.rows[i]={...r};else state.rows.push(r);return r;},
      remove: async(rows)=>{const ids=new Set([rows].flat().map(row=>row.id));state.rows=state.rows.filter(row=>!ids.has(row.id));},
    };
  };
  const manager = { query: async () => [{inventory_extra_slots:0,warehouse_extra_slots:0,gambit_extra_pages:0}], getRepository: managerRepo };
  const characterRepo = { findOne:async()=>state.character, manager:{transaction:async(fn)=>fn(manager),query:manager.query} };
  const inventoryRepo = { find: async(opts)=>state.rows.filter(r=>r.characterId===opts.where.characterId && r.location===opts.where.location), count: async(opts)=>state.rows.filter(r=>r.characterId===opts.where.characterId && r.location===opts.where.location).length };
  const data = {
    getNpcCatalog:()=>({npcs:[]}),
    getMapById:(id)=>id==='map_town'?{id,type:'town',npcIds:['william']}:{id,type:'grind'},
    getNpcVendor:()=>({id:'william',name:'William',type:'vendor',location:'town',buysAnyItem:true,buyRatePercent:40,sellStock:[{itemId:'pot_hp_small',price:15,infiniteStock:true},{itemId:'pot_hp_medium',price:40,infiniteStock:true}]}),
    getItemById:(id)=>items[id]||null,
  };
  return {service:new TownService(characterRepo,inventoryRepo,data),state};
}

async function run(){
  let {service,state}=harness({id:'c1',status:'town',currentMapId:'map_town',pendingMapTransition:null,gold:100});
  const stock=await service.getVendorStock('c1','william');
  assert.equal(stock.length,2);
  assert.equal(stock[0].buyPrice,15);

  await service.buyFromVendor('c1','william','pot_hp_small',2);
  assert.equal(state.character.gold,70);
  assert.equal(state.rows.find(r=>r.itemId==='pot_hp_small').quantity,2);

  await service.sellToVendor('c1','william','pot_hp_small',1);
  assert.equal(state.character.gold,72);
  assert.equal(state.rows.find(r=>r.itemId==='pot_hp_small').quantity,1);

  const questVendor = harness({id:'quest-seller',status:'town',currentMapId:'map_town',pendingMapTransition:null,gold:0},[
    {id:'quest-flask-row',characterId:'quest-seller',location:'inventory',slotIndex:0,itemId:'quest_spring_flask',quantity:2,instanceData:{questInstanceId:'quest-instance'}},
    {id:'quest-ring-row',characterId:'quest-seller',location:'inventory',slotIndex:1,itemId:'quest_ring',quantity:1,instanceData:{questReward:{questId:'quest-a',marketTradable:false}}},
  ]);
  const questOnlyQuote = await questVendor.service.getVendorQuote('quest-seller','william','quest_spring_flask');
  assert.equal(questOnlyQuote.sellPrice,null,'quest-only items have no NPC sale quote');
  await assert.rejects(() => questVendor.service.sellToVendor('quest-seller','william','quest_spring_flask',1,'quest-flask-row'), /quest.only/i);
  await assert.rejects(() => questVendor.service.sellStacks('quest-seller','william',questVendor.state.rows,40), /quest.only/i);
  assert.equal(questVendor.state.character.gold,0);
  assert.equal(questVendor.state.rows.find(r=>r.id==='quest-flask-row').quantity,2);
  await questVendor.service.sellToVendor('quest-seller','william','quest_ring',1,'quest-ring-row');
  assert.equal(questVendor.state.character.gold,40,'quest-reward equipment can be sold to an NPC vendor');
  assert.equal(questVendor.state.rows.some(r=>r.id==='quest-ring-row'),false);

  await assert.rejects(()=>service.buyFromVendor('c1','william','pot_hp_small',7),/Not enough gold/);
  assert.equal(state.character.gold,72);

  await assert.rejects(()=>service.buyFromVendor('c1','william','pot_hp_medium',0),/positive integer/);
  await assert.rejects(()=>service.buyFromVendor('c1','william','pot_hp_medium',-1),/positive integer/);
  await assert.rejects(()=>service.buyFromVendor('c1','william','sword',1),/Item is not sold/);

  ({service,state}=harness({id:'c-stack',status:'town',currentMapId:'map_town',pendingMapTransition:null,gold:0},[
    {id:'honey-20',characterId:'c-stack',location:'inventory',slotIndex:0,itemId:'pot_hp_small',quantity:20},
    {id:'honey-18',characterId:'c-stack',location:'inventory',slotIndex:1,itemId:'pot_hp_small',quantity:18},
  ]));
  await service.sellToVendor('c-stack','william','pot_hp_small',15,'honey-20');
  assert.equal(state.rows.find(r=>r.id==='honey-20').quantity,5,'sale must remove only from the selected 20-unit stack');
  assert.equal(state.rows.find(r=>r.id==='honey-18').quantity,18,'same-item stacks must remain untouched');
  await assert.rejects(()=>service.sellToVendor('c-stack','william','pot_hp_small',6,'honey-20'),/exceeds the selected stack/);
  assert.equal(state.rows.find(r=>r.id==='honey-20').quantity,5,'rejected overdraw must not mutate source stack');
  assert.equal(state.character.gold,30,'gold changes only for successful selected-stack sale');


  const saleCharacter = { id:'bulk', status:'town', currentMapId:'map_town', pendingMapTransition:null, gold:5 };
  const potion = { id:'potion', characterId:'bulk', location:'inventory', slotIndex:0, itemId:'pot_hp_small', quantity:10 };
  const sword = { id:'blade', characterId:'bulk', location:'inventory', slotIndex:1, itemId:'sword', quantity:1, instanceData:{ refineLevel:1 } };
  ({service,state}=harness(saleCharacter,[potion,sword,{...potion,id:'same-kind',slotIndex:2,quantity:3}]));
  await assert.rejects(() => service.sellStacks('bulk','william',[potion,{...sword,instanceData:{refineLevel:0}}],60), /stack changed/);
  await assert.rejects(() => service.sellStacks('bulk','william',Array.from({length:13},(_,i)=>({...potion,id:'row-'+i})),60), /1 and 12/);
  await assert.rejects(() => service.sellStacks('bulk','william',[potion,potion],40), /different stacks/);
  await assert.rejects(() => service.sellStacks('bulk','william',[potion,sword],62), /total changed/);
  state.character.cookingSession = { ingredients:[{itemId:'pot_hp_small',quantity:4}] };
  await assert.rejects(() => service.sellStacks('bulk','william',[potion,sword],60), /reserved/);
  assert.equal(state.rows.length,3);
  assert.equal(state.character.gold,5);
  state.character.cookingSession = null;
  const sale = await service.sellStacks('bulk','william',[potion,sword],60);
  assert.equal(sale.goldReceived,60);
  assert.equal(state.character.gold,65);
  assert.deepEqual(state.rows.map(row=>row.id), ['same-kind']);
  await assert.rejects(() => service.sellStacks('bulk','william',[potion,sword],60), /stack changed/);
  assert.equal(state.character.gold,65,'retry cannot credit a second sale');

  ({service,state}=harness({id:'c2',status:'grinding',currentMapId:'map_green_grounds',pendingMapTransition:null,gold:100},[{id:'i1',characterId:'c2',location:'inventory',slotIndex:0,itemId:'pot_hp_small',quantity:2}]));
  await assert.rejects(()=>service.sellToVendor('c2','william','pot_hp_small',1),/only available in Town/);
  await assert.rejects(()=>service.getVendorStock('c2','william'),/only available in Town/);
  await assert.rejects(()=>service.getWarehouse('c2'),/only available in Town/);
  await assert.rejects(()=>service.getWarehouseCapacity('c2'),/only available in Town/);
  assert.equal(state.rows[0].quantity,2);

  ({service,state}=harness({id:'c3',status:'town',currentMapId:'map_town',pendingMapTransition:null,gold:100},Array.from({length:50},(_,i)=>({id:'i'+i,characterId:'c3',location:'inventory',slotIndex:i,itemId:'other',quantity:1}))));
  await assert.rejects(()=>service.buyFromVendor('c3','william','pot_hp_small',1),/Inventory is full/);
  assert.equal(state.character.gold,100);

  console.log('town-vendor.service.test.js: vendor transactions, source-stack-scoped sales, reservation/ownership checks and Town guards passed');
}
run().catch(err=>{console.error(err);process.exit(1);});
