import { consumableSound } from '../shared/consumable-sound';
import { firstValueFrom, Subject, Subscription, takeUntil, timeout } from 'rxjs';
import { CombatActionsStore } from './combat-actions.store';

import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { ApiService } from './api.service';
import { GameSocketService } from './game.socket.service';
import { Character, InventoryItem, EquippedItem, EquipmentMutationResponse, BattleQueueEntry, BattleQueueUpdated, BattleResolved, CharacterLeveledUp, CharacterDied, MapPresence } from './game.models';
import { CatalogService } from './catalog.service';
import { GameAudioService } from '../shared/game-audio.service';
import { PartyStore } from './party.store';
import { combatIntentStatus } from './combat-intent';
import { battleTickAt } from '../shared/battle-timing';
import type { AppearanceInput } from '@nanommo/shared';
type LoadState='idle'|'loading'|'loaded'|'error'|'reconnecting';
@Injectable({providedIn:'root'})
export class CharacterStore {
 readonly actions=inject(CombatActionsStore);
 private readonly api=inject(ApiService); private readonly _character=signal<Character|null>(null); private readonly _state=signal<LoadState>('idle'); private loadSeq=0; private realtimeGeneration=0; private realtimeRevision=0; private confirmedStanceUpdatedAt=0; private readonly _error=signal<string|null>(null);
 readonly character=this._character.asReadonly();readonly state=this._state.asReadonly();readonly error=this._error.asReadonly();readonly isGrinding=computed(()=>this._character()?.status==='grinding');
 private characterReadInFlight: Promise<Character|null>|null = null;
 private async readCharacter(fresh=false): Promise<Character|null> {
  if (this.characterReadInFlight && !fresh) return this.characterReadInFlight;
  const request = this.api.get<Character|null>('/characters').toPromise().then(value => value ?? null);
  this.characterReadInFlight = request;
  try { return await request; }
  finally { if (this.characterReadInFlight === request) this.characterReadInFlight = null; }
 }
 private preserveConfirmedStance(value:Character,current=this._character()):Character{if(!current||this.confirmedStanceUpdatedAt<=0)return value;const snapshotAt=Date.parse(String(value.updatedAt??''));if(!Number.isFinite(snapshotAt)||snapshotAt<=this.confirmedStanceUpdatedAt){const stance=current.lastGrindStance;return stance==='hunting'||stance==='gathering'?{...value,lastGrindStance:stance}:value;}this.confirmedStanceUpdatedAt=0;return value;}
 async load():Promise<void>{await this.loadSnapshot(false);}
 loadForConfirmation():Promise<Character|null|undefined>{return this.loadSnapshot(true);}
 private async loadSnapshot(fresh=false):Promise<Character|null|undefined>{
  const seq=++this.loadSeq,generation=this.realtimeGeneration;this._state.set('loading');
  try{
   const value=await this.readCharacter(fresh);
   if(seq!==this.loadSeq||generation!==this.realtimeGeneration)return fresh?value:undefined;
   if(value&&value.stateVersion<this.realtimeRevision){
    const current=this._character();
    if(current){const reconciled=this.preserveConfirmedStance(value,current),stance=reconciled.lastGrindStance;if((stance==='hunting'||stance==='gathering')&&current.lastGrindStance!==stance)this._character.set({...current,lastGrindStance:stance});}
    this._state.set('loaded');return fresh?value:undefined;
   }
   if(value)this.realtimeRevision=value.stateVersion;
   this._character.set(value?this.preserveConfirmedStance(value):null);this._state.set('loaded');return fresh?value:undefined;
  }catch(e:any){if(seq===this.loadSeq&&generation===this.realtimeGeneration){this._state.set('error');this._error.set(e?.error?.message??'Unable to load character');}return undefined;}
 }

