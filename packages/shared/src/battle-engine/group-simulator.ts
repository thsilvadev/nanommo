import { actionSkillDefinition } from './action-skill';
import { consumableCooldownKey } from './combat-timers';
import { elementalMultiplier, basicAttackElementMultiplier, basicAttackElementShare, normalizeElement } from '../elements';
import { slowShare, type EssenceReaction } from '../essences';
import { burnStatusPayload, periodicDamageAmount, periodicDamageProfile } from './elemental-status';
import { strongestFoeAura } from './foe-aura';
import { magicDamageTaken } from './magic-defense';
import type { ActorEvent, ActorEventPayload, BattleActor, BattleActorState, GridPosition, BattleInputV2, BattleResultV2, CombatEffectDefinition, CombatSkillDefinition, ChannelEndCause, GroundArea, GroupGambitAction, Projectile } from '../types/group-battle';
import { BattleEngine, GambitEvaluator, effectiveFoodStatValue, effectiveSkillCastTicks } from './index';
import { Mulberry32 } from './prng';
import { createActorStates } from './actors';
import { BATTLE_GRID_SIZE, blinkLandingOrder, findGridPathToRange, gridDistance, gridKey, gridLine, gridNeighbors, nearestFreeAdjacentPosition, nearestFreeGridPosition, validGridPosition, wallCells } from './grid';
import { damageFactor, durationFactor, isImmune } from './ranks';
import { actionParams, attackReach, type Barriers, blinkAwayCell, cannotAct, changesNothing, chargeRun, dispellableStatuses, doesNothingTo, foesWithin, hasNothingToSpend, holdsCell, infusedElement, inReach, isHeldBack, isImmuneToDamage, isOutdone, isOutOfReach, isSkillImmune, isUndying, isUntargetable, isUntouchableByPush, partyOf, runningRecharges, selectGroupGambit, skillReach, statusNumbers, takesNone, TargetedGambitChoice, withstands, walkTo } from './targeting';
import { activeGambitLines } from './active-gambits';
import { CAPTURE_SOUL } from './item-target';
import { SERVANT_STATUS, SUMMON_SERVANT, soulToRaise } from './servant';
import { actorEvent } from './events';
import { secondsToBattleTicks } from './time';
import { BOMB_PUSH_DIRECTIONS, bombPushTarget, TOURNAMENT_BOMB, TOURNAMENT_SUDDEN_DEATH_SECONDS, tournamentBombGapTicks } from './tournament-bombs';
import { combineMovePenalties, easedMultiplier, fleeChance, isRooted, slowedMoveSpeed, statusSpeedMultiplier } from '../world-activity';

