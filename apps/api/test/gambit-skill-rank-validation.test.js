const assert=require('node:assert/strict');
const {GambitService}=require('../dist/apps/api/src/modules/gambit/gambit.service');
const catalog=require('../../../skill_trees.json'),gambits=require('../../../gambit_catalog.json');
let reads=0;
const manager={getRepository:()=>({findBy:async({characterId})=>{reads++;return characterId==='owner'?[{weaponType:'rod',skillRanks:{light_of_heaven:3}}]:[];}})};
const service=new GambitService({}, {manager}, {getSkillTrees:()=>catalog,getGambitCatalog:()=>gambits,getItems:()=>({})}, {});
const line=rank=>[{conditions:[{id:'self_hp',params:{comparator:'gt',unit:'value',value:0}}],action:{id:'use_skill',params:{skillId:'light_of_heaven',...(rank===undefined?{}:{skillRank:rank})}}}];
(async()=>{
 for(const rank of [0,4,6,-1,1.5,'1',null])await assert.rejects(service.assertValidGambitPage(line(rank),'owner',manager),undefined,'invalid rank '+rank);
 await service.assertValidGambitPage(line(1),'owner',manager);await service.assertValidGambitPage(line(3),'owner',manager);
 await assert.rejects(service.assertValidGambitPage(line(1),'other',manager),'cannot borrow another character mastery');
 const before=reads;await service.assertValidGambitPage(line(undefined),'owner',manager);assert.equal(reads,before,'legacy missing rank needs no mastery lookup');
 const inline=line(2);inline[0].action={id:'use_skill',skillId:'light_of_heaven',skillRank:2};await service.assertValidGambitPage(inline,'owner',manager);
 console.log('gambit-skill-rank-validation: passed');
})().catch(e=>{console.error(e);process.exitCode=1});
