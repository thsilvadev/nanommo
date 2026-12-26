const assert = require('node:assert/strict');
const { replayBattleV2, resolveRankScaledSkill } = require('../../../packages/shared/dist');
const catalog = require('../../../skill_trees.json').trees;
for (const [id,ticks] of [['fire_ball',10],['fire_blast',16],['wisp_flow',12]]) {
  const skill = Object.values(catalog).flat().find(s=>s.id===id);
  assert.equal(skill.baseCastTicks,ticks,id);
}
const heaven=catalog.rod.find(s=>s.id==='light_of_heaven');
for(let rank=1;rank<=5;rank++) { const def=resolveRankScaledSkill(heaven,rank);assert.equal(def.spCost,30*rank);assert.equal(def.cooldownTicks,0);assert.equal(def.baseCastTicks,3+rank,'2/2.5/3/3.5/4 s'); }
assert.equal(heaven.node,1);assert.equal(heaven.prerequisite,null);
assert.deepEqual(catalog.rod.find(s=>s.id==='wisp_flow').prerequisite,{skillId:'light_of_heaven',rank:1});
function damage(effect,matk=50) {
 const def={target:'foe',ranged:true,maxRange:10,baseCastTicks:0,spCost:5,masteryRank:3,damageType:'magical',effect};
 const base={level:1,hp:10000,maxHp:10000,sp:50,maxSp:50,atk:0,matk,def:0,mdefPercent:0,accuracy:100,evasion:0,critChance:0,agi:5,dex:5,hpRegenPerTenTicks:0,spRegenPerTenTicks:0};
 const input={version:2,seed:'balance',tickDurationMs:500,definitions:{},actors:[{id:'a',team:'a',kind:'character',position:{row:5,column:4},snapshot:{...base,skills:{wisp:true},skillDefs:{wisp:def}},inventory:{},gambits:{lines:[{conditions:[{id:'always'}],action:{id:'use_skill',params:{skillId:'wisp'}}}]}},{id:'b',team:'b',kind:'monster',position:{row:5,column:5},snapshot:base,inventory:{},gambits:[]}]};
 return replayBattleV2(input,0).events.find(e=>e.action==='use_skill').payload.damage;
}
const effect=catalog.rod.find(s=>s.id==='wisp_flow').effect;
assert.equal(damage(effect),damage({type:'magic_damage',flatPerRank:20},25),'new wisp uses half MATK and no SP bonus');
assert.equal(damage({type:'magic_damage_light_wisp'}),damage({type:'magic_damage',flatPerRank:25},60),'legacy snapshots keep pre-cost SP bonus');
console.log('rod-staff-balance: passed');
(async()=>{
 const { ResetRodMasteryRanks1800900000000:Migration }=require('../dist/apps/api/src/database/migrations/1800900000000-ResetRodMasteryRanks');
 const queries=[];await new Migration().up({query:async sql=>queries.push(sql)});
 assert.equal(queries.length,2);
 assert.match(queries[0],/resolved = false AND "startAt" > CURRENT_TIMESTAMP/);
 assert.match(queries[1],/WHERE "weaponType" = 'rod'/);
 assert(!queries[1].includes('"xp"')&&!queries[1].includes('"level"'));
 await assert.rejects(new Migration().down(),/irreversible/);
 console.log('rod migration: scoped, forward-only, no live database used');
})().catch(e=>{console.error(e);process.exitCode=1});
