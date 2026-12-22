const assert=require('node:assert/strict');
const {simulateBattleV2Solo,rollRaidMonsterId,composeGroupEncounter,calculateMasteryXpAwards,Mulberry32}=require('../../../packages/shared/dist');

// The roll: exclusive cumulative chances, the same draw the party has always used.
const candidates=[{monsterId:'wolf',chance:5},{monsterId:'bat',chance:0},{monsterId:'bee',chance:10}];
const counts={wolf:0,bat:0,bee:0,none:0};
for(let i=0;i<20000;i++){
  const seed=`roll-${i}`,roll=new Mulberry32(seed).nextPercent();
  const expected=roll<5?'wolf':roll<15?'bee':null,got=rollRaidMonsterId(candidates,seed);
  assert.equal(got,expected);counts[got??'none']++;
}
assert(counts.bat===0&&counts.wolf>800&&counts.wolf<1200&&counts.bee>1800&&counts.bee<2200,JSON.stringify(counts));
assert.equal(rollRaidMonsterId(undefined,'x'),null);
assert.equal(rollRaidMonsterId([{monsterId:'wolf',chance:0}],'x'),null);
const composed=composeGroupEncounter({seed:'s',members:[{characterId:'c',monsterId:'m'}],entries:[{monsterId:'m',raid:{candidates:[{monsterId:'wolf',chance:100}]}}]});
assert.equal(composed[1].monsterId,'wolf');

const hero={characterId:'c',characterName:'Hero',level:10,hp:2000,sp:50,maxHp:2000,maxSp:50,atk:60,matk:1,def:0,mdefPercent:0,accuracy:1000,evasion:0,critChance:0,hpRegenPerTenTicks:0,spRegenPerTenTicks:0,agi:5,dex:5,luk:5,attackSpeed:200,moveSpeed:120,skills:{},skillDefs:{},statusEffects:[],masteryEquipment:[{slot:'mainHand',category:'sword',twoHanded:false},{slot:'offHand',category:'shield',twoHanded:false}]};
const mob=(id,name,hp)=>({id,name,level:5,hp,atk:20,matk:1,def:0,mdefPercent:0,accuracy:1000,evasion:0,critChance:0,atkSpeedTicks:6,moveSpd:80,combatStyle:'melee',basicAttackDamageType:'melee',basicAttackRange:0,gambit:[{conditions:[{id:'always'}],action:{id:'attack'}}]});
const page={lines:[{priority:1,enabled:true,conditions:[{id:'foe_nearest'}],action:{id:'attack'}}]};
const bandit=mob('bandit','Bandit',300),wolf=mob('wolf','Wolf',300);
const policy={oneHandedAction:1,twoHandedAction:2,shieldOnHit:1,runeOnHit:1};

const plain=simulateBattleV2Solo(hero,bandit,page,'seed');
assert(!('raidMonsterId' in plain.log.header)&&!('raidSnapshot' in plain.log.header));
assert(plain.log.events.every(e=>e.actor!=='raid'&&e.target!=='raid'&&!('raid' in e.hpRemaining)&&!('raid' in e.spRemaining)));
assert.equal(plain.v2Input.actors.length,2);
assert.deepEqual(simulateBattleV2Solo(hero,bandit,page,'seed',{raidMonsterDefinition:null}),plain,'no raider: identical result');

const raid=simulateBattleV2Solo(hero,bandit,page,'seed',{raidMonsterDefinition:wolf});
assert.equal(raid.outcome,'win');
assert.equal(raid.log.header.monsterId,'bandit');assert.equal(raid.log.header.raidMonsterId,'wolf');assert.equal(raid.log.header.raidSnapshot.maxHp,300);
assert.deepEqual(raid.v2Input.actors.map(a=>[a.kind,a.encounterRole??null]),[['character',null],['monster','principal'],['monster','raid']]);
const hits=raid.log.events.filter(e=>e.action==='attack'&&e.hit);
assert(hits.some(e=>e.actor==='raid'&&e.target==='character'),'the raider attacks');
assert(hits.some(e=>e.actor==='character'&&e.target==='raid'),'the raider is hit');
const last=raid.log.events.at(-1);assert.equal(last.hpRemaining.monster,0);assert.equal(last.hpRemaining.raid,0);
assert(raid.durationTicks>plain.durationTicks);assert(raid.hpAfter<plain.hpAfter);

// Blows on and from either foe count the same for Mastery.
const awards=calculateMasteryXpAwards(raid.log,policy);
assert.equal(awards.sword,hits.filter(e=>e.actor==='character').length);
assert.equal(awards.shield,hits.filter(e=>e.target==='character').length);

// A checkpoint, replayed from the saved input, lists every foe; one death does not end the battle.
const firstDeath=raid.log.events.find(e=>e.hpRemaining.monster<=0||e.hpRemaining.raid<=0).tick;
const mid=simulateBattleV2Solo(hero,bandit,page,'seed',{persistedInput:raid.v2Input,stopAfterTick:firstDeath+1});
assert.equal(mid.checkpoint.battleEnded,false);
assert.deepEqual(mid.checkpoint.foes.map(f=>f.monsterId),['bandit','wolf']);
assert.equal(mid.checkpoint.foes.filter(f=>f.hp>0).length,1);
assert.equal(mid.checkpoint.monsterHp,mid.checkpoint.foes[0].hp);
// Same species twice: distinct actors.
const twins=simulateBattleV2Solo(hero,bandit,page,'seed',{raidMonsterDefinition:bandit});
assert.equal(new Set(twins.v2Input.actors.map(a=>a.id)).size,3);
console.log('solo-raid-engine passed');
