import type { BattleActor, BattleActorState, BattleDefinitionsV2, CombatEffectDefinition, CombatSkillDefinition, GroupGambitAction, GroupGambitLine } from '../types/group-battle';
import type { CombatantSnapshot, GambitGaugeType } from './index';
import { activeGambitLines } from './active-gambits';
import { actionSkillDefinition } from './action-skill';
import { GambitEvaluator } from './index';
import { CAPTURE_SOUL, conditionScopeOf, isKoCondition, isSelectorCondition, itemTargetErrorFor, legacyItemTarget, lineScopeOf, skillTargetOf, GAMBIT_ITEM_TARGETS, type GambitItemTarget } from './item-target';
import { SUMMON_SERVANT, soulToRaise } from './servant';
import { isImmune } from './ranks';
import { isRooted } from '../world-activity';
import { normalizeElement } from '../elements';
import type { GridPosition } from '../types/group-battle';
import { farthestFreeCell, findGridPathToRange, gridDistance, gridDistanceField, gridKey, gridLine } from './grid';
export const actionParams=(action:GroupGambitAction):Record<string,string|number|undefined>=>({...action,...action.params}) as Record<string,string|number|undefined>;
/** It takes up its cell: it stands, or its body lies there (`body`, movementRulesVersion 3). */
export const holdsCell=(unit:BattleActorState):boolean=>unit.hp>0||unit.body===true;
/**
 * What keeps a unit off a cell (movementRulesVersion 3).
 * - Half barrier: a body. With no way around it is crossed, in one go, and never stood on: bodies delay, they never wall in.
 * - Full barrier: a foe's wall (`ground_wall`). Nobody gets past it on foot, thrown or pulled. One that does something to whoever touches it
 *   (Fire Wall) is walked into; one that does nothing (`solid`) is a cell taken, so the way goes around it.
 */
