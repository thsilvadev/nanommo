const assert=require('node:assert/strict');
const {SharedBattleService}=require('../dist/apps/api/src/modules/party/shared-battle.service');
(async()=>{
 const service=Object.create(SharedBattleService.prototype);
 const ctx={now:5000,manager:{query:async()=>[{id:'battle',startAt:new Date(0),endAt:new Date(5000),log:{durationTicks:10}}]}};
 await assert.rejects(()=>service.flee(ctx,'leader',async()=>{}),/already ended/i,'finished battle must resolve rewards instead of accepting a late FLEE');
 console.log('party-flee-boundary: finished encounter cannot be converted to flee');

 // ---- a hidden party still contests its flee ------------------------------------------
 const statuses=Object.fromEntries(require('../../../status_effects.json').statusEffects.map(s=>[s.id,s]));
 const hidden=[{type:'invisible',appliedAtTick:0,expiresAtTick:1000}];
 /** How often the party gets away: members against foes (81 of Move Speed), each with its state at that moment. */
 const rate=async(members,foes)=>{
  const one=Object.create(SharedBattleService.prototype);Object.assign(one,{resolve:async()=>true,event:async()=>{}});
  const at={now:1000,manager:{getRepository:()=>({save:async x=>x})}};let escaped=0;const tries=1000;
  for(let i=0;i<tries;i++){
   const row={id:'b',seed:`hidden:${i}`,snapshot:{definitions:{statuses},actors:[...members.map(m=>({id:m.id,team:'a',snapshot:{moveSpeed:m.speed,luk:5}})),...foes.map(f=>({id:f.id,team:'b',snapshot:{moveSpeed:81}}))]}};
   const state={actorsAfter:Object.fromEntries([...members,...foes].map(u=>[u.id,{hp:u.hp??10,statusEffects:u.statusEffects??[],targetId:u.targetId,escaped:u.escaped,position:u.position}]))};
   if(await one.attemptFlee(at,row,state,{id:members[0].id,fleeAttemptIndex:0},async()=>{}))escaped++;
  }
  return escaped/tries;
 };
 const near=(value,wanted,why)=>assert(Math.abs(value-wanted)<.04,`${why}: about ${wanted}, got ${value}`);
 const a={id:'a',speed:81},b={id:'b',speed:81},gone=u=>({...u,statusEffects:hidden}),ko=u=>({...u,hp:0});
 const m={id:'m'},m2={id:'m2'},after=(foe,id)=>({...foe,targetId:id});
 const seen=await rate([a],[after(m,'a')]);
 near(seen,.5,'equal speed, seen');
 assert.equal(await rate([gone(a)],[m]),seen,'a lone hidden member rolls as if it were seen, as solo');
 near(await rate([gone(a)],[m,m2]),.25,'every living foe contests it');
 // Two hidden: the foe goes after the nearest one only, so hiding together is no worse than being seen.
 const at=(u,row,column)=>({...u,position:{row,column}}),fast={id:'b',speed:116},slowB={id:'b',speed:46};
 near(await rate([at(gone(a),5,1),at(gone(b),5,2)],[at(m,5,7)]),.5,'one foe, one roll');
 near(await rate([at(gone(a),5,1),at(gone(fast),5,2)],[at(m,5,7)]),.91,'the nearest, wherever it comes in the party');
 near(await rate([at(gone(a),5,2),at(gone(fast),5,1)],[at(m,5,7)]),.5,'the nearest is the slower one now');
 near(await rate([at(gone(a),4,2),at(gone(fast),6,2)],[at(m,5,7)]),.5,'as near: the first of the party');
 near(await rate([at(gone(a),5,1),at(gone(b),5,2)],[at(m,5,7),at(m2,5,8)]),.25,'one roll for each foe');
 assert.equal(await rate([at(gone(a),5,1),at(gone(ko(b)),5,2)],[at(m,5,7)]),seen,'the fallen are not looked for');
 assert.equal(await rate([at(a,5,2),at(gone(slowB),5,1)],[at(m,5,7)]),await rate([gone(slowB)],[m]),'only the hidden one is contested by a foe that sees nobody');
 near(await rate([gone({...a,speed:116})],[m]),.91,'by the same speed rule');
 assert.equal(await rate([ko(b),gone(a)],[after(m,'b')]),seen,'the last one standing is hidden: a foe still aiming at the fallen one contests it');
 assert.equal(await rate([gone(a)],[{...m,escaped:true},{...m2,hp:0}]),1,'a foe that got away or fell contests nobody');
 // With somebody to aim at, nothing changes for anybody.
 assert.equal(await rate([gone(a),b],[after(m,'b')]),await rate([a,b],[after(m,'b')]),'the foe is busy with the member it sees');
 assert.equal(await rate([a,b],[m]),1,'a foe that has not picked a visible member yet: as before');

 // ---- the slow of a storm counts, as the other slows ---------------------------------
 const storm=[{type:'blizzard',appliedAtTick:0,expiresAtTick:20,fromGround:true}];
 const {calculateFleeChancePercent:chance}=require('../../../packages/shared/dist');
 const slowed=await rate([{...a,statusEffects:storm}],[after(m,'a')]),easier=await rate([a],[{...after(m,'a'),statusEffects:storm}]);
 near(slowed,chance(81*.75,81,5)/100,'a member inside a storm');near(easier,chance(81,81*.75,5)/100,'a foe inside a storm');
 assert(slowed<seen-.15&&easier>seen+.15,`${slowed} < ${seen} < ${easier}`);
 console.log('party-flee-boundary: a hidden party still contests its flee');
})().catch(e=>{console.error(e);process.exitCode=1});