 applyPatch(p:Partial<Character>){const c=this._character();if(!c)return;const patchRevision=typeof p.stateVersion==='number'&&Number.isFinite(p.stateVersion)?p.stateVersion:null;if(patchRevision!==null&&patchRevision<this.realtimeRevision)return;if(patchRevision!==null)this.realtimeRevision=Math.max(this.realtimeRevision,patchRevision);this.realtimeGeneration++;this._character.set(this.preserveConfirmedStance({...c,...p},c));}
 applyConfirmedStance(stance:'hunting'|'gathering',response?:Partial<Character>){const c=this._character();if(!c)return;const responseRevision=typeof response?.stateVersion==='number'&&Number.isFinite(response.stateVersion)?response.stateVersion:null;const canMergeResponse=!!response&&(responseRevision===null||responseRevision>=this.realtimeRevision);const base=canMergeResponse?{...c,...response}:c;if(responseRevision!==null)this.realtimeRevision=Math.max(this.realtimeRevision,responseRevision);const responseAt=Date.parse(String(response?.updatedAt??''));const currentAt=Date.parse(String(c.updatedAt??''));this.confirmedStanceUpdatedAt=Math.max(Number.isFinite(responseAt)?responseAt:0,Number.isFinite(currentAt)?currentAt:0);this.realtimeGeneration++;this._character.set({...base,lastGrindStance:stance});}
 // Digestion expiry and some presentation fields can change without a newer
 // stateVersion. Fresh GETs may therefore replace an equal-revision snapshot, but
 // sequence/realtimeGeneration still rejects a request raced by a newer socket event,
 // and a genuinely older revision is never accepted. Diet eligibility is still decided
 // by the server; the client only re-reads state at the server-reported boundary.
 async refreshDiet(){const seq=++this.loadSeq;const generation=this.realtimeGeneration;try{const value=await this.readCharacter();if(seq!==this.loadSeq||generation!==this.realtimeGeneration)return;if(!value)return;if(value.stateVersion<this.realtimeRevision)return;this.realtimeRevision=value.stateVersion;this._character.set(this.preserveConfirmedStance(value));this._state.set('loaded')}catch{}}
 applyRealtimeSnapshot(value:Character,revision:number){if(revision<=this.realtimeRevision)return;this.realtimeRevision=revision;this.realtimeGeneration++;this._character.set(this.preserveConfirmedStance(value));this._state.set('loaded');}
 /** One-time 3D appearance for a character created before the creator existed. */
 async setAppearance(input:AppearanceInput):Promise<Character>{const value=await this.api.post<Character>('/characters/appearance',{sex:input.sex,heightCm:input.heightCm,appearance:input.appearance}).toPromise();if(value&&value.stateVersion>this.realtimeRevision)this.applyRealtimeSnapshot(value,value.stateVersion);return value as Character;}
 async setAutoFeed(enabled:boolean):Promise<Character>{const value=await this.api.post<Character>('/characters/auto-feed',{enabled}).toPromise();if(value&&value.stateVersion>this.realtimeRevision)this.applyRealtimeSnapshot(value,value.stateVersion);return value as Character;}
 async spend(attributes:Record<string,number>):Promise<Character>{
  const response=await this.actions.run('attributes',{attributes},id=>this.api.post<Character>('/characters/attributes/spend',{attributes,clientRequestId:id}).toPromise());
  if(!response)throw new Error('Missing attribute confirmation');
  combatIntentStatus(response as any);
  const value=(response as any).character??response;
  if(Number(value.stateVersion)>=this.realtimeRevision){this.realtimeRevision=Number(value.stateVersion);this.realtimeGeneration++;this._character.set(this.preserveConfirmedStance(value));}
  return this._character()??value;
 }
}
@Injectable({providedIn:'root'})
export class InventoryStore {
 readonly actions=inject(CombatActionsStore);
 private readonly api=inject(ApiService); private readonly character=inject(CharacterStore); private readonly catalog=inject(CatalogService); private readonly audio=inject(GameAudioService);private readonly _items=signal<InventoryItem[]>([]);private readonly _equipment=signal<EquippedItem[]>([]);private readonly _state=signal<LoadState>('idle');private readonly _draggedItemId=signal<string|null>(null);
 readonly items=this._items.asReadonly();readonly equipment=this._equipment.asReadonly();readonly state=this._state.asReadonly();readonly draggedItemId=this._draggedItemId.asReadonly();private loadSeq=0;private realtimeGeneration=0;private realtimeRevision=0;/** Of the worn gear, which not every snapshot brings: counted apart, so a bag that arrives first never hides it. */private equipmentRevision=0;
 private readonly party=inject(PartyStore);private readonly pendingConsumables=new Map<string,string>();private readonly pendingConsumableGeneration=signal(0);
 constructor(){
  // Requirement rows in the tooltips compare against whoever is being played.
  this.catalog.bindWearer?.(()=>this.character.character?.());
  effect(()=>{this.pendingConsumableGeneration();for(const action of this.party.actions()){const itemId=this.pendingConsumables.get(action.id);if(!itemId||action.status==='pending')continue;this.pendingConsumables.delete(action.id);if(action.status==='applied')this.playConsumableSound(itemId);}});}
 private playConsumableSound(itemId:string){const sound=consumableSound(itemId);if(sound)this.audio.play(sound);}

