const assert=require('node:assert/strict');
const {BattleService}=require('../dist/apps/api/src/modules/battle/battle.service');
const {EncounterClockService}=require('../dist/apps/api/src/modules/battle/encounter-clock.service');
const {rollPreCombatDodge,rollBattleFlee}=require('../dist/apps/api/src/modules/battle/raid');
const {IdleJournalService}=require('../dist/apps/api/src/modules/chat/chat-history.service');
const {Mulberry32,calculateFleeChancePercent,simulateBattleV2Solo,resolveRewards}=require('../../../packages/shared/dist');

const mob=(id,name,extra={})=>({id,name,level:1,hp:30,atk:1,matk:0,def:0,mdefPercent:0,accuracy:1000,evasion:0,critChance:0,atkSpeedTicks:20,moveSpd:0,isAggressive:true,xpReward:1,drops:[],combatStyle:'melee',basicAttackDamageType:'melee',basicAttackRange:0,gambit:[{conditions:[{id:'always'}],action:{id:'attack'}}],damageTakenMultiplier:{melee:1,ranged:1,magic:1},weight:100,...extra});
const items={monsterParts:[{id:'part_a',type:'monster_part'},{id:'part_b',type:'monster_part'}]};
const bandit=mob('mon_bandit','Bandit',{xpReward:100,drops:[{itemId:'part_a',chance:1}]});
const wolf=mob('mon_wolf','Dire Wolf',{xpReward:40,drops:[{itemId:'part_b',chance:1}]});
const xpOf=monster=>resolveRewards({monster,mapId:'map',outcome:'win',items,killIndex:0,seed:'x',characterLevel:1}).xpGain;
assert(xpOf(bandit)>xpOf(wolf)&&xpOf(wolf)>0);
const byId={mon_bandit:bandit,mon_wolf:wolf};
const snapshot={level:1,hp:1000,sp:0,maxHp:1000,maxSp:0,atk:20,matk:0,def:0,mdefPercent:0,accuracy:1000,evasion:0,critChance:0,hpRegenPerTenTicks:0,spRegenPerTenTicks:0,agi:5,dex:5,luk:5,attackSpeed:200,castTimeReduction:0,moveSpeed:120,moveSpeedBase:120,equippedWeaponTypes:[],skills:{},skillDefs:{},statusEffects:[],foodBuffs:[{itemId:'food_bread',hpRegenPerTenTicks:0,spRegenPerTenTicks:0,remainingTicks:7200}]};

