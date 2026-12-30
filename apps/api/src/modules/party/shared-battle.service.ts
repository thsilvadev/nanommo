import { getAccountCapacities } from '../character/account-capacity';
import { stripGambitLineIds } from '../battle/gambit-line-privacy';
import legacyRewards from './legacy-rewards.json';
import { guardEncounterDeadline } from './party-deadline';
import { Inject, forwardRef, BadRequestException, HttpException, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { randomUUID, createHash } from 'crypto';
import { BattleEngine, Mulberry32, mulberry32Seed, rngForIndex, resolveRewards, persistStatusEffectsAtCheckpoint, masteryLevelForXp, addMasteryXp, calculateMasteryXpAwards, calculateFleeChancePercent, fleeChance, isRooted, isUntargetable, carriedMoveSpeed, slowedMoveSpeed, gridDistance, normalizeLegacyGambitLines, TOWN_MAP_ID, basicAttackForWeapons } from '@nanommo/shared';
import { GambitService } from '../gambit/gambit.service';
import * as Shared from '@nanommo/shared';
import { Character, InventoryItem, GambitPage, MapKillCounter, WeaponProficiency, EquippedItem } from '../../database/entities';
import { BattleService, applyLevelXpResolution } from '../battle/battle.service';
import { DataService } from '../data/data.service';
import { InventoryService } from '../inventory/inventory.service';
import { applyQueuedEssenceSocket, validateQueuedEssenceSocket } from '../equipment/essence-socket';
import { QuestService } from '../quests/quest.service';
import { BestiaryService } from '../bestiary/bestiary.service';
import { getMasteryXpPolicy } from '../../config/mastery-xp-policy';
import { secretSeed } from '../../config/reward-draw';
import type { PartyContext } from './party.service';
import { loadArenaLooks } from './party-arena';
import { dietAfterSharedBattle } from './party-diet';
import { cancelStaleEncounterClocks } from './encounter-clock-reconciliation';

@Injectable()
export class SharedBattleService {
  private readonly logger = new Logger(SharedBattleService.name);
  constructor(@InjectDataSource() private readonly db:DataSource, @Inject(forwardRef(() => BattleService)) private readonly battle:BattleService,private readonly data:DataService,private readonly inventory:InventoryService,private readonly quests:QuestService, private readonly gambits:GambitService,@Optional() private readonly bestiary?:BestiaryService){}
  /** Whose battle has just ended: the worker trims their history once the settlement has committed. */
  readonly settled=new Set<string>();
  private async event(manager:EntityManager,id:string,event:string,payload:any){await manager.query('INSERT INTO party_outbox(id,"characterId",event,payload) VALUES($1,$2,$3,$4)',[randomUUID(),id,event,JSON.stringify(payload)]);}
  private async inventoryMap(manager:EntityManager,id:string){const result:Record<string,number>={};for(const row of await manager.getRepository(InventoryItem).findBy({characterId:id,location:'inventory'}))result[row.itemId]=(result[row.itemId]??0)+Number(row.quantity);return result;}
  async start(ctx:PartyContext,clock:any){
    const p=ctx.party!;
    const actors:any[]=[];
    const roster:any[]=[];
    const raids:Array<{monsterId:string;raidMonsterId:string}>=[];
    const startAt=new Date(clock.dueAt).getTime();
    const definitions={items:Object.fromEntries(Object.values(this.data.getItems()??{}).flat().filter((x:any)=>x&&typeof x==='object'&&x.id).map((x:any)=>[x.id,x])),skills:Object.fromEntries(this.data.getMonsterSkills().map((x:any)=>[x.id,x])),statuses:Object.fromEntries(this.data.getStatusEffects().map((x:any)=>[x.id,x]))};
    for(const member of ctx.members){
      const c=ctx.characters.find(c=>c.id===member.characterId)!;
      if(c.hpCurrent<=0)throw new BadRequestException('KO member cannot start encounter');
      const snapshot=await this.battle.buildCharacterSnapshot(c,c.hpCurrent,c.spCurrent,startAt);
      snapshot.partyLeaderId=p.leaderCharacterId;
      const weapons=snapshot.equippedWeaponTypes??[];
      Object.assign(snapshot,basicAttackForWeapons(weapons));
      const gambits=c.activeGambitPageId?await ctx.manager.getRepository(GambitPage).findOneBy({id:c.activeGambitPageId,characterId:c.id}):null;
      if(gambits)gambits.lines=normalizeLegacyGambitLines(gambits.lines);
      actors.push({id:c.id,name:c.name,orderIndex:member.orderIndex,kind:'character',team:'a',position:{row:0,column:0},snapshot,gambits,inventory:Shared.usableInventory(await this.inventoryMap(ctx.manager,c.id),definitions.items,snapshot.level)});
      let counter=await ctx.manager.getRepository(MapKillCounter).findOneBy({characterId:c.id,mapId:p.mapId});
      if(!counter)counter=await ctx.manager.getRepository(MapKillCounter).save(ctx.manager.getRepository(MapKillCounter).create({characterId:c.id,mapId:p.mapId,epoch:0,mapKillCount:0,perMonsterKillCount:{}}));
      const pool=this.data.getMonstersInMap(p.mapId);if(!pool.length)throw new BadRequestException('Empty encounter roster');
      const mon=rngForIndex(mulberry32Seed(`${c.id}:${p.mapId}:${counter.epoch}`),Number(counter.mapKillCount)).weightedPick(pool);
      roster.push({characterId:c.id,monsterId:mon.id,epoch:counter.epoch,killIndex:counter.mapKillCount});
      const add=(def:any,index:number)=>actors.push({id:`monster:${c.id}:${index}`,stealTable:Shared.buildStealTable(def,definitions.items),name:def.name,definitionId:def.id,...(def.rank?{rank:def.rank}:{}),orderIndex:member.orderIndex+(index?10:0),principalActorId:c.id,encounterRole:index?'raid':'principal',kind:'monster',team:'b',position:{row:0,column:9},snapshot:BattleEngine.buildMonsterSnapshot(def),gambits:def.gambit??def.gambits??[],inventory:{},attackIntervalTicks:Number(def.atkSpeedTicks??6),damageTakenMultiplier:def.damageTakenMultiplier,weaponCategoryDamageTakenMultiplier:def.weaponCategoryDamageTakenMultiplier});
      add(mon,0);
      const candidates=this.data.getMapById(p.mapId)?.monsters.find((m:any)=>m.monsterId===mon.id)?.raid?.candidates??[];
      const raidMonsterId=Shared.rollRaidMonsterId(candidates,`${clock.seed}:${c.id}:raid`);
      if(raidMonsterId){add(this.data.getMonsterById(raidMonsterId),1);raids.push({monsterId:String(mon.id),raidMonsterId});}
    }
    // A successful shared avoidance consumes one encounter, never rerolls its reservation.
    const leader=ctx.characters.find(c=>c.id===p.leaderCharacterId)!;
    if(leader.lastGrindStance==='gathering'||p.activity||leader.travelIntent){
      let fight=false;
      for(const actor of actors.filter(a=>a.team==='a'))for(const enemy of actors.filter(a=>a.team==='b')){
        const def=this.data.getMonsterById(enemy.definitionId);if(!def?.isAggressive)continue;
        // The snapshot's speed carries no statuses: a slow still running from the last fight counts here.
        const chance=calculateFleeChancePercent(carriedMoveSpeed(Number(actor.snapshot.moveSpeed??0),actor.snapshot.statusEffects,definitions.statuses,Shared.slowShare(actor.snapshot.essence)),Number(def.moveSpd??0),Number(actor.snapshot.luk??5));
        if(new Mulberry32(`${clock.seed}:${actor.id}:${enemy.id}:avoid`).nextPercent()>=chance)fight=true;
      }
      if(!fight){await this.advanceCounters(ctx,roster);await ctx.manager.query(`UPDATE encounter_clocks SET status='consumed',roster=$2 WHERE "ownerKind"='party' AND "ownerId"=$1`,[p.id,JSON.stringify(roster)]);return false;}
    }
    const servants=Shared.servantTemplates(actors,id=>this.data.getMonsterById(id));
    const input:any={version:2,balanceRulesVersion:1,rewardSnapshot:{items:this.data.getItems(),globalItemDrops:this.data.getGlobalItemDrops()?.drops??[],monsters:Object.fromEntries(actors.filter(a=>a.kind==='monster').map(a=>[a.definitionId,this.data.getMonsterById(a.definitionId)]))},elementalRulesVersion:1,movementRulesVersion:3,itemRulesVersion:1,skillRulesVersion:1,foesFleeAtTick:Shared.ENDLESS_FIGHT_TICKS,seed:secretSeed('fight',clock.seed),rewardSeed:secretSeed('reward',clock.seed),tickDurationMs:500,actors:Shared.placeBattleActors(actors),definitions:servants?{...definitions,servants}:definitions};
    // Formation is resolved by the pure engine, not by database order.
    const result=Shared.simulateBattleV2(input);
    if(!result.ended)throw new Error('Battle simulation exceeded execution limit; refusing terminal result');
    for(const actor of input.actors)actor.name=result.actorsAfter[actor.id].name;
    const id=randomUUID(),endAt=startAt+Math.max(500,result.durationTicks*500);
    // Drop-chance bonuses (Santa's Hat) are frozen with the battle, like the gear that gives them.
    input.dropMultipliers={};
    for(const actor of actors.filter(a=>a.team==='a')){
      const worn=await ctx.manager.getRepository(EquippedItem).findBy({characterId:actor.id});
      input.dropMultipliers[actor.id]=Shared.equippedDropMultiplier(worn.map(row=>this.data.getItemById(row.itemId)),endAt);
    }
    await ctx.manager.query(`INSERT INTO shared_battles(id,"partyId","mapId",seed,"startAt","endAt",state,snapshot,log,result) VALUES($1,$2,$3,$4,to_timestamp($5/1000.0),to_timestamp($6/1000.0),'started',$7,$8,$9)`,[id,p.id,p.mapId,clock.seed,startAt,endAt,JSON.stringify(input),JSON.stringify(result),JSON.stringify({roster})]);
    for(const actor of actors.filter(a=>a.team==='a')){
      await ctx.manager.query('INSERT INTO shared_battle_participants("battleId","characterId",snapshot) VALUES($1,$2,$3)',[id,actor.id,JSON.stringify(input.actors.find((a:any)=>a.id===actor.id))]);
      await ctx.manager.query('INSERT INTO active_battle_participants("characterId","battleId") VALUES($1,$2)',[actor.id,id]);
      const c=ctx.characters.find(c=>c.id===actor.id)!;

      await this.event(ctx.manager,actor.id,'battle:sharedUpdated',{refresh:true,battleId:id,revision:1,...(raids.length?{raids}:{})});
    }
    await ctx.manager.query(`UPDATE encounter_clocks SET status='consumed',roster=$2 WHERE "ownerKind"='party' AND "ownerId"=$1`,[p.id,JSON.stringify(roster)]);
    return true;
  }
  private async advanceCounters(ctx:PartyContext,roster:any[],mapId:string=ctx.party!.mapId,escaped=new Set<string>()){
    for(const entry of roster){const repo=ctx.manager.getRepository(MapKillCounter);const counter=await repo.findOneBy({characterId:entry.characterId,mapId});if(!counter)continue;counter.mapKillCount=Number(counter.mapKillCount)+1;if(!escaped.has(`monster:${entry.characterId}:0`))counter.perMonsterKillCount={...(counter.perMonsterKillCount??{}),[entry.monsterId]:Number(counter.perMonsterKillCount?.[entry.monsterId]??0)+1};if(counter.mapKillCount>=10000){counter.mapKillCount=0;counter.epoch++;}await repo.save(counter);}
  }
  async resolve(ctx:PartyContext,row:any,remove:(id:string,reason:string)=>Promise<void>,fled=false,checkpoint?:any){
    // Caller already locked every participant before claiming this shared result.
    const locked=(await ctx.manager.query('SELECT * FROM shared_battles WHERE id=$1 FOR UPDATE',[row.id]))[0];
    if(!locked||!['started','scheduled'].includes(locked.state))return false;
    const result=checkpoint??locked.log,input=locked.snapshot;
    const participants=input.actors.filter((a:any)=>a.kind==='character');
    if(participants.some(a=>!ctx.characters.some(c=>c.id===a.id)))throw new Error('Incomplete participant lock set');
    const alive:string[]=participants.filter(a=>Number(result.actorsAfter[a.id]?.hp)>0).map(a=>a.id).sort();
    const win=!fled&&result.outcome==='win'&&alive.length>0;
    // Monsters that got away pay nothing to anyone and count as no kill.
    const escaped=new Set<string>(result.escapedActorIds??[]);
    const killed=input.actors.filter((a:any)=>a.kind==='monster'&&!escaped.has(a.id));
    // A raider with the name of the monster it joined is announced by its number.
    const gotAway=input.actors.filter((a:any)=>escaped.has(a.id)).map((a:any)=>{
      const main=a.encounterRole==='raid'?input.actors.find((m:any)=>m.kind==='monster'&&m.encounterRole!=='raid'&&m.principalActorId===a.principalActorId):null;
      return main&&main.name===a.name?{name:Shared.raiderName(a.name,main.name)}:a.definitionId;
    });
    // Battles stored before the secret pay from the seed they were given.
    const rewardSeed:string=input.rewardSeed??locked.seed;
    const awards:Record<string,{xp:number;drops:any[]}> = Object.fromEntries(participants.map(a=>[a.id,{xp:0,drops:[]}]));
    if(win){
      let totalXp=0;
      for(const monster of killed){
        const frozen=input.rewardSnapshot ?? (!input.balanceRulesVersion ? legacyRewards : null);
        const definition=frozen?.monsters?.[monster.definitionId] ?? this.data.getMonsterById(monster.definitionId);totalXp+=Number(definition.xpReward??0);
        const rewardInput={monster:definition,mapId:locked.mapId,outcome:'win' as const,items:frozen?.items??this.data.getItems(),killIndex:Number(locked.result?.roster?.find(r=>monster.id.includes(r.characterId))?.killIndex??0),seed:`${rewardSeed}:${monster.id}:drops`,characterLevel:Math.max(...participants.map(a=>a.snapshot.level)),globalItemDrops:frozen?.globalItemDrops??this.data.getGlobalItemDrops()?.drops??[]};
        const rewards=resolveRewards(rewardInput),essences=Shared.essenceItemIds(rewardInput.items);
        let dropIndex=0;for(const drop of rewards.drops??[])for(let unit=0;unit<drop.quantity;unit++){
          const extra = ['mat_leather','mat_wood','mat_silkthread','mat_glue'].includes(drop.itemId) || (drop.itemId==='mat_meat' && ['mon_mudflatcrocodile','mon_unicorn'].includes(definition.id)) || essences.has(drop.itemId);
          const domain=extra?`${rewardSeed}:${monster.id}:balance-loot:${drop.itemId}:${unit}`:`${rewardSeed}:${monster.id}:loot:${dropIndex++}`;
          const recipient=new Mulberry32(domain).pick(alive);awards[recipient].drops.push({...drop,quantity:1});}
        // The bonus belongs to its wearer, not to the group: what only the bonus dropped is raffled among everyone
        // as usual and lands only when a wearer wins it. A wearer gets twice their own share; nobody gets less.
        const best=Math.max(1,...alive.map(id=>Number(input.dropMultipliers?.[id]??1)));
        if(best>1)resolveRewards({...rewardInput,dropWindow:{from:1,to:best}}).drops.forEach((drop,index)=>{
          for(let unit=0;unit<drop.quantity;unit++){
            const recipient=new Mulberry32(`${rewardSeed}:${monster.id}:bonus-loot:${drop.itemId}:${index}:${unit}`).pick(alive);
            if(Number(input.dropMultipliers?.[recipient]??1)>=best)awards[recipient].drops.push({...drop,quantity:1});
          }
        });
      }
      alive.forEach((id,index)=>awards[id].xp=Math.floor(totalXp/alive.length)+(index<totalXp%alive.length?1:0));
    }
    // Everybody who was there knows them now, those who fell on the way to the victory included.
    const faced=input.actors.filter((a:any)=>a.kind==='monster').map((a:any)=>({monsterId:String(a.definitionId),killed:win&&!escaped.has(a.id)}));
    for(const actor of participants){await this.bestiary?.record(ctx.manager,actor.id,faced);this.settled?.add(actor.id);}
    for(const actor of participants){
      const c=ctx.characters.find(c=>c.id===actor.id)!,after=result.actorsAfter[actor.id];
      const at=fled?ctx.now:new Date(locked.endAt).getTime();
      for(const [itemId,quantity]of Object.entries(actor.inventory as Record<string,number>)){
        const consumed=Math.max(0,Number(quantity)-Number(after.inventory?.[itemId]??0));
        if(consumed){const have=await this.inventory.getItemCount(c.id,itemId,ctx.manager);if(have<consumed)throw new Error('Reserved combat inventory was mutated');await this.inventory.removeItem(c.id,itemId,consumed,ctx.manager);}
      }
      c.hpCurrent=Math.max(0,Number(after.hp));c.spCurrent=Math.max(0,Number(after.sp));
      c.statusEffects=persistStatusEffectsAtCheckpoint(after.statusEffects??[],Math.max(0,result.durationTicks-1),at,500,fled?new Date(locked.startAt).getTime():undefined);
      c.consumableCooldowns=Object.fromEntries(Object.entries(after.cooldowns??{}).flatMap(([key,ticks])=>Number(ticks)>0?[[key,new Date(at+Number(ticks)*500).toISOString()]]:[]));
      Object.assign(c,dietAfterSharedBattle(c,after,at));
      c.activeFoodBuff=null;c.resourceRegenAt=new Date(at);
      if(awards[c.id].xp){const xp=applyLevelXpResolution(Number(c.xp),c.level,awards[c.id].xp,level=>this.data.getXpToNextLevel(level));c.xp=xp.xp;c.level=xp.level;c.unspentAttributePoints+=xp.levelsGained*5;c.hpCurrent=Math.min(actor.snapshot.maxHp+xp.levelsGained*5,c.hpCurrent+xp.levelsGained*5);c.spCurrent=Math.min(actor.snapshot.maxSp+xp.levelsGained*2,c.spCurrent+xp.levelsGained*2);}
      if(!fled){
        const mastery=Shared.calculateGroupMasteryXpAwards(input,result,getMasteryXpPolicy())[c.id]??{};
        for(const [category,xp]of Object.entries(mastery)){const repo=ctx.manager.getRepository(WeaponProficiency);let prof=await repo.findOneBy({characterId:c.id,weaponType:category});if(!prof)prof=repo.create({characterId:c.id,weaponType:category,xp:0,level:0,spentSkillPoints:0,skillRanks:{}});prof.xp=addMasteryXp(prof.xp,xp);prof.level=masteryLevelForXp(prof.xp);await repo.save(prof);}
      }
      // A stolen item is the thief's alone, and follows the same capacity rule as any drop.
      const stolen=Shared.stolenDrops(after);
      const grantedDrops:any[]=[];
      for(const drop of [...awards[c.id].drops,...stolen]){
        if(await this.inventory.canFitInventoryDrop(c.id,drop.itemId,1,ctx.manager)){
          await this.inventory.addItem(c.id,drop.itemId,1,'inventory',drop.instanceData,ctx.manager);
          c.knownItemIds=[...new Set([...(c.knownItemIds??[]),drop.itemId])];
          grantedDrops.push(drop);
        }
      }
      // Results and outbox reflect grants, not rolls discarded for capacity.
      awards[c.id].drops=grantedDrops;
      // Said by the outbox worker, once this settlement has committed.
      const kept=grantedDrops.filter((d:any)=>d.stolen).map((d:any)=>d.itemId);
      const essences=grantedDrops.map((d:any)=>d.itemId).filter((id:string)=>this.data.getItemById?.(id)?.type==='essence');
      if(grantedDrops.length)await this.event(ctx.manager,c.id,'inventory:obtained',{items:grantedDrops.map((d:any)=>({itemId:d.itemId,quantity:Number(d.quantity??1)})),source:'party_battle'});
      if(win&&alive.includes(c.id))for(const monster of killed)await this.quests.recordBattleVictory(ctx.manager,c,{id:`${locked.id}:${monster.id}`,monsterId:monster.definitionId,mapId:locked.mapId,endAt:new Date(at)},true,Number(input.dropMultipliers?.[c.id]??1),input.rewardSeed?`${input.rewardSeed}:${monster.id}`:undefined);
      if (c.hpCurrent <= 0) {
        const xpLoss = Shared.deathXpLoss(this.data.getXpToNextLevel(c.level), Number(c.xp));
        const respawnTownId = c.savedTownMapId ?? TOWN_MAP_ID;
        c.xp = Math.max(0, Number(c.xp) - xpLoss);
        c.hpCurrent = 1;
        c.spCurrent = 0;
        c.currentMapId = respawnTownId;
        c.status = 'town';
        c.travelIntent = null;
        const deathLog = { mapId: locked.mapId, timestamp: new Date(ctx.now).toISOString(), xpLoss, respawnTownId };
        c.lastDeathLog = { version: 2, battleId: locked.id, log: locked.log, ...deathLog };
        await remove(c.id, 'death');
        await this.event(ctx.manager, c.id, 'character:died', { deathLog });
      }
      await ctx.manager.getRepository(Character).save(c);
      await ctx.manager.query('UPDATE shared_battle_participants SET result=$3 WHERE "battleId"=$1 AND "characterId"=$2',[locked.id,c.id,JSON.stringify({...awards[c.id],hp:c.hpCurrent,sp:c.spCurrent})]);
      await this.event(ctx.manager,c.id,'battle:sharedUpdated',{refresh:true,battleId:locked.id,revision:Number(locked.revision)+1,state:fled?'fled':'resolved',...(gotAway.length?{gotAway}:{}),...(kept.length?{stolen:kept}:{}),...(essences.length?{essences:{name:c.name,itemIds:essences}}:{})});
      await this.event(ctx.manager,c.id,'party:updated',{refresh:true});
      await this.event(ctx.manager,c.id,'battle:resolved',{hydrate:true,entryId:locked.id,startAt:locked.startAt,endAt:fled?new Date(ctx.now):locked.endAt,tickDurationMs:500,outcome:win?'win':'loss',xpGain:awards[c.id].xp,goldGain:0,drops:awards[c.id].drops,cancelled:fled,cancellationReason:fled?'flee':undefined});
    }
    await this.advanceCounters(ctx,locked.result?.roster??[],locked.mapId,escaped);
    await ctx.manager.query('DELETE FROM active_battle_participants WHERE "battleId"=$1',[locked.id]);
    await ctx.manager.query('UPDATE shared_battles SET state=$2,revision=revision+1,result=$3 WHERE id=$1',[locked.id,fled?'fled':'resolved',JSON.stringify({awards,checkpoint:fled?checkpoint:null,fledAt:fled?new Date(ctx.now).toISOString():null,roster:locked.result?.roster??[]})]);
    const at = fled ? ctx.now : new Date(locked.endAt).getTime();
    const splitOwners = await this.applyBattleEndSplits(ctx.manager, participants.map(actor => actor.id), at);
    for (const id of splitOwners) {
      const character = await ctx.manager.getRepository(Character).findOneByOrFail({ id });
      ctx.characters[ctx.characters.findIndex(row => row.id === id)] = character;
    }
    return true;
  }
  async publicBattle(characterId:string){
    const row=(await this.db.query(`SELECT b.* FROM shared_battles b JOIN shared_battle_participants a ON a."battleId"=b.id WHERE a."characterId"=$1 ORDER BY b."startAt" DESC LIMIT 1`,[characterId]))[0];
    if(!row)return null;
    const actorDurations = new Map<string, Record<string, number>>(row.snapshot.actors.map((actor: any) => [actor.id,
      Shared.combatCooldownDurations({...actor.snapshot, skillDefs:{...row.snapshot.definitions?.skills,...actor.snapshot.skillDefs}}, row.snapshot.definitions?.items),
    ]));
    const actors = row.snapshot.actors.map((actor: any) => {
      const durations = actorDurations.get(actor.id)!;
      const cooldowns = Object.fromEntries(Object.entries(actor.snapshot.cooldowns ?? {}).filter(([key, ticks]) => Number(ticks)>0 && Number(durations[key])>0));
      return {
        id:actor.id,name:actor.name,kind:actor.kind,team:actor.team,position:actor.position,
        ...(actor.kind==='monster'?{definitionId:actor.definitionId}:{}),
        snapshot:{hp:actor.snapshot.hp,sp:actor.snapshot.sp,maxHp:actor.snapshot.maxHp,maxSp:actor.snapshot.maxSp,
          atk:actor.snapshot.atk,matk:actor.snapshot.matk,def:actor.snapshot.def,...(actor.snapshot.mdef===undefined?{mdefPercent:actor.snapshot.mdefPercent}:{mdef:actor.snapshot.mdef}),
          accuracy:actor.snapshot.accuracy,evasion:actor.snapshot.evasion,critChance:actor.snapshot.critChance,
          moveSpeed:actor.snapshot.moveSpeed,...(Shared.slowShare(actor.snapshot.essence)<1?{slowShare:Shared.slowShare(actor.snapshot.essence)}:{}),
          statusEffects:actor.snapshot.statusEffects,cooldowns,
          cooldownDurations:Object.fromEntries(Object.entries(durations).filter(([key])=>key in cooldowns))},
      };
    });
    // Battle arena: how each character looks (live gear: it only changes between battles).
    const looks = await loadArenaLooks((sql, params) => this.db.query(sql, params), actors.filter((actor: any) => actor.kind === 'character').map((actor: any) => actor.id), (id) => this.data?.getItemById?.(id));
    for (const actor of actors) if (actor.kind === 'character') actor.look = looks.get(actor.id) ?? null;
    // Older immutable logs predate action timer metadata. Derive it from that
    // encounter's effective definitions, never from today's rank-one catalogue.
    const events = stripGambitLineIds(row.log.events, characterId).map((event: any) => {
      if (!['use_skill', 'use_item', 'status_apply', 'move'].includes(event.action) || event.payload?.cooldown) return event;
      const actor = row.snapshot.actors.find((value: any) => value.id === event.actorId);
      if (!actor) return event;
      if (event.action === 'status_apply' || event.action === 'move') {
        const cooldown = Shared.essenceCooldown(actor.snapshot, event);
        return cooldown ? {...event, payload:{...event.payload, cooldown}} : event;
      }
      const payload = event.payload ?? {};
      const key = event.action === 'use_skill' ? `skill:${payload.skillId}`
        : Shared.consumableCooldownKey(row.snapshot.definitions?.items?.[payload.itemId], payload.itemId);
      const durations = actorDurations.get(actor.id)!;
      const durationTicks = durations[key] ?? 0;
      return durationTicks > 0 ? {...event, payload:{...payload, cooldown:{key,durationTicks}}} : event;
    });
    const actorsAfter=Object.fromEntries(Object.entries(row.log.actorsAfter).map(([id,a]:[string,any])=>[id,{hp:a.hp,sp:a.sp,position:a.position,statusEffects:a.statusEffects,targetId:a.targetId}]));
    // Only public combat timers cross this boundary; inventory, Gambits and Diet stay private.
    // A fled battle ends at the flee (its row keeps the precomputed end); older rows only have the checkpoint tick.
    const fledAt=row.state==='fled'?(row.result?.fledAt?new Date(row.result.fledAt):Number.isFinite(Number(row.result?.checkpoint?.durationTicks))?new Date(new Date(row.startAt).getTime()+Number(row.result.checkpoint.durationTicks)*500):null):null;
    return {id:row.id,revision:Number(row.revision),partyId:row.partyId,mapId:row.mapId,startAt:row.startAt,endAt:fledAt??row.endAt,state:row.state,snapshot:{version:2,tickDurationMs:500,actors},log:{version:2,outcome:row.log.outcome,events,durationTicks:row.log.durationTicks,actorsAfter}};
  }
  async flee(ctx:PartyContext,leaderId:string,remove:(id:string,reason:string)=>Promise<void>){
    const row=(await ctx.manager.query(`SELECT b.* FROM shared_battles b JOIN active_battle_participants a ON a."battleId"=b.id WHERE a."characterId"=$1 FOR UPDATE OF b`,[leaderId]))[0];if(!row)throw new BadRequestException('No active shared battle');
    if(new Date(row.endAt).getTime()<=ctx.now)throw new BadRequestException('Battle has already ended');
    const state=this.fleeCheckpoint(ctx,row);
    if(state.actorsAfter[leaderId].hp<=0)throw new BadRequestException('KO leader cannot flee');
    const c=ctx.characters.find(c=>c.id===leaderId)!;
    if(c.fleeNextAttemptAt&&c.fleeNextAttemptAt.getTime()>ctx.now)throw new BadRequestException('Flee is on cooldown');
    await this.attemptFlee(ctx,row,state,c,remove);
  }
  /**
   * The party changed destination during this battle: try to flee when the leader's flee cooldown allows.
   * Never throws for "not now" (battle over, cooldown, KO leader): the battle then simply runs its course.
   */
  async autoFlee(ctx:PartyContext,leaderId:string,remove:(id:string,reason:string)=>Promise<void>):Promise<boolean>{
    const row=(await ctx.manager.query(`SELECT b.* FROM shared_battles b JOIN active_battle_participants a ON a."battleId"=b.id WHERE a."characterId"=$1 FOR UPDATE OF b`,[leaderId]))[0];
    if(!row||new Date(row.endAt).getTime()<=ctx.now)return false;
    const c=ctx.characters.find(c=>c.id===leaderId);
    if(!c||(c.fleeNextAttemptAt&&c.fleeNextAttemptAt.getTime()>ctx.now))return false;
    const state=this.fleeCheckpoint(ctx,row);
    if(!(state.actorsAfter[leaderId]?.hp>0))return false;
    return this.attemptFlee(ctx,row,state,c,remove);
  }
  private fleeCheckpoint(ctx:PartyContext,row:any){
    const tick=Math.max(0,Math.min(row.log.durationTicks,Math.floor((ctx.now-new Date(row.startAt).getTime())/500)));
    return Shared.replayBattleV2(row.snapshot,tick);
  }
  /**
   * Every living enemy contests one member, which rolls against it: one lost roll and nobody gets away.
   * A member held by roots cannot leave, so nobody does.
   * It is the member the enemy targets; with no living target, the nearest of those hidden from it (ties: the first of the party).
   */
  private async attemptFlee(ctx:PartyContext,row:any,state:any,c:Character,remove:(id:string,reason:string)=>Promise<void>):Promise<boolean>{
    c.fleeNextAttemptAt=new Date(ctx.now+10000);
    const attempt=c.fleeAttemptIndex++;
    const after=state.actorsAfter,definitions=row.snapshot.definitions??{};
    const members=row.snapshot.actors.filter((a:any)=>a.team==='a'&&after[a.id].hp>0);
    const rooted=(actor:any)=>isRooted(after[actor.id].statusEffects,definitions.statuses);
    // Its own roots first: that is the line the leader reads.
    const held=[...members.filter((a:any)=>a.id===c.id),...members].find(rooted);let success=!held;
    // After a servant, a foe is up against its owner.
    const contested=(foe:any)=>after[foe.targetId]?.hp>0?members.find((a:any)=>a.id===(after[foe.targetId].servantOf??foe.targetId))
      :members.filter((a:any)=>isUntargetable(after[a.id],definitions)).reduce((near:any,a:any)=>near&&gridDistance(after[near.id].position,foe.position)<=gridDistance(after[a.id].position,foe.position)?near:a,undefined);
    for(const enemy of row.snapshot.actors.filter((e:any)=>e.team==='b'&&after[e.id].hp>0&&!after[e.id].escaped)){
      const a=contested(after[enemy.id]);if(!a)continue;
      // As solo: the slows each side carries at this moment of the fight count against its speed.
      const speed=(actor:any)=>slowedMoveSpeed(Number(actor.snapshot.moveSpeed??0),after[actor.id].statusEffects,definitions.statuses,Shared.slowShare(actor.snapshot.essence));
      const chance=fleeChance({moveSpeed:speed(a),luk:Number(a.snapshot.luk??5),rooted:rooted(a)},speed(enemy));
      if(new Mulberry32(`${row.seed}:flee:${attempt}:${a.id}:${enemy.id}`).nextPercent()>=chance)success=false;
    }
    await ctx.manager.getRepository(Character).save(c);
    if(success)await this.resolve(ctx,row,remove,true,state);
    else await this.event(ctx.manager,c.id,'party:actionUpdated',{status:'failed',message:'Flee failed',...(held?{rootedFlee:{holding:held.id===c.id?null:String(held.name??''),key:`battle-rooted:${row.id}:${attempt}`}}:{})});
    return success;
  }
  async enqueue(ctx:PartyContext,id:string,requestId:string,kind:string,payload:any){
    if(!['equip','unequip','use_item','split_stack','discard_stack','essence_socket','gambit_update','gambit_activate','attributes'].includes(kind))throw new BadRequestException('Unsupported action');
    if(!requestId||requestId.length>100||!payload||typeof payload!=='object'||Array.isArray(payload))throw new BadRequestException('Invalid action');
    const exists=await ctx.manager.query('SELECT id FROM character_action_intents WHERE "characterId"=$1 AND "clientRequestId"=$2',[id,requestId]);if(exists.length)return;
    if(kind==='use_item'){
      if (payload.inventoryItemId !== undefined && (typeof payload.inventoryItemId !== 'string' || !payload.inventoryItemId)) {
        throw new BadRequestException('Inventory stack is required');
      }
      await this.inventory.validateQueuedConsumable(id,String(payload.itemId??''),ctx.manager,ctx.now,payload.inventoryItemId);
    }
    if(kind==='gambit_update' && payload.lines!==undefined){const page=await ctx.manager.getRepository(GambitPage).findOneBy({id:String(payload.pageId??''),characterId:id});await this.gambits.assertValidGambitPage(payload.lines,id,ctx.manager,'character',page?.lines);}
    if(kind==='discard_stack')payload=await this.inventory.validateQueuedDiscard(id,String(payload.inventoryItemId??''),ctx.manager);
    if(kind==='essence_socket')payload=await validateQueuedEssenceSocket(ctx.manager,this.data,id,payload);
    if(kind==='split_stack')payload=await this.inventory.validateQueuedSplit(id,payload.inventoryItemId,payload.quantity,ctx.manager);
    if(kind==='gambit_update'&&await this.replaceQueuedGambit(ctx.manager,id,requestId,payload))return;
    const count=Number((await ctx.manager.query(`SELECT count(*) AS n FROM character_action_intents WHERE "characterId"=$1 AND status='pending'`,[id]))[0].n);if(count>=32)throw new BadRequestException({code:'ACTION_QUEUE_FULL',message:'Too many pending actions'});
    const sequence=Number((await ctx.manager.query('SELECT coalesce(max(sequence),0)+1 AS n FROM character_action_intents WHERE "characterId"=$1',[id]))[0].n);
    await ctx.manager.query(`INSERT INTO character_action_intents(id,"characterId","clientRequestId",sequence,kind,payload,status) VALUES($1,$2,$3,$4,$5,$6,'pending')`,[randomUUID(),id,requestId,sequence,kind,JSON.stringify(payload)]);
  }

  /**
   * A page already waiting for the battle to end takes the new edit in its place, so the last state of the page is what is
   * applied and any number of edits is one action. The caller holds the Character lock: nothing drains the queue meanwhile.
   */
  private async replaceQueuedGambit(manager:EntityManager,id:string,requestId:string,payload:any):Promise<boolean>{
    const queued=(await manager.query(`SELECT id,payload FROM character_action_intents WHERE "characterId"=$1 AND status='pending' AND kind='gambit_update'
      AND payload->>'pageId'=$2 ORDER BY sequence DESC LIMIT 1 FOR UPDATE`,[id,String(payload.pageId??'')]))[0];
    if(!queued)return false;
    await manager.query('UPDATE character_action_intents SET payload=$2,"clientRequestId"=$3 WHERE id=$1',[queued.id,JSON.stringify({...queued.payload,...payload}),requestId]);
    return true;
  }

  /** Stack splits preserve combat item totals, so they can settle after payout without rebuilding the next battle. */
  async applyBattleEndSplits(manager: EntityManager, ids: string[], at: number): Promise<Set<string>> {
    const pending = await manager.query(`SELECT * FROM character_action_intents
      WHERE "characterId"=ANY($1::uuid[]) AND status='pending' AND kind='split_stack'
      AND "createdAt"<=to_timestamp($2/1000.0) ORDER BY "characterId",sequence FOR UPDATE`, [ids, at]);
    const refreshed = new Set<string>();
    for (const intent of pending) {
      await this.executeIntent(manager, intent, () => this.applySplit(manager, intent));
      refreshed.add(intent.characterId);
    }
    return refreshed;
  }

  private async applySplit(manager: EntityManager, intent: any): Promise<void> {
    const { inventoryItemId, quantity, itemId } = intent.payload;
    await this.inventory.splitStack(intent.characterId, inventoryItemId, quantity, manager, itemId);
  }

  async drain(ctx:PartyContext){
    const ids=ctx.characters.map(c=>c.id);
    const active=await ctx.manager.query('SELECT 1 FROM active_battle_participants WHERE "characterId"=ANY($1::uuid[]) LIMIT 1',[ids]);if(active.length)return;
    const legacy=await ctx.manager.query(`SELECT 1 FROM battle_queue_entries WHERE "characterId"=ANY($1::uuid[]) AND NOT resolved AND "startAt"<=to_timestamp($2/1000.0) + interval '50 milliseconds' LIMIT 1`,[ids,ctx.now]);if(legacy.length)return;
    await cancelStaleEncounterClocks(ctx, this.data);
    const due=await ctx.manager.query(`SELECT 1 FROM encounter_clocks WHERE status='searching' AND "dueAt"<=to_timestamp($2/1000.0) + interval '50 milliseconds' AND (("ownerKind"='party' AND "ownerId"=$3) OR ("ownerKind"='character' AND "ownerId"=ANY($1::uuid[]))) LIMIT 1`,[ids,ctx.now,ctx.party?.id??null]);if(due.length)return;
    const pending=await ctx.manager.query(`SELECT * FROM character_action_intents WHERE "characterId"=ANY($1::uuid[]) AND status='pending' AND "createdAt" <= to_timestamp($2/1000.0) ORDER BY "characterId",sequence FOR UPDATE`,[ids,ctx.now]);
    for(const intent of pending){
      const executed = await this.executeIntent(ctx.manager, intent, async () => {
        await guardEncounterDeadline(ctx.manager, [intent.characterId], ctx.party?.id ?? null);
        if (intent.kind === 'split_stack') await this.applySplit(ctx.manager, intent);
        else await this.apply(ctx,intent);
        const now=Number((await ctx.manager.query('SELECT extract(epoch FROM clock_timestamp())*1000 AS now'))[0].now);
        const late=await ctx.manager.query(`SELECT 1 FROM encounter_clocks WHERE status='searching' AND "dueAt"<=to_timestamp(($2::double precision+50)/1000.0) AND (("ownerKind"='party' AND "ownerId"=$3) OR ("ownerKind"='character' AND "ownerId"=$1)) LIMIT 1`,[intent.characterId,now,ctx.party?.id??null]);
        return !late.length;
      });
      if (!executed) break;
      // Refresh the in-memory Character after a command or rollback.
      const c=await ctx.manager.getRepository(Character).findOneBy({id:intent.characterId});ctx.characters[ctx.characters.findIndex(row=>row.id===c!.id)]=c!;
      if(!ctx.party && intent.kind !== 'split_stack')await ctx.manager.query('DELETE FROM battle_queue_entries WHERE \"characterId\"=$1 AND NOT resolved AND \"startAt\">clock_timestamp()',[intent.characterId]);
    }
  }

  private async executeIntent(manager: EntityManager, intent: any, apply: () => Promise<boolean | void>): Promise<boolean> {
    // The savepoint isolates command mutations from the battle payout and subsequent commands.
    await manager.query('SAVEPOINT action_execution');
    let executed = true;
    let splitFailure: string | undefined;
    try {
      executed = await apply() !== false;
      if (executed) await manager.query(`UPDATE character_action_intents SET status='applied',result=$2,"completedAt"=clock_timestamp() WHERE id=$1`, [intent.id, JSON.stringify({message:'Applied'})]);
      else await manager.query('ROLLBACK TO SAVEPOINT action_execution');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Action failed';
      const code = error instanceof HttpException ? (error.getResponse() as any)?.code : undefined;
      this.logger.warn(`[action-intent] failed characterId=${intent.characterId} kind=${intent.kind} payload=${JSON.stringify(intent.payload)} reason=${message}`);
      await manager.query('ROLLBACK TO SAVEPOINT action_execution');
      await manager.query(`UPDATE character_action_intents SET status='failed',result=$2,"completedAt"=clock_timestamp() WHERE id=$1`, [intent.id, JSON.stringify({message,code})]);
      if (intent.kind === 'split_stack') splitFailure = message;
    }
    await manager.query('RELEASE SAVEPOINT action_execution');
    if (executed) await this.event(manager, intent.characterId, 'party:actionUpdated', { refresh:true, id:intent.id, splitFailure });
    return executed;
  }
  private async apply(ctx:PartyContext,intent:any){
    const id=intent.characterId,p=intent.payload,c=await ctx.manager.getRepository(Character).findOneBy({id});if(!c)throw new BadRequestException('Character missing');
    if(intent.kind==='discard_stack'){await this.inventory.discardStack(id,String(p.inventoryItemId??''),ctx.manager);return;}
    if(intent.kind==='essence_socket'){await applyQueuedEssenceSocket(ctx.manager,this.data,id,p);return;}
    if(intent.kind==='use_item'){await this.inventory.useConsumable(id,String(p.itemId??''),ctx.manager,ctx.now,p.inventoryItemId);return;}
    if(intent.kind==='gambit_activate'||intent.kind==='gambit_update'){
      const page=await ctx.manager.getRepository(GambitPage).findOneBy({id:String(p.pageId??''),characterId:id});if(!page)throw new BadRequestException('Gambit page not found');
      if(intent.kind==='gambit_activate')c.activeGambitPageId=page.id;
      else {
        if (p.title !== undefined) {
          if (typeof p.title !== 'string' || p.title.trim().length === 0 || p.title.length > 30) throw new BadRequestException('Invalid Gambit title');
          page.title = p.title;
        }
        if (p.slotIndex !== undefined) {
          if (!Number.isInteger(p.slotIndex) || p.slotIndex < 0 || p.slotIndex >= (await getAccountCapacities(ctx.manager, id)).gambit) throw new BadRequestException('Invalid Gambit slot');
          const other = await ctx.manager.getRepository(GambitPage).findOneBy({characterId:id,slotIndex:p.slotIndex});
          if (other && other.id !== page.id) throw new BadRequestException('Gambit slot already occupied');
          page.slotIndex = p.slotIndex;
        }
        if (p.lines !== undefined) {
          if (!Array.isArray(p.lines) || p.lines.length > 20) throw new BadRequestException('Invalid Gambit lines');
          await this.gambits.assertValidGambitPage(p.lines, id, ctx.manager, 'character', page.lines);
          page.lines = this.gambits.canonicalizeLines(p.lines);
        }
        await ctx.manager.getRepository(GambitPage).save(page);
      }
    }else if(intent.kind==='attributes'){
      let spend=0;for(const key of Object.keys(p)){if(!['str','agi','dex','vit','int','luk'].includes(key)||!Number.isInteger(p[key])||p[key]<0)throw new BadRequestException('Invalid attributes');spend+=p[key];}
      if(spend<1||spend>c.unspentAttributePoints)throw new BadRequestException('Not enough attribute points');for(const [key,n]of Object.entries(p))c[key]+=Number(n);c.unspentAttributePoints-=spend;
    }else{
      const repo=ctx.manager.getRepository(EquippedItem),inv=ctx.manager.getRepository(InventoryItem);
      const slots=['head','body','mainHand','offHand','shoes','cape','accessoryLeft','accessoryRight'];if(!slots.includes(p.slot))throw new BadRequestException('Invalid equipment slot');
      const current=await repo.findOneBy({characterId:id,slot:p.slot});
      if(intent.kind==='unequip'){
        if(current){await this.inventory.addItem(id,current.itemId,1,'inventory',current.instanceData,ctx.manager);await repo.delete(current.id);}
      }else{
        const source=await inv.findOne({where:p.inventoryItemId?{id:p.inventoryItemId,characterId:id,location:'inventory',itemId:p.itemId}:{characterId:id,location:'inventory',itemId:p.itemId},order:{slotIndex:'ASC'}});
        const def=this.data.getItemById(p.itemId);const unmet=def?.type==='equipment'?Shared.unmetEquipmentRequirement(def,c):null;if(!source||def?.type!=='equipment')throw new BadRequestException('Unavailable equipment');
        if(unmet==='level')throw new BadRequestException(`Character level ${c.level} is below requirement ${def.levelReq}`);
        if(unmet==='str')throw new BadRequestException(`You need ${def.strReq} STR to wear this.`);
        if(!(def.slot===p.slot||(p.slot==='offHand'&&def.secondaryHand)||(def.slot==='accessory'&&p.slot.startsWith('accessory'))))throw new BadRequestException('Incompatible slot');
        const main=await repo.findOneBy({characterId:id,slot:'mainHand'});
        if(p.slot==='offHand'&&main&&this.data.getItemById(main.itemId)?.twoHanded)throw new BadRequestException('Incompatible weapon combination');
        if(p.slot==='mainHand'&&def.twoHanded){const off=await repo.findOneBy({characterId:id,slot:'offHand'});if(off){await this.inventory.addItem(id,off.itemId,1,'inventory',off.instanceData,ctx.manager);await repo.delete(off.id);}}
        const off=await repo.findOneBy({characterId:id,slot:'offHand'});const errors=Shared.validateHandLoadout(p.slot==='mainHand'?def:main?this.data.getItemById(main.itemId):null,p.slot==='offHand'?def:p.slot==='mainHand'&&def.twoHanded?null:off?this.data.getItemById(off.itemId):null);if((p.slot==='mainHand'||p.slot==='offHand')&&errors.length)throw new BadRequestException(errors.join(', '));
        const incomingInstance=source.instanceData??null;
        if(current){source.itemId=current.itemId;source.instanceData=current.instanceData??null;source.quantity=1;await inv.save(source);current.itemId=p.itemId;current.instanceData=incomingInstance;await repo.save(current);}else{await inv.delete(source.id);await repo.save(repo.create({characterId:id,slot:p.slot,itemId:p.itemId,instanceData:incomingInstance}));}
      }
      const held=await repo.findOneBy({characterId:id,slot:'mainHand'});Shared.dropSoulsWithoutRod(c,held?this.data.getItemById(held.itemId)?.weaponType:null);
      // Gear lives in other tables: without a change here the save is a no-op, stateVersion stays and the browser drops the answer.
      c.lastSeenAt=new Date(ctx.now);
    }
    await ctx.manager.getRepository(Character).save(c);
  }
}