export interface Barriers { /** A full barrier for this unit. */ full:(unit:BattleActorState,cell:GridPosition)=>boolean; /** The cells of the full barriers it goes around. */ solid:(unit:BattleActorState)=>GridPosition[] }
const NO_BARRIERS:Barriers={full:()=>false,solid:()=>[]};
/** The way up to `range` cells from `goal`: around everyone; or else over the bodies to a free cell; or else, with none that near, to the cell of a body. */
export function walkTo(self:BattleActorState,goal:GridPosition,states:BattleActorState[],range=1,solid:GridPosition[]=[]):GridPosition[]|null {
  const others=states.filter(s=>s.id!==self.id&&holdsCell(s));const bodies=others.filter(s=>s.hp<=0).map(s=>s.position);
  const closed=[...others.filter(s=>s.hp>0).map(s=>s.position),...solid];const way=(blocked:GridPosition[],crossOnly?:GridPosition[])=>findGridPathToRange(self.position,goal,blocked,range,crossOnly);
  return way([...closed,...bodies])??(bodies.length?way(closed,bodies)??way(closed):null);
}
export function actorDistance(self:BattleActorState,target:BattleActorState,states:BattleActorState[]):number {
  if(self.id===target.id) return 0;
  const ranged=self.combatStyle==='ranged'||self.basicAttackDamageType==='ranged'||Number(self.basicAttackRange??0)>0;
  if(ranged) return Math.max(0,gridDistance(self.position,target.position)-1);
  const path=walkTo(self,target.position,states);
  return path?.length??Infinity;
}
const statusDefinitions=(unit:BattleActorState,definitions:BattleDefinitionsV2)=>(unit.statusEffects??[]).map((s:any)=>definitions.statuses?.[String(s.type??s.id??'')]);
/** Its foes cannot choose it (status flag `untargetable`): no candidate, and no foe condition sees or counts it. */
export const isUntargetable=(unit:BattleActorState,definitions:BattleDefinitionsV2):boolean=>statusDefinitions(unit,definitions).some(def=>def?.untargetable===true);
/** A status keeps the unit from this Gambit action (`blocksActions`). */
export const isActionBlocked=(unit:BattleActorState,actionId:string,definitions:BattleDefinitionsV2):boolean=>statusDefinitions(unit,definitions).some(def=>def?.blocksActions==='all'||(def?.blocksActions?.includes(actionId)??false));
/** A status keeps it from everything, walking included (`blocksActions: 'all'`). */
export const cannotAct=(unit:BattleActorState,definitions:BattleDefinitionsV2):boolean=>statusDefinitions(unit,definitions).some(def=>def?.blocksActions==='all');
/** It loses no HP now (status flag `immuneToDamage`). */
export const isImmuneToDamage=(unit:BattleActorState,definitions:BattleDefinitionsV2):boolean=>statusDefinitions(unit,definitions).some(def=>def?.immuneToDamage===true);
/** A blow of this kind does nothing to it: no damage does, or only magic damage (status flag `immuneToMagic`). */
export const takesNone=(unit:BattleActorState,damageType:string,definitions:BattleDefinitionsV2):boolean=>isImmuneToDamage(unit,definitions)||(['magic','magical'].includes(damageType)&&statusDefinitions(unit,definitions).some(def=>def?.immuneToMagic===true));
/** No skill of anyone else has any effect on it now (status flag `skillImmune`): the simulator asks through `reaches`. */
export const isSkillImmune=(unit:BattleActorState,definitions:BattleDefinitionsV2):boolean=>statusDefinitions(unit,definitions).some(def=>def?.skillImmune===true);
/** An ally no skill has any effect on: nobody of its side spends one on it. A foe tries all the same, and it lands for nothing. */
export const isOutOfReach=(self:BattleActorState,target:BattleActorState,definitions:BattleDefinitionsV2):boolean=>self.id!==target.id&&self.team===target.team&&isSkillImmune(target,definitions);
/** Its HP does not go below 1 now (status flag `undying`). */
export const isUndying=(unit:BattleActorState,definitions:BattleDefinitionsV2):boolean=>statusDefinitions(unit,definitions).some(def=>def?.undying===true);
/** This never happens to it: its rank does not suffer it, or a status keeps it out (`immuneTo`, `blocksDebuffs`). A status id, 'push', 'pull' or an effect type. */
export const withstands=(unit:BattleActorState,effect:string,definitions:BattleDefinitionsV2):boolean=>isImmune(unit,effect)||statusDefinitions(unit,definitions).some(def=>def?.immuneTo?.includes(effect)===true||(def?.blocksDebuffs===true&&definitions.statuses?.[effect]?.polarity==='debuff'));
/** The skill or item does one thing to its target (steal, keep a soul, give a status) and that one withstands it. A blow that also does it still hits. */
export const doesNothingTo=(e:CombatEffectDefinition|undefined,target:BattleActorState,definitions:BattleDefinitionsV2):boolean=>{const lone=e?.type==='apply_status'?e.status:e?.type;return !!lone&&withstands(target,lone,definitions);};
/** How many free cells its basic attack, or this skill, crosses to its target. */
export const attackReach=(self:BattleActorState):number=>Number(self.basicAttackRange??(self.basicAttackDamageType==='ranged'?6:0));
export const skillReach=(def:{maxRange?:number;ranged?:boolean}):number=>Math.max(0,Number(def.maxRange??(def.ranged?7:1))-1);
export const inReach=(self:BattleActorState,target:BattleActorState,reach:number):boolean=>self.id===target.id||gridDistance(self.position,target.position)-1<=reach;
/** Whom its attacks and its skills for foes must aim at now (status flag `forcesTarget`). */
export const forcedTarget=(self:BattleActorState,states:BattleActorState[],definitions:BattleDefinitionsV2):BattleActorState|undefined=>{
  const status=(self.statusEffects??[]).find((s:any)=>definitions.statuses?.[String(s.type??s.id??'')]?.forcesTarget===true);
  return status&&states.find(s=>s.id===status.byActorId&&s.hp>0&&s.team!==self.team&&!isUntargetable(s,definitions));
};
/** Nobody else can move it now (its rank, status flag `untouchableByPush`, or an essence that roots it). */
export const isUntouchableByPush=(unit:BattleActorState,definitions:BattleDefinitionsV2,how:'push'|'pull'='push'):boolean=>withstands(unit,how,definitions)||unit.essence?.flags.includes('rooted')===true||statusDefinitions(unit,definitions).some(def=>def?.untouchableByPush===true);
/** The skill carries its caster to its target, so roots hold it back. Blink does not: it takes its caster away, and through anything. */
export const isHeldBack=(self:BattleActorState,effectType:string|undefined,definitions:BattleDefinitionsV2):boolean=>(effectType==='blinkstrike'||effectType==='charge')&&isRooted(self.statusEffects,definitions.statuses);
/** The cells a charge runs over, in a straight line up to beside its target. Null: someone, or a full barrier, is in the way. */
export const chargeRun=(self:BattleActorState,target:BattleActorState,states:BattleActorState[],barriers:Barriers):GridPosition[]|null=>{
  const run=gridLine(self.position,target.position).slice(0,Math.max(0,gridDistance(self.position,target.position)-1));const taken=new Set(states.filter(s=>holdsCell(s)&&s.id!==self.id).map(s=>gridKey(s.position)));
  return run.some(cell=>taken.has(gridKey(cell))||barriers.full(self,cell))?null:run;
};
/** What Dispel takes off: the debuffs of someone on its own side, the buffs of a foe (`polarity` in the status catalogue). Nothing from someone no skill has any effect on. */
export const dispellableStatuses=(self:BattleActorState,target:BattleActorState,definitions:BattleDefinitionsV2):any[]=>self.id!==target.id&&isSkillImmune(target,definitions)?[]:(target.statusEffects??[]).filter((s:any)=>definitions.statuses?.[String(s.type??s.id??'')]?.polarity===(target.team===self.team?'debuff':'buff'));
/** The numbers a skill writes on the status it gives, at this rank. */
export const statusNumbers=(e:CombatEffectDefinition,rank:number):Record<string,number>=>Object.fromEntries((['dexBonus','agiBonus','damageTakenBonus','defPenalty','lowHpDamageBonus','defBonus','share','bonus'] as const).flatMap(key=>{const values=e[`${key}ByRank`];return values?[[key,values[Math.min(rank,values.length)-1]]]:[];}));
/** Every foe this close, hidden or not: whom a skill that reveals (`radius`) looks at. */
export const foesWithin=(self:BattleActorState,states:BattleActorState[],radius:number):BattleActorState[]=>states.filter(s=>s.team!==self.team&&s.hp>0&&gridDistance(self.position,s.position)<=radius);
/** Whoever a party skill reaches: everyone of its side still standing, servants aside. */
export const partyOf=(self:BattleActorState,states:BattleActorState[]):BattleActorState[]=>states.filter(s=>s.team===self.team&&s.hp>0&&!s.servantOf);
/** Only the strongest of this status counts (`strongestBy`) and everyone it would reach has a stronger one, or one as strong that no equal renews: the skill has nothing to do. */
export const isOutdone=(self:BattleActorState,action:GroupGambitAction,target:BattleActorState,states:BattleActorState[],definitions:BattleDefinitionsV2):boolean=>{
  const e:CombatEffectDefinition|undefined=self.skillDefs?.[String(actionParams(action).skillId)]?.effect;const party=e?.type==='party_buff';
  const id=party?e!.applyStatus:e?.type==='apply_status'?e.status:undefined;const def=id?definitions.statuses?.[id]:undefined;const key=def?.strongestBy;
  if(!e||!key)return false;
  const strength=statusNumbers(e,Number(actionSkillDefinition(self,action)?.masteryRank??1))[key]??0;
  if(party&&foesWithin(self,states,Number(e.radius??0)).some(s=>statusDefinitions(s,definitions).some(def=>def?.revealable===true)))return false;
  return (party?partyOf(self,states):[target]).every(s=>(s.statusEffects??[]).some((x:any)=>String(x.type??x.id??'')===id&&(def.reapplication==='refresh'?Number(x[key]??0)>strength:Number(x[key]??0)>=strength)));
};
/** A blow made only of the stacks it spends (`atkMultiplierPerStackByRank`), on someone with none: nothing to do. */
export const hasNothingToSpend=(e:CombatEffectDefinition|undefined,target:BattleActorState):boolean=>!!e?.atkMultiplierPerStackByRank&&!(target.statusEffects??[]).some((s:any)=>String(s.type??s.id??'')===e.consumeStatus);
/** The element a status put on its weapon (`infusesWeapon`). */
export const infusedElement=(unit:BattleActorState,definitions:BattleDefinitionsV2):string|undefined=>(unit.statusEffects??[]).find((s:any)=>definitions.statuses?.[String(s.type??s.id??'')]?.infusesWeapon===true)?.element;
/** The skill recharges running on it that Time Rune can cut: not its own, nor of what is used once per fight, nor one that only starts when a status ends. */
export const runningRecharges=(unit:BattleActorState):string[]=>Object.keys(unit.cooldowns??{}).filter(key=>{
  if(!key.startsWith('skill:')||!(Number(unit.cooldowns![key])>0))return false;
  const skill:CombatSkillDefinition|undefined=unit.skillDefs?.[key.slice('skill:'.length)];const e=skill?.effect;
  return e?.type!=='time_rune'&&!skill?.oncePerBattle&&!(e?.cooldownFromEnd===true&&(unit.statusEffects??[]).some((s:any)=>String(s.type??s.id??'')===e.applyStatus));
});
/** Mana Burn on someone with no SP, Time Rune with nothing to cut, a status still there (`skipWhileOn`), an element the weapon already has: nothing to do. */
export const changesNothing=(self:BattleActorState,action:GroupGambitAction,target:BattleActorState,definitions:BattleDefinitionsV2):boolean=>{
  const e:CombatEffectDefinition|undefined=self.skillDefs?.[String(actionParams(action).skillId)]?.effect;if(!e)return false;
  if(e.type==='mana_burn')return !(target.sp>0);
  if(e.type==='time_rune')return !runningRecharges(target).length;
  if(e.elementByRank){
    const element=e.elementByRank[Math.min(Number(actionSkillDefinition(self,action)?.masteryRank??1),e.elementByRank.length)-1];const infused=infusedElement(target,definitions);
    const hands=infused!==undefined?[infused]:target.basicAttackElements?.length?target.basicAttackElements.map(hand=>hand.element):[target.basicAttackElement];
    return hands.every(hand=>normalizeElement(hand)===element);
  }
  return e.skipWhileOn===true&&(target.statusEffects??[]).some((s:any)=>String(s.type??s.id??'')===e.applyStatus);
};
/** Where Blink takes it: away from the foes it can see. Null: nowhere better than here. */
export const blinkAwayCell=(self:BattleActorState,states:BattleActorState[],definitions:BattleDefinitionsV2,solid:GridPosition[]=[])=>farthestFreeCell(self.position,states.filter(s=>s.team!==self.team&&s.hp>0&&!isUntargetable(s,definitions)).map(s=>s.position),[...states.filter(s=>holdsCell(s)&&s.id!==self.id).map(s=>s.position),...solid]);
/** `foe_casting`: preparing a skill or an escape, or holding a skill, right now. */
export const isCasting=(unit:BattleActorState):boolean=>!!unit.pendingCast||!!unit.channel||!!unit.fleeing;
function snapshot(s:BattleActorState):CombatantSnapshot {return {...s,position:s.position.column,characterId:s.id};}
export interface TargetedGambitChoice { action:GroupGambitAction; line:GroupGambitLine; target:BattleActorState }
/**
 * All conditions constrain one candidate; selector conditions order the surviving set. With no selector: the nearest foe, or the ally
 * with the most max HP (the tank), then the lowest share of its HP, then the furthest. The Guide says so to the players.
 * Provoked (`forcedTarget`): of the foes, only one is a candidate, and the conditions are asked of it. Held by Root, or one that never walks, a line that cannot
 * reach that one from here is free again: it would only stand and wait.
 * Gauge 'soul': no gauge at all, the moment `fallen` falls. Only a skill that captures souls answers, only then, and only about `fallen`.
 */