function clockDb(){
  let row=null;const manager={query:async(sql,args=[])=>{
    if(sql.startsWith('SELECT *'))return row&&row.ownerId===args[0]&&(!sql.includes('"mapId"=$2')||row.mapId===args[1])?[structuredClone(row)]:[];
    if(sql.startsWith('INSERT')){row={ownerId:args[0],mapId:args[1],searchStartedAt:args[2],dueAt:args[3],seed:args[4],roster:JSON.parse(args[5]),status:'searching'};return [structuredClone(row)];}
    return [];
  }};
  return {manager,transaction:async fn=>fn(manager),row:()=>row,edit:fn=>fn(row)};
}
function setup({chance=100,stance='hunting',principal=bandit}={}){
  const db=clockDb(),queue=[],jobs=[],journal=[];let serial=0;const now=Date.now();
  const food={itemId:'food_bread',hpRegenPerTenTicks:0,spRegenPerTenTicks:0,expiresAt:new Date(now+3600000).toISOString()};
  const character={id:'c',currentMapId:'map',status:'grinding',hpCurrent:1000,spCurrent:0,level:1,str:5,agi:5,dex:5,vit:5,int:5,luk:5,statusEffects:[],diet:[],dietLevels:{},activeGambitPageId:'p',lastGrindStance:stance,encounterCycle:{},gatheringCycle:{progress:0,lastUpdatedAt:new Date(0).toISOString()}};
  const service=Object.create(BattleService.prototype);
  Object.assign(service,{
    encounterClocks:new EncounterClockService(db),
    characterRepo:{findOne:async()=>character,save:async v=>v},
    battleQueueRepo:{create:v=>v,save:async v=>{const saved={id:`b${++serial}`,...v};queue.push(saved);return saved;},findOne:async({where})=>queue.find(b=>b.id===where.id)??null},
    gambitPageRepo:{findOne:async()=>({lines:[{priority:1,conditions:[{id:'foe_nearest'}],action:{id:'attack'}}]})},
    getBattleQueue:async()=>[...queue],discardUnresolvedBattles:async()=>{queue.length=0;},
    mapPresenceService:{countActiveGrinders:async()=>1},equipmentService:{getEquipment:async()=>[]},
    loadCombatantLoadout:async()=>({weaponTypes:[],equipmentStats:{statBonus:{}},skillDefs:{},skills:{}}),
    buildCharacterSnapshot:async()=>structuredClone(snapshot),buildAuthoritativeBattleSnapshot:async()=>({}),buildInventoryMap:async()=>({}),
    getOrCreateKillCounter:async()=>({epoch:0,mapKillCount:0,perMonsterKillCount:{}}),getActiveDietFoodBuffs:()=>[food],
    dataService:{getMapById:id=>({id,type:'grind',monsters:[{monsterId:principal.id,presenceRate:100,raid:{candidates:[{monsterId:'mon_wolf',chance}]}}]}),getMonstersInMap:()=>[principal],getMonsterById:id=>({...byId,[principal.id]:principal})[id],getMonsterSkills:()=>[],getStatusEffects:()=>[],getItems:()=>items,getItemById:id=>items.monsterParts.find(i=>i.id===id)??null,getGlobalItemDrops:()=>({drops:[]}),getWeaponBaseAttackTicks:()=>6},
    bullQueue:{add:async(name,data,options)=>jobs.push({name,data,options})},safePublishQueueUpdated:async()=>{},
    withCharacterQueueLock:async(_id,fn)=>fn(),
    idleJournal:new IdleJournalService({claimJournalKey:async(_id,key)=>!journal.some(r=>r.id===key),appendJournal:async(_id,row)=>journal.push(row)}),
    logger:{log(){},warn(){},debug(){}},
  });
  return {service,queue,jobs,journal,db,character};
}

