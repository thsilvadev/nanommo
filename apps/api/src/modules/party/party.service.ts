import { publicCombatAction } from './combat-action-view';
import { combatCooldownDurations, dismissServant, replayBattleV2 } from '@nanommo/shared';
import { guardEncounterDeadline, PARTY_DEADLINE_REACHED } from './party-deadline';
import { loadArenaLooks, nextPartyEncounterAt } from './party-arena';
import { Inject, forwardRef, BadRequestException, Injectable, Logger, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import { randomUUID } from 'crypto';
import { Character, User, BattleQueueEntry, InventoryItem, GambitPage, MapKillCounter, EquippedItem } from '../../database/entities';
import { Mulberry32, rngForIndex, mulberry32Seed, TOWN_MAP_ID, findCardinalRoute, calculateTravelDurationSeconds, isInstantTownExitEdge, slowShare, carriedMoveSpeed } from '@nanommo/shared';
import { BattleService, calculateEncounterSearchDelayMs } from '../battle/battle.service';
import { DataService } from '../data/data.service';
import { assertPartyJoin, nextPartyLeader, advanceTeleport, townGuardHungry } from './party-policy';
import { SharedBattleService } from './shared-battle.service';
import { PopupLockService } from '../social/popup-lock.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SocialService } from '../social/social.service';
import { cancelStaleEncounterClocks } from './encounter-clock-reconciliation';

export interface PartyRow { id: string; kind: 'manual'|'auto'; leaderCharacterId: string; mapId: string; revision: string|number; activity: any }
export interface PartyMemberRow { partyId: string; characterId: string; orderIndex: number; pendingLeave: boolean; reason?: string }
export interface PartyContext { manager: EntityManager; characters: Character[]; party: PartyRow|null; members: PartyMemberRow[]; now: number }
class MembershipChanged extends Error {}

interface RoutePace { moveSpeed:number; mapLength:number; statuses:any[]; definitions:Record<string,any>; /** The part of a slow that reaches the leader. */ share:number }

/** Walks the pace from `from`: the duration of the whole segment at each moment, piece by piece between slow expiries. */
function pacePieces({moveSpeed,mapLength,statuses,definitions,share}:RoutePace,from:number){
  const timed=statuses.map(status=>({status,until:Date.parse(String(status?.expiresAt))})).filter(x=>x.until>from);
  return {
    expiries:timed.map(x=>x.until).sort((a,b)=>a-b),
    durationAt:(at:number)=>calculateTravelDurationSeconds(carriedMoveSpeed(moveSpeed,timed.filter(x=>x.until>at).map(x=>x.status),definitions,share),mapLength)*1000,
  };
}

/**
 * How long the `share` of a route segment still ahead takes from `now`. Solo travel re-reads its speed every second, so
 * a slow that ends on the way only slows the part walked under it; a party segment is timed once, so the same is added
 * up here.
 */
function slowedTravelMs(pace:RoutePace,now:number,share=1):number{
  const {expiries,durationAt}=pacePieces(pace,now);
  let at=now,left=share;
  for(const until of expiries){
    const duration=durationAt(at);
    if(duration*left<=until-at)break;
    left-=(until-at)/duration;at=until;
  }
  return at-now+durationAt(at)*left;
}

/** The share of a route segment walked between `from` and `to`. */
function walkedShare(pace:RoutePace,from:number,to:number):number{
  const {expiries,durationAt}=pacePieces(pace,from);
  let at=from,share=0;
  for(const until of [...expiries.filter(until=>until<to),to]){
    if(until>at){share+=(until-at)/durationAt(at);at=until;}
  }
  return share;
}

interface InviteNotice{from:string;mode:'manual'|'request';expiresAt:number}
@Injectable()
export class PartyService {
  private readonly logger = new Logger(PartyService.name);
  constructor(@InjectDataSource() private readonly db: DataSource, @Inject(forwardRef(() => BattleService)) private readonly battle: BattleService, private readonly data: DataService, private readonly shared: SharedBattleService, private readonly popups: PopupLockService, private readonly social: SocialService, private readonly notifications?: NotificationsService) {}

  async member(characterId: string, manager: EntityManager = this.db.manager): Promise<PartyMemberRow|null> {
    return (await manager.query('SELECT * FROM party_members WHERE "characterId"=$1',[characterId]))[0] ?? null;
  }

  /** Discovery is optimistic; composition is re-read after every ordered advisory/row lock. */
  async serialized<T>(characterIds: string[], operation: (ctx: PartyContext) => Promise<T>): Promise<T> {
    for (let attempt=0; attempt<8; attempt++) {
      const discovered: PartyMemberRow[] = await this.db.query(`SELECT * FROM party_members WHERE "partyId" IN (SELECT "partyId" FROM party_members WHERE "characterId"=ANY($1::uuid[]))`,[characterIds]);
      const ids = [...new Set([...characterIds,...discovered.map(m=>m.characterId)])].sort();
      try {
        return await this.db.transaction(async manager => {
          for (const id of ids) await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`character:${id}`]);
          const characters: Character[]=[];
          for (const id of ids) {
            const c=await manager.getRepository(Character).findOne({where:{id},lock:{mode:'pessimistic_write'}});
            if (!c) throw new NotFoundException('Character not found');
            characters.push(c);
          }
          const members: PartyMemberRow[] = await manager.query(`SELECT * FROM party_members WHERE "partyId" IN (SELECT "partyId" FROM party_members WHERE "characterId"=ANY($1::uuid[])) ORDER BY "orderIndex", "characterId"`,[characterIds]);
          if (members.some(m=>!ids.includes(m.characterId)) || JSON.stringify(members.map(m=>[m.partyId,m.characterId]).sort())!==JSON.stringify(discovered.map(m=>[m.partyId,m.characterId]).sort())) throw new MembershipChanged();
          const member=members.find(m=>m.characterId===characterIds[0]);
          const party: PartyRow|null = member ? (await manager.query('SELECT * FROM parties WHERE id=$1 FOR UPDATE',[member.partyId]))[0] : null;
          const now=Number((await manager.query('SELECT extract(epoch FROM clock_timestamp())*1000 AS now'))[0].now);
          return operation({manager,characters,party,members:members.filter(m=>m.partyId===party?.id),now});
        });
      } catch(e) { if (e instanceof MembershipChanged || ['40001','40P01',PARTY_DEADLINE_REACHED].includes(e?.code)) continue; throw e; }
    }
    throw new ConflictException('Party changed; retry request');
  }

  private error(code: string): never { throw new BadRequestException({code,message:code.replaceAll('_',' ')}); }
  private leader(ctx:PartyContext,id:string): PartyRow { if(!ctx.party||ctx.party.leaderCharacterId!==id)this.error('PARTY_LEADER_REQUIRED'); return ctx.party; }
  async isBusy(ctx:PartyContext,ids:string[]):Promise<boolean> {
    const shared=await ctx.manager.query('SELECT 1 FROM active_battle_participants WHERE "characterId"=ANY($1::uuid[]) LIMIT 1',[ids]);
    const legacy=await ctx.manager.query(`SELECT 1 FROM battle_queue_entries WHERE "characterId"=ANY($1::uuid[]) AND NOT resolved AND "startAt" <= to_timestamp($2/1000.0) + interval '50 milliseconds' LIMIT 1`,[ids,ctx.now]);
    if (shared.length || legacy.length) return true;
    await cancelStaleEncounterClocks(ctx, this.data);
    const clocks=await ctx.manager.query(`SELECT 1 FROM encounter_clocks WHERE (("ownerKind"='character' AND "ownerId"=ANY($1::uuid[])) OR ("ownerKind"='party' AND "ownerId"=$3::uuid)) AND status='searching' AND "dueAt"<=to_timestamp($2/1000.0) + interval '50 milliseconds' LIMIT 1`,[ids,ctx.now,ctx.party?.id??null]);
    return !!(shared.length||legacy.length||clocks.length);
  }
  async event(manager:EntityManager,characterId:string,event:string,payload:any):Promise<void> {
    await manager.query('INSERT INTO party_outbox(id,"characterId",event,payload) VALUES($1,$2,$3,$4)',[randomUUID(),characterId,event,JSON.stringify(payload)]);
  }
  async changed(ctx:PartyContext,extraIds:string[]=[]):Promise<void> {
    if(ctx.party)await ctx.manager.query('UPDATE parties SET revision=revision+1,"updatedAt"=clock_timestamp() WHERE id=$1',[ctx.party.id]);
    for(const id of new Set([...ctx.members.map(m=>m.characterId),...extraIds])) await this.event(ctx.manager,id,'party:updated',{refresh:true,revision:Number(ctx.party?.revision??0)+1});
  }
  /** Regeneration changes resources without changing party composition/revision. */
  async notifyResourcesChanged(characterIds: string[], manager?: EntityManager): Promise<void> {
    if (!characterIds.length) return;
    const notify = async (manager: EntityManager) => {
      const members = await manager.query(`SELECT DISTINCT m."characterId" FROM party_members m
        WHERE m."partyId" IN (SELECT "partyId" FROM party_members WHERE "characterId"=ANY($1::uuid[]))`, [characterIds]);
      for (const member of members) await this.event(manager, member.characterId, 'party:updated', {refresh:true, reason:'resources'});
    };
    if (manager) await notify(manager);
    else await this.db.transaction(notify);
  }
  /** The leader's speed sets the pace. The snapshot's speed carries no statuses: the slows still running are apart. */
  private async segmentPace(ctx:PartyContext,a:any):Promise<RoutePace>{
    const leader=ctx.characters.find(c=>c.id===ctx.party!.leaderCharacterId)!;
    const snapshot=await this.battle.buildCharacterSnapshot(leader,leader.hpCurrent,leader.spCurrent,ctx.now);
    return {moveSpeed:Number(snapshot.moveSpeed??0),mapLength:Number(this.data.getMapById(a.routeMapIds[a.segmentIndex]).mapLength??25),
      share:slowShare(snapshot.essence),statuses:leader.statusEffects??[],definitions:Object.fromEntries(this.data.getStatusEffects().map((x:any)=>[x.id,x]))};
  }
  /** A fight stops the trip: keep the share of the segment still ahead, under the slows it was being walked with. */
  private async pauseRoute(ctx:PartyContext,a:any,at:number){
    if(a.paused)return;
    const until=Number(a.segmentDueAt??at);
    a.remainingMs=Math.max(0,until-at);
    // Stopped before the first step (a destination chosen during a fight): all of it is ahead.
    a.remainingShare=at<=Number(a.segmentStartedAt)?1:Math.min(1,walkedShare(await this.segmentPace(ctx,a),at,until));
    a.paused=true;a.lastAccruedAt=at;
  }
  /** As solo travel, what is left is walked at the leader's speed of this moment. */
  private async resumeRoute(ctx:PartyContext,a:any){
    a.paused=false;
    const share=a.remainingShare;delete a.remainingShare;
    // A trip paused before the share was kept only has the time left.
    if(share===undefined){a.segmentDueAt=ctx.now+Number(a.remainingMs??0);return;}
    const duration=slowedTravelMs(await this.segmentPace(ctx,a),ctx.now,share);
    a.segmentDueAt=ctx.now+duration;a.remainingMs=duration;
    for(const id of a.participantIds){
      const c=ctx.characters.find(c=>c.id===id),intent=c?.travelIntent as any;
      if(!c||intent?.partyId!==ctx.party!.id)continue;
      // The client draws the bar as time left over the segment's whole duration.
      c.travelIntent={...intent,lastDurationSeconds:share>0?duration/share/1000:intent.lastDurationSeconds,segmentDueAt:a.segmentDueAt};
      await ctx.manager.getRepository(Character).save(c);
    }
    await this.changed(ctx);
  }
  async get(characterId:string) {
    const member=await this.member(characterId);
    const character=await this.db.getRepository(Character).findOneBy({id:characterId});
    let party:any=null,battle:any=null;
    if(member){
      const p=(await this.db.query('SELECT * FROM parties WHERE id=$1',[member.partyId]))[0];
      if(p){
        const rows=await this.db.query('SELECT m.*,c.name,c."hpCurrent",c."spCurrent",c."statusEffects",c.level,c.vit,c.int FROM party_members m JOIN characters c ON c.id=m."characterId" WHERE m."partyId"=$1 ORDER BY m."orderIndex"',[p.id]);
        const members=[];
        for (const row of rows) {
          const c = await this.db.getRepository(Character).findOneBy({id:row.characterId});
          const snapshot = c ? await this.battle.buildCharacterSnapshot(c,c.hpCurrent,c.spCurrent) : null;
          const durations = combatCooldownDurations(snapshot ?? {});
          const cooldowns = Object.fromEntries(Object.entries(c?.consumableCooldowns ?? {}).filter(([key, until]) =>
            Number(durations[key])>0 && Date.parse(String(until))>Date.now()));
          members.push({characterId:row.characterId,name:row.name,level:Number(row.level??0),selectedEmblem:c?.selectedEmblem??null,orderIndex:row.orderIndex,pendingLeave:row.pendingLeave,
            hp:row.hpCurrent,sp:row.spCurrent,maxHp:snapshot?.maxHp??row.hpCurrent,maxSp:snapshot?.maxSp??row.spCurrent,
            statusEffects:row.statusEffects,consumableCooldowns:cooldowns,
            cooldownDurations:Object.fromEntries(Object.entries(durations).filter(([key])=>key in cooldowns))});
        }
        // Battle arena: how each member looks, so a partner is drawn before the party's first battle.
        const looks=await loadArenaLooks((sql,params)=>this.db.query(sql,params),members.map(m=>m.characterId),id=>this.data.getItemById(id));
        for(const m of members as any[])m.look=looks.get(m.characterId)??null;
        party={id:p.id,kind:p.kind,leaderCharacterId:p.leaderCharacterId,mapId:p.mapId,revision:Number(p.revision),members,routeActivity:p.activity?.kind==='route'?p.activity:null,teleport:p.activity?.kind==='route'?null:p.activity};
      }
    }
    battle=await this.shared.publicBattle(characterId);
    // Battle arena: party battles are created when due; the client times its walk-in against this.
    const nextEncounterAt = await nextPartyEncounterAt((sql, params) => this.db.query(sql, params), party?.id ?? null);
    const invites=await this.db.query(`SELECT i.*,a.name AS "inviterName",b.name AS "candidateName" FROM party_invites i JOIN characters a ON a.id=i."inviterId" JOIN characters b ON b.id=i."candidateId" WHERE (i."candidateId"=$1 OR i."inviterId"=$1) AND i.status IN ('offered','accepted') ORDER BY i."createdAt"`,[characterId]);
    return {party,battle,invites,actions:await this.actions(characterId),autoPartyEnabled:character?.autoPartyEnabled??false,nextEncounterAt};
  }
  async invite(inviterId:string,candidateId:string|undefined,candidateName:string|undefined,requestId:string,mode:'manual'|'auto'='manual'){
    if(!candidateId){const c=await this.db.getRepository(Character).findOneBy({name:candidateName??''});if(!c)throw new NotFoundException('Character not found');candidateId=c.id;}
    const candidate=candidateId,id=randomUUID();
    let onScreen=false,notice=null as InviteNotice|null;
    try{await this.serialized([inviterId,candidate],async ctx=>{
      const existing=await ctx.manager.query('SELECT id FROM party_invites WHERE "inviterId"=$1 AND "clientRequestId"=$2',[inviterId,requestId]);if(existing.length)return;
      if(candidate===inviterId)this.error('CANNOT_INVITE_SELF');
      const inviter=ctx.characters.find(c=>c.id===inviterId)!,target=ctx.characters.find(c=>c.id===candidate)!;
      if(!inviter.appearance||!target.appearance)this.error('APPEARANCE_REQUIRED');
      if(mode==='auto'&&(!this.canUseAutoParty(inviter)||!this.canUseAutoParty(target)))this.error('AUTO_PARTY_UNAVAILABLE');
      if(inviter.currentMapId!==target.currentMapId)this.error('PARTY_SAME_MAP_REQUIRED');
      if(await this.member(candidate,ctx.manager))this.error('CANDIDATE_ALREADY_IN_PARTY');
      // One pending invitation per inviter and candidate: a second one would stack another popup.
      const pending=await ctx.manager.query(`SELECT 1 FROM party_invites WHERE "inviterId"=$1 AND "candidateId"=$2 AND status IN ('offered','accepted') AND "expiresAt">to_timestamp($3/1000.0) LIMIT 1`,[inviterId,candidate,ctx.now]);
      if(pending.length)this.error('INVITE_ALREADY_PENDING');
      if(ctx.party){try{assertPartyJoin({memberIds:ctx.members.map(m=>m.characterId),candidateId:candidate,mapId:ctx.party.mapId,candidateMapId:target.currentMapId,leaderId:ctx.party.leaderCharacterId,requesterId:inviterId});}catch(e){this.error(e.message);}}
      // Last, so a refused invite never holds the candidate's screen. AutoParty asks nobody and shows nothing.
      if(mode==='manual'){
        await this.social.assertCanReach(inviterId,candidate,ctx.manager);
        onScreen=await this.popups.claim(candidate,id);if(!onScreen)this.error('TARGET_BUSY');
      }
      await ctx.manager.query(`INSERT INTO party_invites(id,"inviterId","candidateId","partyId",mode,status,"expiresAt","clientRequestId") VALUES($1,$2,$3,$4,$5,$6,to_timestamp($7/1000.0),$8)`,[id,inviterId,candidate,ctx.party?.id??null,mode,mode==='auto'?'accepted':'offered',ctx.now+60000,requestId]);
      await this.event(ctx.manager,candidate,'party:invite',{id,inviterId,candidateId:candidate,inviterName:inviter.name,status:mode==='auto'?'accepted':'offered',expiresAt:new Date(ctx.now+60000).toISOString()});
      if(mode==='manual')notice={from:inviter.name,mode,expiresAt:ctx.now+60000};
    });}catch(e){if(onScreen)await this.popups.release(candidate,id);throw e;}
    if(notice)this.pushInvite(candidate,id,notice);
    await this.tryAccepted();return this.get(inviterId);
  }
  /**
   * Asks the leader of `memberId`'s party for a place in it. Kept as the leader's invitation to whoever asks (mode 'request'),
   * so joining follows the same rules; only who answers changes.
   */
  async requestJoin(requesterId:string,memberId:string,requestId:string){
    const wanted=(await this.db.query('SELECT p.id,p."leaderCharacterId" FROM party_members m JOIN parties p ON p.id=m."partyId" WHERE m."characterId"=$1',[memberId]))[0];
    if(!wanted)this.error('PARTY_CHANGED');
    const leaderId:string=wanted.leaderCharacterId,id=randomUUID();
    let onScreen=false,notice=null as InviteNotice|null;
    try{await this.serialized([leaderId,requesterId],async ctx=>{
      const existing=await ctx.manager.query('SELECT id FROM party_invites WHERE "inviterId"=$1 AND "candidateId"=$2 AND "clientRequestId"=$3',[leaderId,requesterId,requestId]);if(existing.length)return;
      if(await this.member(requesterId,ctx.manager))this.error('ALREADY_IN_PARTY');
      if(ctx.party?.id!==wanted.id||ctx.party?.leaderCharacterId!==leaderId)this.error('PARTY_CHANGED');
      const leader=ctx.characters.find(c=>c.id===leaderId)!,requester=ctx.characters.find(c=>c.id===requesterId)!;
      if(!requester.appearance)this.error('APPEARANCE_REQUIRED');
      if(leader.currentMapId!==requester.currentMapId)this.error('PARTY_SAME_MAP_REQUIRED');
      if(ctx.members.length>=5)this.error('PARTY_FULL');
      if(!await this.social.isOnline(leaderId))this.error('PARTY_LEADER_OFFLINE');
      await this.social.assertCanReach(requesterId,leaderId,ctx.manager);
      onScreen=await this.popups.claim(leaderId,id);if(!onScreen)this.error('TARGET_BUSY');
      await ctx.manager.query(`INSERT INTO party_invites(id,"inviterId","candidateId","partyId",mode,status,"expiresAt","clientRequestId") VALUES($1,$2,$3,$4,'request','offered',to_timestamp($5/1000.0),$6)`,[id,leaderId,requesterId,wanted.id,ctx.now+60000,requestId]);
      await this.event(ctx.manager,leaderId,'party:invite',{id,mode:'request',inviterId:leaderId,candidateId:requesterId,candidateName:requester.name,status:'offered',expiresAt:new Date(ctx.now+60000).toISOString()});
      notice={from:requester.name,mode:'request',expiresAt:ctx.now+60000};
    });}catch(e){if(onScreen)await this.popups.release(leaderId,id);throw e;}
    if(notice)this.pushInvite(leaderId,id,notice);
    return this.get(requesterId);
  }
  /** The same popup, for whoever has the game in another tab. */
  private pushInvite(to:string,id:string,notice:InviteNotice){
    const request=notice.mode==='request';
    void this.notifications?.notify(to,{kind:'party_invite',target:'play',
      title:{'pt-BR':request?'Pedido para entrar no grupo':'Convite de grupo','en-US':request?'Request to join your group':'Group invitation'},
      body:{'pt-BR':request?`${notice.from} quer entrar no seu grupo.`:`${notice.from} chamou você para o grupo.`,'en-US':request?`${notice.from} wants to join your group.`:`${notice.from} invited you to a group.`}},{id,expiresAt:notice.expiresAt});
  }
  /** Tells whoever asked that it came to nothing: the candidate said no to the inviter, or the leader to the one who asked. */
  private async turnedDown(manager:EntityManager,i:{id:string;inviterId:string;candidateId:string;mode:string},reason:'declined'|'expired'|'cancelled'){
    const request=i.mode==='request',asked=request?i.inviterId:i.candidateId;
    const name=(await manager.query('SELECT name FROM characters WHERE id=$1',[asked]))[0]?.name??null;
    await this.event(manager,request?i.candidateId:i.inviterId,'party:inviteDeclined',{inviteId:i.id,mode:i.mode,candidateId:i.candidateId,candidateName:name,reason});
  }
  async accept(characterId:string,id:string){
    const inv=(await this.db.query(`SELECT * FROM party_invites WHERE id=$1 AND CASE WHEN mode='request' THEN "inviterId" ELSE "candidateId" END=$2`,[id,characterId]))[0];if(!inv)throw new NotFoundException('Invite not found');
    let full=false;
    await this.serialized([inv.inviterId,inv.candidateId],async ctx=>{
      const i=(await ctx.manager.query('SELECT * FROM party_invites WHERE id=$1 FOR UPDATE',[id]))[0];
      if(['accepted','joined'].includes(i.status))return;
      if(i.status!=='offered'||new Date(i.expiresAt).getTime()<=ctx.now)this.error('INVITE_EXPIRED');
      if(i.mode==='request'){
        if(ctx.party?.id!==i.partyId||ctx.party?.leaderCharacterId!==characterId)this.error('INVITE_EXPIRED');
        // Kept as an answer, or the question would stay on the leader's screen with nothing to do about it.
        full=ctx.members.length>=5;
      }
      await ctx.manager.query(`UPDATE party_invites SET status=$2,revision=revision+1 WHERE id=$1`,[id,full?'cancelled':'accepted']);
      if(full)await this.turnedDown(ctx.manager,i,'cancelled');
      for (const participant of [i.candidateId, i.inviterId]) await this.event(ctx.manager,participant,'party:updated',{refresh:true});
    }).finally(()=>this.popups.release(characterId,id));
    if(full)this.error('PARTY_FULL');
    await this.tryAccepted();return this.get(characterId);
  }
  async cancelInvite(characterId:string,id:string){
    const asked=await this.db.transaction(async manager=>{
      const i=(await manager.query('SELECT * FROM party_invites WHERE id=$1 AND ("candidateId"=$2 OR "inviterId"=$2) FOR UPDATE',[id,characterId]))[0];if(!i)throw new NotFoundException('Invite not found');
      if(['offered','accepted'].includes(i.status))await manager.query(`UPDATE party_invites SET status='cancelled',revision=revision+1 WHERE id=$1`,[id]);
      const asked:string=i.mode==='request'?i.inviterId:i.candidateId;
      // Whoever was asked turning down a pending offer is a decline: tell the other one (status stays 'cancelled').
      if(i.status==='offered'&&characterId===asked)await this.turnedDown(manager,i,'declined');
      for(const cid of [i.candidateId,i.inviterId])await this.event(manager,cid,'party:updated',{refresh:true});
      return asked;
    });await this.popups.release(asked,id);return this.get(characterId);
  }
  async tryAccepted(){
    const moot=await this.db.transaction(async manager=>{
      const expired=await manager.query(`WITH e AS (UPDATE party_invites SET status='expired',revision=revision+1 WHERE status='offered' AND "expiresAt"<=clock_timestamp() RETURNING id,"inviterId","candidateId",mode) SELECT * FROM e`);
      for(const x of expired)await this.turnedDown(manager,x,'expired');
      // The leader handed the party over or left the map, or whoever asked found another party: the question means nothing now.
      const moot=await manager.query(`WITH e AS (UPDATE party_invites i SET status='cancelled',revision=revision+1 WHERE i.mode='request' AND i.status='offered' AND NOT EXISTS (
          SELECT 1 FROM parties p JOIN characters l ON l.id=p."leaderCharacterId" JOIN characters c ON c.id=i."candidateId" WHERE p.id=i."partyId" AND l.id=i."inviterId" AND l."currentMapId"=c."currentMapId"
            AND NOT EXISTS (SELECT 1 FROM party_members m WHERE m."characterId"=c.id)) RETURNING id,"inviterId","candidateId",mode) SELECT * FROM e`);
      for(const x of moot){await this.turnedDown(manager,x,'cancelled');await this.event(manager,x.inviterId,'party:updated',{refresh:true});}
      return moot as Array<{id:string;inviterId:string}>;
    });
    for(const x of moot)await this.popups.release(x.inviterId,x.id);
    let cursor: {createdAt: string; id: string} | null = null;
    for (;;) {
      const offers=await this.db.query(`SELECT *, "createdAt"::text AS "cursorCreatedAt" FROM party_invites WHERE status='accepted' AND ($1::timestamptz IS NULL OR ("createdAt",id) > ($1::timestamptz,$2::uuid)) ORDER BY "createdAt",id LIMIT 100`,[cursor?.createdAt??null,cursor?.id??null]);
      if (!offers.length) break;
      cursor={createdAt:offers[offers.length-1].cursorCreatedAt,id:offers[offers.length-1].id};
      // One that fails must not hold the others, nor the worker that calls this.
      for(const inv of offers)await this.joinAccepted(inv).catch(e=>this.logger.error(`Accepted invite ${inv.id} failed`,e instanceof Error?e.stack:String(e)));
      if (offers.length < 100) break;
    }
  }
  private async joinAccepted(inv:{id:string;inviterId:string;candidateId:string}){
    await this.serialized([inv.inviterId,inv.candidateId],async ctx=>{
      const i=(await ctx.manager.query('SELECT * FROM party_invites WHERE id=$1 FOR UPDATE',[inv.id]))[0];if(i.status!=='accepted')return;
      const a=ctx.characters.find(c=>c.id===i.inviterId)!,b=ctx.characters.find(c=>c.id===i.candidateId)!;
      const targetMember=await this.member(b.id,ctx.manager);
      // A request is for one party: `partyId` goes null when that party is gone (ON DELETE SET NULL).
      // AutoParty answers for the whole party; an invitation only for the two who made it.
      const blocked=await this.social.blockedPairs([b.id,a.id,...(i.mode==='auto'?ctx.members.map(m=>m.characterId):[])],ctx.manager);
      if(targetMember || [...blocked].some(pair=>pair.startsWith(`${b.id}|`)) || a.currentMapId!==b.currentMapId || !a.appearance || !b.appearance || ((i.partyId||i.mode==='request')&&ctx.party?.id!==i.partyId) || (ctx.party&&ctx.party.leaderCharacterId!==a.id) || ctx.members.length>=5 || (i.mode==='auto'&&(!a.autoPartyEnabled||!b.autoPartyEnabled||!this.canUseAutoParty(a)||!this.canUseAutoParty(b)))){
        await ctx.manager.query(`UPDATE party_invites SET status='cancelled',revision=revision+1 WHERE id=$1`,[i.id]);
        if(i.mode==='request')await this.turnedDown(ctx.manager,i,'cancelled');
        return;
      }
      if(ctx.party?.activity||a.travelIntent||b.travelIntent||await this.isBusy(ctx,ctx.characters.map(c=>c.id)))return;
      await guardEncounterDeadline(ctx.manager, ctx.characters.map(c => c.id), ctx.party?.id ?? null);
      if(!ctx.party){
        const id=randomUUID();
        await ctx.manager.query(`INSERT INTO parties(id,kind,"leaderCharacterId","mapId") VALUES($1,$2,$3,$4)`,[id,i.mode,a.id,a.currentMapId]);
        await ctx.manager.query(`INSERT INTO party_members("partyId","characterId","orderIndex") VALUES($1,$2,0)`,[id,a.id]);
        ctx.party={id,kind:i.mode,leaderCharacterId:a.id,mapId:a.currentMapId,revision:1,activity:null};
        ctx.members=[{partyId:id,characterId:a.id,orderIndex:0,pendingLeave:false}];
        // Keep the leader's earliest reserved search boundary and roster identity.
        const future=(await ctx.manager.query(`SELECT "startAt", "seedUsed" FROM battle_queue_entries WHERE "characterId"=$1 AND NOT resolved ORDER BY "startAt" LIMIT 1`,[a.id]))[0];
        const solo=(await ctx.manager.query(`SELECT * FROM encounter_clocks WHERE "ownerKind"='character' AND "ownerId"=$1 AND status='searching'`,[a.id]))[0];
        await this.reserveClock(ctx,solo?.dueAt??future?.startAt,solo?.seed??future?.seedUsed);
      }
      await ctx.manager.query('INSERT INTO party_members("partyId","characterId","orderIndex") VALUES($1,$2,$3)',[ctx.party.id,b.id,ctx.members.length]);
      await ctx.manager.query(`DELETE FROM battle_queue_entries WHERE "characterId"=ANY($1::uuid[]) AND NOT resolved AND "startAt">to_timestamp($2/1000.0)`,[[a.id,b.id],ctx.now]);
      await ctx.manager.query(`UPDATE encounter_clocks SET status='cancelled' WHERE "ownerKind"='character' AND "ownerId"=ANY($1::uuid[])`,[[a.id,b.id]]);
      await ctx.manager.query(`UPDATE party_invites SET status='joined',"partyId"=$2,revision=revision+1 WHERE id=$1`,[i.id,ctx.party.id]);
      ctx.members.push({partyId:ctx.party.id,characterId:b.id,orderIndex:ctx.members.length,pendingLeave:false});
      await this.changed(ctx);
    });
  }
  async reserveClock(ctx:PartyContext,dueAt?:Date|string,seed?:string){
    if(!ctx.party||this.data.getMapById(ctx.party.mapId)?.type!=='grind')return;
    const p=ctx.party,old=(await ctx.manager.query(`SELECT * FROM encounter_clocks WHERE "ownerKind"='party' AND "ownerId"=$1 FOR UPDATE`,[p.id]))[0];
    if(old?.status==='searching')return;
    const cycle=Number(old?.cycle??-1)+1;
    const population=Number((await ctx.manager.query(`SELECT count(*) AS n FROM characters WHERE status='grinding' AND "currentMapId"=$1 AND "pendingMapTransition" IS NULL`,[p.mapId]))[0].n);
    const identity=seed??`${p.id}:${p.mapId}:${cycle}`;
    const due=dueAt?new Date(dueAt).getTime():ctx.now+calculateEncounterSearchDelayMs(population,`${identity}:search`);
    await ctx.manager.query(`INSERT INTO encounter_clocks("ownerKind","ownerId","mapId",cycle,"searchStartedAt","dueAt",seed,status) VALUES('party',$1,$2,$3,to_timestamp($4/1000.0),to_timestamp($5/1000.0),$6,'searching') ON CONFLICT("ownerKind","ownerId") DO UPDATE SET "mapId"=EXCLUDED."mapId",cycle=EXCLUDED.cycle,"searchStartedAt"=EXCLUDED."searchStartedAt","dueAt"=EXCLUDED."dueAt",seed=EXCLUDED.seed,status='searching',generation=encounter_clocks.generation+1,roster='[]'`,[p.id,p.mapId,cycle,ctx.now,due,identity]);
  }
  async remove(ctx:PartyContext,id:string,reason='leave'){
    if(!ctx.party)return;
    const p=ctx.party;
    const remaining=ctx.members.filter(m=>m.characterId!==id);
    const dissolving=remaining.length<2;
    // Shared route jobs are owned by the Party. A removed member cannot retain
    // an orphan route, and cancellation/dissolution must release all followers.
    const routeStops = dissolving || id===p.leaderCharacterId ? ctx.members.map(m=>m.characterId) : [id];
    for (const characterId of routeStops) {
      const character=ctx.characters.find(c=>c.id===characterId);
      if (character?.travelIntent?.partyId !== p.id) continue;
      character.travelIntent=null;
      character.gatheringCycle={...(character.gatheringCycle??{}),lastUpdatedAt:new Date(ctx.now).toISOString()};
      await ctx.manager.getRepository(Character).save(character);
    }
    await ctx.manager.query('DELETE FROM party_members WHERE "partyId"=$1 AND "characterId"=$2',[p.id,id]);
    if(dissolving){
      await ctx.manager.query('DELETE FROM parties WHERE id=$1',[p.id]);
      await ctx.manager.query(`UPDATE encounter_clocks SET status='cancelled' WHERE "ownerKind"='party' AND "ownerId"=$1`,[p.id]);
      ctx.party=null;
    }else{
      for(let n=0;n<remaining.length;n++)await ctx.manager.query('UPDATE party_members SET "orderIndex"=$3 WHERE "partyId"=$1 AND "characterId"=$2',[p.id,remaining[n].characterId,n]);
      if(id===p.leaderCharacterId){p.leaderCharacterId=nextPartyLeader(remaining.map(m=>m.characterId),`${p.id}:${p.revision}:leader:${id}`)!;p.activity=null;await ctx.manager.query('UPDATE parties SET "leaderCharacterId"=$2,activity=NULL WHERE id=$1',[p.id,p.leaderCharacterId]);}
      else if(p.activity){p.activity.participantIds=p.activity.participantIds.filter(cid=>cid!==id);await ctx.manager.query('UPDATE parties SET activity=$2 WHERE id=$1',[p.id,JSON.stringify(p.activity)]);}
    }
    await this.changed(ctx,[id]);ctx.members=remaining;
  }
  /** GM-only caller supplies authorization. Stop the immutable shared encounter at its real checkpoint
   * before detaching one actor; everyone else remains here and resumes normal party encounters. */
  async prepareGmTeleport(ctx: PartyContext, characterId: string): Promise<void> {
    const row = (await ctx.manager.query(`SELECT b.* FROM shared_battles b JOIN active_battle_participants a ON a."battleId"=b.id WHERE a."characterId"=$1 FOR UPDATE OF b`, [characterId]))[0];
    if (row) {
      const ended = new Date(row.endAt).getTime() <= ctx.now;
      const tick = Math.max(0, Math.min(Number(row.log.durationTicks), Math.floor((ctx.now - new Date(row.startAt).getTime()) / 500)));
      await this.shared.resolve(ctx, row, (id, reason) => this.remove(ctx, id, reason), !ended,
        ended ? undefined : replayBattleV2(row.snapshot, tick));
    }
    if (ctx.members.some(member => member.characterId === characterId)) await this.remove(ctx, characterId, 'map');
    await ctx.manager.query(`UPDATE character_action_intents SET status='cancelled',"completedAt"=clock_timestamp(),result='{"message":"GM teleport"}'::jsonb WHERE "characterId"=$1 AND status='pending'`, [characterId]);
    // TypeORM's Postgres UPDATE result is [returned rows, affected count], even when no rows matched.
    const [cancelledInvites]: [Array<{ inviterId: string; candidateId: string }>, number] = await ctx.manager.query(`UPDATE party_invites SET status='cancelled',revision=revision+1 WHERE ("inviterId"=$1 OR "candidateId"=$1) AND status IN ('offered','accepted') RETURNING "inviterId","candidateId"`, [characterId]);
    for (const id of new Set(cancelledInvites.flatMap(invite => [invite.inviterId, invite.candidateId]))) {
      await this.event(ctx.manager, id, 'party:updated', { refresh: true });
    }
    await this.event(ctx.manager, characterId, 'party:actionUpdated', { refresh: true });
  }

  /** Out of the party, of either kind, because the character is moving on alone. */
  async leaveForTrip(ctx: PartyContext, characterId: string): Promise<void> { await this.remove(ctx, characterId, 'map'); }

  async leave(characterId:string,cancel=false,targetId?:string){
    await this.serialized([characterId],async ctx=>{
      if(!ctx.party)return;const id=targetId??characterId;
      if(targetId)this.leader(ctx,characterId);
      if(!ctx.members.some(m=>m.characterId===id))throw new NotFoundException('Member not found');
      if(cancel){if(targetId&&targetId!==characterId)this.error('ONLY_SELF_CAN_CANCEL_LEAVE');await ctx.manager.query('UPDATE party_members SET "pendingLeave"=false,reason=NULL WHERE "characterId"=$1',[id]);await this.changed(ctx);}
      else if(await this.isBusy(ctx,ctx.members.map(m=>m.characterId))){await ctx.manager.query('UPDATE party_members SET "pendingLeave"=true,reason=$2 WHERE "characterId"=$1',[id,targetId?'kick':'leave']);await this.changed(ctx);}
      else await this.remove(ctx,id,targetId?'kick':'leave');
    });return this.get(characterId);
  }
  async reorder(characterId:string,ids:string[]){
    await this.serialized([characterId],async ctx=>{const p=this.leader(ctx,characterId);if(ids.length!==ctx.members.length||new Set(ids).size!==ids.length||ids.some(id=>!ctx.members.some(m=>m.characterId===id)))this.error('INVALID_PARTY_ORDER');for(let n=0;n<ids.length;n++)await ctx.manager.query('UPDATE party_members SET "orderIndex"=$3 WHERE "partyId"=$1 AND "characterId"=$2',[p.id,ids[n],n]);await this.changed(ctx);});return this.get(characterId);
  }
  /** The leader hands leadership to another member; not while a shared trip/teleport (owned by the leader) is running. */
  async transferLeader(characterId:string,newLeaderId:string){
    await this.serialized([characterId],async ctx=>{
      const p=this.leader(ctx,characterId);
      if(newLeaderId===characterId)this.error('ALREADY_PARTY_LEADER');
      const target=ctx.members.find(m=>m.characterId===newLeaderId);
      if(!target)throw new NotFoundException('Member not found');
      if(target.pendingLeave)this.error('MEMBER_LEAVING');
      if(p.activity)this.error('PARTY_ACTIVITY_IN_PROGRESS');
      await ctx.manager.query('UPDATE parties SET "leaderCharacterId"=$2 WHERE id=$1',[p.id,newLeaderId]);
      p.leaderCharacterId=newLeaderId;
      await this.changed(ctx);
    });return this.get(characterId);
  }
  /**
   * A party fights in its leader's stance (SharedBattleService reads the leader's). Members who joined
   * with another stance, or whose leader changed, take it here so their own panel shows the truth.
   */
  async syncMemberStances(ctx:PartyContext):Promise<void>{
    const leader=ctx.characters.find(c=>c.id===ctx.party?.leaderCharacterId);
    const stance=leader?.lastGrindStance;
    if(stance!=='hunting'&&stance!=='gathering')return;
    let synced=false;
    for(const m of ctx.members){
      const c=ctx.characters.find(c=>c.id===m.characterId);
      if(!c||c.id===leader!.id||c.lastGrindStance===stance)continue;
      c.lastGrindStance=stance;await ctx.manager.getRepository(Character).save(c);synced=true;
    }
    if(synced)await this.changed(ctx);
  }
  canUseAutoParty(character:Pick<Character, 'currentMapId'|'travelIntent'|'pendingMapTransition'>){return this.data.getMapById(character.currentMapId)?.type==='grind'&&!character.travelIntent&&!character.pendingMapTransition;}
  async setAuto(characterId:string,enabled:boolean){
    await this.serialized([characterId],async ctx=>{const c=ctx.characters.find(c=>c.id===characterId)!;c.autoPartyEnabled=enabled;c.autoPartyEnabledAt=enabled?(c.autoPartyEnabledAt??new Date(ctx.now)):null;await ctx.manager.getRepository(Character).save(c);if(!enabled)await ctx.manager.query(`UPDATE party_invites SET status='cancelled',revision=revision+1 WHERE mode='auto' AND status IN ('offered','accepted') AND ("inviterId"=$1 OR "candidateId"=$1)`,[characterId]);});
    const m=await this.member(characterId);if(!enabled&&m){const p=(await this.db.query('SELECT kind FROM parties WHERE id=$1',[m.partyId]))[0];if(p?.kind==='auto')await this.leave(characterId);}
    await this.matchmake();return this.get(characterId);
  }
  async matchmake(){
    const candidates:Array<{id:string;currentMapId:string;cursorAt:string;travelIntent:any;pendingMapTransition:any}>=[];
    let cursor:{at:string;id:string}|null=null;
    for (;;) {
      const page=await this.db.query(`SELECT c.id,c."currentMapId",c."travelIntent",c."pendingMapTransition",c."mapEnteredAt"::text AS "cursorAt"
        FROM characters c LEFT JOIN party_members m ON m."characterId"=c.id
        WHERE c."autoPartyEnabled" AND c.appearance IS NOT NULL AND m."characterId" IS NULL
          AND NOT EXISTS (SELECT 1 FROM party_invites i WHERE i.mode='auto' AND i.status IN ('offered','accepted') AND (i."candidateId"=c.id OR i."inviterId"=c.id))
          AND ($1::timestamptz IS NULL OR (c."mapEnteredAt",c.id)>($1::timestamptz,$2::uuid))
        ORDER BY c."mapEnteredAt",c.id LIMIT 100`,[cursor?.at??null,cursor?.id??null]);
      candidates.push(...page);
      if(page.length<100)break;
      const last=page[page.length-1];cursor={at:last.cursorAt,id:last.id};
    }
    const available=new Map<string,string[]>();for(const c of candidates){if(!this.canUseAutoParty(c))continue;const group=available.get(c.currentMapId)??[];group.push(c.id);available.set(c.currentMapId,group);}
    for(const [mapId,ids]of available){
      const auto=await this.db.query(`SELECT p."leaderCharacterId" AS id FROM parties p WHERE p.kind='auto' AND p."mapId"=$1 AND p.activity IS NULL AND (SELECT count(*) FROM party_members m WHERE m."partyId"=p.id)<5 ORDER BY p."createdAt",p.id`,[mapId]);
      const joining=await this.autoPartyGroup(auto[0]?.id??null,ids);if(!joining)continue;
      const {leader}=joining;
      for(const id of joining.ids){const prior=await this.db.query(`SELECT id FROM party_invites WHERE mode='auto' AND status IN ('offered','accepted') AND ("candidateId"=$1 OR "inviterId"=$1)`,[id]);if(prior.length)continue;try{await this.invite(leader,id,undefined,`auto:${randomUUID()}`,'auto');}catch(e){if(!(e instanceof BadRequestException))throw e;}}
    }
  }
  /**
   * Who AutoParty calls together on a map: the oldest open party, or else the longest waiting player, with the next four.
   * Players who blocked each other are never put together, and one that nobody can join does not hold the others back.
   */
  private async autoPartyGroup(openLeader:string|null,ids:string[]):Promise<{leader:string;ids:string[]}|null>{
    if(!ids.length||(!openLeader&&ids.length<2))return null;
    const members:string[]=openLeader?(await this.db.query('SELECT "characterId" FROM party_members WHERE "partyId"=(SELECT "partyId" FROM party_members WHERE "characterId"=$1)',[openLeader])).map((m:PartyMemberRow)=>m.characterId):[];
    const blocked=await this.social.blockedPairs([...members,...ids]);
    const joinable=(group:string[],waiting:string[])=>{
      const chosen:string[]=[];
      for(const id of waiting){if(chosen.length===4)break;if([...group,...chosen].every(other=>!blocked.has(`${id}|${other}`)))chosen.push(id);}
      return chosen;
    };
    if(openLeader){const chosen=joinable([...members],ids);if(chosen.length)return{leader:openLeader,ids:chosen};}
    for(const [index,leader] of ids.entries()){const chosen=joinable([leader],ids.slice(index+1));if(chosen.length)return{leader,ids:chosen};}
    return null;
  }
  async actions(characterId: string) {
    // Pending work must remain recoverable even after many later cancellations.
    const rows = await this.db.query(`SELECT id,kind,status,result,sequence,payload,"clientRequestId","createdAt","completedAt"
      FROM character_action_intents WHERE "characterId"=$1 AND (status='pending' OR id IN (
        SELECT id FROM character_action_intents WHERE "characterId"=$1 AND status<>'pending' ORDER BY sequence DESC LIMIT 64
      )) ORDER BY sequence DESC`, [characterId]);
    return rows.map(row => publicCombatAction(row, this.data.getItemById?.(row.payload?.itemId)));
  }
  async cancelAction(characterId:string,id:string){await this.db.query(`UPDATE character_action_intents SET status='cancelled',"completedAt"=clock_timestamp() WHERE id=$1 AND "characterId"=$2 AND status='pending'`,[id,characterId]);return this.get(characterId);}
  async queueIfMember(characterId:string):Promise<boolean>{const m=await this.member(characterId);if(!m)return false;await this.tickParty(m.partyId);return true;}
  async tickParty(partyId:string){
    const first=(await this.db.query('SELECT "characterId" FROM party_members WHERE "partyId"=$1 ORDER BY "orderIndex" LIMIT 1',[partyId]))[0];if(!first)return;
    await this.serialized([first.characterId],async ctx=>{
      if(ctx.party?.id!==partyId)return;
      const active=(await ctx.manager.query(`SELECT b.* FROM shared_battles b JOIN active_battle_participants a ON a."battleId"=b.id WHERE a."characterId"=$1`,[first.characterId]))[0];
      if(active){
        const endAt=new Date(active.endAt).getTime();
        if(endAt>ctx.now){
          // A destination change during this battle: the party tries to flee it (every 10 s, like a solo flee).
          const trip=ctx.party.activity;
          if(trip?.kind==='route'&&trip.fleeBattleId===active.id&&await this.shared.autoFlee(ctx,ctx.party.leaderCharacterId,(id,reason)=>this.remove(ctx,id,reason)))await this.changed(ctx);
          return;
        }
        ctx.now=endAt;
        await this.shared.resolve(ctx,active,(id,reason)=>this.remove(ctx,id,reason));
      } else {
        // Catch up one persisted boundary at a time, rather than discarding offline time.
        const next=(await ctx.manager.query(`SELECT "dueAt" FROM encounter_clocks WHERE "ownerKind"='party' AND "ownerId"=$1 AND status='searching'`,[partyId]))[0];
        const activity=ctx.party.activity;
        const activityDue=!activity||activity.paused?Infinity:activity.kind==='route'?Number(activity.segmentDueAt??Infinity):Number(activity.lastAccruedAt)+(10000-Number(activity.elapsedMs));
        ctx.now=Math.min(ctx.now,next?new Date(next.dueAt).getTime():Infinity,activityDue);
      }
      if(!ctx.party)return;
      // Legacy automatic parties may already exist in a town after deployment.
      // Dissolve at a safe boundary while preserving each player's opt-in.
      if(ctx.party.kind==='auto' && this.data.getMapById(ctx.party.mapId)?.type==='town'){
        for(const member of [...ctx.members]) { if(!ctx.party) break; await this.remove(ctx,member.characterId,'map'); }
        return;
      }
      for(const m of [...ctx.members])if(m.pendingLeave)await this.remove(ctx,m.characterId,m.reason);
      if(!ctx.party)return;
      const p=ctx.party;
      // Changes made through legacy world routes are reconciled at the same safe boundary.
      for(const m of [...ctx.members]){const c=ctx.characters.find(c=>c.id===m.characterId)!;if(c.currentMapId!==p.mapId)await this.remove(ctx,c.id,'map');}
      if(!ctx.party)return;
      await this.syncMemberStances(ctx);
      for(const member of [...ctx.members]){const c=ctx.characters.find(c=>c.id===member.characterId)!;if(c.status==='grinding'&&!await this.battle.preparePartyFood(c,ctx.now,ctx.manager)){await this.moveCharacter(ctx,c,c.savedTownMapId??TOWN_MAP_ID);await this.remove(ctx,c.id,'hunger');}}
      if(!ctx.party)return;
      await this.shared.drain(ctx);
      // Resolve overdue encounter before a later travel/teleport boundary.
      const reserved=(await ctx.manager.query(`SELECT * FROM encounter_clocks WHERE "ownerKind"='party' AND "ownerId"=$1 AND status='searching' FOR UPDATE`,[p.id]))[0];
      const due=reserved?new Date(reserved.dueAt).getTime():Number.POSITIVE_INFINITY;
      if(p.activity){
        const activity=p.activity;
        const boundary=activity.kind==='route'?Number(activity.segmentDueAt??Infinity):Number(activity.lastAccruedAt)+(10000-Number(activity.elapsedMs));
        if(due<=ctx.now&&due<=boundary){
          const started=await this.shared.start(ctx,reserved);
          if(started){
            if(activity.kind==='route')await this.pauseRoute(ctx,activity,due);
            else p.activity=advanceTeleport(activity,due,true);
            await ctx.manager.query('UPDATE parties SET activity=$2 WHERE id=$1',[p.id,JSON.stringify(p.activity)]);
          }
          await this.changed(ctx);return;
        }
        if(activity.kind==='route'){
          if(activity.paused)await this.resumeRoute(ctx,activity);
          if(Number(activity.segmentDueAt)<=ctx.now){await this.advanceRoute(ctx);return;}
          await ctx.manager.query('UPDATE parties SET activity=$2 WHERE id=$1',[p.id,JSON.stringify(activity)]);
        }else{
          p.activity=advanceTeleport(activity,ctx.now,false);
          if(p.activity.elapsedMs>=10000){
            const destination=p.activity.destinationMapId;
            for(const id of p.activity.participantIds){const c=ctx.characters.find(c=>c.id===id);if(!c||!ctx.members.some(m=>m.characterId===id))continue;await this.moveCharacter(ctx,c,destination);}
            await ctx.manager.query(`UPDATE parties SET "mapId"=$2,activity=NULL WHERE id=$1`,[p.id,destination]);
            await ctx.manager.query(`UPDATE encounter_clocks SET status='cancelled' WHERE "ownerKind"='party' AND "ownerId"=$1`,[p.id]);
            if(p.kind==='auto')await this.remove(ctx,p.leaderCharacterId,'map');else{p.mapId=destination;p.activity=null;await this.changed(ctx);}return;
          }
          await ctx.manager.query('UPDATE parties SET activity=$2 WHERE id=$1',[p.id,JSON.stringify(p.activity)]);
        }
      }
      await this.reserveClock(ctx);
      const clock=(await ctx.manager.query(`SELECT * FROM encounter_clocks WHERE "ownerKind"='party' AND "ownerId"=$1 AND status='searching' FOR UPDATE`,[p.id]))[0];
      if(clock&&new Date(clock.dueAt).getTime()<=ctx.now){
        const started=await this.shared.start(ctx,clock);
        if(started&&p.activity){p.activity=advanceTeleport(p.activity,ctx.now,true);await ctx.manager.query('UPDATE parties SET activity=$2 WHERE id=$1',[p.id,JSON.stringify(p.activity)]);}
        await this.changed(ctx);
      }
    });
  }
  private async moveCharacter(ctx:PartyContext,c:Character,destination:string){
    const old=c.currentMapId;c.currentMapId=destination;c.status=this.data.getMapById(destination)?.type==='town'?'town':'grinding';if(c.status==='town')dismissServant(c);c.travelIntent=null;c.encounterCycle={cycleIndex:0,nextAt:null};c.pendingMapTransition=null;c.discoveredMapIds=[...new Set([...(c.discoveredMapIds??[]),destination])];c.gatheringCycle={...(c.gatheringCycle??{}),lastUpdatedAt:new Date(ctx.now).toISOString()};
    await ctx.manager.getRepository(Character).save(c);
    await this.event(ctx.manager,c.id,'map:changed',{previousMapId:old,currentMapId:destination,refresh:true});
  }
  async travel(characterId:string,destination:string){
    await this.serialized([characterId],async ctx=>{
      const p=this.leader(ctx,characterId),leader=ctx.characters.find(c=>c.id===characterId)!;
      const map=this.data.getMapById(destination);if(!map||map.isClickable===false) this.error('INVALID_DESTINATION');
      if(destination===leader.savedTownMapId){this.error('USE_PARTY_TELEPORT');}
      const known=(leader.discoveredMapIds??[]).map(id=>this.data.getMapById(id)).filter(Boolean);
      if(!known.some(node=>Math.abs(node.coordinates.x-map.coordinates.x)+Math.abs(node.coordinates.y-map.coordinates.y)<=1)&&!known.some(node=>node.id===destination))this.error('MAP_NOT_REVEALED');
      const route=findCardinalRoute(this.data.getMaps(),leader.currentMapId,destination).map(node=>node.id);
      if(!route||route.length<2)this.error('MAP_NOT_REVEALED');
      if(map.type==='grind'){
        const travelers=p.kind==='manual'?ctx.members.map(m=>m.characterId):[characterId];
        for(const id of travelers){
          const character=ctx.characters.find(c=>c.id===id)!;
          const user=await ctx.manager.getRepository(User).findOneBy({id:character.userId});
          if(user?.emailVerified!==true)this.error('EMAIL_NOT_VERIFIED');
        }
      }
      const hungry:string[]=[];
      if(this.data.getMapById(p.mapId)?.type==='town')for(const m of ctx.members){const c=ctx.characters.find(c=>c.id===m.characterId)!;if(townGuardHungry(c as any,ctx.now))hungry.push(c.name);}
      if(hungry.length){for(const m of ctx.members)await this.event(ctx.manager,m.characterId,'party:actionUpdated',{status:'failed',message:`Town Guard: ${hungry.join(', ')} need to eat or cleanse their sins.`});return;}
      // In a shared battle the trip waits for it, and the party tries to flee it (see tickParty).
      const fighting=(await ctx.manager.query(`SELECT b.id FROM shared_battles b JOIN active_battle_participants a ON a."battleId"=b.id WHERE a."characterId"=ANY($1::uuid[]) LIMIT 1`,[ctx.members.map(m=>m.characterId)]))[0]??null;
      if(!fighting&&await this.isBusy(ctx,ctx.members.map(m=>m.characterId)))this.error('PARTY_BUSY');
      p.activity={kind:'route',destinationMapId:destination,routeMapIds:route,segmentIndex:0,generation:randomUUID(),participantIds:p.kind==='manual'?ctx.members.map(m=>m.characterId):[characterId],paused:false,segmentDueAt:ctx.now};
      await this.advanceRoute(ctx,true);
      if(fighting&&p.activity){const a=p.activity;await this.pauseRoute(ctx,a,ctx.now);a.fleeBattleId=fighting.id;await ctx.manager.query('UPDATE parties SET activity=$2 WHERE id=$1',[p.id,JSON.stringify(a)]);}
      await this.changed(ctx);
    });return this.get(characterId);
  }
  private async advanceRoute(ctx:PartyContext,initial=false){
    const p=ctx.party!,a=p.activity,leader=ctx.characters.find(c=>c.id===p.leaderCharacterId)!;
    if(!initial){
      const next=a.routeMapIds[++a.segmentIndex];
      for(const id of a.participantIds){const c=ctx.characters.find(c=>c.id===id);if(c&&ctx.members.some(m=>m.characterId===id))await this.moveCharacter(ctx,c,next);}
      if(p.kind==='auto'){await this.remove(ctx,leader.id,'map');return;}
      p.mapId=next;
      await ctx.manager.query(`UPDATE encounter_clocks SET status='cancelled' WHERE "ownerKind"='party' AND "ownerId"=$1`,[p.id]);
    }
    if(a.segmentIndex>=a.routeMapIds.length-1){p.activity=null;}
    else{
      const source=this.data.getMapById(a.routeMapIds[a.segmentIndex]),next=this.data.getMapById(a.routeMapIds[a.segmentIndex+1]);
      const pace=await this.segmentPace(ctx,a);
      const duration=isInstantTownExitEdge(source,next)?0:slowedTravelMs(pace,ctx.now);
      a.segmentStartedAt=ctx.now;a.segmentDueAt=ctx.now+duration;a.remainingMs=duration;
      for(const id of a.participantIds){const c=ctx.characters.find(c=>c.id===id)!;c.travelIntent={kind:'route',partyId:p.id,destinationMapId:a.destinationMapId,routeMapIds:a.routeMapIds,segmentIndex:a.segmentIndex,segmentProgress:0,lastDurationSeconds:duration/1000,lastAccruedAt:new Date(ctx.now).toISOString(),segmentDueAt:a.segmentDueAt};await ctx.manager.getRepository(Character).save(c);}
    }
    await ctx.manager.query('UPDATE parties SET "mapId"=$2,activity=$3 WHERE id=$1',[p.id,p.mapId,p.activity?JSON.stringify(p.activity):null]);
    if(p.activity&&Number(p.activity.segmentDueAt)<=ctx.now){await this.advanceRoute(ctx);return;}
    await this.reserveClock(ctx);await this.changed(ctx);
  }
  async teleport(characterId:string){
    await this.serialized([characterId],async ctx=>{const p=this.leader(ctx,characterId);if(p.activity)return;const busy=await this.isBusy(ctx,ctx.members.map(m=>m.characterId));const leader=ctx.characters.find(c=>c.id===characterId)!;const destination=this.data.getMapById(leader.savedTownMapId??TOWN_MAP_ID);if(destination?.type!=='town')this.error('INVALID_SAVEPOINT');p.activity={kind:'teleport',destinationMapId:destination.id,startedAt:new Date(ctx.now).toISOString(),elapsedMs:0,lastAccruedAt:ctx.now,paused:busy,generation:randomUUID(),participantIds:p.kind==='auto'?[characterId]:ctx.members.map(m=>m.characterId)};await ctx.manager.query('UPDATE parties SET activity=$2 WHERE id=$1',[p.id,JSON.stringify(p.activity)]);await this.changed(ctx);});return this.get(characterId);
  }
  async flee(characterId:string){await this.serialized([characterId],async ctx=>{this.leader(ctx,characterId);await this.shared.flee(ctx,characterId,(id,reason)=>this.remove(ctx,id,reason));await this.changed(ctx);});return this.get(characterId);}
  async applySoloBattleEndSplits(manager: EntityManager, characterId: string, at: Date): Promise<void> {
    // Solo settlement already holds the same Character advisory and row locks.
    await this.shared.applyBattleEndSplits(manager, [characterId], at.getTime());
  }
  async enqueueDrain(characterId:string){await this.serialized([characterId],ctx=>this.shared.drain(ctx));}
  async enqueue(characterId:string,requestId:string,kind:string,payload:any){
    await this.serialized([characterId],async ctx=>{await this.shared.enqueue(ctx,characterId,requestId,kind,payload);ctx.now=Number((await ctx.manager.query('SELECT extract(epoch FROM clock_timestamp())*1000 AS now'))[0].now);await this.shared.drain(ctx);await this.event(ctx.manager,characterId,'party:actionUpdated',{refresh:true});});
    const row=(await this.db.query('SELECT id,kind,status,result,sequence,payload,"clientRequestId","createdAt","completedAt" FROM character_action_intents WHERE "characterId"=$1 AND "clientRequestId"=$2',[characterId,requestId]))[0];
    const intent=row?publicCombatAction(row,this.data.getItemById?.(row.payload?.itemId)):undefined;
    return {...await this.get(characterId),intent};
  }
  async setStance(characterId:string,stance:'hunting'|'gathering'){
    await this.serialized([characterId],async ctx=>{this.leader(ctx,characterId);for(const m of ctx.members){const c=ctx.characters.find(c=>c.id===m.characterId)!;c.lastGrindStance=stance;await ctx.manager.getRepository(Character).save(c);}await this.changed(ctx);});return this.get(characterId);
  }
}