const statusId=(s:any):string=>String(s.type??s.id??'');
const hasStatus=(s:BattleActorState,id:string):boolean=>(s.statusEffects??[]).some(x=>statusId(x)===id);
const sumStatus=(s:BattleActorState,key:string):number=>(s.statusEffects??[]).reduce((n,x)=>n+Number(x[key]??0),0);
const multiplyStatus=(s:BattleActorState,key:string):number=>(s.statusEffects??[]).reduce((n,x)=>n*Math.max(1,Number(x[key]??1)),1);
/** Skills that only do something to their target: on someone no skill has any effect on, they do nothing at all. */
const ON_TARGET_ALONE=new Set(['rage','self_status_buff','dispel',CAPTURE_SOUL,'revive_skill','pickpocket','weapon_poison','steal','defense_buff','magic_barrier','heal_max_hp','party_heal','self_heal','heal','apply_status','null_rune','time_rune']);
/** And these act on no foe's HP either: with the ones above, all that Overload does not wait for. Any other type is a skill that does damage. */
const HARMLESS=new Set([...ON_TARGET_ALONE,'reveal','provoke','party_buff','blink_away',SUMMON_SERVANT]);
function assertInput(input:BattleInputV2):void {
  if(input.version!==2||input.tickDurationMs!==500)throw new Error('V2 requires 500 ms ticks');
  const ids=new Set<string>();const positions=new Set<string>();
  for(const actor of input.actors) {
    if(!actor.id||ids.has(actor.id))throw new Error('Battle actor IDs must be unique');ids.add(actor.id);
    if(!['a','b'].includes(actor.team))throw new Error('Unknown battle team');
    if(!validGridPosition(actor.position))throw new Error('Actor outside 10x10 battle grid');
    const position=gridKey(actor.position);if(actor.snapshot.hp>0&&positions.has(position))throw new Error('Living actors require unique grid positions');if(actor.snapshot.hp>0)positions.add(position);
    for(const stat of ['hp','sp','maxHp','maxSp','atk','matk','def','accuracy','evasion','critChance'])if(!Number.isFinite(Number(actor.snapshot[stat as keyof typeof actor.snapshot])))throw new Error(`Invalid actor stat ${stat}`);
    if(!Number.isFinite(Number(actor.snapshot.mdef??actor.snapshot.mdefPercent)))throw new Error('Invalid actor stat mdef');
  }
  for(const team of ['a','b']) {const count=input.actors.filter(a=>a.team===team).length;if(!count||count>10)throw new Error('Each team requires 1 to 10 actors');}
  if(input.maxTicks!==undefined&&(!Number.isInteger(input.maxTicks)||input.maxTicks<1||input.maxTicks>100000))throw new Error('Invalid battle tick limit');
  if(input.foesFleeAtTick!==undefined&&(!Number.isInteger(input.foesFleeAtTick)||input.foesFleeAtTick<1))throw new Error('Invalid tick for the monsters to flee');
}
/** One timeline, one immutable input. Replay uses this exact executor and stops at a completed tick. */
function execute(input:BattleInputV2,throughTick=Infinity):BattleResultV2 {
  assertInput(input);
  // Every tournament rule holds for v1 and v2; only the sudden death differs (v1: lightning at 300 s, v2: bombs at 240 s).
  const tournamentVersion = input.tournamentRulesVersion === 1 || input.tournamentRulesVersion === 2 ? input.tournamentRulesVersion : null;
  const tournament = tournamentVersion !== null;
  const suddenDeathTick = secondsToBattleTicks(TOURNAMENT_SUDDEN_DEATH_SECONDS[tournamentVersion ?? 1]);
  const bombs = tournamentVersion === 2;
  const bombFuseTicks = secondsToBattleTicks(TOURNAMENT_BOMB.fuseSeconds);
  let bombCount = 0;
  let nextBombLandTick = suddenDeathTick + tournamentBombGapTicks(0);
  const pendingBombs: Array<{ id: number; cell: GridPosition; explodesAtTick: number }> = [];
  const stadium = { id: 'stadium', team: 'none' } as unknown as BattleActorState;
  const lightningInterval = secondsToBattleTicks(5);
  let lightningDamage = 100;
  let nextLightningTeam: 'a' | 'b' = new Mulberry32(input.seed + ':lightning').chance(0.5) ? 'a' : 'b';
  const elementalRules = input.elementalRulesVersion === 1;
  const cappedMovement = Number(input.movementRulesVersion ?? 0) >= 1;
  const waitsForSpells = Number(input.movementRulesVersion ?? 0) >= 2;
  // The fallen may be brought back, so their bodies keep the cell; and nobody is thrown or pulled past a wall (`Barriers`).
  const barrierRules = Number(input.movementRulesVersion ?? 0) >= 3;
  // 1: a character's legal use_item resolves on its next free tick (cooldowns limit it);
  // absent: legacy inputs wait for the Cast gauge, replayed as generated.
  const immediateItems = input.itemRulesVersion === 1;
  // 1: Blink Strike landing order + interruptible casts; absent: legacy inputs, replayed as generated.
  const skillRules = input.skillRulesVersion === 1;
  const actors=[...input.actors].sort((a,b)=>a.team===b.team?(a.id<b.id?-1:a.id>b.id?1:0):a.team==='a'?-1:1);
  const actorById=new Map(actors.map(a=>[a.id,a]));
  const states=createActorStates(input.actors);const units=actors.map(a=>states[a.id]);const events:ActorEvent[]=[];
  // No servant enters the Tournament, whatever its input says.
  const definitions=tournament&&input.definitions?.servants?{...input.definitions,servants:undefined}:input.definitions??{};
  // The passives that act by themselves: a monster's skills, and what the worn essences brought.
  const passives=new Map<string,EssenceReaction[]>();
  const enlist=(state:BattleActorState)=>{
    // An essence's extra cell, only for what already reaches far.
    if(state.essence?.flags.includes('rangePlusOne')) {
      if(state.basicAttackDamageType==='ranged')state.basicAttackRange=Number(state.basicAttackRange??6)+1;
      state.skillDefs=Object.fromEntries(Object.entries(state.skillDefs??{}).map(([id,def])=>[id,def.ranged===true?{...def,maxRange:Number(def.maxRange??7)+1}:def]));
    }
    state.skillDefs={...definitions.skills,...state.skillDefs};if(state.kind==='monster'&&!state.skills)state.skills={...definitions.skills};state.moveSpeedBase=Number(state.moveSpeedBase??state.moveSpeed??50);
    passives.set(state.id,[...(state.passiveSkills??[]).flatMap(skillId=>{const reaction=state.skillDefs?.[skillId]?.reaction;return reaction?[{...reaction,skillId}]:[];}),...(state.essence?.reactions??[])]);
  };
  units.forEach(enlist);
  const passivesOn=(unit:BattleActorState,trigger:EssenceReaction['trigger'])=>passives.get(unit.id)!.filter(p=>p.trigger===trigger);
  const maxTicks=input.maxTicks??100000;
  let tick=0;let durationTicks=0;let termination:BattleResultV2['termination']='stalemate';let ended=false;
  const stream=(self:BattleActorState,domain:string)=>new Mulberry32(`${input.seed}:${self.id}:${tick}:${domain}`);
  // Steal draws carry no tick, or saving the Gambit until a queued fight shows a steal would re-roll it: attempt N of a thief on a target always lands the same, on the same item.
  const stealAttempts=new Map<string,number>();
  // Gambit Cards (log-only): the line that chose the running action is stamped on the events it produces; no rule reads it.
  let decision:{actorId:string;lineId:string}|null=null;const STAMPED=new Set(['attack','use_item','use_skill','cast_start','channel_start','move']);
  const stamp=(self:BattleActorState,action:string,payload:ActorEventPayload):ActorEventPayload=>decision&&self.id===decision.actorId&&STAMPED.has(action)&&(action!=='move'||(payload as {reason?:string}).reason==='approach')?{...payload,gambitLineId:decision.lineId} as ActorEventPayload:payload;
  const decided=<T>(self:BattleActorState,lineId:string|undefined,run:()=>T):T=>{const previous=decision;decision=typeof lineId==='string'?{actorId:self.id,lineId}:null;try{return run();}finally{decision=previous;}};
  /** What a guard still owes for the damage of someone it is linked to: paid right after the event that tells of that damage. */
  const owed=new Map<string,{guard:BattleActorState;amount:number}>();
  const record=(self:BattleActorState,targets:BattleActorState[],action:string,payload:ActorEventPayload):void=>{
    const hurt='damage' in payload?targets.find(t=>owed.has(t.id)):undefined;
    if(!hurt){push(self,targets,action,payload);return;}
    const {guard,amount}=owed.get(hurt.id)!;owed.delete(hurt.id);
    push(self,targets,action,{...payload,shared:amount} as ActorEventPayload);
    payShare(self,hurt,guard,amount);
  };
  const push=(self:BattleActorState,targets:BattleActorState[],action:string,payload:ActorEventPayload)=>events.push({...actorEvent(tick,self,targets,action,stamp(self,action,payload)),actorStates:Object.fromEntries(units.map(s=>[s.id,{hp:s.hp,sp:s.sp,position:{...s.position},statusEffects:JSON.parse(JSON.stringify(s.statusEffects??[])),...(s.targetId?{targetId:s.targetId}:{})}]))});
  /** Whoever keeps a team in the fight: servants do not. */
  const living=(team:string)=>units.filter(s=>s.team===team&&s.hp>0&&!s.servantOf);
  const blocked=(self:BattleActorState)=>[...units.filter(s=>holdsCell(s)&&s.id!==self.id).map(s=>s.position),...barriers.solid(self)];
  const setTarget=(self:BattleActorState,target:BattleActorState)=>{if(self.targetId!==target.id){const previousTargetId=self.targetId;self.targetId=target.id;record(self,[target],'target',{type:'target',...(previousTargetId?{previousTargetId}:{})});}};
  // skillRules: a pending cast is cancelled (nothing spent — SP and cooldown are charged on resolution) when its caster is
  // stunned, silenced or moved by someone else; the caster's Gambit may start it again on its next free tick.
  // The same three end an escape being prepared (only new encounters can have one).
  const interruptCast=(unit:BattleActorState,cause:'stun'|'silence'|'displaced')=>{
    if(unit.fleeing&&unit.hp>0){unit.fleeing=null;record(unit,[unit],'flee_cancel',{type:'flee',cause});}
    if(unit.channel&&unit.hp>0)endChannel(unit,cause);
    if(!skillRules||!unit.pendingCast||unit.hp<=0)return;
    const skillId=String(actionParams(unit.pendingCast.action).skillId);unit.pendingCast=null;
    record(unit,[unit],'cast_interrupted',{type:'cast_interrupted',skillId,cause});
  };
  /** Slows written on the status itself, as a share of the whole (0.75: 25% less); 1 when there is none. */
  const slowedTo=(unit:BattleActorState,key:'attackSpeedMultiplier'|'castTimeReductionMultiplier'):number=>(unit.statusEffects??[]).reduce((n,s)=>n*Math.min(1,Number(definitions.statuses?.[statusId(s)]?.[key]??1)),1);
  /** Move Speed as it is now, slows included. */
  const speedNow=(unit:BattleActorState)=>slowedMoveSpeed(Number(unit.moveSpeedBase??unit.moveSpeed??50),unit.statusEffects,definitions.statuses,slowShare(unit.essence));
  /** Its ATK or MATK for a skill. Only a character's skills count the bonuses of this moment; a monster's own formulas already say when they do. */
  const power=(unit:BattleActorState,stat:'atk'|'matk'):number=>unit[stat]+(unit.kind==='character'?sumStatus(unit,`${stat}Bonus`):0);
  /** Arcane Dynamo: SP back for a skill used or a basic attack landed. Said only when some came back. */
  const refundSp=(self:BattleActorState,rank:number):void=>{const before=self.sp;self.sp=Math.min(self.maxSp,self.sp+2*Math.max(0,rank));if(self.sp>before)record(self,[self],'sp_refund',{type:'action',spGain:self.sp-before});};
  /**
   * What the DEX and AGI a status gives add to a stat, by the rules that built it (`calculateDerivedStats`). Worked out each time it is
   * read, so it ends with the status and nothing of it stays on the unit.
   */
  const gained=(unit:BattleActorState,stat:'accuracy'|'evasion'|'attackSpeed'|'castTimeReduction'):number=>{
    const of=stat==='accuracy'||stat==='castTimeReduction'?'dex':'agi';const points=sumStatus(unit,`${of}Bonus`);if(!points)return 0;
    const own=Number(unit[of]??0);const more=BattleEngine.FROM_POINTS[stat](own+points)-BattleEngine.FROM_POINTS[stat](own);
    if(stat!=='accuracy'||unit.accuracyMultiplier===undefined)return more;
    const base=Number(unit.accuracyBeforeWeaponPenalty);return Math.floor((base+more)*unit.accuracyMultiplier)-Math.floor(base*unit.accuracyMultiplier);
  };
  const byRank=<T>(values:T[]|undefined,rank:number):T|undefined=>values?.[Math.min(rank,values.length)-1];
  const flagged=(unit:BattleActorState,flag:'revealable'|'retreat'|'nextBasicAttackCrit'):any[]=>(unit.statusEffects??[]).filter(s=>definitions.statuses?.[statusId(s)]?.[flag]===true);
  /** Every foe aiming at a unit that vanished loses it: the cast on its way fizzles (nothing spent), the target is forgotten. */
  const loseSight=(unit:BattleActorState)=>{
    letGo(unit,'endsUnseen');
    for(const foe of units.filter(u=>u.team!==unit.team)) {
      if(foe.pendingCast?.targetId===unit.id){const skillId=String(actionParams(foe.pendingCast.action).skillId);foe.pendingCast=null;record(foe,[unit],'cast_fizzle',{type:'action',skillId});}
      if(foe.targetId===unit.id){foe.targetId=undefined;if(foe.hp>0)record(foe,[unit],'target_lost',{type:'target'});}
    }
  };
  /** The statuses that last no longer than their giver (`tiedToSource`), or than it can be seen (`endsUnseen`). */
  const letGo=(giver:BattleActorState,why:'tiedToSource'|'endsUnseen')=>{
    for(const unit of units)for(const status of (unit.statusEffects??[]).filter(s=>s.byActorId===giver.id&&definitions.statuses?.[statusId(s)]?.[why]===true)){unit.statusEffects=unit.statusEffects!.filter(s=>s!==status);statusEnded(unit,status);}
  };
  /** What follows a status that just left its owner: a cooldown counted from its end, and the status it leaves behind. */
  const statusEnded=(unit:BattleActorState,status:any,{revealed=false,replaced=false}={})=>{
    const id=statusId(status);const skillId=String(status.sourceSkillId??'');const skill=unit.skillDefs?.[skillId];
    const durationTicks=skill?.effect?.cooldownFromEnd===true&&skill.effect.applyStatus===id?Number(skill.cooldownTicks??0):0;const key=`skill:${skillId}`;
    if(durationTicks>0)unit.cooldowns![key]=durationTicks;
    record(unit,[unit],'status_expire',{type:'status',statusId:id,...(revealed?{revealed:true}:{}),...(replaced?{replaced:true}:{}),...(durationTicks>0?{cooldown:{key,durationTicks}}:{})});
    if(id===SERVANT_STATUS){const servant=servants.get(unit.id);if(servant){servant.hp=0;death(servant);}}
    const left=definitions.statuses?.[id]?.statusOnEnd;if(left&&unit.hp>0)applyStatus(unit,unit,left,undefined,{sourceSkillId:skillId});
  };
  /** Takes statuses off someone before their time, and says so. */
  const takeOff=(unit:BattleActorState,which:(status:any)=>boolean)=>{for(const status of (unit.statusEffects??[]).filter(which)){unit.statusEffects=unit.statusEffects!.filter(s=>s!==status);statusEnded(unit,status);}};
  const reveal=(unit:BattleActorState,byFoe=true)=>{for(const status of flagged(unit,'revealable')){unit.statusEffects=unit.statusEffects!.filter(s=>s!==status);statusEnded(unit,status,{revealed:byFoe});}};
  /**
   * Does a skill of `source` have any effect on `target` now? The one question whatever a skill does asks before it touches someone: its
   * blow, its status, a heal, a push, a blast from the ground, an arrow, a passive that answers a blow. Not asked by basic attacks and what
   * they bring along, by what already runs on the target, nor by damage given back. A skill never fails on its own user.
   */
  const reaches=(source:BattleActorState,target:BattleActorState):boolean=>source===target||!isSkillImmune(target,definitions);
  /** It withstands this: nothing happens, and the arena says so over it. */
  const shrugsOff=(source:BattleActorState,target:BattleActorState,effect:string,sourceSkillId:string):boolean=>{
    if(!withstands(target,effect,definitions))return false;
    record(source,[target],'immune',{type:'immune',effect,...(sourceSkillId?{sourceSkillId}:{})});return true;
  };
  const applyStatus=(source:BattleActorState,target:BattleActorState,id:string,duration?:number,extra:Record<string,number|string|boolean>={})=>{
    const def=definitions.statuses?.[id]??{};
    // A ward on the target (blocksStatuses) keeps the status from landing at all.
    if(target.statusEffects?.some(s=>definitions.statuses?.[statusId(s)]?.blocksStatuses?.includes(id)))return;
    if(shrugsOff(source,target,id,String(extra.sourceSkillId??'')))return;
    if(elementalRules&&id==='burn'){const {burnPower,...rest}=extra;extra={...rest,...burnStatusPayload(Number(burnPower??source.matk+sumStatus(source,'matkBonus')),def,tick)};duration=Number(def.statusDurationTicks??50);}
    const share=durationFactor(target,id);if(share<1)duration=Math.ceil(Number(duration??def.statusDurationTicks??0)*share);
    const existing=(target.statusEffects??[]).filter(s=>statusId(s)===id);
    // replacedByStronger (Poison): more damage per tick takes over, with its own duration and rhythm; never the reverse.
    const strength=def.strongestBy;const by=strength??(def.replacedByStronger===true?'damagePerTick':undefined);
    const stronger=by!==undefined&&Number(extra[by]??0)>Math.max(0,...existing.map(s=>Number(s[by]??0)));
    if(!def.stackable&&existing.length&&def.reapplication!=='refresh'&&!stronger)return;
    if(strength&&existing.some(s=>Number(s[strength]??0)>Number(extra[strength]??0)))return;
    if(!def.stackable)target.statusEffects=(target.statusEffects??[]).filter(s=>statusId(s)!==id);
    else if(existing.length>=Math.max(1,Number(def.maxStacks??1)))return;
    const interval=Number(extra.damageIntervalTicks??def.damageIntervalTicks??10);
    target.statusEffects!.push({type:id,appliedAtTick:tick,...((duration??Number(def.statusDurationTicks??0))>0?{expiresAtTick:tick+Number(duration??def.statusDurationTicks)}:{}),sourceActorId:source.id,...(elementalRules?{sourceActor:source.kind==='monster'?'monster':'character'}:{}),sourceSkillId:String(extra.sourceSkillId??''),...(def.moveSpeedPenalty!==undefined?{moveSpeedPenalty:def.moveSpeedPenalty}:{}),...(def.attackSpeedPenalty!==undefined?{attackSpeedPenalty:def.attackSpeedPenalty}:{}),...(def.accuracyBonus!==undefined?{accuracyBonus:def.accuracyBonus}:{}),...(def.damageTakenBonus!==undefined?{damageTakenBonus:def.damageTakenBonus}:{}),...(def.skillImmune===true?{skillImmune:true}:{}),...(def.tiedToSource===true?{byActorId:source.id}:{}),...(def.damagePerStack!==undefined?{damagePerTick:def.damagePerStack,damageIntervalTicks:interval,nextDamageAtTick:tick+interval}:{}),...extra});
    if(id==='stun')interruptCast(target,'stun');else if(id==='silence'||id==='silenced')interruptCast(target,'silence');
    record(source,[target],'status_apply',{type:'status',statusId:id,...(elementalRules?{sourceSkillId:String(extra.sourceSkillId??''),...(extra.sourceSkillId==='monster_skill_flaming_pound'?{passiveProc:true}:{})}:{})});
    if(def.untargetable===true)loseSight(target);
    selfReact(target,'afflicted',id);
    // Battles frozen before that passive was data: only Disarm, as they were generated.
    if(id==='disarm'&&actorById.get(target.id)?.definitionId==='mon_brokensentinel'&&!target.passiveSkills?.includes('monster_skill_physical_reflection'))applyStatus(target,target,'physical_reflection',30,{reflectPercent:30,sourceSkillId:'monster_skill_physical_reflection'});
  };
  // Servants: one per owner, standing for as long as the owner has the status, which leaves when the servant falls.
  const servants=new Map<string,BattleActorState>();let servantCount=0;
  /** It comes in on the nearest free cell to its owner, with the HP the status says. */
  const bringServant=(owner:BattleActorState,status:any)=>{
    const id=`servant:${owner.id}:${String(status.monsterId)}:${servantCount++}`;
    const actor:BattleActor={...definitions.servants![String(status.monsterId)],id,kind:'monster',team:owner.team,servantOf:owner.id,inventory:{},position:nearestFreeGridPosition(owner.position,units.filter(holdsCell).map(u=>u.position))};
    const state=createActorStates([actor])[id];state.servantOf=owner.id;state.hp=Math.min(state.maxHp,Number(status.hp));
    states[id]=state;actorById.set(id,actor);enlist(state);units.push(state);actors.push(actor);servants.set(owner.id,state);
    record(state,[owner],'servant_join',{type:'servant',monsterId:String(actor.definitionId),name:state.name,maxHp:state.maxHp,maxSp:state.maxSp,moveSpeed:Number(state.moveSpeedBase)});
  };
  /** Passives that give their own owner a status: Channel, Rage, Physical Reflection. */
  const selfReact=(owner:BattleActorState,trigger:'skill_aimed'|'afflicted',statusLanded='')=>{
    if(owner.hp<=0)return;
    for(const passive of passivesOn(owner,trigger)) {
      if(trigger==='afflicted'&&!passive.statuses?.includes(statusLanded))continue;
      const cooldownKey=`skill:${passive.skillId}`;if(Number(owner.cooldowns![cooldownKey]??0)>0)continue;
      if(passive.cooldownTicks)owner.cooldowns![cooldownKey]=passive.cooldownTicks;
      if(passive.cure)for(const status of (owner.statusEffects??[]).filter(s=>statusId(s)===statusLanded)){owner.statusEffects=owner.statusEffects!.filter(s=>s!==status);statusEnded(owner,status);}
      if(passive.applyStatus)applyStatus(owner,owner,passive.applyStatus,passive.durationTicks,{sourceSkillId:passive.skillId,...Object.fromEntries((['atkBonus','matkBonus','attackSpeedMultiplier','reflectPercent'] as const).flatMap(key=>passive[key]===undefined?[]:[[key,passive[key]!]]))});
    }
  };
  const revive=(self:BattleActorState,target:BattleActorState,hpPercent:number,/** Null: the SP it fell with. */spPercent:number|null,cleanse:boolean)=>{
    const position=nearestFreeGridPosition(target.position,blocked(target));
    if(gridKey(position)!==gridKey(target.position)){const from={...target.position};target.position=position;record(self,[target],'move',{type:'move',from,to:{...position},reason:'revive'});}
    target.hp=Math.max(1,Math.floor(target.maxHp*hpPercent/100));if(spPercent!==null)target.sp=Math.floor(target.maxSp*spPercent/100);if(cleanse)target.statusEffects=[];
    delete target.body;target.pendingCast=null;target.attackGauge=0;target.castGauge=0;
    record(self,[target],'revive',{type:'lifecycle',reason:'revive'});
  };
  /** `killer`: whose damage brought it down, when it was somebody's. */
  const death=(self:BattleActorState,killer?:BattleActorState)=>{
    if(self.hp>0)return;
    self.pendingCast=null;self.movementIntent=false;self.fleeing=null;
    record(self,[self],'ko',{type:'lifecycle',reason:'damage'});endChannel(self,'death');
    if(self.servantOf){
      const owner=states[self.servantOf];servants.delete(owner.id);
      const status=(owner.statusEffects??[]).find(s=>statusId(s)===SERVANT_STATUS);
      if(status){owner.statusEffects=owner.statusEffects!.filter(s=>s!==status);statusEnded(owner,status);}
      return;
    }
    if(barrierRules)self.body=true;
    // A fallen body is there for all to see.
    reveal(self,false);
    for(const status of (self.statusEffects??[]).filter(s=>definitions.statuses?.[statusId(s)]?.endsOnKo===true)){self.statusEffects=self.statusEffects!.filter(s=>s!==status);statusEnded(self,status);}
    letGo(self,'tiedToSource');
    const choice=selectGroupGambit(actorById.get(self.id)!,self,units,'cast',definitions,()=>stream(self,'death-target').next(),elementalRules?1:0);
    const deathCondition=choice?.line.conditions?.some((condition:any)=>condition.id==='upon_death'||(condition.id==='self_has_status'&&String(condition.params?.status??condition.status??'').toLowerCase()==='ko'));
    if(deathCondition&&choice?.action.id==='use_item'&&definitions.items?.[String(actionParams(choice.action).itemId)]?.effect?.type==='revive_full_cleanse')decided(self,choice.line.id,()=>resolveItem(self,choice.action,self));
    captureSoul(self);
    if(killer)rally(killer,self);
  };
  /** Rally: whoever brought a foe down, and still stands, sets its party going. One that got up again at once was not brought down. */
  const rally=(killer:BattleActorState,fallen:BattleActorState)=>{
    const skill=killer.skillDefs?.rally;const rank=Number(skill?.masteryRank??0);
    if(!(rank>0)||killer.hp<=0||fallen.hp>0||killer.team===fallen.team)return;
    for(const ally of partyOf(killer,units))if(reaches(killer,ally))applyStatus(killer,ally,String(skill.effect.applyStatus),skill.effect.statusDurationTicks,{sourceSkillId:'rally',attackSpeedMultiplier:Number(byRank(skill.effect.attackSpeedMultiplierByRank,rank))});
  };
  /** A monster that just fell leaves its soul to each foe with a line for it, before anyone asks whether the fight is over. */
  const captureSoul=(fallen:BattleActorState)=>{
    const monster=actorById.get(fallen.id)!;
    if(fallen.hp>0||monster.kind!=='monster'||fallen.escaped||isImmune(fallen,CAPTURE_SOUL)||monster.servantOf)return;
    for(const keeper of units.filter(u=>u.team!==fallen.team&&u.kind==='character'&&u.hp>0&&!hasStatus(u,'stun'))) {
      const choice=selectGroupGambit(actorById.get(keeper.id)!,keeper,units,'soul',definitions,()=>0,elementalRules?1:0,fallen);
      if(choice)decided(keeper,choice.line.id,()=>resolveSkill(keeper,choice.action,fallen));
    }
  };
  const absorbMagic=(target:BattleActorState,value:number):number=>{
    for(const status of [...target.statusEffects??[]]) if(statusId(status)==='magic_barrier') {const absorbed=Math.min(value,Math.max(0,Number(status.absorbRemaining??0)));value-=absorbed;status.absorbRemaining=Number(status.absorbRemaining??0)-absorbed;if(status.absorbRemaining<=0){target.statusEffects=(target.statusEffects??[]).filter(current=>current!==status);record(target,[target],'status_expire',{type:'status',statusId:'magic_barrier'});}}
    return value;
  };
  /** The points of MDEF the strongest aura of the other side takes from a unit now. */
  const auraMdefPenalty=(target:BattleActorState):number=>isSkillImmune(target,definitions)?0:Number(strongestFoeAura(units.filter(u=>u.team!==target.team),tick)?.status.foesMdefPenalty??0);
  /** Share of a magic blow of this moment that gets through. An aura may take the MDEF below zero: it then hurts more than its raw damage. */
  const magicTaken=(target:BattleActorState):number=>magicDamageTaken(target,auraMdefPenalty(target));
  /** DEF against a blow of this moment, never below zero. */
  const defense=(target:BattleActorState):number=>Math.max(0,target.def+sumStatus(target,'defBonus')-sumStatus(target,'defPenalty'));
  /** What a mark on it makes of any damage that is not pure (`damageTakenBonus`). */
  const markedBy=(target:BattleActorState):number=>1+sumStatus(target,'damageTakenBonus');
  /** What the HP its owner has lost makes of any damage it deals that is not pure (Blood Rage), read at each blow. */
  const enraged=(source:BattleActorState):number=>1+sumStatus(source,'lowHpDamageBonus')*Math.max(0,1-source.hp/source.maxHp);
  /**
   * Every loss of HP comes through here, whatever dealt it. Last Stand: the first one of the fight that would bring its owner down leaves
   * 1 HP, and nothing brings it down while the status lasts. It never fell, so no Fairy is spent.
   * Guardian Link: part of it is not lost here at all but by the guard (`payShare`), as it is and never shared again.
   */
  const loseHp=(unit:BattleActorState,amount:number,sharing=true)=>{
    const link=sharing?guardOf(unit):undefined;const part=link?Math.floor(amount*link.share):0;
    if(part>0){amount-=part;owed.set(unit.id,{guard:link!.guard,amount:(owed.get(unit.id)?.amount??0)+part});}
    if(!(amount>=unit.hp)||unit.hp<=0){unit.hp=Math.max(0,unit.hp-amount);return;}
    if(isUndying(unit,definitions)){unit.hp=1;return;}
    const skill=unit.skillDefs?.last_stand;const rank=Number(skill?.masteryRank??0);
    if(!(rank>0)||unit.spentSkills?.includes('last_stand')){unit.hp=0;return;}
    (unit.spentSkills??=[]).push('last_stand');unit.hp=1;
    applyStatus(unit,unit,String(skill.effect.applyStatus),byRank(skill.effect.statusDurationTicksByRank,rank),{sourceSkillId:'last_stand',thisFight:true});
  };
  /** Who takes part of its damage now, and how much. A guard out of reach of any damage takes none, and the whole stays with its friend. */
  const guardOf=(unit:BattleActorState):{guard:BattleActorState;share:number}|undefined=>{
    const link=(unit.statusEffects??[]).find(s=>Number(s.share)>0);
    const guard=link&&units.find(u=>u.id===link.byActorId&&u!==unit&&u.team===unit.team&&u.hp>0);
    return guard&&!isImmuneToDamage(guard,definitions)?{guard,share:Number(link!.share)}:undefined;
  };
  /** Fallen by a share while something was still going through the units it hits: it is no longer one of them. */
  const fellGuarding=new Set<string>();
  const isGone=(unit:BattleActorState):boolean=>unit.hp<=0&&fellGuarding.has(unit.id);
  /** The guard's part. Not a skill nor a blow on it: nothing cuts it, answers it or gives it back. */
  const payShare=(source:BattleActorState,hurt:BattleActorState,guard:BattleActorState,amount:number)=>{
    if(guard.hp<=0)return;
    loseHp(guard,amount,false);
    record(hurt,[guard],'damage_shared',{type:'action',skillId:'guardian_link',damage:amount,damageType:'pure',hit:true});
    if(guard.hp<=0){fellGuarding.add(guard.id);death(guard,states[source.id]);}
  };
  /** What an essence leaves of a blow that is Fire by this share. */
  const fireTaken=(taken:{fire?:number},share:number)=>1-share*(1-Number(taken.fire??1));
  const damage=(source:BattleActorState,target:BattleActorState,raw:number,damageType:string,domain:string,variance=true,element:unknown='neutral',elementScale?:number,fireShare=normalizeElement(element)==='fire'?1:0,/** What is left of it on this target (`damageFactor`), and what Overload adds. */share=1,/** Damage given back does not grow with Blood Rage. */given=false):number=>{
    if(takesNone(target,damageType,definitions))return 0;
    let final=damageType==='pure'?raw:damageType==='magical'||damageType==='magic'?raw*magicTaken(target):BattleEngine.calculatePhysicalDamage(raw,defense(target));
    const actor=actorById.get(target.id)!;const archetype=damageType==='magical'||damageType==='magic'?'magic':source.basicAttackDamageType==='ranged'?'ranged':'melee';
    final*=Number(actor.damageTakenMultiplier?.[archetype]??1);
    const weapon=(source.equippedWeaponTypes??[]).find(type=>!['shield','rune'].includes(type));if(weapon)final*=Number(actor.weaponCategoryDamageTakenMultiplier?.[weapon]??1);
    const taken=damageType==='pure'?undefined:target.essence?.damageTaken;if(taken)final*=Number(taken[archetype]??1)*fireTaken(taken,fireShare);
    if(elementalRules&&damageType!=='pure')final*=elementScale??elementalMultiplier(element,target.element);
    if(damageType!=='pure')final*=markedBy(target)*(given?1:enraged(source));
    final*=share;
    if(variance)final=BattleEngine.applyDirectDamageVariance(final,stream(source,domain));
    let value=Math.max(0,Math.floor(final));
    if(['magical','magic'].includes(damageType))value=absorbMagic(target,value);
    loseHp(target,value);return value;
  };
  /** Stamped on a blow against someone it can do no damage to now. */
  const immune=(target:BattleActorState,damageType='pure'):{immune?:true}=>takesNone(target,damageType,definitions)?{immune:true}:{};
  const NO_EFFECT={immune:true,reason:'no_effect'} as const;
  /** An extra hit of a skill (`source` says which) on someone no skill has any effect on: it passes, and the arena says so. */
  const passesBy=(self:BattleActorState,target:BattleActorState,source:{skillId:string;groundId?:number;projectileId?:number},damageType:string)=>record(self,[target],'splash',{type:'action',...source,damage:0,damageType,hit:true,...NO_EFFECT});
  // Effects lying on the ground. A foe of `team` that comes into one with `onEnter` meets it (at most once per tick each).
  interface Ground extends GroundArea { /** Its foes do not get past it (`Barriers`). */ barrier?:'full'; keys:Set<string>; metAtTick:Map<string,number>; onEnter?:(unit:BattleActorState,stepped?:GridPosition)=>void; /** What a channel does to each foe on it, and how often. */ blast?:{everyTicks:number;hit:(unit:BattleActorState)=>void}; /** On every foe standing on it. */ status?:string }
  const grounds:Ground[]=[];let groundCount=0;
  const openGround=(owner:BattleActorState,skillId:string,rank:number,cells:GridPosition[],durationTicks:number,wall:Pick<Ground,'barrier'|'onEnter'>={}):Ground=>{
    const ground:Ground={id:groundCount++,skillId,cells,expiresAtTick:tick+durationTicks,ownerId:owner.id,team:owner.team,keys:new Set(cells.map(gridKey)),metAtTick:new Map(),...wall};
    grounds.push(ground);record(owner,[],'ground_start',{type:'ground',groundId:ground.id,skillId,skillRank:rank,cells:cells.map(cell=>({...cell})),expiresAtTick:ground.expiresAtTick});
    return ground;
  };
  const closeGround=(ground:Ground)=>{grounds.splice(grounds.indexOf(ground),1);record(states[ground.ownerId],[],'ground_end',{type:'ground',groundId:ground.id,skillId:ground.skillId});};
  const foesOn=(ground:Ground)=>units.filter(u=>u.team!==ground.team&&u.hp>0&&ground.keys.has(gridKey(u.position)));
  /** Nothing spent comes back; what it held on the ground, and the status it gave its caster, go with it. */
  const endChannel=(unit:BattleActorState,cause:ChannelEndCause)=>{
    const channel=unit.channel;if(!channel)return;
    unit.channel=null;record(unit,[unit],'channel_end',{type:'channel',skillId:channel.skillId,groundId:channel.groundId,cause});
    const ground=grounds.find(g=>g.id===channel.groundId);if(ground)closeGround(ground);
    const held=unit.skillDefs?.[channel.skillId]?.effect?.applyStatus;
    if(held)for(const status of (unit.statusEffects??[]).filter(s=>statusId(s)===held)){unit.statusEffects=unit.statusEffects!.filter(s=>s!==status);statusEnded(unit,status);}
    if(channel.overloaded)overheat(unit);
  };
  /** The skill Overload was on is over: no other for a while. */
  const overheat=(unit:BattleActorState)=>{if(unit.hp>0)applyStatus(unit,unit,'overheated',undefined,{sourceSkillId:'overload'});};
  /** Its turn while it holds a skill: one action still happening, so no Gambit line is read until it ends. */
  const holdChannel=(self:BattleActorState)=>{
    const channel=self.channel!;
    const ground=grounds.find(g=>g.id===channel.groundId);
    // A blow sent back may kill the caster half-way.
    if(ground?.blast&&(tick-channel.startedAtTick)%ground.blast.everyTicks===0)for(const foe of foesOn(ground)){if(!self.channel)break;if(!isGone(foe))ground.blast.hit(foe);}
    if(tick>=channel.endsAtTick)endChannel(self,'done');
  };
  /** Whoever stands on a ground with a `status` has it until that ground ends; whoever does not loses it one tick later. */
  const tendGrounds=()=>{
    if(!groundCount)return;
    for(const ground of grounds)if(ground.status)for(const unit of foesOn(ground))if(!hasStatus(unit,ground.status)&&!withstands(unit,ground.status,definitions)&&reaches(states[ground.ownerId],unit))applyStatus(states[ground.ownerId],unit,ground.status,ground.expiresAtTick-tick,{sourceSkillId:ground.skillId,fromGround:true});
    for(const unit of units)for(const status of unit.statusEffects??[])if(status.fromGround===true)
      status.expiresAtTick=Math.max(tick+1,...grounds.filter(g=>g.status===statusId(status)&&foesOn(g).includes(unit)).map(g=>g.expiresAtTick));
  };
  // What is in the air. `crossed`: the cells left behind, so the one it is on.
  interface Flight extends Projectile { crossed:number; raw:number; bonusPerCell:number; element:unknown; boost:number }
  const flights:Flight[]=[];let flightCount=0;
  /** Line and strength are those of the moment it leaves. */
  const launch=(owner:BattleActorState,def:CombatSkillDefinition,skillId:string,cells:GridPosition[],raw:number,rankEvent:{skillRank?:number},boost:number)=>{
    if(!cells.length)return;
    const flight:Flight={id:flightCount++,skillId,cells,nextCellTick:tick+1,ownerId:owner.id,team:owner.team,hitIds:[],crossed:0,raw,bonusPerCell:Number(def.effect?.bonusPerCell??0),element:def.element,boost};
    flights.push(flight);record(owner,[],'projectile_start',{type:'projectile',projectileId:flight.id,skillId,...rankEvent,from:{...owner.position},cells:cells.map(cell=>({...cell})),nextCellTick:flight.nextCellTick});
  };
  const land=(flight:Flight)=>{flights.splice(flights.indexOf(flight),1);record(states[flight.ownerId],[],'projectile_end',{type:'projectile',projectileId:flight.id,skillId:flight.skillId});};
  /** Every foe on the cell it is on now, once each: a splash of the use_skill that let it go, with what any magic skill's hit does. */
  const strike=(flight:Flight)=>{
    const owner=states[flight.ownerId];const cell=gridKey(flight.cells[flight.crossed]);
    for(const foe of units.filter(u=>u.team!==flight.team&&u.hp>0&&gridKey(u.position)===cell&&!flight.hitIds.includes(u.id))) {
      if(isGone(foe))continue;
      flight.hitIds.push(foe.id);
      if(!reaches(owner,foe)){passesBy(owner,foe,{skillId:flight.skillId,projectileId:flight.id},'magical');continue;}
      const hit=damage(owner,foe,flight.raw*(1+flight.bonusPerCell*flight.crossed),'magical',`projectile:${flight.id}:${foe.id}`,true,flight.element,undefined,undefined,flight.boost);
      record(owner,[foe],'splash',{type:'action',skillId:flight.skillId,projectileId:flight.id,damage:hit,damageType:'magical',hit:true,...immune(foe,'magical')});
      const lethal=foe.hp<=0;const reach=gridDistance(owner.position,foe.position);
      if(lethal)death(foe,owner);else reveal(foe);
      reflect(owner,foe,hit,'magical');
      if(hit>0&&!lethal)react('damaged',foe,owner,{distance:reach,damageType:'magical'});
    }
  };
  /** One cell on, before anyone acts: whoever is still there is hit. */
  const advanceFlights=()=>{for(const flight of flights){if(tick>flight.nextCellTick)flight.crossed++;strike(flight);}};
  /** After everyone acted: whoever stepped, or was thrown, onto its cell is hit too, so the two never slip past each other. */
  const settleFlights=()=>{for(const flight of [...flights])if(tick>=flight.nextCellTick){strike(flight);if(flight.crossed===flight.cells.length-1)land(flight);}};
  /** What bars this cell to the unit: two walls may share it, and touching one there is touching both. */
  const barriersAt=(unit:BattleActorState,cell:GridPosition)=>grounds.filter(g=>g.barrier&&g.team!==unit.team&&g.keys.has(gridKey(cell)));
  const barriers:Barriers={full:(unit,cell)=>barriersAt(unit,cell).length>0,solid:unit=>grounds.filter(g=>g.barrier&&!g.onEnter&&g.team!==unit.team).flatMap(g=>g.cells)};
  /** `stepped`: the way it was walking, still outside the area. Absent: it is inside. */
  const meetGround=(ground:Ground,unit:BattleActorState,stepped?:GridPosition)=>{
    if(unit.hp<=0||ground.metAtTick.get(unit.id)===tick)return;
    ground.metAtTick.set(unit.id,tick);ground.onEnter?.(unit,stepped);
  };
  /** After someone was put on another cell by anything but its own steps, or stood up again on one. */
  const landed=(unit:BattleActorState)=>{const against=stopped.get(unit.id);stopped.delete(unit.id);for(const ground of against?.walls??barriersAt(unit,unit.position))meetGround(ground,unit,against?.way);};
  /** Thrown or pulled against a wall and stopped before it: it meets it in `landed`, as if it had walked that way into it. */
  const stopped=new Map<string,{walls:Ground[];way:GridPosition}>();
  /** What a thrown unit finds on the next cell. 'met': it goes no further. Older battles: it went onto the wall, unless it had already met it this tick. */
  const barrierFor=(unit:BattleActorState,next:GridPosition):'met'|'meets'|null=>{
    const walls=barriersAt(unit,next);if(!walls.length)return null;
    if(barrierRules)stopped.set(unit.id,{walls,way:{row:Math.sign(next.row-unit.position.row),column:Math.sign(next.column-unit.position.column)}});
    return barrierRules||walls.some(g=>g.metAtTick.get(unit.id)===tick)?'met':'meets';
  };
  /** Where a pull to `to` leaves it: there, or on the last free cell before a wall on the way. */
  const pulledTo=(unit:BattleActorState,to:GridPosition):GridPosition=>{
    if(!barrierRules)return to;
    const occupied=new Set(blocked(unit).map(gridKey));let at=unit.position;
    for(const cell of gridLine(unit.position,to).slice(0,gridDistance(unit.position,to))){if(barrierFor(unit,cell))break;if(!occupied.has(gridKey(cell)))at=cell;}
    return at;
  };
  /** One cell on, for a unit being thrown; false when it goes no further. */
  const thrownTo=(unit:BattleActorState,next:GridPosition):boolean=>{
    const barrier=barrierFor(unit,next);if(barrier!=='met')unit.position=next;
    return !barrier;
  };
  /** Back up to `cells`, stopping at units, edges and the next barrier (which it then meets). */
  const knockBack=(source:BattleActorState,unit:BattleActorState,way:GridPosition,cells:number,skillId:string)=>{
    if(unit.hp<=0||shrugsOff(source,unit,'push',skillId)||isUntouchableByPush(unit,definitions))return;
    const from={...unit.position};const occupied=new Set(blocked(unit).map(gridKey));
    for(let i=0;i<cells;i++) {
      const next={row:unit.position.row+way.row,column:unit.position.column+way.column};
      if(!validGridPosition(next)||occupied.has(gridKey(next)))break;
      if(!thrownTo(unit,next))break;
    }
    if(gridKey(from)===gridKey(unit.position)){if(stopped.has(unit.id))landed(unit);return;}
    record(source,[unit],'move',{type:'move',from,to:{...unit.position},reason:'knockback',sourceSkillId:skillId});
    interruptCast(unit,'displaced');landed(unit);
  };
  function resolveItem(self:BattleActorState,action:GroupGambitAction,target:BattleActorState):void {
    const itemId=String(actionParams(action).itemId);const def=definitions.items?.[itemId];if(!def||(self.inventory[itemId]??0)<=0)return;
    // Thrown by a foe at someone no skill has any effect on: spent for nothing.
    const lands=self.team===target.team||reaches(self,target);
    const e=lands?def.effect??{type:''}:{type:''};const type=String(e.type??'');
    if(['revive_ally','revive_half','revive_full_cleanse'].includes(type)&&target.hp>0)return;
    self.inventory[itemId]--;const consumed=self.itemsConsumed.find(x=>x.itemId===itemId);if(consumed)consumed.quantity++;else self.itemsConsumed.push({itemId,quantity:1});
    const cooldowns=self.cooldowns!;
    const cooldownKey=consumableCooldownKey(def,itemId);
    cooldowns[cooldownKey]=secondsToBattleTicks(def.cooldownInSeconds??def.cooldownSeconds??(cooldownKey==='item:super_tonic'?60:cooldownKey==='item:potion'?10:cooldownKey==='item:tonic'?30:0));
    const hpBefore=target.hp,spBefore=target.sp;
    if(type==='heal_hp')target.hp=Math.min(target.maxHp,target.hp+Number(e.amount??0));
    if(type==='heal_sp')target.sp=Math.min(target.maxSp,target.sp+Number(e.amount??0));
    if(type==='heal_hp_sp'){target.hp=Math.min(target.maxHp,target.hp+Number(e.hpAmount??0));target.sp=Math.min(target.maxSp,target.sp+Number(e.spAmount??0));}
    if(type==='revive_full_cleanse')revive(self,target,100,input.balanceRulesVersion === 1 ? 0 : 100,true);
    if(type==='revive_ally'||type==='revive_half')revive(self,target,Number(e.hpPercent??50),Number(e.spPercent??50),false);
    if(type==='cure_status'||type==='heal_status')takeOff(target,s=>statusId(s)===e.status);
    if(type==='cure_status'&&e.grantStatus)applyStatus(self,target,e.grantStatus,secondsToBattleTicks(Number(e.durationSeconds??0)));
    // A thrown poison carries its own hits; other items only their bonuses.
    if(type==='apply_status'&&e.status)applyStatus(self,target,e.status,e.durationSeconds!==undefined?secondsToBattleTicks(e.durationSeconds):undefined,{...(e.status==='poison'&&e.damagePerTick!==undefined?{sourceSkillId:itemId,...poisonPayload(self,e)}:{}),...Object.fromEntries(['defBonus','mdefBonus','mdefPercentBonus','attackSpeedMultiplier','castTimeReductionMultiplier'].filter(k=>e[k]!==undefined).map(k=>[k,Number(e[k])]))});
    if(type==='food_buff') {
      const ticks=secondsToBattleTicks(Number(e.durationSeconds??0));const old=self.dietLevelByFood??{};const level=Object.prototype.hasOwnProperty.call(old,itemId)?Math.min(3,Number(old[itemId])+1):0;self.dietLevelByFood={...old,[itemId]:level};
      const buff={itemId,hpRegenPerTenTicks:effectiveFoodStatValue(Number(e.hpRegenPerTenTicks??0),level),spRegenPerTenTicks:effectiveFoodStatValue(Number(e.spRegenPerTenTicks??0),level),remainingTicks:ticks};self.foodBuffs=[...(self.foodBuffs??[]).filter(b=>b.itemId!==itemId),buff];self.foodDigestRemainingTicksByItem![itemId]=ticks;
      self.foodBuffItemId=itemId;self.foodBuffTicksRemaining=ticks;self.foodBuffHpRegenPerTenTicks=buff.hpRegenPerTenTicks;self.foodBuffSpRegenPerTenTicks=buff.spRegenPerTenTicks;
    }
    self.castLockTicks=2;
    record(self,[target],'use_item',{type:'action',itemId,...(Number(cooldowns[cooldownKey])>0?{cooldown:{key:cooldownKey,durationTicks:cooldowns[cooldownKey]}}:{}),healAmount:target.hp-hpBefore,spGain:target.sp-spBefore,...(lands?{}:NO_EFFECT)});
    // After the item said what it healed.
    if(hpBefore<=0&&target.hp>0)landed(target);
  }
  /** What a poison carries: its hits, their rhythm and, for a fixed damage, the hit still owed on the expiry tick. */
  const poisonPayload=(source:BattleActorState,e:{damagePerTick?:number;damageIntervalTicks?:number}):Record<string,number|string|boolean>=>{
    const interval=Number(e.damageIntervalTicks??10);
    return {damagePerTick:Number(e.damagePerTick??Math.floor(power(source,'matk')*0.5)),damageIntervalTicks:interval,nextDamageAtTick:tick+interval,damageType:'magic',...(e.damagePerTick!==undefined?{hitsOnExpiry:true}:{})};
  };
  /**
   * The owner's passive answers to a blow (`MonsterReaction`), its own or one it took. Only direct blows call this, so a reaction never
   * triggers another. A random number is drawn only when a reaction could act.
   */
  const react=(trigger:'basic_hit'|'damaged',owner:BattleActorState,other:BattleActorState,blow:{distance:number;damageType:string;/** A basic attack, and of which kind. */basicStyle?:string})=>{
    if(owner.hp<=0||other.hp<=0||owner.team===other.team||isUntargetable(other,definitions)||(trigger==='damaged'&&!reaches(owner,other)))return;
    for(const reaction of passivesOn(owner,trigger)) {
      const skillId=reaction.skillId;if(other.hp<=0)return;
      if(reaction.basicStyle&&reaction.basicStyle!==blow.basicStyle)continue;
      if(reaction.damageType&&reaction.damageType!==blow.damageType)continue;
      if(blow.distance<Number(reaction.minDistance??0)||blow.distance>Number(reaction.maxDistance??Infinity))continue;
      const cooldownKey=`skill:${skillId}`;if(Number(owner.cooldowns![cooldownKey]??0)>0)continue;
      // Already beside the owner, or nowhere to land: nothing happens and the cooldown is kept.
      const landing=reaction.pull&&!isUntouchableByPush(other,definitions,'pull')&&gridDistance(owner.position,other.position)>1?nearestFreeAdjacentPosition(owner.position,other.position,blocked(other)):null;
      if(reaction.pull&&!landing&&!(withstands(other,'pull',definitions)&&gridDistance(owner.position,other.position)>1))continue;
      if(reaction.chance!==undefined&&!stream(owner,`reaction:${skillId}:${other.id}`).chance(reaction.chance))continue;
      if(reaction.cooldownTicks)owner.cooldowns![cooldownKey]=reaction.cooldownTicks;
      if(reaction.applyStatus)applyStatus(owner,other,reaction.applyStatus,reaction.durationTicks,{sourceSkillId:skillId,...(reaction.applyStatus==='poison'?poisonPayload(owner,reaction):{}),...(reaction.burnPower==='highest'?{burnPower:Math.max(owner.atk+sumStatus(owner,'atkBonus'),owner.matk+sumStatus(owner,'matkBonus'))}:{})});
      if(reaction.alsoApplyStatus)applyStatus(owner,other,reaction.alsoApplyStatus,reaction.durationTicks,{sourceSkillId:skillId});
      const returned=Math.floor(defense(owner)*Number(reaction.returnDefPercent??0)/100);
      if(returned>0&&!isImmuneToDamage(other,definitions)){loseHp(other,returned);record(owner,[other],'reflect',{type:'action',skillId,damage:returned,damageType:'pure',hit:true});if(other.hp<=0)death(other,owner);}
      if(reaction.pull&&!landing)shrugsOff(owner,other,'pull',skillId);
      if(landing) {
        const from={...other.position};other.position={...pulledTo(other,landing)};
        if(gridKey(from)!==gridKey(other.position)){record(owner,[other],'move',{type:'move',from,to:{...other.position},reason:'pull',sourceSkillId:skillId});interruptCast(other,'displaced');}
        landed(other);
      }
    }
  };
  /** What a Bleed of the sword carries: the damage of its owner's Swordsmanship. */
  const swordBleed=(source:BattleActorState,skillId:string):Record<string,number|string>=>{
    const bleed=definitions.statuses?.bleed;const interval=Number(bleed?.damageIntervalTicks??10);
    return {sourceSkillId:skillId,damagePerTick:Number(bleed?.damagePerStack??5)*Number(source.skillDefs?.swordsmanship?.masteryRank??0),damageIntervalTicks:interval,nextDamageAtTick:tick+interval,damageType:'pure'};
  };
  const applySkillStatus=(self:BattleActorState,target:BattleActorState,skillId:string,e:CombatEffectDefinition,rank:number)=>{
    if(e.applyStatus&&target.hp>0) {
      const luckSave=e.saveButtLuck===true?Math.min(10,Math.max(0,Number(target.luk??0)))/100:0;
      if(stream(self,`status:${skillId}:${target.id}`).chance(Math.max(0,Number(e.statusChance??1)-luckSave))) {
        const duration=e.statusDurationTicksByRank?.[Math.min(rank,e.statusDurationTicksByRank.length)-1]??e.statusDurationTicks;
        if(e.applyStatus==='bleed'&&e.durationTicks===undefined&&duration===undefined&&self.skillDefs?.swordsmanship)applyStatus(self,target,'bleed',undefined,swordBleed(self,skillId));
        else applyStatus(self,target,e.applyStatus,duration??(e.applyStatus==='poison'?Number(e.durationTicks??50):e.applyStatus==='bleed'?Number(e.durationTicks??40):undefined),{sourceSkillId:skillId,...(e.applyStatus==='poison'?poisonPayload(self,e):{})});
      }
    }
    if(Number(e.burnChance??0)>0&&target.hp>0&&stream(self,`burn:${skillId}:${target.id}`).chance(Number(e.burnChance)))applyStatus(self,target,'burn',elementalRules?undefined:Number(e.burnDurationTicks??50),{sourceSkillId:skillId,...(elementalRules?{}:{damagePerTick:Math.floor(self.matk/5),damageIntervalTicks:Number(e.burnIntervalTicks??10),nextDamageAtTick:tick+Number(e.burnIntervalTicks??10)})});
  };
  const resolveSkill=(self:BattleActorState,action:GroupGambitAction,target:BattleActorState)=>{
    const skillId=String(actionParams(action).skillId);const def:CombatSkillDefinition|null=actionSkillDefinition(self,action)??(self.kind==='monster'?definitions.skills?.[skillId]??null:null);if(!def)return;const e=def.effect??{type:''};const rank=Math.max(1,Number(def.masteryRank??1));const rankEvent=actionParams(action).skillRank!==undefined?{skillRank:rank}:{};
    const baseCost=Number(def.spCost??0);const dynamoRank=Number(self.skillDefs?.arcane_dynamo?.masteryRank??0);const spCost=Math.max(0,baseCost);
    // Burned away during the cast (Mana Burn).
    if(self.sp<spCost){record(self,[target],'cast_fizzle',{type:'action',skillId});return;}
    if(e.requiresItemId&&!(Number(self.inventory[e.requiresItemId])>0))return;
    const run=e.type==='charge'?chargeRun(self,target,units,barriers):[];if(!run)return;
    let stolen:string|undefined;
    const type=String(e.type??'');const spBefore=self.sp;self.sp-=spCost;
    // cooldownFromEnd: the time the status lasts comes first; statusEnded sets it again when it ends early.
    const buffTicks=type==='self_status_buff'?Number(e.statusDurationTicksByRank?.[Math.min(rank,e.statusDurationTicksByRank.length)-1]??e.durationTicks??19998):0;
    self.cooldowns![`skill:${skillId}`]=Math.max(0,Number(def.cooldownTicks??0))+(Number(def.cooldownTicks??0)>0?(e.cooldownFromEnd===true?buffTicks:1):0);
    if(def.oncePerBattle)(self.spentSkills??=[]).push(skillId);
    const hpBefore=target.hp;let dealt=0;let holyBurn=false;
    // How far the caster stood when the blow landed (a push afterwards does not change it), for the target's reactions.
    let reach=gridDistance(self.position,target.position);
    // Area skills (effect.areaRadius): the same raw damage reaches every other living foe around the centre (effect.areaCenter).
    const areaCentre={...(e.areaCenter==='target'?target:self).position};
    const healShare=Number(byRank(e.healPercentMaxHpByRank,rank)??e.healPercentMaxHp??0);
    let splashRaw:number|null=null;let splashType='physical';
    let wall:Ground|null=null;
    // Holy light on a Shadow foe is a blow too.
    const damaging=!(healShare>0||Number(e.healAmount??0)>0||HARMLESS.has(type))||(['self_heal','heal'].includes(type)&&target.team!==self.team&&normalizeElement(def.element)==='holy'&&normalizeElement(target.element)==='shadow');
    // Overload: spent by the first skill that does damage, whatever comes of it. All its blows carry it, and what it leaves lying or flying.
    const overload=damaging?(self.statusEffects??[]).find(s=>statusId(s)==='overload'):undefined;const boost=1+Number(overload?.bonus??0);
    if(overload){self.statusEffects=self.statusEffects!.filter(s=>s!==overload);statusEnded(self,overload);}
    let extra:{spBurned?:number;cooldownsCut?:Record<string,number>;infusedElement?:string}={};
    /** Used for nothing: a miss, with the SP and the cooldown gone. */
    const wasted=(reason:'blink_blocked'|'too_healthy')=>{record(self,[target],'use_skill',{type:'action',skillId,...rankEvent,...(Number(self.cooldowns![`skill:${skillId}`])>0?{cooldown:{key:`skill:${skillId}`,durationTicks:self.cooldowns![`skill:${skillId}`]}}:{}),damage:0,damageType:def.damageType??'physical',hit:false,crit:false,spSpent:spCost,healAmount:0,reason});if(overload)overheat(self);};
    // Someone no skill has any effect on: a blow lands for nothing (and still hits those around), anything else does nothing at all. What acts
    // elsewhere (the ground, an arrow, a whole party) asks about each one it meets. A type in neither list is a blow: the branch of the blows
    // asks `through` itself, and what comes before the blow (a charge) happens all the same.
    const through=reaches(self,target);
    const elsewhere=['ground_wall','channel','projectile','party_buff','reveal','provoke'].includes(type);
    const onTargetAlone=healShare>0||Number(e.healAmount??0)>0||ON_TARGET_ALONE.has(type);
    const stood=[self,target].map(unit=>({unit,cell:gridKey(unit.position)}));
    if(!through&&onTargetAlone){}
    else if(type==='rage'){takeOff(target,s=>(definitions.statuses?.[statusId(s)] as {polarity?:string}|undefined)?.polarity==='debuff');applyStatus(self,target,'rage',Number(e.durationTicks??30),{sourceSkillId:skillId,atkBonus:Number(e.atk??20)});}
    else if(type==='self_status_buff'&&e.applyStatus){
      if(e.cureStatuses)takeOff(target,s=>e.cureStatuses!.includes(statusId(s)));
      applyStatus(self,target,e.applyStatus,buffTicks,{sourceSkillId:skillId,...(e.disarmTicksByRank?{disarmTicks:byRank(e.disarmTicksByRank,rank)!}:{}),...(e.foesMdefPenaltyByRank?{foesMdefPenalty:byRank(e.foesMdefPenaltyByRank,rank)!}:{}),...(e.elementByRank?{element:byRank(e.elementByRank,rank)!}:{}),...statusNumbers(e,rank)});
      if(e.elementByRank)extra={infusedElement:byRank(e.elementByRank,rank)};
    }
    else if(type==='provoke'&&e.applyStatus&&e.status){
      const lasts=byRank(e.statusDurationTicksByRank,rank);applyStatus(self,self,e.applyStatus,lasts,{sourceSkillId:skillId,...statusNumbers(e,rank)});
      for(const foe of foesWithin(self,units,Number(e.areaRadius??1)))if(reaches(self,foe))applyStatus(self,foe,e.status,lasts,{sourceSkillId:skillId});
    }
    else if(type==='blink_away'){const to=blinkAwayCell(self,units,definitions,barriers.solid(self));if(to){const from={...self.position};self.position=to;record(self,[self],'move',{type:'move',from,to:{...to},reason:'blink'});}}
    else if(type==='ground_wall'){
      const {cells,away}=wallCells(self.position,target.position);const raw=power(self,'matk')*Number(e.matkMultiplier??0)+Number(e.flatPerRank??0)*rank;const element=def.element;
      const id=groundCount;
      const touch:Ground['onEnter']=(unit,stepped)=>{
        if(!reaches(self,unit)){passesBy(self,unit,{skillId,groundId:id},'magical');return;}
        const hit=damage(self,unit,raw,'magical',`ground:${id}:${unit.id}`,true,element,undefined,undefined,boost);
        // A splash like any extra hit of a skill: no cooldown, SP or mastery count.
        record(self,[unit],'splash',{type:'action',skillId,groundId:id,damage:hit,damageType:'magical',hit:true,...immune(unit,'magical')});
        if(unit.hp<=0)death(unit,self);else reveal(unit);
        reflect(self,unit,hit,'magical');
        knockBack(self,unit,stepped?{row:-stepped.row,column:-stepped.column}:away,Number(e.pushCells??0),skillId);
      };
      // One that neither hurts nor throws is solid: raised on free cells only, so nobody stands in it.
      const solid=raw<=0&&!e.pushCells;const held=new Set(blocked(self).map(gridKey));
      wall=openGround(self,skillId,rank,solid?cells.filter(c=>!held.has(gridKey(c))):cells,Number(byRank(e.durationTicksByRank,rank)),{barrier:'full',...(solid?{}:{onEnter:touch})});
    }
    else if(type==='dispel'||type==='null_rune'){
      // Null Rune: the debuffs of someone of its own side, and then nothing more gets in.
      const gone=dispellableStatuses(self,target,definitions);target.statusEffects=(target.statusEffects??[]).filter(s=>!gone.includes(s));
      for(const [i,status] of gone.entries())if(gone.findIndex(s=>statusId(s)===statusId(status))===i)statusEnded(target,status);
      if(type==='null_rune'&&e.applyStatus)applyStatus(self,target,e.applyStatus,byRank(e.statusDurationTicksByRank,rank),{sourceSkillId:skillId});
    }
    else if(type==='time_rune'){
      const cut=Number(byRank(e.cutTicksByRank,rank));
      extra={cooldownsCut:Object.fromEntries(runningRecharges(target).map(key=>[key,target.cooldowns![key]=Math.max(0,target.cooldowns![key]-cut)]))};
    }
    else if(type==='mana_burn'){
      if(through) {
        const burned=Math.min(target.sp,Number(byRank(e.burnSpByRank,rank)));target.sp-=burned;extra={spBurned:burned};splashRaw=burned;splashType='magical';
        dealt=damage(self,target,burned,'magical',`skill:${skillId}:${target.id}`,true,def.element,undefined,undefined,boost);
      }
    }
    else if(type===CAPTURE_SOUL&&e.applyStatus){
      // One status each, in the order they came. No room: the oldest go.
      const souls=(self.statusEffects??[]).filter(s=>statusId(s)===e.applyStatus);
      for(const oldest of souls.slice(0,Math.max(0,souls.length+1-rank))){self.statusEffects=self.statusEffects!.filter(s=>s!==oldest);statusEnded(self,oldest,{replaced:true});}
      applyStatus(self,self,e.applyStatus,undefined,{sourceSkillId:skillId,monsterId:String(actorById.get(target.id)!.definitionId??''),monsterLevel:Number(target.level??1),matkBonus:Number(e.matkBonus??0),...(e.mdefPercentBonus!==undefined?{mdefPercentBonus:Number(e.mdefPercentBonus)}:{mdefBonus:Number(e.mdefBonus??0)})});
    }
    else if(type===SUMMON_SERVANT){
      const soul=soulToRaise(self,definitions);self.statusEffects=self.statusEffects!.filter(s=>s!==soul);statusEnded(self,soul);
      const monsterId=String(soul.monsterId);
      applyStatus(self,self,SERVANT_STATUS,byRank(e.statusDurationTicksByRank,rank),{sourceSkillId:skillId,monsterId,hp:definitions.servants![monsterId].snapshot.maxHp});
      bringServant(self,self.statusEffects!.find(s=>statusId(s)===SERVANT_STATUS));
    }
    else if(type==='revive_skill')revive(self,target,Number(byRank(e.hpPercentByRank,rank)),null,true);
    // Its area opens after the use_skill below.
    else if(type==='channel'){}
    // It leaves after the use_skill below, and hits nobody before the next tick.
    else if(type==='projectile'){}
    else if(type==='party_buff'&&e.applyStatus){
      for(const ally of partyOf(self,units))if(reaches(self,ally))applyStatus(self,ally,e.applyStatus,e.statusDurationTicks,{sourceSkillId:skillId,...statusNumbers(e,rank)});
      if(e.radius!==undefined)for(const foe of foesWithin(self,units,e.radius))if(reaches(self,foe))reveal(foe);
    }
    else if(type==='reveal'){for(const foe of foesWithin(self,units,Number(e.radius??1)))if(reaches(self,foe))reveal(foe);}
    else if(type==='pickpocket'){
      const rng=stream(self,`pickpocket:${target.id}`);const luck=e.saveButtLuck===true?Math.min(10,Math.max(0,Number(target.luk??0)))/100:0;
      const eligible=Object.keys(target.inventory).filter(id=>target.inventory[id]>0&&definitions.items?.[id]?.effect?.type!=='food_buff'&&definitions.items?.[id]?.type!=='food').sort();
      if(eligible.length&&rng.chance(Math.max(0,Number(e.chance??0.1)-luck))){const itemId=rng.pick(eligible);const quantity=Math.min(target.inventory[itemId],Math.max(1,Number(definitions.items?.[itemId]?.maxStack??target.inventory[itemId])));target.inventory[itemId]-=quantity;const old=target.itemsConsumed.find(i=>i.itemId===itemId);if(old)old.quantity+=quantity;else target.itemsConsumed.push({itemId,quantity});record(self,[target],'item_stolen',{type:'action',skillId,itemId});}
    }
    else if(type==='weapon_poison'&&e.applyStatus){
      const itemId=String(e.requiresItemId);self.inventory[itemId]--;const consumed=self.itemsConsumed.find(x=>x.itemId===itemId);if(consumed)consumed.quantity++;else self.itemsConsumed.push({itemId,quantity:1});
      // Not `damagePerTick`: the status sits on the wielder and must not hurt it.
      applyStatus(self,target,e.applyStatus,e.durationTicks,{sourceSkillId:skillId,procChance:Number(e.procChance),poisonDamagePerTick:Number(byRank(e.damagePerTickByRank,rank)),poisonIntervalTicks:Number(e.damageIntervalTicks),poisonDurationTicks:Number(e.poisonDurationTicks)});
    }
    else if(type==='steal'){
      const key=`${self.id}:${target.id}`;const attempt=(stealAttempts.get(key)??0)+1;stealAttempts.set(key,attempt);
      const faster=Math.max(0,speedNow(self)-speedNow(target));
      // Pickpocket has no Move Speed bonus.
      const chance=Math.min(Number(e.maxChance??1),Number(byRank(e.chanceByRank,rank))+(e.moveSpeedPerBonus?Math.floor(faster/e.moveSpeedPerBonus)*Number(e.bonusChance):0));
      if(target.stealTable?.length&&!target.robbed&&new Mulberry32(`${input.seed}:${key}:steal:${attempt}`).chance(chance)){stolen=new Mulberry32(`${input.seed}:${key}:steal-item`).weightedPick(target.stealTable).itemId;target.robbed=true;(self.stolenItems??=[]).push(stolen);}
    }
    else if(type==='defense_buff')applyStatus(self,target,'war_cry_def',Number(e.durationTicks??20),{sourceSkillId:skillId,defBonus:Number(e.defBonusPerRank??10)*rank});
    else if(type==='magic_barrier')applyStatus(self,target,'magic_barrier',Number(e.durationTicks??600),{sourceSkillId:skillId,absorbRemaining:Number(e.absorbPerRank??100)*rank});
    else if(healShare>0||Number(e.healAmount??0)>0)target.hp=Math.min(target.maxHp,target.hp+Number(e.healAmount??Math.floor(target.maxHp*healShare)));
    else if(type==='self_heal'||type==='heal'){
      const amount=Number(e.healFlat??Number(e.flatPerRank??50)*rank)+Math.floor(target.maxHp*Math.floor(power(self,'matk')/Number(e.matkScaleDenominator??20))/100);
      // Holy light burns Shadow: the same amount as damage (no mitigation, variance or element scaling).
      holyBurn=normalizeElement(def.element)==='holy'&&normalizeElement(target.element)==='shadow';
      if(holyBurn)dealt=damage(self,target,amount,'pure',`skill:${skillId}:${target.id}`,false,undefined,undefined,undefined,boost);
      else target.hp=Math.min(target.maxHp,target.hp+amount);
    }
    else if(type==='apply_status'&&e.status){
      // statusChance (absent: always lands, no random number drawn).
      const chance=byRank(e.statusChanceByRank,rank)??e.statusChance;
      if(chance===undefined||stream(self,`status:${skillId}:${target.id}`).chance(Number(chance))) {
        const reflectPercent=byRank(e.reflectPercentByRank,rank)??e.reflectPercent;
        applyStatus(self,target,e.status,byRank(e.statusDurationTicksByRank,rank)??e.durationTicks,{sourceSkillId:skillId,...(reflectPercent!==undefined?{reflectPercent:Number(reflectPercent)}:{}),...statusNumbers(e,rank)});
      }
    }
    // Execute: the HP that counts is that of this moment.
    else if(type==='physical_damage'&&e.targetHpBelowPercent!==undefined&&target.hp>=target.maxHp*e.targetHpBelowPercent/100){wasted('too_healthy');return;}
    else if(type!=='arcane_dynamo_passive') {
      if(type==='blinkstrike'&&skillRules) {
        // Behind, left, right, front, then diagonals; nowhere free → a Miss (SP and cooldown already spent, no jump).
        const occupied=new Set(blocked(self).map(gridKey));const landing=blinkLandingOrder(self.position,target.position).find(p=>!occupied.has(gridKey(p)));
        if(!landing){wasted('blink_blocked');return;}
        if(gridKey(landing)!==gridKey(self.position)){const from={...self.position};self.position={...landing};record(self,[target],'move',{type:'move',from,to:{...self.position},reason:'blinkstrike'});}
      }
      else if(type==='blinkstrike') {const path=findGridPathToRange(self.position,target.position,blocked(self),1);if(path?.length){const from={...self.position};self.position={...path[path.length-1]};record(self,[target],'move',{type:'move',from,to:{...self.position},reason:'blinkstrike'});}}
      if(run.length){const from={...self.position};self.position={...run[run.length-1]};record(self,[target],'move',{type:'move',from,to:{...self.position},reason:'charge',sourceSkillId:skillId});}
      const atk=power(self,'atk'),matk=power(self,'matk');
      let raw=atk;
      if(type==='physical_damage'||type==='charge')raw=e.multiplierPerRank===true?atk*rank:atk*Number(byRank(e.atkMultiplierByRank,rank)??e.atkMultiplier??1)+Number(e.flatPerRank??0)*rank+(e.defMultiplierByRank?defense(self)*byRank(e.defMultiplierByRank,rank)!:0);
      if(type==='physical_push')raw=Number(e.damagePerRank??50)*rank;
      if(type==='magic_damage')raw=matk*Number(e.matkMultiplier??1)+Number(e.flatPerRank??0)*rank;
      if(type==='magic_damage_remaining_sp')raw=matk+self.sp;
      if(type==='magic_damage_light_wisp')raw=matk*Number(e.matkMultiplier??1)+Number(e.flatPerRank??25)*rank+(Number(e.preCostSpDivisor??5)>0?Math.floor(spBefore/Number(e.preCostSpDivisor??5)):0);
      // Monster definitions may use damageMultiplier/flatDamage rather than player effect families.
      if(e.dmgMult!==undefined)raw=((def.damageType==='magical'?self.matk:self.atk)+sumStatus(self,def.damageType==='magical'?'matkBonus':'atkBonus'))*Number(e.dmgMult);
      if(e.damageMultiplier!==undefined)raw=(def.damageType==='magical'?self.matk:self.atk)*Number(e.damageMultiplier)+Number(e.flatDamage??0);
      const magic=def.damageType==='magical'||def.damageType==='magic'||type.startsWith('magic_');const damageType=def.damageType??(magic?'magical':'physical');
      splashRaw=raw;splashType=damageType;
      if(!elementalRules&&def.element)raw*=Number(target.elementalDamageTakenMultiplier?.[def.element]??(target.elementalResistances?.includes(def.element)?0.5:1));
      reach=gridDistance(self.position,target.position);
      // Fire on a frozen foe (consumeStatus): every stack it finds adds to this hit, and they are all gone.
      const spent=through&&e.consumeStatus?(target.statusEffects??[]).filter(s=>statusId(s)===e.consumeStatus):[];
      // Rupture: they are the whole of it.
      if(e.atkMultiplierPerStackByRank)raw=atk*Number(byRank(e.atkMultiplierPerStackByRank,rank))*spent.length;
      if(through)dealt=damage(self,target,spent.length?raw*(1+spent.length*Number(e.consumeBonusPerStack??0)):raw,damageType,`skill:${skillId}:${target.id}`,true,def.element,undefined,undefined,damageFactor(target,skillId)*boost);
      if(spent.length){target.statusEffects=target.statusEffects!.filter(s=>!spent.includes(s));statusEnded(target,spent[0]);}
      if(through)applySkillStatus(self,target,skillId,e,rank);
      // Push along the target's row to the furthest reachable column, never through another unit nor past a barrier (met at the end).
      if(type==='physical_push'&&through&&target.hp>0&&!shrugsOff(self,target,'push',skillId)&&!isUntouchableByPush(target,definitions)) {
        const from={...target.position};
        // New row-end pushes break equal-column ties towards the nearest horizontal edge.
        const direction=target.position.column===self.position.column&&e.sameColumnPushToNearestEdge===true
          ? (target.position.column<BATTLE_GRID_SIZE/2?-1:1)
          : target.position.column>=self.position.column?1:-1;
        const occupied=new Set(blocked(target).map(gridKey));
        while(e.pushToRowEnd===true||gridDistance(self.position,target.position)-1<Number(e.targetDistance??6)) {const next={row:target.position.row,column:target.position.column+direction};if(!validGridPosition(next)||occupied.has(gridKey(next))||!thrownTo(target,next))break;}
        if(gridKey(from)!==gridKey(target.position)){record(self,[target],'move',{type:'move',from,to:{...target.position},reason:'push'});interruptCast(target,'displaced');if(e.targetDebuffOnSuccessfulPush)applyStatus(self,target,String(e.targetDebuffOnSuccessfulPush),Number(e.targetDebuffDurationTicks??12),{sourceSkillId:skillId,moveSpeedMultiplier:Number(e.targetMoveSpeedMultiplier??0.2)});}
      }
      // Whoever takes the hit loses its cast or escape even with nowhere to be pushed. A longer stun already on it stays.
      if(e.miniStunTicks&&through&&target.hp>0&&!hasStatus(target,'stun'))applyStatus(self,target,'stun',e.miniStunTicks,{sourceSkillId:skillId});
    }
    record(self,[target],'use_skill',{type:'action',skillId,...rankEvent,...(Number(self.cooldowns![`skill:${skillId}`])>0?{cooldown:{key:`skill:${skillId}`,durationTicks:self.cooldowns![`skill:${skillId}`]}}:{}),damage:dealt,damageType:holyBurn?'pure':def.damageType??(type.startsWith('magic_')?'magical':'physical'),hit:true,crit:false,...(type===CAPTURE_SOUL?{reaction:true as const}:{}),...(!through&&!elsewhere?NO_EFFECT:splashRaw!==null?immune(target,splashType):{}),...extra,spSpent:spCost,healAmount:Math.max(0,target.hp-hpBefore)});
    // The caster is the target; everyone else standing gets the same share of their own max HP. Splashes: one use of the skill.
    if(type==='party_heal')for(const ally of units.filter(u=>u.team===self.team&&u.hp>0&&u.id!==target.id&&!u.servantOf&&reaches(self,u))){const before=ally.hp;ally.hp=Math.min(ally.maxHp,ally.hp+Math.floor(ally.maxHp*healShare));if(ally.hp>before)record(self,[ally],'splash',{type:'action',skillId,hit:true,healAmount:ally.hp-before});}
    if(stolen)record(self,[target],'steal',{type:'action',skillId,itemId:stolen});
    if(target.team!==self.team&&target.hp>0&&through){selfReact(target,'skill_aimed');const species=actorById.get(target.id)?.definitionId;if(species==='mon_unicorn')applyStatus(target,target,'magic_prowess',40,{matkBonus:20,sourceSkillId:'monster_skill_channel'});if(species==='mon_ruinsguardian')applyStatus(target,target,'prowess',40,{atkBonus:10,defBonus:10,sourceSkillId:'monster_skill_prowess'});}
    refundSp(self,dynamoRank);
    // The one whose soul was kept had already fallen.
    const lethal=target.hp<=0&&type!==CAPTURE_SOUL;
    if(lethal)death(target,self);
    // Reaper: brought down for good, not raised again at once by its own Fairy.
    if(lethal&&e.killHealPercent&&self.hp>0&&target.hp<=0){const before=self.hp;self.hp=Math.min(self.maxHp,before+Math.floor(self.maxHp*Number(e.killHealPercent)/100));if(self.hp>before)record(self,[target],'lifesteal',{type:'action',skillId,healAmount:self.hp-before});}
    if(target.team!==self.team&&!holyBurn)reflect(self,target,dealt,def.damageType??(type.startsWith('magic_')?'magical':'physical'));
    // Provoke lands for nothing on someone no skill has any effect on, and it is shown.
    if(type==='provoke')for(const foe of foesWithin(self,units,Number(e.areaRadius??1)))if(!reaches(self,foe))passesBy(self,foe,{skillId},'physical');
    const radius=Number(e.areaRadius??0);
    if(radius>0&&splashRaw!==null&&target.team!==self.team)for(const foe of units.filter(u=>u.team!==self.team&&u.hp>0&&u.id!==target.id&&gridDistance(areaCentre,u.position)<=radius)){
      if(self.hp<=0)break;
      if(isGone(foe))continue;
      if(!reaches(self,foe)){passesBy(self,foe,{skillId},splashType);continue;}
      // Full damage, its own roll; a status only with areaStatus 'all' (Disarm and Stun stay on the target). Not a use_skill: no cooldown, SP or mastery count.
      const hit=damage(self,foe,splashRaw,splashType,`skill:${skillId}:${foe.id}`,true,def.element,undefined,undefined,boost);
      if(e.areaStatus==='all')applySkillStatus(self,foe,skillId,e,rank);
      record(self,[foe],'splash',{type:'action',skillId,damage:hit,damageType:splashType,hit:true,...immune(foe,splashType)});
      if(foe.hp<=0)death(foe,self);else reveal(foe);reflect(self,foe,hit,splashType);
    }
    // Last: a pull moves the caster, which must not change who this skill already hit.
    if(dealt>0&&!lethal)react('damaged',target,self,{distance:reach,damageType:holyBurn?'pure':def.damageType??(type.startsWith('magic_')?'magical':'physical')});
    if(type==='projectile')launch(self,def,skillId,gridLine(self.position,target.position),power(self,'matk')*Number(byRank(e.matkMultiplierByRank,rank)),rankEvent,boost);
    if(type==='channel'&&self.hp>0) {
      const reachCells=Number(e.areaRadius??0);const side=Array.from({length:reachCells*2+1},(_,i)=>i-reachCells);
      const cells=side.flatMap(r=>side.map(c=>({row:areaCentre.row+r,column:areaCentre.column+c}))).filter(validGridPosition);
      const durationTicks=Number(e.durationTicks);const ground=openGround(self,skillId,rank,cells,durationTicks);
      const damageType=def.damageType==='physical'?'physical':'magical';
      const raw=damageType==='physical'?power(self,'atk')*Number(byRank(e.atkMultiplierByRank,rank)):power(self,'matk')*Number(e.matkMultiplier??0)+Number(e.flatPerRank??0)*rank;
      ground.status=e.groundStatus;
      ground.blast={everyTicks:Number(e.intervalTicks),hit:foe=>{
        // Splashes of the one use_skill above, like Fire Wall's: no cooldown, SP or mastery count.
        if(!reaches(self,foe)){passesBy(self,foe,{skillId,groundId:ground.id},damageType);return;}
        const hit=damage(self,foe,raw,damageType,`channel:${ground.id}:${foe.id}`,true,def.element,undefined,undefined,boost);
        record(self,[foe],'splash',{type:'action',skillId,groundId:ground.id,damage:hit,damageType,hit:true,...immune(foe,damageType)});
        if(foe.hp<=0)death(foe,self);else reveal(foe);
        reflect(self,foe,hit,damageType);
      }};
      self.channel={skillId,center:areaCentre,startedAtTick:tick,endsAtTick:tick+durationTicks,groundId:ground.id,...(overload?{overloaded:true as const}:{})};
      record(self,[target],'channel_start',{type:'channel',skillId,...rankEvent,groundId:ground.id,center:{...areaCentre},endsAtTick:tick+durationTicks});
      // One tick more, so it covers the last blast: `endChannel` takes it off.
      if(e.applyStatus)applyStatus(self,self,e.applyStatus,durationTicks+1,{sourceSkillId:skillId,thisFight:true});
    }
    // A wall meets whoever this skill put on it, once everything else is settled.
    if(wall)for(const foe of foesOn(wall))meetGround(wall,foe);
    else if(grounds.length)for(const {unit,cell} of stood)if(gridKey(unit.position)!==cell||stopped.has(unit.id)||(unit===target&&type==='revive_skill'))landed(unit);
    // A held skill is still going: `endChannel` does it.
    if(overload&&!self.channel)overheat(self);
  };
  const reflect=(source:BattleActorState,target:BattleActorState,dealt:number,damageType:string)=>{
    const type=['magic','magical'].includes(damageType)?'magic_reflection':'physical_reflection';const status=(target.statusEffects??[]).find(s=>statusId(s)===type);
    if(!status||dealt<=0||source.hp<=0||takesNone(source,damageType,definitions))return;
    const raw=dealt*Number(status.reflectPercent??30)/100;
    const reflected=Math.floor((type==='magic_reflection'?raw*magicTaken(source):BattleEngine.calculatePhysicalDamage(raw,defense(source)))*markedBy(source));
    loseHp(source,reflected);record(target,[source],'reflect',{type:'action',damage:reflected,damageType,hit:true});if(source.hp<=0)death(source,target);
  };
  /**
   * Riposte: the first melee basic attack aimed at whoever holds the stance is parried, whatever it would have rolled. It does no damage
   * and nothing a landed blow does; its striker takes its own ATK instead. Like any damage given back, that sets off nothing more.
   */
  const parry=(self:BattleActorState,target:BattleActorState):boolean=>{
    const stance=(self.basicAttackDamageType??'melee')==='melee'?(target.statusEffects??[]).find(s=>statusId(s)==='riposte'):undefined;
    if(!stance)return false;
    record(self,[target],'attack',{type:'action',damage:0,damageType:'physical',hit:false,crit:false,parried:true});
    target.statusEffects=target.statusEffects!.filter(s=>s!==stance);statusEnded(target,stance);
    const returned=damage(target,self,self.atk+sumStatus(self,'atkBonus'),'physical',`riposte:${self.id}`,true,'neutral',undefined,undefined,1,true);
    record(target,[self],'reflect',{type:'action',skillId:'riposte',damage:returned,damageType:'physical',hit:true});
    if(self.hp<=0)death(self,target);
    return true;
  };
  const resolveAttack=(self:BattleActorState,target:BattleActorState)=>{
    const recover=()=>{if(self.kind!=='monster'){self.attackLockTicks=BattleEngine.BASIC_ATTACK_LOCK_TICKS;self.attackPreparationStartsAtTick=tick+BattleEngine.BASIC_ATTACK_LOCK_TICKS+1;}};
    if(parry(self,target)) {
      // Spent by the swing, as on a miss.
      self.statusEffects=(self.statusEffects??[]).filter(s=>statusId(s)!=='tip_of_pain');recover();return;
    }
    const rng=stream(self,`attack:${target.id}`);const focus=self.skillDefs?.fearless_focus;const focusRank=Number(focus?.masteryRank??0);const distance=Math.max(0,gridDistance(self.position,target.position)-1);
    const accuracy=self.accuracy+gained(self,'accuracy')+sumStatus(self,'accuracyBonus')+focusRank*Number(focus?.effect?.accuracyPerRank??5)+(focusRank>0?distance*Number(focus?.effect?.accuracyPerSpace??5):0);
    const focusAtk=focusRank*Number(focus?.effect?.atkPerRank??5)+(focusRank>0?distance*Number(focus?.effect?.atkPerSpace??5):0);
    const hit=rng.chance(BattleEngine.calculateHitChance(accuracy,target.evasion+gained(target,'evasion'))/100);const rolledCrit=hit&&rng.chance(self.critChance/100);let dealt=0;
    // An ambush waits for the first blow that lands and is spent by it.
    const ambush=hit?flagged(self,'nextBasicAttackCrit'):[];const crit=rolledCrit||ambush.length>0;
    const magic=self.basicAttackDamageType==='magic';const damageType=magic?'magical':'physical';
    // Neither a miss nor a blow that can do nothing (Frost Heart) uses up the first one on this foe.
    const opening=hit&&!takesNone(target,damageType,definitions)&&!self.opened?.includes(target.id)?passivesOn(self,'opening')[0]:undefined;
    if(opening)(self.opened??=[]).push(target.id);
    const tip=magic?undefined:(self.statusEffects??[]).find(s=>statusId(s)==='tip_of_pain');
    const daggerHands=(self.masteryEquipment??[]).filter(hand=>hand.category==='dagger').length;const doubleRank=Number(self.skillDefs?.double_strike?.masteryRank??0);
    const count=hit&&daggerHands>0&&rng.chance(Math.min(1,daggerHands*doubleRank*0.05))?2:1;const damageComponents:number[]=[];
    if(hit) {
      const effectiveAtk=(magic?self.matk:self.atk)+sumStatus(self,magic?'matkBonus':'atkBonus')+focusAtk;
      // An element on the weapon (Elemental Infusion) is that of both hands.
      const infused=infusedElement(self,definitions);const armed={...self,atk:effectiveAtk,...(infused!==undefined?{basicAttackElement:infused,basicAttackElements:undefined}:{})};
      // Double Strike: only the first of the two blows is the opening one.
      for(let component=0;component<count;component++)damageComponents.push(damage(self,target,effectiveAtk*(crit?BattleEngine.CRIT_MULTIPLIER:1)*(tip?2:1),damageType,`attack-variance:${target.id}:${component}`,true,'neutral',basicAttackElementMultiplier(armed,target),target.essence?basicAttackElementShare(armed,'fire'):0));
      dealt=damageComponents.reduce((a,b)=>a+b,0);
      const swordRank=Number(self.skillDefs?.swordsmanship?.masteryRank??0);const bleed=definitions.statuses?.bleed;
      if(swordRank>0&&bleed&&stream(self,`swordsmanship:${target.id}`).chance(Number(bleed.procChancePerRank??0.01)*swordRank))applyStatus(self,target,'bleed',undefined,swordBleed(self,'swordsmanship'));
      if(opening?.applyStatus&&target.hp>0&&(opening.chance===undefined||stream(self,`reaction:${opening.skillId}:${target.id}`).chance(opening.chance))) {
        const interval=Number(opening.damageIntervalTicks??10);
        for(let stack=0;stack<Number(opening.stacks??1);stack++)applyStatus(self,target,opening.applyStatus,opening.durationTicks,{sourceSkillId:opening.skillId,damagePerTick:Number(opening.damagePerTick),damageIntervalTicks:interval,nextDamageAtTick:tick+interval,damageType:'pure',hitsOnExpiry:true});
      }
      // Venom Blade: one roll per landed basic attack, with a dagger still in hand.
      const blade=(self.statusEffects??[]).find(s=>statusId(s)==='venom_blade');
      if(blade&&daggerHands>0&&target.hp>0&&stream(self,`venom-blade:${target.id}`).chance(Number(blade.procChance)))applyStatus(self,target,'poison',Number(blade.poisonDurationTicks),{sourceSkillId:'venom_blade',...poisonPayload(self,{damagePerTick:Number(blade.poisonDamagePerTick),damageIntervalTicks:Number(blade.poisonIntervalTicks)})});
      refundSp(self,Number(self.skillDefs?.arcane_dynamo?.masteryRank??0));
      const shieldRank=Number(target.skillDefs?.shield_bash?.masteryRank??0);if(shieldRank>0&&distance===0&&rng.chance(Math.min(1,0.02*shieldRank)))applyStatus(target,self,'stun',10,{sourceSkillId:'shield_bash'});
      if(elementalRules&&target.hp>0&&self.passiveSkills?.includes('monster_skill_flaming_pound')) {
        const effect=self.skillDefs?.monster_skill_flaming_pound?.effects?.[0]??{};
        // One roll for both: alsoApplyStatus (absent in battles frozen before Heavy Slow) lands with the Burn.
        if(stream(self,`flaming-pound:${target.id}`).chance(Math.max(0,Math.min(1,Number(effect.statusChance??0.2))))){
          applyStatus(self,target,'burn',undefined,{sourceSkillId:'monster_skill_flaming_pound'});
          if(effect.alsoApplyStatus)applyStatus(self,target,String(effect.alsoApplyStatus),undefined,{sourceSkillId:'monster_skill_flaming_pound'});
        }
      }
      // Battles frozen before Silk Snare: the Giant Spider's old web, kept as it was for replays.
      if(actorById.get(self.id)?.definitionId==='mon_giantspider'&&!self.passiveSkills?.includes('monster_skill_silk_snare')) {const prey=self.skillDefs?.monster_skill_silk_prey?.effects?.[0]??{};if(rng.chance(Number(prey.chance??0.1)))applyStatus(self,target,'web_pack',Number(prey.durationTicks??20),{sourceSkillId:'monster_skill_silk_prey'});}
    }
    if(tip){self.statusEffects=(self.statusEffects??[]).filter(s=>statusId(s)!=='tip_of_pain');if(hit&&target.hp>0)applyStatus(self,target,'disarm',Number(tip.disarmTicks??20),{sourceSkillId:tip.disarmTicks?String(tip.sourceSkillId):'monster_skill_sting'});}
    if(ambush.length)self.statusEffects=self.statusEffects!.filter(s=>!ambush.includes(s));
    record(self,[target],'attack',{type:'action',damage:dealt,damageType,hit,crit,...(hit?immune(target,damageType):{}),...(opening?{procSkillId:opening.skillId}:{}),...(count>1?{damageComponents}:{})});
    for(const drain of passivesOn(self,'drain')){const before=self.hp;self.hp=Math.min(self.maxHp,before+Math.floor(dealt*Number(drain.healPercent)/100));if(self.hp>before)record(self,[target],'lifesteal',{type:'action',skillId:drain.skillId,healAmount:self.hp-before});}
    for(const status of ambush)statusEnded(self,status);
    const lethal=target.hp<=0;const reach=gridDistance(self.position,target.position);
    if(target.hp<=0)death(target,self);reflect(self,target,dealt,damageType);
    if(hit&&!lethal){react('basic_hit',self,target,{distance:reach,damageType});if(dealt>0)react('damaged',target,self,{distance:reach,damageType,basicStyle:self.basicAttackDamageType??'melee'});}
    recover();
  };
  /** Its speed now, slows included; true when it has saved up for one step. */
  const readyToStep=(self:BattleActorState):boolean=>{
    if(self.canMove===false||hasStatus(self,'stun'))return false;
    if(isRooted(self.statusEffects,definitions.statuses)){self.moveSpeed=0;return false;}
    const share=slowShare(self.essence);const penalty=share*combineMovePenalties(self.statusEffects,s=>{const def=definitions.statuses?.[statusId(s)]??{};return Number(def.moveSpeedPenaltyPerStack??def.moveSpeedPenalty??s.moveSpeedPenalty??0);});
    const multiplier=(self.statusEffects??[]).reduce((n,status)=>n*Math.max(0,Number(status.moveSpeedMultiplier??definitions.statuses?.[statusId(status)]?.moveSpeedMultiplier??1)),1);
    self.moveSpeed=Math.max(0,(Number(self.moveSpeedBase??self.moveSpeed??50)-penalty)*easedMultiplier(multiplier,share)*statusSpeedMultiplier('move',self.statusEffects,definitions.statuses,share));
    return self.movementGauge>=200;
  };
  /** A step into a barrier ends against it: the step is spent, and it does what it does. */
  const barred=(self:BattleActorState,next:GridPosition):boolean=>{
    const walls=barriersAt(self,next);if(!walls.length)return false;
    const fresh=walls.filter(g=>g.metAtTick.get(self.id)!==tick);
    if(!fresh.length){self.movementGauge=Math.min(self.movementGauge,200);return true;}
    const stepped={row:Math.sign(next.row-self.position.row),column:Math.sign(next.column-self.position.column)};
    self.movementGauge-=200;for(const ground of fresh)meetGround(ground,self,stepped);return true;
  };
  const approach=(self:BattleActorState,target:BattleActorState,range:number)=>{
    self.movementIntent=true;self.movementIntentRange=range;
    if(!readyToStep(self))return;
    const path=walkTo(self,target.position,units,range+1,barriers.solid(self));if(!path?.length){self.movementGauge=Math.min(self.movementGauge,200);return;}
    // Bodies ahead are crossed in one go to the free cell behind them. With none before its reach, it trades places with the first.
    const bodyOn=(cell:GridPosition)=>units.find(u=>u.hp<=0&&holdsCell(u)&&gridKey(u.position)===gridKey(cell));
    const free=path.findIndex(cell=>!bodyOn(cell));const run=path.slice(0,Math.max(0,free)+1);const body=free<0?bodyOn(path[0]):undefined;
    const wallCell=run.find(cell=>barriers.full(self,cell));if(wallCell&&barred(self,wallCell))return;
    // Every cell is a step: what the gauge does not hold yet is owed, and the next step waits for it.
    const from={...self.position};self.position={...run[run.length-1]};self.movementGauge-=200*run.length;
    if(body)body.position={...from};
    record(self,[target],'move',{type:'move',from,to:{...self.position},reason:'approach'});
    if(body)record(self,[body],'move',{type:'move',from:{...self.position},to:{...from},reason:'shove'});
  };
  /**
   * One step away from the nearest foe it can see. The edge of the grid is far enough: there it only keeps going, along
   * the edge, while a foe is right beside it.
   */
  const retreat=(self:BattleActorState)=>{
    self.movementIntent=true;
    const foes=units.filter(u=>u.team!==self.team&&u.hp>0&&!isUntargetable(u,definitions));
    if(!readyToStep(self)||!foes.length)return;
    const room=(p:GridPosition)=>({cells:Math.min(...foes.map(f=>gridDistance(p,f.position))),line:Math.min(...foes.map(f=>(p.row-f.position.row)**2+(p.column-f.position.column)**2))});
    const farther=(a:ReturnType<typeof room>,b:ReturnType<typeof room>)=>a.cells>b.cells||(a.cells===b.cells&&a.line>b.line);
    const here=room(self.position);const occupied=new Set(blocked(self).map(gridKey));
    const last=BATTLE_GRID_SIZE-1;const atEdge=[self.position.row,self.position.column].some(v=>v===0||v===last);
    let next:GridPosition|null=null;let best=here;
    for(const cell of gridNeighbors(self.position)){if(occupied.has(gridKey(cell)))continue;const there=room(cell);if(farther(there,best)&&(!atEdge||here.cells<=1)){next=cell;best=there;}}
    if(!next){self.movementGauge=Math.min(self.movementGauge,200);return;}
    if(barred(self,next))return;
    const from={...self.position};self.position=next;self.movementGauge-=200;
    record(self,[self],'move',{type:'move',from,to:{...next},reason:'retreat'});
  };
  const silenced=(unit:BattleActorState)=>hasStatus(unit,'silence')||hasStatus(unit,'silenced');
  // Monsters with a `flee` Gambit line: one escape attempt per fight.
  const escapers=new Set(actors.filter(a=>a.kind==='monster'&&activeGambitLines(a.gambits).some((line:any)=>(line.action?.id??line.action?.type)==='flee')).map(a=>a.id));
  /** The same speed contest as a player's flight, against the fastest living opponent, slows of this moment included. */
  const resolveFlee=(self:BattleActorState)=>{
    // Nobody left to get away from: the fight ends as it stands.
    if(!units.some(u=>u.team!==self.team&&u.hp>0))return;
    self.fleeing=null;
    const rooted=isRooted(self.statusEffects,definitions.statuses);
    const chancePercent=fleeChance({moveSpeed:speedNow(self),rooted},Math.max(0,...units.filter(u=>u.team!==self.team&&u.hp>0).map(speedNow)));
    const success=stream(self,'flee').nextPercent()<chancePercent;
    if(success){self.escaped=true;self.pendingCast=null;}
    record(self,[self],success?'flee_success':'flee_fail',{type:'flee',chancePercent,...(rooted?{cause:'root' as const}:{})});
  };
  const escapedActorIds:string[]=[];
  const choose=(actor:BattleActor,self:BattleActorState,gauge:'attack'|'cast')=>selectGroupGambit(actor,self,units,gauge,definitions,()=>stream(self,`target:${gauge}`).next(),elementalRules?1:0,undefined,barriers);
  /** Ticks between two of its basic attacks, slows and boosts included. */
  const attackPreparation=(actor:BattleActor,self:BattleActorState):number=>{
    let penalty=0;for(const s of self.statusEffects??[]){const def=definitions.statuses?.[statusId(s)]??{};penalty+=Number(def.attackSpeedPenaltyPerStack??def.attackSpeedPenalty??s.attackSpeedPenalty??0);}
    const left=statusSpeedMultiplier('attack',self.statusEffects,definitions.statuses);
    return actor.kind==='monster'?Math.max(0,(BattleEngine.slowedAttackInterval(Number(actor.attackIntervalTicks??12),left)+penalty*18/800)/(hasStatus(self,'rage')?2:1)/slowedTo(self,'attackSpeedMultiplier')):BattleEngine.attackDurationTicks(BattleEngine.slowedAttackSpeed(Number(self.attackSpeed??100+self.agi*2)+gained(self,'attackSpeed')-penalty,left))/multiplyStatus(self,'attackSpeedMultiplier')/slowedTo(self,'attackSpeedMultiplier');
  };
  /** Ticks until a spell written above this line is back for a foe within its reach. Infinity: none is coming. */
  const spellBackIn=(actor:BattleActor,self:BattleActorState,attackLine:TargetedGambitChoice['line']):number=>{
    let soonest=Infinity;
    for(const line of GambitEvaluator.normalizeGambitPage(activeGambitLines(actor.gambits)).lines) {
      if(line.action.id!=='use_skill'||(line.priority??999)>=(attackLine.priority??999))continue;
      const key=`skill:${actionParams(line.action).skillId}`;const wait=Math.max(Number(self.cooldowns?.[key]??0),Number(self.castLockTicks??0));
      if(wait<=0||wait>=soonest)continue;
      const then=selectGroupGambit(actor,{...self,cooldowns:{...self.cooldowns,[key]:0}},units,'cast',definitions,()=>0,elementalRules?1:0,undefined,barriers);
      if(then?.action.id!=='use_skill'||`skill:${actionParams(then.action).skillId}`!==key||then.target.team===self.team)continue;
      if(inReach(self,then.target,skillReach(actionSkillDefinition(self,then.action)??{})))soonest=wait;
    }
    return soonest;
  };
  /** Would the walk to this basic attack end in a blow before the spell it is waiting for is back? Turning back halfway helps nobody. */
  const worthWalking=(actor:BattleActor,self:BattleActorState,attack:TargetedGambitChoice):boolean=>{
    if(!waitsForSpells||actor.kind!=='character')return true;
    const back=spellBackIn(actor,self,attack.line);if(back===Infinity)return true;
    let steps=walkTo(self,attack.target.position,units,attackReach(self)+1,barriers.solid(self))?.length??Infinity;
    readyToStep(self);const speed=Number(self.moveSpeed??0);let stride=self.movementGauge;
    const preparation=attackPreparation(actor,self);let ready=self.attackGauge;
    for(let ahead=0;ahead<back;ahead++) {
      if(ahead>0){stride=Math.min(stride,200)+speed;ready+=preparation<=0?1:1/preparation;}
      if(steps<=0&&ready>=1-1e-12)return true;
      if(steps>0&&stride>=200){stride-=200;steps--;}
      // A blow that comes up on the way is spent, as below.
      if(ready>=1-1e-12)ready=0;
    }
    return false;
  };
  // A tie to someone who is not here (another fight's guard) holds nothing.
  for(const unit of units)if(unit.statusEffects?.some(s=>definitions.statuses?.[statusId(s)]?.tiedToSource))unit.statusEffects=unit.statusEffects.filter(s=>!definitions.statuses?.[statusId(s)]?.tiedToSource||units.some(u=>u.id===s.byActorId&&u.hp>0));
  // The servants that were standing when the fight began. One nobody can describe any more is gone.
  for(const owner of [...units])for(const status of (owner.statusEffects??[]).filter(s=>statusId(s)===SERVANT_STATUS))
    if(owner.hp>0&&Number(status.hp)>0&&!servants.has(owner.id)&&definitions.servants?.[String(status.monsterId)])bringServant(owner,status);
    else owner.statusEffects=owner.statusEffects!.filter(s=>s!==status);
  const anyActions=actors.some(a=>activeGambitLines(a.gambits).length>0);
  // Prove this narrow stalemate without applying a general duration limit: no
  // actor can move, no active line can do anything except attack, no status
  // can change that, and every opposing pair starts outside attack range.
  const immobileMeleeOnly = units.every(unit => unit.hp>0) && actors.every(actor => {
    const unit=states[actor.id];
    const immobile=unit.canMove===false || Number(unit.moveSpeedBase??unit.moveSpeed??50)<=0;
    const attacksOnly=activeGambitLines(actor.gambits).every(line => {
      const action=line.action as GroupGambitAction;
      return (action.id??action.type)==='attack';
    });
    return immobile && attacksOnly && (unit.statusEffects??[]).length===0;
  }) && units.every(unit => units.filter(target=>target.team!==unit.team).every(target => {
    const range=attackReach(unit);
    return gridDistance(unit.position,target.position)-1>range;
  }));
  if(!tournament && immobileMeleeOnly)return {version:2,outcome:'loss',events,actorsAfter:states,durationTicks:0,ended:true,termination:'stalemate'};
  if(!tournament && !anyActions&&units.every(s=>!(s.statusEffects??[]).some(x=>Number(x.damagePerTick??0)>0)))return {version:2,outcome:'loss',events,actorsAfter:states,durationTicks:0,ended:true,termination:'stalemate'};
  // Tournament mutual defeat: everyone back to the start, full HP and SP; the fight goes on.
  const restartTournament = () => {
    for (const unit of units) {
      const actor = actorById.get(unit.id)!;
      unit.position = { ...actor.position };
      delete unit.body;
      unit.hp = unit.maxHp;
      unit.sp = unit.maxSp;
      unit.cooldowns = {};
      unit.statusEffects = [];
      unit.pendingCast = null;
      unit.targetId = undefined;
      if (unit.opened) unit.opened = [];
      if (unit.spentSkills) unit.spentSkills = [];
      unit.attackGauge = 0;
      unit.castGauge = 0;
      unit.movementGauge = 0;
      unit.attackLockTicks = 0;
      unit.castLockTicks = 0;
      unit.attackPreparationStartsAtTick = tick + 1;
    }
    for (const ground of [...grounds]) closeGround(ground);
    for (const flight of [...flights]) land(flight);
    record(units[0], units, 'tournament_restart', { type: 'lifecycle', reason: 'revive' });
  };
  // Rules v2 sudden death: bombs explode (damage to everyone alive in the 3x3, then pushes from the rim inwards), then
  // the next bomb lands. Fighters do not dodge them.
  const resolveBombs = () => {
    for (const bomb of pendingBombs.filter(b => b.explodesAtTick === tick)) {
      pendingBombs.splice(pendingBombs.indexOf(bomb), 1);
      const inArea = (unit: BattleActorState) => unit.hp > 0 && gridDistance(unit.position, bomb.cell) <= TOURNAMENT_BOMB.radius;
      const hit = units.filter(inArea);
      for (const unit of hit) {
        if (isGone(unit)) continue;
        const dealt = isImmuneToDamage(unit, definitions) ? 0 : TOURNAMENT_BOMB.damage;
        loseHp(unit, dealt);
        record(unit, [unit], 'tournament_bomb_explode', { type: 'action', bombId: bomb.id, cell: { ...bomb.cell }, damage: dealt, damageType: 'pure', ...immune(unit) });
        if (unit.hp === 0) death(unit); else reveal(unit);
      }
      // Farthest first, so the rim moves out of the way of those nearer the centre (stable on ties).
      const pushed = hit.filter(unit => unit.hp > 0 && !isUntouchableByPush(unit, definitions)).map((unit, order) => ({ unit, order }))
        .sort((x, y) => gridDistance(y.unit.position, bomb.cell) - gridDistance(x.unit.position, bomb.cell) || x.order - y.order)
        .map(({ unit }) => unit);
      for (const unit of pushed) {
        const occupied = new Set(blocked(unit).map(gridKey));
        const from = { ...unit.position };
        const to = bombPushTarget(bomb.cell, from, occupied,
          () => [...new Mulberry32(`${input.seed}:bomb:${bomb.id}:push:${unit.id}`).pick([...BOMB_PUSH_DIRECTIONS])] as [number, number],
          next => barrierFor(unit, next));
        if (gridKey(from) === gridKey(to)) { if (stopped.has(unit.id)) landed(unit); continue; }
        unit.position = to;
        record(unit, [unit], 'move', { type: 'move', from, to: { ...to }, reason: 'push' });
        interruptCast(unit, 'displaced');
        landed(unit);
      }
      durationTicks = tick + 1;
      if (!living('a').length && !living('b').length) restartTournament();
      if (!living('a').length || !living('b').length) return;
    }
    if (tick === nextBombLandTick) {
      const id = bombCount++;
      const rng = new Mulberry32(`${input.seed}:bomb:${id}`);
      const cell = { row: rng.nextInt(0, BATTLE_GRID_SIZE), column: rng.nextInt(0, BATTLE_GRID_SIZE) };
      const explodesAtTick = tick + bombFuseTicks;
      pendingBombs.push({ id, cell, explodesAtTick });
      record(stadium, [], 'tournament_bomb_land', { type: 'action', bombId: id, cell: { ...cell }, explodesAtTick });
      nextBombLandTick += tournamentBombGapTicks(bombCount);
      durationTicks = tick + 1;
    }
  };
  for(tick=0;tick<maxTicks&&tick<=throughTick;tick++) {
    // A channel closes its own, after the last blast.
    for(const ground of grounds.filter(g=>g.expiresAtTick<=tick&&states[g.ownerId].channel?.groundId!==g.id))closeGround(ground);
    if (tournamentVersion === 1 && tick >= suddenDeathTick && (tick - suddenDeathTick) % lightningInterval === 0) {
      const ordered = (team: string) => living(team).sort((a, b) =>
        (actorById.get(a.id)?.orderIndex ?? 0) - (actorById.get(b.id)?.orderIndex ?? 0));
      const queues = { a: ordered('a'), b: ordered('b') };
      while (queues.a.length || queues.b.length) {
        const other = nextLightningTeam === 'a' ? 'b' : 'a';
        const target = queues[nextLightningTeam].shift() ?? queues[other].shift();
        if (!target) break;
        if (isGone(target)) continue;
        const dealt = isImmuneToDamage(target, definitions) ? 0 : lightningDamage;
        loseHp(target, dealt);
        record(target, [target], 'tournament_lightning', { type: 'action', damage: dealt, damageType: 'pure', ...immune(target) });
        lightningDamage += 20;
        if (target.hp === 0) death(target);
        nextLightningTeam = target.team === 'a' ? 'b' : 'a';
        if (!living('a').length || !living('b').length) break;
      }
      durationTicks = tick + 1;
    }
    if (bombs && tick >= suddenDeathTick) resolveBombs();
    // A dead team still gets its immediate Fairy opportunity from the death handler.
    if(!living('a').length||!living('b').length){ended=true;termination=living('a').length?'victory':'defeat';break;}
    for(const self of units) {
      for(const key of Object.keys(self.cooldowns!))self.cooldowns![key]=Math.max(0,self.cooldowns![key]-1);if(tick>0){self.attackLockTicks=Math.max(0,Number(self.attackLockTicks??0)-1);self.castLockTicks=Math.max(0,Number(self.castLockTicks??0)-1);}
      const isExpired=(s:any)=>Number(s.expiresAtTick??Infinity)<=tick;
      // A hitsOnExpiry status still owes the hit due on its expiry tick: it stays through this tick's damage, then expires.
      const lastHits=self.hp>0?(self.statusEffects??[]).filter((s:any)=>isExpired(s)&&s.hitsOnExpiry===true&&Number(s.nextDamageAtTick)<=Number(s.expiresAtTick)):[];
      const expired=(self.statusEffects??[]).filter(s=>isExpired(s)&&!lastHits.includes(s));self.statusEffects=(self.statusEffects??[]).filter(s=>!isExpired(s)||lastHits.includes(s));for(const status of expired)statusEnded(self,status);
      if(self.hp>0)for(const s of self.statusEffects??[]) {
        const def=definitions.statuses?.[statusId(s)]??{};const interval=Number(s.damageIntervalTicks??def.damageIntervalTicks??10);const next=Number(s.nextDamageAtTick??Number(s.appliedAtTick??0)+interval);
        if(Number(s.damagePerTick??def.damagePerStack??0)>0&&tick>=next){
          // Out of reach of any damage, the rhythm goes on.
          if(isImmuneToDamage(self,definitions)){s.nextDamageAtTick=tick+Math.max(1,interval);continue;}
          const raw=Math.max(0,Number(s.damagePerTick??def.damagePerStack??0));
          const profile=periodicDamageProfile(s,def);
          // The essences' cuts follow what the tick is: magic, Fire, or both.
          const taken=self.essence?.damageTaken;const magicTick=['magic','magical'].includes(profile.damageType);
          const reaching=taken&&profile.damageType!=='pure'?raw*(magicTick?Number(taken.magic??1):1)*fireTaken(taken,normalizeElement(profile.element)==='fire'?1:0):raw;
          let dealt=elementalRules?periodicDamageAmount(profile.damageType==='pure'?reaching:reaching*markedBy(self),s,def,self,magicTaken(self)):s.damageType==='magic'?Math.floor(raw*magicTaken(self)):raw;
          if(elementalRules&&statusId(s)==='burn'&&magicTick)dealt=absorbMagic(self,dealt);
          loseHp(self,dealt);s.nextDamageAtTick=tick+Math.max(1,interval);
          const sourceId=String(s.sourceActorId??'');
          const sourceActor=s.sourceActor??(sourceId.startsWith('monster:')?'monster':sourceId? 'character':self.kind==='monster'?'character':'monster');
          const source=states[sourceId]??(elementalRules?{id:sourceId||`carried:${sourceActor}`} as BattleActorState:self);
          record(source,[self],'status_tick',{type:'status',statusId:statusId(s),damage:dealt,...(elementalRules?{sourceSkillId:String(s.sourceSkillId??''),sourceActor,damageType:profile.damageType,element:String(profile.element)}:{})});if(self.hp<=0){death(self,states[sourceId]);break;}
        }
      }
      // A revive that cleanses has already removed the status: no expiry to report then.
      for(const status of lastHits)if(self.statusEffects?.includes(status)){self.statusEffects=self.statusEffects.filter(s=>s!==status);statusEnded(self,status);}
      if(self.hp<=0)continue;
    }
    advanceFlights();
    // Whoever is raised in this tick acts from the next one.
    for(const actor of [...actors]) {
      const self=states[actor.id];if(self.hp<=0||hasStatus(self,'stun'))continue;
      self.movementIntent=false;
      if(!self.channel&&cannotAct(self,definitions))continue;
      // Standing still (in range, casting) earns at most the next step: no banked dash afterwards (it also voided slows).
      if(tick>0)self.movementGauge=(cappedMovement?Math.min(Number(self.movementGauge),200):Number(self.movementGauge))+Number(self.moveSpeed??self.moveSpeedBase??50);
      if(self.channel){holdChannel(self);self.attackGauge=0;continue;}
      // Preparing to escape: nothing else happens until it resolves or is cancelled.
      if(self.fleeing){if(self.fleeing.resolvesAtTick<=tick)resolveFlee(self);self.attackGauge=0;continue;}
      if(escapers.has(self.id)&&!self.fleeAttempted&&!self.pendingCast&&!silenced(self)) {
        const line=selectGroupGambit(actor,self,units,'flee',definitions,()=>0,elementalRules?1:0);
        if(line){const resolvesAtTick=tick+Number(actionParams(line.action).prepareTicks);self.fleeAttempted=true;self.fleeing={resolvesAtTick};self.attackGauge=0;self.castGauge=0;record(self,[self],'flee_start',{type:'flee',resolvesAtTick});continue;}
      }
      if(self.pendingCast) {
        const pending=self.pendingCast;
        if(pending.resolvesAtTick<=tick){self.pendingCast=null;const original=states[pending.targetId];const skill=self.skillDefs?.[String(actionParams(pending.action).skillId)]??definitions.skills?.[String(actionParams(pending.action).skillId)];
          // Target identity is frozen at cast start; dead targets cause a deterministic fizzle (for a revive: whoever is already up; for Necromancer: the soul gone; for Dispel: nothing left to take off; for a status only the strongest of which counts: one came that it does not beat; for one its target withstands by now: Bulwark; for Rupture: no Bleed left; for Mana Burn: no SP left; for Blink Strike: roots came; for an ally: no skill has any effect on it now).
          if(original&&!isHeldBack(self,skill?.effect?.type,definitions)&&(skill?.effect?.type!==SUMMON_SERVANT||soulToRaise(self,definitions))&&(skill?.effect?.type!=='dispel'||dispellableStatuses(self,original,definitions).length>0)&&!isOutdone(self,pending.action,original,units,definitions)&&!hasNothingToSpend(skill?.effect,original)&&!changesNothing(self,pending.action,original,definitions)&&!isOutOfReach(self,original,definitions)&&!doesNothingTo(skill?.effect,original,definitions)&&(skill?.effect?.type==='revive_skill'?original.hp<=0:original.hp>0)&&!original.escaped&&(skill?.target!=='foe'||original.team!==self.team))decided(self,pending.lineId,()=>resolveSkill(self,pending.action,original));
          else record(self,original?[original]:[],'cast_fizzle',{type:'action',skillId:String(actionParams(pending.action).skillId)});
          if(self.kind==='monster'&&self.hp>0&&!self.channel){const next=choose(actor,self,'cast');const nextSkillId=String(next? actionParams(next.action).skillId:'');const nextDef:CombatSkillDefinition=self.skillDefs?.[nextSkillId]??{};const duration=Math.max(0,Number(nextDef.baseCastTicks??BattleEngine.DEFAULT_MONSTER_CAST_TICKS));const range=skillReach(nextDef);if(next?.action.id==='use_skill'&&nextSkillId===String(actionParams(pending.action).skillId)&&Number(nextDef.cooldownTicks??0)===0&&duration>0&&inReach(self,next.target,range)){self.pendingCast={action:JSON.parse(JSON.stringify(next.action)),targetId:next.target.id,resolvesAtTick:tick+duration,startedAtTick:tick,...(typeof next.line.id==='string'?{lineId:next.line.id}:{})};decided(self,next.line.id,()=>record(self,[next.target],'cast_start',{type:'cast',skillId:nextSkillId,resolvesAtTick:tick+duration}));}}
        }
        self.attackGauge=0;continue;
      }
      const cast=choose(actor,self,'cast');
      if(!cast||cast.action.id!=='use_skill'){const attackIntent=choose(actor,self,'attack');if(attackIntent)setTarget(self,attackIntent.target);}
      // Replay old immutable inputs with their passive definition; new encounters use the active Gambit skill.
      if(actor.definitionId==='mon_arcanewisp'&&self.skillDefs?.monster_skill_magic_reflection?.kind==='passive'&&self.sp<Number(self.skillDefs?.monster_skill_arcane_surge?.spCost??60)&&!hasStatus(self,'silence')&&!hasStatus(self,'magic_reflection'))applyStatus(self,self,'magic_reflection',30,{reflectPercent:30,sourceSkillId:'monster_skill_magic_reflection'});
      if(cast?.action.id==='use_skill'&&Number(self.castLockTicks??0)<=0) {
        const skillId=String(actionParams(cast.action).skillId);const def:CombatSkillDefinition=actionSkillDefinition(self,cast.action)??definitions.skills?.[skillId]??{};const range=skillReach(def);
        setTarget(self,cast.target);
        if(!inReach(self,cast.target,range)&&def.effect?.type!=='blinkstrike')decided(self,cast.line.id,()=>approach(self,cast.target,range));
        else {const ticks=actor.kind==='monster'?Math.max(0,Number(def.baseCastTicks??BattleEngine.DEFAULT_MONSTER_CAST_TICKS)):effectiveSkillCastTicks(def.baseCastTicks,(Number(self.castTimeReduction??self.dex*2)+gained(self,'castTimeReduction'))*multiplyStatus(self,'castTimeReductionMultiplier')*slowedTo(self,'castTimeReductionMultiplier'));self.attackGauge=0;self.castGauge=0;
          decided(self,cast.line.id,()=>{if(ticks===0)resolveSkill(self,cast.action,cast.target);else {self.pendingCast={action:JSON.parse(JSON.stringify(cast.action)),targetId:cast.target.id,resolvesAtTick:tick+ticks,startedAtTick:tick,...(typeof cast.line.id==='string'?{lineId:cast.line.id}:{})};record(self,[cast.target],'cast_start',{type:'cast',skillId,...(actionParams(cast.action).skillRank!==undefined?{skillRank:Number(actionParams(cast.action).skillRank)}:{}),resolvesAtTick:tick+ticks});}});continue;}
      }
      const retreating=flagged(self,'retreat').length>0;if(retreating)retreat(self);
      if(Number(self.attackLockTicks??0)<=0) {
        const preparation=attackPreparation(actor,self);
        self.attackGauge=preparation<=0?1:tick>=Number(self.attackPreparationStartsAtTick??0)?self.attackGauge+1/preparation:self.attackGauge;
        // Out of the fight, the blow is held ready for the moment it comes back; an ambush keeps it ready on the way to its target.
        if(retreating)self.attackGauge=Math.min(1,self.attackGauge);
        else if(self.attackGauge>=1-1e-12){self.attackGauge=0;const attack=choose(actor,self,'attack');if(attack){setTarget(self,attack.target);const range=attackReach(self);if(!inReach(self,attack.target,range)){if(flagged(self,'nextBasicAttackCrit').length)self.attackGauge=1;if(!self.movementIntent&&worthWalking(actor,self,attack))decided(self,attack.line.id,()=>approach(self,attack.target,range));}else decided(self,attack.line.id,()=>resolveAttack(self,attack.target));}}
        // Keep approaching between gauge fires only while a legal attack asks for it.
        // A retained spell target alone must not pull a caster into melee on cooldown.
        else if(!self.movementIntent){const attack=choose(actor,self,'attack');if(attack){setTarget(self,attack.target);const range=attackReach(self);if(!inReach(self,attack.target,range)&&worthWalking(actor,self,attack))decided(self,attack.line.id,()=>approach(self,attack.target,range));}}
      }
      if(self.hp>0&&Number(self.castLockTicks??0)<=0&&immediateItems&&actor.kind!=='monster'){const choice=choose(actor,self,'cast');if(choice?.action.id==='use_item'){setTarget(self,choice.target);decided(self,choice.line.id,()=>resolveItem(self,choice.action,choice.target));}}
      else if(self.hp>0&&Number(self.castLockTicks??0)<=0){self.castGauge++;if(self.castGauge>=BattleEngine.castGaugeThreshold(self.dex)){self.castGauge=0;const choice=choose(actor,self,'cast');if(choice?.action.id==='use_item'){setTarget(self,choice.target);decided(self,choice.line.id,()=>resolveItem(self,choice.action,choice.target));}}}
    }
    // Aramaian Warden's essence: nobody stays invisible right beside its wearer.
    for(const unit of units)if(unit.hp>0&&unit.essence?.flags.includes('revealAdjacent'))for(const foe of units)if(foe.team!==unit.team&&foe.hp>0&&gridDistance(unit.position,foe.position)<=1)reveal(foe);
    settleFlights();
    tendGrounds();
    // Nobody can finish this fight: the living monsters give up, whatever holds them.
    if(input.foesFleeAtTick!==undefined&&tick+1>=input.foesFleeAtTick&&units.some(u=>u.kind==='character'&&u.hp>0))for(const foe of units)if(foe.kind==='monster'&&!foe.servantOf&&foe.hp>0&&!foe.escaped){
      foe.fleeing=null;foe.pendingCast=null;foe.escaped=true;record(foe,[foe],'flee_success',{type:'flee',chancePercent:100});
    }
    // Whoever got away leaves at the end of the tick: no more target, splash or victory count. `states` keeps it.
    for(let i=units.length-1;i>=0;i--)if(units[i].escaped){const id=units[i].id;escapedActorIds.push(id);units.splice(i,1);actors.splice(actors.findIndex(a=>a.id===id),1);}
    // A fallen servant is gone: no cell, no body to raise.
    for(let i=units.length-1;i>=0;i--)if(units[i].servantOf&&units[i].hp<=0){const id=units[i].id;units.splice(i,1);actors.splice(actors.findIndex(a=>a.id===id),1);}
    for(const self of units) {
      if(self.hp>0&&(tick+Number(input.regenTickOffset??0))%20===19){const hp=self.hp,sp=self.sp;const food=(self.foodBuffs??[]).filter(buff=>buff.remainingTicks>1);self.hp=Math.min(self.maxHp,self.hp+self.hpRegenPerTenTicks+food.reduce((n,b)=>n+b.hpRegenPerTenTicks,0));self.sp=Math.min(self.maxSp,self.sp+self.spRegenPerTenTicks+food.reduce((n,b)=>n+b.spRegenPerTenTicks,0));if(self.hp!==hp||self.sp!==sp)record(self,[self],'regen',{type:'regen',hpGain:self.hp-hp,spGain:self.sp-sp});}
for(const key of Object.keys(self.foodDigestRemainingTicksByItem!))self.foodDigestRemainingTicksByItem![key]=Math.max(0,self.foodDigestRemainingTicksByItem![key]-1);self.foodBuffs=(self.foodBuffs??[]).map(b=>({...b,remainingTicks:b.remainingTicks-1})).filter(b=>b.remainingTicks>0);self.foodBuffTicksRemaining=Math.max(0,Number(self.foodBuffTicksRemaining??0)-1);}
    durationTicks=tick+1;
    // Mutual defeat can still happen through effects resolved on the same tick.
    if (tournament && !living('a').length && !living('b').length) restartTournament();
    if(!living('a').length||!living('b').length){ended=true;termination=living('a').length?'victory':'defeat';break;}
  }
  // Nobody left to hold it against.
  if(ended){for(const unit of units)endChannel(unit,'done');for(const flight of [...flights])land(flight);}
  // What the next fight starts from.
  for(const [ownerId,servant] of servants)for(const status of states[ownerId].statusEffects??[])if(statusId(status)===SERVANT_STATUS)status.hp=servant.hp;
  if(!ended) {if(durationTicks>=maxTicks){ended=false;termination='limit';}else termination='checkpoint';}
  return {version:2,outcome:ended&&termination==='victory'?'win':'loss',events,actorsAfter:states,durationTicks,ended,termination,...(escapedActorIds.length?{escapedActorIds}:{})};
}
export function simulateBattleV2(input:BattleInputV2):BattleResultV2 {return execute(input);}
export function replayBattleV2(input:BattleInputV2,throughTick:number):BattleResultV2 {
  if(!Number.isFinite(throughTick)||throughTick<0)throw new Error('Replay tick must be finite and nonnegative');
  return execute({...input,elementalRulesVersion:input.elementalRulesVersion??0},Math.floor(throughTick));
}