 get confirmedRevision():number{return this.realtimeRevision;}
 async load():Promise<void>{await this.loadSnapshot();}
 loadForConfirmation():Promise<number|undefined>{return this.loadSnapshot();}
 private async loadSnapshot():Promise<number|undefined>{
  const seq=++this.loadSeq,generation=this.realtimeGeneration,wornRevision=this.equipmentRevision;this._state.set('loading');
  try{
   const [inventory,equipment]=await Promise.all([this.api.get<{items:InventoryItem[];stateVersion:number}>('/inventory').toPromise(),this.api.get<EquippedItem[]>('/equipment').toPromise()]);
   if(seq===this.loadSeq&&wornRevision===this.equipmentRevision&&equipment)this.wear(equipment,inventory?.stateVersion??0);
   if(seq!==this.loadSeq||generation!==this.realtimeGeneration)return inventory?.stateVersion;
   if((inventory?.stateVersion??0)<this.realtimeRevision)return inventory?.stateVersion;
   this.realtimeRevision=Math.max(this.realtimeRevision,inventory?.stateVersion??0);
   this._items.set(inventory?.items??[]);this._state.set('loaded');return inventory?.stateVersion;
  }catch{if(seq===this.loadSeq&&generation===this.realtimeGeneration)this._state.set('error');return undefined;}
 }

