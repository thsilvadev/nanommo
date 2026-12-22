// A traveler must slip past every aggressive monster of the pair, and the raider reaches the battle.
const assert=require('node:assert/strict');
const {MapService}=require('../dist/apps/api/src/modules/map/map.service');
const {Character}=require('../dist/apps/api/src/database/entities');
const {Mulberry32,calculateFleeChancePercent,calculateWorldMoveSpeed}=require('../../../packages/shared/dist');

async function travel({cycleIndex,chance,principalAggressive=false,raiderAggressive=true}){
  const now=Date.now();
  const defs={mon_a:{id:'mon_a',name:'Arcanist',moveSpd:100,isAggressive:principalAggressive},mon_s:{id:'mon_s',name:'Spider',moveSpd:100,isAggressive:raiderAggressive}};
  const maps={a:{id:'a',type:'grind',coordinates:{x:0,y:0},monsters:[{monsterId:'mon_a',presenceRate:100,raid:{candidates:[{monsterId:'mon_s',chance}]}}]},b:{id:'b',type:'grind',coordinates:{x:1,y:0},monsters:[]}};
  const character={id:'t',currentMapId:'a',status:'grinding',luk:5,agi:5,encounterCycle:{cycleIndex,nextAt:new Date(now-100).toISOString()},
    travelIntent:{kind:'route',destinationMapId:'b',routeMapIds:['a','b'],segmentIndex:0,generation:1,segmentProgress:0,lastAccruedAt:new Date(now-1000).toISOString(),lastDurationSeconds:60}};
  const queued=[],journal=[];
  const service=Object.create(MapService.prototype);
  Object.assign(service,{characterRepo:{manager:{transaction:async fn=>fn({getRepository:e=>e===Character?{findOne:async()=>character,save:async()=>{}}:{find:async()=>[]}})}},
    battleService:{withCharacterQueueLock:async(_id,fn)=>fn(),queueTravelEncounter:async(...args)=>{queued.push(args);return null;}},
    dataService:{getMapById:id=>maps[id]??null,getMaps:()=>Object.values(maps),getMonstersInMap:()=>[{...defs.mon_a,weight:100}],getMonsterById:id=>defs[id],getItemById:()=>null},
    equipmentService:{getEquipment:async()=>[]},mapPresenceService:{countActiveGrinders:async()=>1,syncCharacter:async()=>{}},
    logger:{log(){},warn(){},debug(){},error(){}},enqueueTravelSchedule:async()=>{},bullQueue:{add:async(name,data)=>journal.push([name,data])}});
  await service.advanceTravel('t',1).catch(error=>{if(!queued.length&&!journal.length)throw error;});
  return {queued,journal,character};
}
const roll=(i,suffix)=>new Mulberry32(`t:a:${i}:pre-combat-flee${suffix}`).nextPercent();
const chance=calculateFleeChancePercent(calculateWorldMoveSpeed({luk:5,agi:5},[],[],[]),100,5);
const find=want=>{for(let i=0;i<5000;i++)if(want(roll(i,''),roll(i,':raid')))return i;throw Error('no seed');};
(async()=>{
  const spiderCatches=find((_a,b)=>b>=chance),spiderMissed=find((_a,b)=>b<chance);
  assert.deepEqual((await travel({cycleIndex:spiderCatches,chance:100})).queued,[['t','mon_a','mon_s']],'a passive monster with an aggressive raider starts the fight, against both');
  const away=await travel({cycleIndex:spiderMissed,chance:100});
  assert.equal(away.queued.length,0);assert.equal(away.journal[0][1].monsterName,'Spider','the feed names the one that was after you');
  assert.equal((await travel({cycleIndex:spiderCatches,chance:0})).queued.length,0,'no raider: the passive monster is walked past');
  assert.deepEqual((await travel({cycleIndex:find((a,b)=>a<chance&&b>=chance),chance:0,principalAggressive:true})).queued,[],'no raider: only the old roll counts');
  assert.deepEqual((await travel({cycleIndex:find((a,b)=>a>=chance&&b<chance),chance:100,principalAggressive:true})).queued,[['t','mon_a','mon_s']]);
  assert.deepEqual((await travel({cycleIndex:find((a,b)=>a>=chance),chance:0,principalAggressive:true})).queued,[['t','mon_a',null]]);
  console.log('solo-raid-travel passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
