import { Inject, Injectable, Logger, Optional, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../../config/redis.provider';
import { BattleQueueGateService } from '../battle/battle-queue-gate.service';
import { CharacterService } from '../character/character.service';
import { InventoryService } from '../inventory/inventory.service';
import { EquipmentService } from '../equipment/equipment.service';
import { BattleService } from '../battle/battle.service';
import { PartyService } from './party.service';
import { SharedBattleService } from './shared-battle.service';
import { TownRosterService } from '../presence/town-roster.service';

/** How long a solo queue recovery that added no battle waits before trying that character again. */
export const EMPTY_QUEUE_RETRY_MS=10_000;

/**
 * Events that can change the recipient's own Character/Inventory carry its authoritative snapshot,
 * so clients apply it instead of re-reading GET /characters + /inventory over HTTP on every party
 * event (which fed the per-route throttler). Regeneration notices (reason 'resources') are sent to
 * every member every 10 s and stay light: the regenerated character gets its own snapshot through
 * battle:queueUpdated, and teammates only need the party roster.
 */
const HYDRATED_PARTY_EVENTS=new Set(['party:actionUpdated','battle:sharedUpdated','party:updated']);
export function shouldHydratePartyEvent(event:{event:string;payload:any}):boolean{
  if(event.payload?.hydrate)return true;
  return HYDRATED_PARTY_EVENTS.has(event.event)&&event.payload?.reason!=='resources';
}

/** DB deadlines and the outbox are authority. This recoverable pulse only wakes processing. */
@Injectable()
export class PartyWorkerService implements OnApplicationBootstrap,OnModuleDestroy {
  private timer:NodeJS.Timeout|null=null;
  private running=false;
  /** Characters whose last solo queue recovery added nothing, and when to try them again. */
  private readonly emptyQueueBackoff=new Map<string,number>();
  private readonly logger=new Logger(PartyWorkerService.name);
  constructor(@InjectDataSource()private readonly db:DataSource,private readonly party:PartyService,private readonly gate:BattleQueueGateService,@Inject(REDIS_CLIENT)private readonly redis:Redis,private readonly characters:CharacterService,private readonly inventory:InventoryService,private readonly battle:BattleService,private readonly townRoster:TownRosterService,@Optional() private readonly shared?:SharedBattleService,@Optional() private readonly equipment?:EquipmentService){}
  onApplicationBootstrap(){
    if(process.env.BATTLE_QUEUE_MAINTENANCE_ONLY==='true')return;
    this.timer=setInterval(()=>{void this.pulse().catch(e=>this.logger.error('Party recovery pulse failed',e?.stack??String(e)));},500);this.timer.unref();
  }
  onModuleDestroy(){if(this.timer)clearInterval(this.timer);}
  async pulse(){
    if(this.running||!this.gate.isLocallyReady())return;
    this.running=true;
    try{
      await this.gate.assertReadyForProcessing();
      const parties=await this.db.query('SELECT id FROM parties ORDER BY "createdAt",id');
      for(const p of parties)try{
        // Bound each batch so one long offline history cannot starve other groups.
        for(let step=0;step<100;step++){
          await this.party.tickParty(p.id);
          const [state]=await this.db.query(`SELECT EXISTS (
            SELECT 1 FROM parties p WHERE p.id=$1 AND (
              EXISTS (SELECT 1 FROM shared_battles b WHERE b."partyId"=p.id AND b.state IN ('started','scheduled') AND b."endAt"<=clock_timestamp()) OR
              (NOT EXISTS (SELECT 1 FROM shared_battles b WHERE b."partyId"=p.id AND b.state IN ('started','scheduled')) AND
               EXISTS (SELECT 1 FROM encounter_clocks c WHERE c."ownerKind"='party' AND c."ownerId"=p.id AND c.status='searching' AND c."dueAt"<=clock_timestamp()))
            )) AS "due"`,[p.id]);
          if(!state?.due)break;
        }
      }catch(error){this.logger.error(`Party ${p.id} recovery failed`,error instanceof Error?error.stack:String(error));}
      const settled=[...this.shared?.settled??[]];this.shared?.settled.clear();
      for(const id of settled)await this.battle.trimHistory(id);
      await this.party.tryAccepted();await this.party.matchmake();
      // Solo commands queued while a legacy battle was active also survive restart.
      const solo=await this.db.query(`SELECT DISTINCT i."characterId" FROM character_action_intents i LEFT JOIN party_members m ON m."characterId"=i."characterId" WHERE i.status='pending' AND m."characterId" IS NULL`);
      for(const row of solo)await this.party.enqueueDrain(row.characterId);
      const needsQueue=await this.db.query(`SELECT c.id FROM characters c LEFT JOIN party_members p ON p."characterId"=c.id WHERE c.status='grinding' AND c."pendingMapTransition" IS NULL AND c."travelIntent" IS NULL AND p."characterId" IS NULL AND NOT EXISTS (SELECT 1 FROM battle_queue_entries b WHERE b."characterId"=c.id AND NOT b.resolved) LIMIT 100`);
      // A gatherer whose every encounter is fled pre-combat gets an empty queue back: retry it later,
      // not on every 500 ms pulse (2026-11-27: ~2,000 flee simulations a minute for one character).
      const now=Date.now();
      for(const [id,until] of this.emptyQueueBackoff)if(until<=now)this.emptyQueueBackoff.delete(id);
      for(const c of needsQueue){
        if(this.emptyQueueBackoff.has(c.id))continue;
        try{const added=await this.battle.queueBattles(c.id);if(!added?.length)this.emptyQueueBackoff.set(c.id,Date.now()+EMPTY_QUEUE_RETRY_MS);}
        catch(error){this.logger.error(`Solo queue recovery failed for ${c.id}`,error instanceof Error?error.stack:String(error));}
      }
      const events=await this.db.query('SELECT * FROM party_outbox WHERE "publishedAt" IS NULL ORDER BY "createdAt",id LIMIT 200');
      for(const event of events){
        if(event.event==='party:actionUpdated' && typeof event.payload?.splitFailure==='string'){
          await this.inventory.recordSplitFailure(event.characterId,event.payload.splitFailure,`split:${event.payload.id}`);
          delete event.payload.splitFailure;
        }
        if(event.event==='party:actionUpdated' && event.payload?.rootedFlee){
          await this.battle.announceRootedFlee(event.characterId,event.payload.rootedFlee.holding,event.payload.rootedFlee.key)
            .catch(error=>this.logger.warn(`Rooted flee announcement failed for ${event.characterId}: ${error instanceof Error?error.message:String(error)}`));
          delete event.payload.rootedFlee;
        }
        if(event.event==='battle:sharedUpdated' && Array.isArray(event.payload?.raids)){
          // System feed only; a failed line must not hold back the battle itself.
          for(const [index,raid] of event.payload.raids.entries())await this.battle.announceRaid(event.characterId,raid.monsterId,raid.raidMonsterId,`raid:${event.payload.battleId}:${index}`)
            .catch(error=>this.logger.warn(`Raid announcement failed for ${event.characterId}: ${error instanceof Error?error.message:String(error)}`));
          delete event.payload.raids;
        }
        if(event.event==='battle:sharedUpdated' && Array.isArray(event.payload?.gotAway)){
          for(const [index,monsterId] of event.payload.gotAway.entries())await this.battle.announceEscape(event.characterId,monsterId,`escape:${event.payload.battleId}:${index}`)
            .catch(error=>this.logger.warn(`Escape announcement failed for ${event.characterId}: ${error instanceof Error?error.message:String(error)}`));
          delete event.payload.gotAway;
        }
        if(event.event==='battle:sharedUpdated' && Array.isArray(event.payload?.stolen)){
          for(const [index,itemId] of event.payload.stolen.entries())await this.battle.announceSteal(event.characterId,itemId,`steal:${event.payload.battleId}:${index}`)
            .catch(error=>this.logger.warn(`Steal announcement failed for ${event.characterId}: ${error instanceof Error?error.message:String(error)}`));
          delete event.payload.stolen;
        }
        if(event.event==='battle:sharedUpdated' && Array.isArray(event.payload?.essences?.itemIds)){
          for(const [index,itemId] of event.payload.essences.itemIds.entries())await this.battle.announceEssenceFind(event.payload.essences.name,itemId,`${event.payload.battleId}:${event.characterId}:${index}`)
            .catch(error=>this.logger.warn(`Essence announcement failed for ${event.characterId}: ${error instanceof Error?error.message:String(error)}`));
          delete event.payload.essences;
        }
        if(shouldHydratePartyEvent(event)){const c=await this.characters.getCharacterDtoById(event.characterId);event.payload={...event.payload,hydrate:undefined,stateRevision:c?.stateVersion,characterAfter:c,inventoryAfter:await this.inventory.getInventory(event.characterId),equipmentAfter:await this.equipment?.getEquipment(event.characterId)};}await this.redis.publish(`gateway:${event.event}:${event.characterId}`,JSON.stringify(event.payload));await this.db.query('UPDATE party_outbox SET "publishedAt"=clock_timestamp() WHERE id=$1 AND "publishedAt" IS NULL',[event.id]);
        // Town scene: party trips/moves/arrivals change who stands in a town; published events are post-commit.
        try{await this.townRoster.syncCharacter(event.characterId,event.event==='map:changed'?(event.payload?.previousMapId??null):undefined);
          // An action of the party queue may have put a status on it (a tonic), or changed its gear.
          if(event.event==='party:actionUpdated'&&event.payload?.refresh)await this.townRoster.refresh(event.characterId);
        }catch(error){this.logger.warn(`Town roster sync failed for ${event.characterId}: ${error instanceof Error?error.message:String(error)}`);}
      }
    }finally{this.running=false;}
  }
}