 /** The worn gear as of this revision, unless a newer one is already on screen. */
 private wear(equipment:EquippedItem[],revision:number){
  if(revision<this.equipmentRevision)return;
  this.equipmentRevision=revision;this._equipment.set(equipment);this.catalog.setEquippedEquipment(equipment);
 }
 applyRealtimeSnapshot(items:InventoryItem[],revision:number,equipment?:EquippedItem[]){if(equipment)this.wear(equipment,revision);if(revision<=this.realtimeRevision)return;this.realtimeRevision=revision;this.realtimeGeneration++;this._items.set(items);this._state.set('loaded');}
 applyMutationSnapshot(snapshot:EquipmentMutationResponse){
  if(snapshot.equipment)this.wear(snapshot.equipment,snapshot.stateVersion);
  if(snapshot.stateVersion<=this.realtimeRevision)return;
  this.realtimeRevision=snapshot.stateVersion;
  this.realtimeGeneration++;
  this._items.set(snapshot.inventory??[]);
  this._state.set('loaded');
  this.character.applyRealtimeSnapshot(snapshot.character,snapshot.stateVersion);
 }
 private applyInventoryLayoutSnapshot(snapshot:{items:InventoryItem[];character:Character;stateVersion:number}){
  if(snapshot.stateVersion<=this.realtimeRevision)return;
  this.realtimeRevision=snapshot.stateVersion;
  this.realtimeGeneration++;
  this._items.set(snapshot.items??[]);
  this._state.set('loaded');
  this.character.applyRealtimeSnapshot(snapshot.character,snapshot.stateVersion);
 }
 async moveItemToSlot(itemId:string,targetSlotIndex:number){
  const snapshot = await firstValueFrom(this.api.put<{ items: InventoryItem[]; character: Character; stateVersion: number }>(
    '/inventory/slot', { itemId, targetSlotIndex },
  ).pipe(timeout(8000)));
  if(snapshot)this.applyInventoryLayoutSnapshot(snapshot);
 }
 async sortInventory(itemIds:string[]){
  const snapshot=await this.api.put<{items:InventoryItem[];character:Character;stateVersion:number}>('/inventory/sort',{itemIds}).toPromise();
  if(snapshot)this.applyInventoryLayoutSnapshot(snapshot);
 }
 async splitStack(itemId:string,quantity:number){
  const row = this.items().find(item => item.id === itemId);
  if (!row) return;
  const snapshot = await this.actions.run('split_stack', { itemId: row.itemId, inventoryItemId: row.id }, clientRequestId =>
    firstValueFrom(this.api.put<EquipmentMutationResponse>('/inventory/split', { itemId, quantity, clientRequestId }).pipe(timeout(8000))));
  if (typeof snapshot?.stateVersion === 'number') this.applyMutationSnapshot(snapshot);
 }
 async equip(slot:string,itemId:string,inventoryItemId?:string){const target={slot,slots:slot==='mainHand'&&(this.catalog.item(itemId) as any)?.twoHanded?['mainHand','offHand']:[slot],itemId,...(inventoryItemId?{inventoryItemId}:{})};const snapshot=await this.actions.run('equip',target,id=>this.api.put<EquipmentMutationResponse>('/equipment/equip',{slot,itemId,...(inventoryItemId?{inventoryItemId}:{}),clientRequestId:id}).toPromise());if(snapshot){combatIntentStatus(snapshot as any);this.applyMutationSnapshot(snapshot);}}
 async unequip(slot:string){const snapshot=await this.actions.run('unequip',{slot,slots:[slot]},id=>this.api.delete<EquipmentMutationResponse>('/equipment/slot/'+slot,{body:{clientRequestId:id}}).toPromise());if(snapshot){combatIntentStatus(snapshot as any);this.applyMutationSnapshot(snapshot);}}
 /** In a party the server queues the discard until the battle ends (spinner on the item); solo it is immediate. */
 async discardStack(itemId:string){
  const row=this.items().find(item=>item.id===itemId);
  const target={itemId:row?.itemId??itemId,inventoryItemId:itemId};
  const snapshot:any=await this.actions.run('discard_stack',target,clientRequestId=>
    this.api.post<any>('/inventory/discard',{itemId,clientRequestId}).toPromise());
  if(!snapshot||typeof snapshot.stateVersion!=='number')return;
  if(Array.isArray(snapshot.inventory))this.applyMutationSnapshot(snapshot);
  else this.applyInventoryLayoutSnapshot(snapshot);
 }
 holdsEssence(inventoryItemId:string,essenceId:string):boolean{return this.items().some(row=>row.id===inventoryItemId&&(row.instanceData?.['essences']??[]).includes(essenceId));}
 /** Puts an essence into a bagged piece, for good. Sends both as the bag shows them: the server refuses if either changed. */
 async socketEssence(essence:InventoryItem,piece:InventoryItem):Promise<'pending'|'applied'>{
  let sent=false;
  const target={itemId:essence.itemId,inventoryItemId:essence.id,equipmentInventoryItemId:piece.id};
  const snapshot=await this.actions.run('essence_socket',target,async clientRequestId=>{
    // Sent again after a lost answer: if it went in the first time, the server would refuse the repeat.
    if(sent){await this.load();if(this.holdsEssence(piece.id,essence.itemId))return {} as EquipmentMutationResponse;}
    sent=true;
    return firstValueFrom(this.api.post<EquipmentMutationResponse>('/equipment/essence/socket',{essenceInventoryItemId:essence.id,essenceItemId:essence.itemId,
      equipmentInventoryItemId:piece.id,equipmentItemId:piece.itemId,equipmentInstanceData:piece.instanceData??null,clientRequestId}).pipe(timeout(8000)));});
  const status=combatIntentStatus(snapshot as any);
  if(typeof snapshot?.stateVersion==='number')this.applyMutationSnapshot(snapshot);
  this.audio.playMoment?.('essence_socketed');
  return status;
 }
 beginDrag(itemId:string){this._draggedItemId.set(itemId)}
 endDrag(){this._draggedItemId.set(null)}
 async useConsumable(itemId: string, inventoryItemId?: string) {
  const target = { itemId, ...(inventoryItemId ? { inventoryItemId } : {}) };
  const snapshot = await this.actions.run('use_item', target, clientRequestId =>
    firstValueFrom(this.api.post<{ character: Character; inventory: InventoryItem[]; stateVersion: number }>(
      '/inventory/use', { ...target, clientRequestId },
    ).pipe(timeout(8000))));
  if(!snapshot)return;
  const status=combatIntentStatus(snapshot as any);
  if(status==='applied')this.playConsumableSound(itemId);
  else if((snapshot as any).intent?.id){this.pendingConsumables.set((snapshot as any).intent.id,itemId);this.pendingConsumableGeneration.update(value=>value+1);}
  if(snapshot.stateVersion<=this.realtimeRevision)return;
  this.realtimeRevision=snapshot.stateVersion;
  this.realtimeGeneration++;
  this._items.set(snapshot.inventory??[]);
  this._state.set('loaded');
  this.character.applyRealtimeSnapshot(snapshot.character,snapshot.stateVersion);
 }
}
@Injectable({providedIn:'root'})
export class BattleStore {
 private readonly api=inject(ApiService);private readonly socket=inject(GameSocketService);private readonly _queue=signal<BattleQueueEntry[]>([]);private readonly _state=signal<LoadState>('idle');private readonly _lastResolved=signal<BattleResolved|null>(null);private readonly _recentResolved=signal<BattleResolved[]>([]);private readonly _death=signal<CharacterDied|null>(null);private readonly _mapPresence=signal<MapPresence|null>(null);private playInitialized = false; private battleSubscriptions: Subscription | null = null; private routeEnded: Subject<void> | null = null; private hasConnectedOnce=false; private loadSeq=0; private realtimeGeneration=0; private readonly resolvedEntryIds=new Set<string>();
 readonly queue=this._queue.asReadonly();readonly state=this._state.asReadonly();readonly lastResolved=this._lastResolved.asReadonly();/** Recent solo resolutions, updated in the same handler that drops the entry from the queue (the arena tells a resolved battle from a deleted one; several can land at once). */readonly recentResolved=this._recentResolved.asReadonly();readonly death=this._death.asReadonly();readonly mapPresence=this._mapPresence.asReadonly();
 private readonly _sessionDrops=signal<Array<{itemId:string;quantity:number}>>([]);
 private readonly _recentBattleIntervals=signal<Array<{entryId:string;startAt:string;endAt:string}>>([]); private recoveryCharacter:CharacterStore|null=null; private queueRecoveryTimer:ReturnType<typeof setInterval>|null=null; private queueRecoveryInFlight=false;
 private readonly characterStore=inject(CharacterStore); private readonly audio=inject(GameAudioService);
 readonly recentBattleIntervals=this._recentBattleIntervals.asReadonly();
 readonly sessionDrops=this._sessionDrops.asReadonly();
 beginGrindSession(){this._sessionDrops.set([]);}
 /** Preserve the session counter while the spectator owns the page. No queue, resync, or audio. */
 observeSessionLoot(): Subscription | undefined {
  if (!this.playInitialized) return undefined;
  return this.socket.on<BattleResolved>('battle:resolved').subscribe(event => this.recordSessionLoot(event));
 }