async function generation(){
  // Menace Hills 3 (2026-12-23): the raider of a Dire Wolf is another Dire Wolf.
  const pack=setup({principal:wolf});await pack.service.queueBattlesLocked('c',1);
  const [both]=pack.queue;
  assert.equal(both.monsterId,'mon_wolf');assert.equal(both.log.header.raidMonsterId,'mon_wolf');assert.equal(both.outcome,'win');
  assert.equal(both.xpGain,2*xpOf(wolf),'XP of both wolves');assert.equal(both.drops.length,2,'each wolf rolls its own drop');
  assert.equal(await pack.service.announceSoloRaid(both.id),true);
  // Two of the same name: the raider is numbered wherever the two are told apart.
  assert.deepEqual(pack.journal.map(r=>r.message),['Dire Wolf 2 joins the fight!']);
  assert.deepEqual(pack.service.foeNames(both),['Dire Wolf','Dire Wolf 2']);

  const plain=setup({chance:0});await plain.service.queueBattlesLocked('c',2);
  assert.equal(plain.queue.length,2);
  assert(plain.queue.every(b=>!b.log.header.raidMonsterId&&b.xpGain===xpOf(bandit)&&b.drops.length===1));
  assert(!('raidMonsterId' in plain.db.row().roster[0]));
  assert(!plain.jobs.some(j=>j.name==='idle-journal-raid'));

  const {service,queue,jobs,journal,db}=setup();await service.queueBattlesLocked('c',2);
  assert.equal(queue.length,2);
  for(const b of queue){
    assert.equal(b.monsterId,'mon_bandit');assert.equal(b.log.header.raidMonsterId,'mon_wolf');assert.equal(b.outcome,'win');
    assert.equal(b.xpGain,xpOf(bandit)+xpOf(wolf),'XP of both');assert.deepEqual(b.drops.map(d=>d.itemId).sort(),['part_a','part_b'],'drops of both');
  }
  // Announced when each fight starts, only while the battle still exists, once.
  const raids=jobs.filter(j=>j.name==='idle-journal-raid');assert.equal(raids.length,2);
  assert(Math.abs(raids[1].options.delay-(queue[1].startAt.getTime()-Date.now()))<1000);
  assert.equal(await service.announceSoloRaid(queue[0].id),true);await service.announceSoloRaid(queue[0].id);
  assert.deepEqual(journal.map(r=>r.message),['A Dire Wolf joins the Bandit!']);
  assert.equal(await service.announceSoloRaid('rebuilt-away'),false);
  await service.idleJournal.raidJoined('c','Broken Sentinel','Arcane Wisp','k');
  assert.equal(journal.at(-1).message,'An Arcane Wisp joins the Broken Sentinel!');

  // A reserved encounter keeps its raider when the queue is rebuilt, whatever the odds say now.
  assert.equal(db.row().roster[0].raidMonsterId,'mon_wolf');
  const reserved={seed:queue[0].seedUsed,start:queue[0].startAt.getTime()};
  service.dataService.getMapById=id=>({id,type:'grind',monsters:[{monsterId:'mon_bandit',raid:{candidates:[{monsterId:'mon_wolf',chance:0}]}}]});
  queue.length=0;await service.queueBattlesLocked('c',2);
  assert.equal(queue[0].seedUsed,reserved.seed);assert.equal(queue[0].startAt.getTime(),reserved.start);
  assert.equal(queue[0].log.header.raidMonsterId,'mon_wolf');assert(!queue[1].log.header.raidMonsterId);
  // A reservation from before raids has no raider and must not gain one.
  service.dataService.getMapById=id=>({id,type:'grind',monsters:[{monsterId:'mon_bandit',raid:{candidates:[{monsterId:'mon_wolf',chance:100}]}}]});
  db.edit(row=>{delete row.roster[0].raidMonsterId;});queue.length=0;await service.queueBattlesLocked('c',1);
  assert(!queue[0].log.header.raidMonsterId);

  // Travel already decided the pair.
  const travel=setup({chance:0});await travel.service.queueTravelEncounter('c','mon_bandit','mon_wolf');
  assert.equal(travel.queue[0].log.header.raidMonsterId,'mon_wolf');
}

function dodges(){
  const seedFor=(want)=>{for(let i=0;;i++){const seed=`d${i}`,a=new Mulberry32(seed).nextPercent(),b=new Mulberry32(`${seed}:raid`).nextPercent();if(want(a,b))return seed;}};
  const chance=calculateFleeChancePercent(100,100,5);
  const main=mob('m','Main',{moveSpd:100}),raider=mob('r','Raider',{moveSpd:100}),passive={...main,isAggressive:false};
  const both=seedFor((a,b)=>a<chance&&b<chance),onlyMain=seedFor((a,b)=>a<chance&&b>=chance),onlyRaider=seedFor((a,b)=>a>=chance&&b<chance);
  assert.equal(rollPreCombatDodge([main,raider],100,5,both).avoided,true);
  assert.equal(rollPreCombatDodge([main,raider],100,5,onlyMain).avoided,false);
  assert.equal(rollPreCombatDodge([main,raider],100,5,onlyRaider).avoided,false);
  assert.equal(rollPreCombatDodge([main],100,5,onlyMain).avoided,true,'without a raider only the old roll counts');
  assert.equal(rollPreCombatDodge([passive,raider],100,5,onlyMain).avoided,false,'an aggressive raider catches you beside a passive monster');
  assert.equal(rollPreCombatDodge([passive,raider],100,5,both).noticed.name,'Raider');
  assert.deepEqual(rollPreCombatDodge([passive],100,5,'x'),{avoided:true,aggressive:false,rolls:[],noticed:passive});
  // Fleeing a fight: same rule; one monster keeps the roll and chance it always had.
  const one=rollBattleFlee([{moveSpeed:100}],100,5,'f');
  assert.equal(one.chance,chance);assert.deepEqual(one.rolls,[new Mulberry32('f').nextPercent()]);
  let wins=0,single=0;for(let i=0;i<4000;i++){const r=rollBattleFlee([{moveSpeed:100},{moveSpeed:100}],100,5,`f${i}`);if(r.escaped)wins++;if(r.rolls[0]<chance)single++;}
  assert(Math.abs(wins/4000-(chance/100)**2)<0.03);assert(Math.abs(single/4000-chance/100)<0.03);
}

