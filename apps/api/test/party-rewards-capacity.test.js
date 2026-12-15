const assert=require('node:assert/strict');
const {SharedBattleService}=require('../dist/apps/api/src/modules/party/shared-battle.service');
const service=Object.create(SharedBattleService.prototype);
const actor={id:'a',kind:'character',team:'a',inventory:{},snapshot:{level:1,maxHp:100,maxSp:100,masteryEquipment:[]}};
const monster={id:'monster:a:0',kind:'monster',team:'b',definitionId:'mob'};
const row={id:'battle',state:'started',mapId:'field',seed:'seed',revision:1,startAt:new Date(0),endAt:new Date(1000),snapshot:{actors:[actor,monster]},log:{outcome:'win',durationTicks:2,events:[],actorsAfter:{a:{hp:100,sp:100,inventory:{},statusEffects:[],cooldowns:{},foodBuffs:[]}}},result:{roster:[]}};
const events=[],results=[];
const character={id:'a',hpCurrent:100,spCurrent:100,level:1,xp:0,dietLevels:{},knownItemIds:[]};
const repo={save:async value=>value,findOneBy:async()=>null,findOneByOrFail:async()=>character};
let queuedSplit;
const settledActions=[];
const manager={getRepository:()=>repo,query:async(sql,args)=>{
 if(sql.startsWith('SELECT * FROM shared_battles'))return [row];
 if(sql.startsWith('INSERT INTO party_outbox'))events.push({event:args[2],payload:JSON.parse(args[3])});
 if(sql.startsWith('UPDATE shared_battle_participants'))results.push(JSON.parse(args[2]));
 if(sql.startsWith('SELECT * FROM character_action_intents')&&queuedSplit)return [queuedSplit];
 if(sql.startsWith('UPDATE character_action_intents'))settledActions.push({sql,result:JSON.parse(args[1])});
 return [];
}};
Object.assign(service,{data:{getMonsterById:()=>({id:'mob',xpReward:0,level:1,drops:[{itemId:'loot',chance:1}]}),getItems:()=>({}),getGlobalItemDrops:()=>({drops:[]})},inventory:{canFitInventoryDrop:async()=>false,addItem:async()=>{throw Error('full inventory received loot')}},quests:{recordBattleVictory:async()=>{}}});
(async()=>{
 const ctx={party:{id:'p',mapId:'field'},characters:[character],manager,now:1000};
 await service.resolve(ctx,row,async()=>{});
 assert.deepEqual(results[0].drops,[],'participant result must omit items discarded by capacity');
 assert.deepEqual(events.find(x=>x.event==='battle:resolved').payload.drops,[],'outbox must report only granted loot');

 row.snapshot.rewardSnapshot={monsters:{mob:{id:'mob',xpReward:0,level:1,drops:[{itemId:'loot',chance:100}]}},items:{},globalItemDrops:[]};
 queuedSplit={id:'split-1',characterId:'a',kind:'split_stack',payload:{inventoryItemId:'source',itemId:'potion',quantity:1}};
 let lootGranted=false;
 service.logger={warn:()=>{}};
 service.inventory={
  canFitInventoryDrop:async()=>true,
  addItem:async()=>{lootGranted=true;},
  splitStack:async(...args)=>{
   assert.equal(lootGranted,true,'party loot must be granted before the pending split applies');
   assert.deepEqual(args,['a','source',1,manager,'potion']);
   throw new Error('Inventory is full');
  },
 };
 await service.resolve(ctx,row,async()=>{});
 assert.match(settledActions[0].sql,/status='failed'/);
 assert.deepEqual(settledActions[0].result,{message:'Inventory is full'});
 assert.deepEqual(events.find(x=>x.event==='party:actionUpdated').payload,{refresh:true,id:'split-1',splitFailure:'Inventory is full'});
 assert.equal(events.some(event => event.event === 'character:died'), false);
 queuedSplit = undefined;
 character.xp = 17;
 character.savedTownMapId = 'map_town';
 service.data.getXpToNextLevel = () => 100;
 row.log.outcome = 'loss';
 row.log.actorsAfter.a.hp = 0;
 await service.resolve(ctx,row,async()=>{});
 const death = events.find(event => event.event === 'character:died');
 assert.equal(death.payload.deathLog.xpLoss, 2);
 assert.equal(death.payload.deathLog.respawnTownId, 'map_town');
 assert.equal(character.xp, 15);
 console.log('party-rewards-capacity passed');
})().catch(e=>{console.error(e);process.exitCode=1});
