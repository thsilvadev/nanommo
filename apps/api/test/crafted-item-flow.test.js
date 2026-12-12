const assert=require('node:assert/strict');
const {InventoryService}=require('../dist/apps/api/src/modules/inventory/inventory.service');
const {TownService}=require('../dist/apps/api/src/modules/town/town.service');
const {MarketService}=require('../dist/apps/api/src/modules/market/market.service');
const {MailService}=require('../dist/apps/api/src/modules/mail/mail.service');
const items=require('../../../items.json');
const definitions=Object.values(items).filter(Array.isArray).flat();
const data={getItemById:id=>definitions.find(i=>i.id===id),getNpcVendor:()=>require('../../../npc_vendor.json'),getNpcCatalog:()=>require('../../../npc_catalog.json'),getMapById:()=>({type:'town'}),getBlacksmithRecipes:()=>require('../../../blacksmith_recipes.json')};
const origin={origin:'crafted',craftedRecipeId:'bronze_ingot',npcSellValueAtCraft:27};
const characters=['seller','buyer'].map(id=>({id,name:id,status:'town',currentMapId:'map_town',pendingMapTransition:null,gold:10000,knownItemIds:[]}));
const bags=[{id:'made',characterId:'seller',itemId:'mat_bronze_ingot',location:'inventory',slotIndex:0,quantity:8,instanceData:origin},{id:'drop',characterId:'buyer',itemId:'mat_bronze_ingot',location:'inventory',slotIndex:0,quantity:10,instanceData:null}];
const stores={Character:characters,InventoryItem:bags,MarketOrder:[],MarketDeal:[],MailMessage:[]};let serial=0;
const matches = (row, where) => Object.entries(where ?? {}).every(([key, value]) =>
  value?.type === 'lessThan' ? row[key] < value.value : row[key] === value);