async function flee({raiderSpeed,mainDead}){
  const now=Date.now(),page={lines:[]};
  const defs={mon_bandit:{...bandit,moveSpd:0},mon_wolf:{...wolf,moveSpd:raiderSpeed}};
  const hero={...snapshot,luk:500};
  const sim=simulateBattleV2Solo(hero,defs.mon_bandit,page,'flee',{raidMonsterDefinition:{...defs.mon_wolf,moveSpd:0,hp:5000},stopAfterTick:0});
  const input=structuredClone(sim.v2Input);
  if(mainDead)input.actors.find(a=>a.encounterRole==='principal').snapshot.hp=0;
  const c={id:'c',level:1,xp:500,currentMapId:'field',status:'grinding',hpCurrent:1000,spCurrent:0,travelIntent:{kind:'flee',fleeRequested:true,generation:1},consumableCooldowns:{}};
  const b={id:'flee-raid',characterId:'c',monsterId:'mon_bandit',startAt:new Date(now-2000),endAt:new Date(now+60000),resolved:false,tickDurationMs:500,seedUsed:'flee',xpGain:140,startingSnapshot:{snapshot:hero,inventory:{},worldMoveSpd:200,gambitPage:page},log:{...sim.log,header:{...sim.log.header,v2Input:input}}};
  const repo={findOne:async()=>b,save:async x=>x,find:async()=>[],delete:async()=>{}},chars={findOne:async()=>c,save:async x=>x},journal=[];
  const manager={getRepository:e=>e.name==='Character'?chars:e.name==='InventoryItem'?{find:async()=>[]}:repo};repo.manager={transaction:async work=>work(manager)};
  const service=Object.create(BattleService.prototype);
  Object.assign(service,{characterRepo:chars,battleQueueRepo:repo,getBattleQueue:async()=>[b],getBattleById:async()=>b,withCharacterQueueLock:async(_id,work)=>work(),
    dataService:{getItems:()=>({}),getMonsterSkills:()=>[],getStatusEffects:()=>[],getMonsterById:id=>defs[id]},inventoryService:{},equipmentService:{applyPendingEquipmentChanges:async()=>false},mapPresenceService:{countActiveGrinders:async()=>1},
    bullQueue:{add:async()=>{},getJob:async()=>null},idleJournal:{fled:async(_id,name)=>journal.push(name)},safePublishBattleResolved:async()=>{},safePublishQueueUpdated:async()=>{},buildAuthoritativeBattleSnapshot:async()=>({}),scheduleFleeAttempt:async()=>{},
    advanceResourceRegenCheckpoint(){},applyResolvedFoodState(){},logger:{log(){},warn(){},debug(){}}});
  const result=await service.attemptFlee('c',1,b.id);
  return {result,c,b,journal};
}

(async()=>{
  await generation();dodges();
  const chanceFast=calculateFleeChancePercent(200,0,500);assert(chanceFast>=99,`setup: slow monsters are always outrun (${chanceFast})`);
  const away=await flee({raiderSpeed:0});
  assert.equal(away.result,'cancelled');assert.equal(away.c.xp,500,'no reward after fleeing');assert.equal(away.b.cancellationReason,'flee');assert.deepEqual(away.journal,['Bandit and Dire Wolf']);
  const alone=await flee({raiderSpeed:0,mainDead:true});
  assert.equal(alone.result,'cancelled','the raider alone can still be fled');assert.equal(alone.c.xp,500,'nothing for the monster already killed');
  console.log('solo-raid-battles passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