export function selectGroupGambit(actor:BattleActor,self:BattleActorState,states:BattleActorState[],gauge:GambitGaugeType|'flee'|'soul',definitions:BattleDefinitionsV2,random:()=>number,elementalRulesVersion:0|1=1,fallen?:BattleActorState,barriers:Barriers=NO_BARRIERS):TargetedGambitChoice|null {
  const lines=GambitEvaluator.normalizeGambitPage(activeGambitLines(actor.gambits)).lines;
  let rangedForChoice=false;let field:Map<string,number>|undefined;let overBodies:Map<string,number>|undefined;const distanceCache=new Map<string,number>();
  const candidateDistance=(target:BattleActorState):number=>{
    if(target.id===self.id)return 0;
    const cached=distanceCache.get(target.id);if(cached!==undefined)return cached;
    let distance=Infinity;
    if(rangedForChoice)distance=Math.max(0,gridDistance(self.position,target.position)-1);
    else {
      const others=states.filter(s=>s.id!==self.id&&holdsCell(s));const solid=barriers.solid(self);
      const nearest=(cells:Map<string,number>):number=>{
        let best=Infinity;
        for(let row=Math.max(0,target.position.row-1);row<=Math.min(9,target.position.row+1);row++)for(let column=Math.max(0,target.position.column-1);column<=Math.min(9,target.position.column+1);column++)best=Math.min(best,cells.get(gridKey({row,column}))??Infinity);
        return best;
      };
      field??=gridDistanceField(self.position,[...others.map(s=>s.position),...solid]);
      distance=nearest(field);
      // The same rule as `walkTo`: over the bodies only when there is no way around.
      if(distance===Infinity&&others.some(s=>s.hp<=0)){overBodies??=gridDistanceField(self.position,[...others.filter(s=>s.hp>0).map(s=>s.position),...solid]);distance=nearest(overBodies);}
    }
    distanceCache.set(target.id,distance);return distance;
  };
  const forced=gauge==='soul'?undefined:forcedTarget(self,states,definitions);
  const held=!!forced&&(isRooted(self.statusEffects,definitions.statuses)||self.canMove===false||Number(self.moveSpeedBase??self.moveSpeed??50)<=0);
  const seen=(s:BattleActorState):boolean=>s.team===self.team||!isUntargetable(s,definitions);
  for(const line of [...lines].sort((a,b)=>(a.priority??999)-(b.priority??999))) {
    const action:GroupGambitAction=line.action;if(gauge==='flee'?action.id!=='flee':gauge==='attack'?action.id!=='attack':gauge==='soul'?action.id!=='use_skill':!['use_skill','use_item'].includes(action.id??''))continue;
    if(isActionBlocked(self,String(action.id),definitions))continue;
    const params=actionParams(action);
    // Battles frozen with the old placeholder flee line, which has no preparation, never flee.
    if(gauge==='flee'&&!(Number(params.prepareTicks)>0))continue;
    const skill=self.skillDefs?.[String(params.skillId)]??definitions.skills?.[String(params.skillId)];const item=definitions.items?.[String(params.itemId)];
    rangedForChoice=action.id==='use_skill'?skill?.ranged===true:self.combatStyle==='ranged'||self.basicAttackDamageType==='ranged'||Number(self.basicAttackRange??0)>0;
    const conditions=line.conditions??[];
    const hasAllyCondition=conditions.some((condition:any)=>String(condition.id??'').startsWith('ally_'));
    // use_item: an explicit target (self/ally/foe) follows the shared rules; lines saved before it keep the legacy choice.
    const explicitItemTarget=action.id==='use_item'&&GAMBIT_ITEM_TARGETS.includes(params.target as GambitItemTarget)?params.target as GambitItemTarget:null;
    if(action.id==='use_item'&&params.target!==undefined&&(!explicitItemTarget||itemTargetErrorFor(explicitItemTarget,conditions,item)))continue;
    const actionScope=action.id==='flee'?'self':action.id==='attack'?'foe':action.id==='use_item'?(explicitItemTarget??legacyItemTarget(conditions.map((c:any)=>String(c.id??'')),item?.effect?.type)):skill?.targets?skillTargetOf(skill,params.target,conditions):skill?.target==='any'?lineScopeOf(conditions):skill?.target==='party'?'self':skill?.target??(hasAllyCondition?'ally':'self');
    const revive=item?.effect?.type==='revive_ally'||item?.effect?.type==='revive_half'||item?.effect?.type==='revive_full_cleanse';
    const skillType=action.id==='use_skill'?skill?.effect?.type:undefined;
    if((skillType===CAPTURE_SOUL)!==(gauge==='soul')||(gauge==='soul'&&!conditions.some((c:any)=>isKoCondition(c,'foe'))))continue;
    // The fallen cast nothing: these must not hide the Fairy line below them.
    if(self.hp<=0&&(skillType==='revive_skill'||skillType==='dispel'))continue;
    let candidates=states.filter(s=>actionScope==='self'?s.id===self.id:actionScope==='ally'?s.team===self.team&&!s.servantOf:s.team!==self.team).filter(s=>gauge==='soul'?s===fallen:(revive||skillType==='revive_skill'?s.hp<=0:s.hp>0)&&seen(s));
    // Items are thrown any distance.
    const obeys=!!forced&&(!held||action.id==='use_item'||inReach(self,forced,action.id==='attack'?attackReach(self):skillReach(actionSkillDefinition(self,action)??skill??{})));
    if(obeys&&actionScope==='foe')candidates=candidates.filter(s=>s===forced);
    // Dispel: only someone with something to take off. With none the line is skipped.
    if(skillType==='dispel')candidates=candidates.filter(s=>dispellableStatuses(self,s,definitions).length>0);
    if(action.id==='use_skill')candidates=candidates.filter(s=>!hasNothingToSpend(skill?.effect,s)&&!isOutOfReach(self,s,definitions)&&!changesNothing(self,action,s,definitions));
    // Stealing, a soul or a status and nothing else, on someone who withstands it: skipped too.
    candidates=candidates.filter(s=>!doesNothingTo((action.id==='use_item'?item:skill)?.effect,s,definitions));
    if(action.id==='use_skill'&&(skill?.effect?.othersOnly||(skill?.targets&&actionScope==='ally')))candidates=candidates.filter(s=>s.id!==self.id);
    // A foe-only item never lands on its own side, a line saved without a target included.
    if(action.id==='use_item'&&item?.effect?.foeOnly&&actionScope!=='foe')continue;
    // Steal: only a monster with something to take, once, and weak enough when the skill asks. With none the line is skipped.
    if(action.id==='use_skill'&&skill?.effect?.type==='steal')candidates=candidates.filter(s=>!s.robbed&&!!s.stealTable?.length&&s.hp<s.maxHp*Number(skill.effect!.targetHpBelowPercent??Infinity)/100);
    if(action.id==='use_skill'&&skill?.oncePerBattle&&self.spentSkills?.includes(String(params.skillId)))continue;
    if(action.id==='use_item'&&revive&&self.hp<=0&&item?.effect?.type!=='revive_full_cleanse')continue;
    if(!GambitEvaluator.isActionLegal(action,snapshot(self),self.inventory,definitions.items??{}))continue;
    // Necromancer: with no soul it may use, or a servant standing, the line is skipped.
    if(skillType===SUMMON_SERVANT&&!soulToRaise(self,definitions))continue;
    if(isHeldBack(self,skillType,definitions))continue;
    // Shield Charge: from here, only whoever it can run up to. Someone farther than that is walked up to first.
    if(skillType==='charge')candidates=candidates.filter(s=>gridDistance(self.position,s.position)>Number(skill!.maxRange??1)||!!chargeRun(self,s,states,barriers));
    // Provoke: nobody around to provoke, or nobody can aim at its caster anyway.
    if(skillType==='provoke'&&(isUntargetable(self,definitions)||!foesWithin(self,states,Number(skill!.effect!.areaRadius??1)).some(s=>seen(s)&&!withstands(s,String(skill!.effect!.status),definitions))))continue;
    // Only the strongest counts, and it is not this one.
    if(action.id==='use_skill')candidates=candidates.filter(s=>!isOutdone(self,action,s,states,definitions));
    // Blink: already as far as it gets, the line is skipped.
    if(action.id==='use_skill'&&skill?.effect?.type==='blink_away'&&!blinkAwayCell(self,states,definitions,barriers.solid(self)))continue;
    const grouped={self:[] as any[],ally:[] as any[],foe:[] as any[]};
    for(const condition of conditions){const id=String(condition.id??'');const scope=id.startsWith('ally_')?'ally':id.startsWith('foe_')?'foe':'self';grouped[scope].push(condition);}
    const matches=(condition:any,subject:BattleActorState):boolean=>{
      const id=String(condition.id??''); if(id==='upon_death')return self.hp<=0;
      // Nothing to attack with or at, whatever the reason; reach is not asked. An attack line cannot ask this of itself.
      if(id==='cannot_attack'||id==='self_cannot_attack')return gauge!=='attack'&&!selectGroupGambit(actor,self,states,'attack',definitions,()=>0,elementalRulesVersion);
      if(isSelectorCondition(id))return true;
      if(id==='foe_casting')return isCasting(subject);
      if(id==='self_surrounded')return states.filter(s=>s.team!==self.team&&s.hp>0&&seen(s)&&gridDistance(self.position,s.position)<=1).length>=Number(condition.params?.value??condition.value??2);
      // "3 Freeze": a stacking status counted; without `stacks` the plain has-status check below answers.
      const stacks=id==='foe_has_status'?Number(condition.params?.stacks??condition.stacks??1):1;
      if(stacks>1){const wanted=String(condition.params?.status??condition.status??'').toLowerCase();return (subject.statusEffects??[]).reduce((n:number,s:any)=>n+(String(s.type??s.id??'').toLowerCase()===wanted?Number(s.stacks??1):0),0)>=stacks;}
      if(id==='foe_in_range')return Math.max(0,gridDistance(self.position,subject.position)-1)===Number(condition.params?.value??condition.value);
      if(id==='ally_targeted_by_foe')return states.some(s=>s.team!==self.team&&s.hp>0&&seen(s)&&s.targetId===subject.id);
      if(id==='ally_targeted_by_ally')return states.some(s=>s.team===self.team&&!s.servantOf&&s.id!==subject.id&&s.hp>0&&s.targetId===subject.id);
      if(id==='foe_targeting_self')return subject.targetId===self.id;
      if(id==='foe_targeting_leader')return subject.targetId===(self.partyLeaderId??self.id);
      if(id==='foe_party_leader_target'){const leader=states.find(s=>s.id===(self.partyLeaderId??self.id));return subject.id===leader?.targetId;}
      if(id==='foe_not_targeted_by_ally')return !states.some(s=>s.team===self.team&&!s.servantOf&&s.id!==self.id&&s.targetId===subject.id);
      return GambitEvaluator.evaluateCondition(condition,id.startsWith('ally_')?snapshot(subject):snapshot(self),{...snapshot(subject),elementalRulesVersion},self.inventory);
    };
    // A party skill does nothing for the fallen: one counts only for a line that asks for KO.
    const allyPool=states.filter(s=>s.team===self.team&&!s.servantOf&&(skill?.target!=='party'||s.hp>0||conditions.some((c:any)=>isKoCondition(c,'ally'))));
    const foePool=states.filter(s=>s.team!==self.team&&s.hp>0&&seen(s));
    const groupMatches=(group:any[],subject:BattleActorState)=>group.every(condition=>matches(condition,subject));
    candidates=candidates.filter(candidate=>
      groupMatches(grouped.self,self)&&
      (!grouped.ally.length||(actionScope==='ally'?groupMatches(grouped.ally,candidate):allyPool.some(subject=>groupMatches(grouped.ally,subject))))&&
      (!grouped.foe.length||(actionScope==='foe'?groupMatches(grouped.foe,candidate):foePool.some(subject=>groupMatches(grouped.foe,subject))))
    );
    if(!candidates.length)continue;
    // With two conditions, a selector of another side ("ally with lowest DEF" AND a foe condition) does not reorder the targets.
    const selector=conditions.map((c:any)=>String(c.id??'')).find((s:string)=>isSelectorCondition(s)&&(conditions.length<2||conditionScopeOf(s)===actionScope));
    const value=(s:BattleActorState):number=>{
      if(!selector)return candidateDistance(s);
      if(selector.endsWith('nearest')||selector.endsWith('furthest'))return candidateDistance(s);
      if(selector==='ally_lowest_hp')return s.maxHp>0?s.hp/s.maxHp:0;
      const stat=selector.replace(/^(ally|foe)_(highest|lowest)_/,'');
      return Number((({hp:s.hp,mp:s.sp,max_hp:s.maxHp,max_mp:s.maxSp,matk:s.matk,def:s.def,defense:s.def,mdef:s.mdef??s.mdefPercent??0,speed:s.moveSpeed??0}) as Record<string,number>)[stat]??0);
    };
    // An ally it cannot get to counts as the closest: anyone within reach goes before.
    const away=(s:BattleActorState):number=>{const d=candidateDistance(s);return Number.isFinite(d)?d:-1;};
    const share=(s:BattleActorState):number=>s.maxHp>0?s.hp/s.maxHp:0;
    const allyFirst=(a:BattleActorState,b:BattleActorState):number=>(b.maxHp-a.maxHp)||(share(a)-share(b))||(away(b)-away(a));
    const descending=selector?.includes('highest')||selector?.endsWith('furthest');
    candidates.sort((a,b)=>{if(!selector&&actionScope==='ally')return allyFirst(a,b)||(a.id<b.id?-1:1);const av=value(a),bv=value(b);const diff=av===bv?0:(av<bv?-1:1);return (descending?-diff:diff)||(a.id<b.id?-1:1);});
    const randomKo=!selector&&actionScope==='ally'&&conditions.some((c:any)=>String(c.id)==='ally_has_status'&&String(c.params?.status??c.status).toLowerCase()==='ko');
    const target=randomKo?candidates[Math.floor(random()*candidates.length)]:candidates[0];
    return {action,line,target};
  }
  return null;
}
