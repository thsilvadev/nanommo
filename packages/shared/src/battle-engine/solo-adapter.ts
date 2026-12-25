import { BattleEngine, CombatantSnapshot } from './index';
import { buildStealTable, placeBattleActors } from './actors';
import { servantTemplates } from './servant';
import { ENDLESS_FIGHT_TICKS } from './time';
import { replayBattleV2, simulateBattleV2 } from './group-simulator';
import type { ActorEvent, BattleActor, BattleInputV2, BattleResultV2 } from '../types/group-battle';

type MonsterDefinition=Parameters<typeof BattleEngine.simulateBattle>[1];
type LegacyOptions=NonNullable<Parameters<typeof BattleEngine.simulateBattle>[4]>;
export type SoloBattleResultV2=ReturnType<typeof BattleEngine.simulateBattle>&{stolenItems?:string[];v2Input:BattleInputV2;v2Result:BattleResultV2};
/** Which side of the legacy view an actor is on: 'monster' is the main monster, 'raid' the helper that joined it, 'servant' the character's own. */
type LegacySide='character'|'monster'|'raid'|'servant';
/** New solo encounters use the multi-actor executor while existing consumers can read their legacy view. */
export function simulateBattleV2Solo(
  characterSnapshot:CombatantSnapshot,
  monsterDefinition:Parameters<typeof BattleEngine.simulateBattle>[1],
  gambitPage:Parameters<typeof BattleEngine.simulateBattle>[2],
  seed:string,
  options:LegacyOptions&{maxTicks?:number;persistedInput?:BattleInputV2;/** Monster, not stronger than the main one, fighting beside it. */raidMonsterDefinition?:MonsterDefinition|null;/** The catalogue, for the servants of a necromancer. */monsterById?:(id:string)=>any}={},
):SoloBattleResultV2 {
  const characterId=options.persistedInput?.actors.find(actor=>actor.kind==='character')?.id??characterSnapshot.characterId??'character';const monsterId=options.persistedInput?.actors.find(actor=>actor.kind==='monster'&&actor.encounterRole!=='raid')?.id??`monster:${String(monsterDefinition.id??'monster')}:0`;
  const snapshotOf=(definition:MonsterDefinition):CombatantSnapshot=>({...BattleEngine.buildMonsterSnapshot(definition),skills:options.monsterSkillDefs??{},skillDefs:options.monsterSkillDefs??{}});
  const monsterSnapshot=options.persistedInput?.actors.find(actor=>actor.id===monsterId)?.snapshot??snapshotOf(monsterDefinition);
  const foe=(definition:MonsterDefinition,id:string,snapshot:CombatantSnapshot,encounterRole:'principal'|'raid'):BattleActor=>({id,kind:'monster',team:'b',position:{row:5,column:9},snapshot,gambits:definition.gambit??[],inventory:{},name:definition.name??definition.id,stealTable:buildStealTable(definition,options.itemDefinitions??{}),definitionId:definition.id,...(definition.rank?{rank:definition.rank}:{}),principalActorId:characterId,encounterRole,attackIntervalTicks:definition.atkSpeedTicks,damageTakenMultiplier:definition.damageTakenMultiplier,weaponCategoryDamageTakenMultiplier:definition.weaponCategoryDamageTakenMultiplier});
  const raider=options.raidMonsterDefinition;
  const newInput=():BattleInputV2=>({version:2,balanceRulesVersion:1,elementalRulesVersion:characterSnapshot.elementalRulesVersion??1,movementRulesVersion:1,itemRulesVersion:1,skillRulesVersion:1,foesFleeAtTick:ENDLESS_FIGHT_TICKS,seed,tickDurationMs:500,definitions:{items:options.itemDefinitions??{},skills:options.monsterSkillDefs??{},statuses:options.statusEffectDefs??{}},regenTickOffset:options.regenTickOffset??0,...(options.maxTicks!==undefined?{maxTicks:options.maxTicks}:{}),actors:placeBattleActors([
    {id:characterId,kind:'character',team:'a',position:{row:5,column:0},snapshot:{...characterSnapshot,isPlayerCharacter:true},gambits:gambitPage,inventory:{...options.inventory},name:characterSnapshot.characterName??characterId},
    foe(monsterDefinition,monsterId,monsterSnapshot,'principal'),
    ...(raider?[{...foe(raider,`monster:${String(raider.id??'monster')}:1`,snapshotOf(raider),'raid'),orderIndex:10}]:[]),
  ])});
  const input=options.persistedInput??newInput();
  const servants=options.persistedInput||!options.monsterById?undefined:servantTemplates(input.actors,options.monsterById);
  if(servants)input.definitions.servants=servants;
  const result=options.stopAfterTick!==undefined?replayBattleV2(input,options.stopAfterTick):simulateBattleV2(input);
  if(result.termination==='limit')throw new Error('V2 battle exceeded execution limit without resolving');
  const self=result.actorsAfter[characterId];const mainFoe=result.actorsAfter[monsterId];
  const raidActor=input.actors.find(actor=>actor.encounterRole==='raid');const raidFoe=raidActor?result.actorsAfter[raidActor.id]:undefined;
  const sideOf=(id:string|undefined):LegacySide=>id===characterId?'character':id&&result.actorsAfter[id]?.servantOf?'servant':raidActor&&id===raidActor.id?'raid':'monster';
  const events=result.events.map(event=>{
    const payload=event.payload;const actor=sideOf(event.actorId);const target=sideOf(event.targetIds[0]);
    const state=event.actorStates??{};
    const base={tick:event.tick,actor,target,action:event.action,actorId:event.actorId,targetIds:event.targetIds,hpRemaining:{character:state[characterId]?.hp??self.hp,monster:state[monsterId]?.hp??mainFoe.hp,...(raidActor&&raidFoe?{raid:state[raidActor.id]?.hp??raidFoe.hp}:{})},spRemaining:{character:state[characterId]?.sp??self.sp,monster:state[monsterId]?.sp??mainFoe.sp,...(raidActor&&raidFoe?{raid:state[raidActor.id]?.sp??raidFoe.sp}:{})}};
    if(payload.type==='action'){const {type,...action}=payload;return {...base,...action};}
    if(payload.type==='status'){const {type,statusId,...status}=payload;return {...base,...status,...(payload.sourceActor?{actor:payload.sourceActor==='monster'&&(actor==='raid'||actor==='servant')?actor:payload.sourceActor}:{}),status:statusId,statusEffects:state[event.targetIds[0]]?.statusEffects};}
    if(payload.type==='cast')return {...base,skillId:payload.skillId,...(payload.skillRank!==undefined?{skillRank:payload.skillRank}:{}),resolvesAtTick:payload.resolvesAtTick};
    if(payload.type==='move')return {...base,fromPosition:payload.from.column,toPosition:payload.to.column,fromGridPosition:payload.from,toGridPosition:payload.to,reason:payload.reason,...(payload.sourceSkillId?{sourceSkillId:payload.sourceSkillId}:{})};
    if(payload.type==='channel')return {...base,skillId:payload.skillId,...(payload.endsAtTick!==undefined?{endsAtTick:payload.endsAtTick}:{}),...(payload.cause?{cause:payload.cause}:{})};
    if(payload.type==='ground'){const {type,...ground}=payload;return {...base,...ground};}
    if(payload.type==='projectile'){const {type,...flight}=payload;return {...base,...flight};}
    if(payload.type==='flee'){const {type,...escape}=payload;return {...base,...escape};}
    if(payload.type==='immune'){const {type,...immunity}=payload;return {...base,...immunity};}
    if(payload.type==='servant'){const {type,...joined}=payload;return {...base,...joined};}
    if(payload.type==='regen')return {...base,hpGain:payload.hpGain,spGain:payload.spGain};
    return base;
  });
  const escaped=(result.escapedActorIds??[]).map(id=>sideOf(id));
  const startingSelf=input.actors.find(a=>a.id===characterId)!;const startingFoe=input.actors.find(a=>a.id===monsterId)!;
  return {outcome:result.outcome,durationTicks:result.durationTicks,hpAfter:self.hp,spAfter:self.sp,inventoryAfter:{...self.inventory},itemsConsumed:self.itemsConsumed.map(i=>({...i})),foodBuffAfter:[...self.foodBuffs??[]].sort((a,b)=>b.remainingTicks-a.remainingTicks)[0],foodBuffsAfter:(self.foodBuffs??[]).map(b=>({...b})),foodDigestRemainingTicksByItem:{...self.foodDigestRemainingTicksByItem},statusEffectsAfter:(self.statusEffects??[]).map(s=>({...s})),cooldownsAfter:{...self.cooldowns},
    log:{header:{engineVersion:2,monsterId:monsterDefinition.id??null,seedUsed:seed,characterSnapshot:{...characterSnapshot,position:startingSelf.position.column,gridPosition:startingSelf.position},monsterSnapshot:{...monsterSnapshot,position:startingFoe.position.column,gridPosition:startingFoe.position},...(escaped.length?{escaped}:{}),...(raidActor?{raidMonsterId:raidActor.definitionId??null,raidSnapshot:{...raidActor.snapshot,position:raidActor.position.column,gridPosition:raidActor.position}}:{}),v2Input:input},events,v2Events:result.events,finalPositions:{character:self.position.column,monster:mainFoe.position.column,...(raidFoe?{raid:raidFoe.position.column}:{})},outcome:result.outcome,durationTicks:result.durationTicks},
    checkpoint:options.stopAfterTick!==undefined?{tick:Math.max(0,result.durationTicks-1),hp:self.hp,sp:self.sp,monsterHp:mainFoe.hp,monsterSp:mainFoe.sp,statusEffects:self.statusEffects??[],monsterStatusEffects:mainFoe.statusEffects??[],
      foes:input.actors.filter(actor=>actor.kind==='monster'&&!result.actorsAfter[actor.id].escaped).map(actor=>({actorId:actor.id,monsterId:actor.definitionId??null,hp:result.actorsAfter[actor.id].hp,statusEffects:result.actorsAfter[actor.id].statusEffects??[]})),cooldowns:{...self.cooldowns},foodBuffs:self.foodBuffs??[],foodDigestRemainingTicksByItem:{...self.foodDigestRemainingTicksByItem},inventoryAfter:{...self.inventory},battleEnded:result.ended}:undefined,
    ...(self.stolenItems?{stolenItems:self.stolenItems}:{}),
    v2Input:input,v2Result:result,
  };
}