 private recordSessionLoot(event: BattleResolved): void {
  const entryId = event.entryId;
  if (entryId) {
   if (this.resolvedEntryIds.has(entryId)) return;
   this.resolvedEntryIds.add(entryId);
   if (this.resolvedEntryIds.size > 512) {
    const oldest = this.resolvedEntryIds.values().next().value;
    if (oldest) this.resolvedEntryIds.delete(oldest);
   }
  }
  this.addSessionDrops(event.drops);
 }

 private addSessionDrops(drops:any[]){
  const next=[...this._sessionDrops()];
  for(const drop of drops??[]){const itemId=String(drop?.itemId??'');const quantity=Number(drop?.quantity??0);if(!itemId||quantity<=0)continue;const existing=next.find(x=>x.itemId===itemId);if(existing)existing.quantity+=quantity;else next.push({itemId,quantity});}
  this._sessionDrops.set(next);
 }readonly active=computed(()=>{const character=this.characterStore.character();if(!character||character.status!=='grinding'||!character.currentMapId)return null;return this._queue().filter(entry=>entry.mapId===character.currentMapId).slice().sort((a,b)=>a.sequenceIndex-b.sequenceIndex)[0]??null;});
 async load(){const seq=++this.loadSeq;const generation=this.realtimeGeneration;this._state.set('loading');try{const request = this.api.get<BattleQueueEntry[]>('/battles/queue');const value=await (this.routeEnded ? request.pipe(takeUntil(this.routeEnded)) : request).toPromise()??[];if(seq!==this.loadSeq||generation!==this.realtimeGeneration)return;this._queue.set(value.filter(entry=>!this.resolvedEntryIds.has(entry.id)));this._state.set('loaded')}catch{if(seq===this.loadSeq&&generation===this.realtimeGeneration)this._state.set('error')}}
 private rememberBattleInterval(v:BattleResolved){
  if(!v.entryId||!v.startAt||!v.endAt||this._recentBattleIntervals().some(row=>row.entryId===v.entryId))return;
  const effectiveEnd=v.cancellationReason==='flee'&&v.cancelledAt?v.cancelledAt:v.endAt;
  this._recentBattleIntervals.set([...this._recentBattleIntervals(),{entryId:v.entryId,startAt:v.startAt,endAt:effectiveEnd}].slice(-512));
 }
 /**
 * Recovers a missed queue push. Skipped while the tab is hidden (the server keeps
 * progressing; the next visible tick catches up) and backed off from 3 s to 15 s while
 * the queue keeps coming back empty (e.g. travelling); any realtime update starts over.
 */
private queueRecoveryDelay=3000;private queueRecoveryNextAt=0;private queueRecoveryGeneration=-1;
private queueRecoveryTick(){if(typeof document!=='undefined'&&document.hidden)return;if(this.realtimeGeneration!==this.queueRecoveryGeneration){this.queueRecoveryGeneration=this.realtimeGeneration;this.queueRecoveryDelay=3000;this.queueRecoveryNextAt=0;}const now=Date.now();if(now<this.queueRecoveryNextAt)return;this.queueRecoveryNextAt=now+this.queueRecoveryDelay-500;this.reconcileMissingBattleQueue();}
private reconcileMissingBattleQueue(){const character=this.recoveryCharacter?.character();if(this.queueRecoveryInFlight||!character||character.status!=='grinding'||this._queue().length>0)return;this.queueRecoveryInFlight=true;const generation=this.realtimeGeneration;this.api.get<BattleQueueEntry[]>('/battles/queue').pipe(takeUntil(this.routeEnded!)).subscribe({next:value=>{if(generation===this.realtimeGeneration&&this._queue().length===0){const entries=(value??[]).filter(entry=>!this.resolvedEntryIds.has(entry.id));if(entries.length){this._queue.set(entries);this._state.set('loaded');this.queueRecoveryDelay=3000;}else this.queueRecoveryDelay=Math.min(15000,this.queueRecoveryDelay*2);}},error:()=>{this.queueRecoveryInFlight=false;},complete:()=>{this.queueRecoveryInFlight=false;}});}
 ngOnDestroy() { this.unbindEvents(); }