const repos=Object.fromEntries(Object.entries(stores).map(([name,rows])=>[name,{
 find:async({where,order}={})=>rows.filter(r=>matches(r,where)).sort((a,b)=>order?.slotIndex?a.slotIndex-b.slotIndex:0),
 findOne:async({where}={})=>rows.find(r=>matches(r,where))??null,
 count:async({where}={})=>rows.filter(r=>matches(r,where)).length,
 create:r=>({id:'new-'+(++serial),...r}),save:async r=>{if(!rows.includes(r))rows.push(r);return r;},remove:async r=>rows.splice(rows.indexOf(r),1)
}]));
const query=async (sql,args)=>sql.includes('inventory_extra_slots')?[{inventory_extra_slots:characters.find(c=>c.id===args?.[0])?.inventoryExtra??0,warehouse_extra_slots:0,gambit_extra_pages:0}]:[];
const manager={getRepository:e=>repos[e.name],query};const db={transaction:async work=>work(manager),query};
repos.InventoryItem.manager=db;repos.Character.manager=db;
const battle={withCharacterQueueLock:async(_id,work)=>work(),runFutureCombatMutation:async(_id,work)=>work(),publishItemsObtained:async()=>{}};
const gateway={publishItemsObtained:async()=>{},publishMailNewItem:async()=>{}};
(async()=>{
 const inv=new InventoryService(repos.InventoryItem,repos.Character,data);
 await inv.splitStack('seller','made',3);
 let split=bags.find(r=>r.characterId==='seller'&&r.id!=='made');assert.deepEqual(split.instanceData,origin);
 await inv.transferInventoryRow('seller',split.id,'inventory','warehouse');
 await inv.transferInventoryRow('seller',split.id,'warehouse','inventory');assert.deepEqual(split.instanceData,origin);
 await inv.splitStack('seller','made',3); split=bags.find(r=>r.characterId==='seller'&&r.id!=='made');
 const mail=new MailService(data,db,battle,gateway);
 const market=new MarketService(repos.MarketOrder,repos.MarketDeal,repos.InventoryItem,repos.Character,data,battle,mail,db,{publish:async()=>{}},gateway,{announceMarketListing:async()=>{}});
 const {order}=await market.placeSellOrder('seller','mat_bronze_ingot',3,100,{origin:'drop',npcSellValueAtCraft:999999},split.id);
 assert.deepEqual(order.itemInstanceData,origin,'client metadata is ignored');
 await market.purchaseOrder('buyer',order.id,3);
 const delivered=stores.MailMessage.find(m=>m.recipientCharacterId==='buyer');assert.deepEqual(delivered.itemInstanceData,origin);
 await mail.collectAttachments('buyer',delivered.id);
 assert.equal(bags.find(r=>r.id==='drop').quantity,10,'crafted attachment must not merge into dropped stack');
 const collected=bags.find(r=>r.characterId==='buyer'&&r.id!=='drop');assert.deepEqual(collected.instanceData,origin);
 await assert.rejects(()=>mail.collectAttachments('buyer',delivered.id),/already been collected/);
 const town=new TownService(repos.Character,repos.InventoryItem,data,inv,{},battle,{});
 const payout=await town.sellToVendor('buyer','william','mat_bronze_ingot',3,collected.id);assert.equal(payout.goldReceived,81);

 const breadOrigin = { origin: 'crafted', craftedRecipeId: 'bread', npcSellValueAtCraft: 0 };
 const bread = { id: 'crafted-bread', characterId: 'seller', location: 'inventory', itemId: 'food_bread', quantity: 10, slotIndex: 7, instanceData: breadOrigin };
 bags.push(bread);
 const { order: breadListing } = await market.placeSellOrder('seller', bread.itemId, bread.quantity, 100, undefined, bread.id);
 await market.purchaseOrder('buyer', breadListing.id, 3);
 breadListing.expiresAt = new Date(0);
 assert.equal(await market.expireOrders(), 1);
 assert.equal(breadListing.status, 'expired');
 assert.equal(breadListing.escrowedItemQuantity, 0);
 const expiredBread = stores.MailMessage.find(m => m.sourceKey === `market-order-return:${breadListing.id}`);
 assert.equal(expiredBread.subject, 'Market listing expired');
 assert.equal(expiredBread.quantity, 7);
 assert.deepEqual(expiredBread.itemInstanceData, breadOrigin);
 await mail.collectAttachments('seller', expiredBread.id);
 const [returnedBread] = bags.filter(row => row.characterId === 'seller' && row.itemId === bread.itemId);
 assert.equal(returnedBread.quantity, 7);
 assert.deepEqual(returnedBread.instanceData, breadOrigin);
 assert.equal(await market.expireOrders(), 0, 'expiration retries must not mail the remainder again');

 const legacyBread = { ...bread, id: 'legacy-bread', instanceData: null };
 bags.push(legacyBread);
 const { order: legacyListing } = await market.placeSellOrder('seller', legacyBread.itemId, legacyBread.quantity, 100, undefined, legacyBread.id);
 await market.cancelOrder(legacyListing.id, 'seller');
 const cancelledBread = stores.MailMessage.find(m => m.sourceKey === `market-order-return:${legacyListing.id}`);
 assert.equal(cancelledBread.subject, 'Market listing cancelled');
 assert.equal(cancelledBread.quantity, 10);
 assert.equal(cancelledBread.itemInstanceData, null);
 await mail.collectAttachments('seller', cancelledBread.id);
 const sellerBread = bags.filter(row => row.characterId === 'seller' && row.itemId === bread.itemId);
 assert.deepEqual(sellerBread.map(row => [row.quantity, row.instanceData]), [[7, breadOrigin], [10, null]]);
 await inv.consumeFood('seller', bread.itemId, manager, true, false, Date.now(), sellerBread[1].id);
 assert.deepEqual(sellerBread.map(row => row.quantity), [7, 9], 'using Bread consumes the selected stack and keeps the other stack intact');

 const recipe=require('../../../blacksmith_recipes.json').recipes.find(r=>r.id==='bronze_ingot');
 const {recipeVersion}=require('../dist/apps/api/src/modules/town/recipe-version');
 characters.find(c=>c.id==='buyer').craftingSession={id:'batch',profession:'blacksmith',recipeId:recipe.id,recipeVersion:recipeVersion(recipe),quantity:1,outputItemId:recipe.outputItemId,ingredients:recipe.ingredients};
 for(const [itemId,quantity,instanceData] of [['mat_bronze_ore',20,null],['mat_coal',20,null],['mat_bronze_ingot',1,origin]])bags.push({id:'bag-'+(++serial),characterId:'buyer',itemId,quantity,instanceData,location:'inventory',slotIndex:bags.filter(r=>r.characterId==='buyer').length});
 while(bags.filter(r=>r.characterId==='buyer').length<50)bags.push({id:'filler-'+(++serial),characterId:'buyer',itemId:'equip_sword_t1',quantity:1,location:'inventory',slotIndex:bags.filter(r=>r.characterId==='buyer').length});
 const compatibleMail=await mail.sendSystemMail('buyer','Merge', '', undefined,{itemId:'mat_bronze_ingot',quantity:1,itemInstanceData:origin});
 await mail.collectAttachments('buyer',compatibleMail.id);
 assert.equal(bags.filter(r=>r.characterId==='buyer').length,50,'full inventory accepts a compatible attachment when the remaining craft still fits');
 characters.find(c=>c.id==='buyer').inventoryExtra=5;
 characters.find(c=>c.id==='buyer').craftingSession=null;
 const expandedMail=await mail.sendSystemMail('buyer','Extra', '', undefined,{itemId:'equip_sword_t1',quantity:1});
 await mail.collectAttachments('buyer',expandedMail.id);
 assert.ok(bags.some(r=>r.characterId==='buyer' && r.slotIndex===50),'mail collects into purchased slot');
 const pricing = require('../dist/apps/api/src/modules/town/npc-price-policy');
 assert.equal(pricing.instanceNpcPayment(data, 'food_bread', breadOrigin), 2, 'cooked Bread keeps the catalogue price');
 assert.equal(pricing.instanceNpcPayment(data, 'food_bread', null), 2, 'legacy lots use the same price');
 console.log('Market purchase, expiry and cancellation preserved stack quantity and origin through Mail collection');
})().catch(e=>{console.error(e);process.exitCode=1});