 unbindEvents() {
    if (!this.battleSubscriptions) return;
    this.battleSubscriptions.unsubscribe();
    this.battleSubscriptions = null;
    ++this.loadSeq;
    ++this.realtimeGeneration;
    this.routeEnded?.next();
    this.routeEnded?.complete();
    this.routeEnded = null;
    if (this.queueRecoveryTimer !== null) clearInterval(this.queueRecoveryTimer);
    this.queueRecoveryTimer = null;
    this.recoveryCharacter = null;
    this.hasConnectedOnce = false;
    this._death.set(null);
    this._mapPresence.set(null);
  }

 bindEvents(character:CharacterStore,inventory:InventoryStore){if (this.battleSubscriptions) return;
    this.playInitialized = true;
    const subscriptions = this.battleSubscriptions = new Subscription();
    this.routeEnded = new Subject<void>();
    this.recoveryCharacter=character;this.queueRecoveryTimer=setInterval(()=>this.queueRecoveryTick(),3000);
    subscriptions.add(this.socket.on<BattleQueueUpdated>('battle:queueUpdated').subscribe(v=>{this.realtimeGeneration++;if(v.audioCue==='gather')this.audio.play('gather');if(v.characterAfter&&v.inventoryAfter&&v.stateRevision!==undefined){character.applyRealtimeSnapshot(v.characterAfter,v.stateRevision);inventory.applyRealtimeSnapshot(v.inventoryAfter,v.stateRevision,v.equipmentAfter)}const entries=(v.entries??[]).filter(entry=>!this.resolvedEntryIds.has(entry.id));this._queue.set(entries);this._state.set('loaded');if(!entries.length)void this.load()}));
    subscriptions.add(this.socket.on<MapPresence>('map:presence').subscribe(v=>this._mapPresence.set(v)));
    subscriptions.add(this.socket.on<BattleResolved>('battle:resolved').subscribe(event => {
      this.recordSessionLoot(event);
      this.rememberBattleInterval(event);
      this.realtimeGeneration++;
      this._state.set('loaded');
      if (event.entryId) {
        this._queue.set(this._queue().filter(entry => entry.id !== event.entryId));
        this._recentResolved.set([...this._recentResolved().filter(entry => entry.entryId !== event.entryId), event].slice(-20));
      }
      this._lastResolved.set(event);
      character.applyRealtimeSnapshot(event.characterAfter, event.stateRevision);
      inventory.applyRealtimeSnapshot(event.inventoryAfter, event.stateRevision, event.equipmentAfter);
    }));
    subscriptions.add(this.socket.on<CharacterLeveledUp>('character:leveledUp').subscribe(v=>character.applyPatch({level:v.newLevel,unspentAttributePoints:v.unspentAttributePoints})));
    subscriptions.add(this.socket.on<CharacterDied>('character:died').subscribe(v=>{this._death.set(v);void this.resync(character,inventory)}));
    subscriptions.add(this.socket.onConnectionState().subscribe(s=>{if(s==='reconnecting'||s==='disconnected')this._state.set('reconnecting');if(s==='connected'){if(this.hasConnectedOnce)void this.resync(character,inventory);else this.hasConnectedOnce=true;}}));
  }
 currentBattleCharacterResources(now=Date.now()){const b=this.active();if(!b||now<Date.parse(b.startAt)||now>=Date.parse(b.endAt))return null;const log:any=b.log;const events=Array.isArray(log?.events)?log.events:[];const tick=battleTickAt(b,now);if(tick===null)return null;let hp=Number(log?.header?.characterSnapshot?.hp??b.hpAfter);let sp=Number(log?.header?.characterSnapshot?.sp??b.spAfter);for(const e of events){if(Number(e.tick??0)>tick)break;if(e?.hpRemaining?.character!==undefined)hp=Number(e.hpRemaining.character);if(e?.spRemaining?.character!==undefined)sp=Number(e.spRemaining.character);}return {hp,sp};}
 async resync(character:CharacterStore,inventory:InventoryStore){await Promise.all([character.load(),this.load(),inventory.load()])}
}
