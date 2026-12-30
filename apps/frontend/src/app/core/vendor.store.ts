import { Injectable, inject, signal, computed, effect } from '@angular/core';
import { ApiService } from './api.service';
import { CharacterStore, InventoryStore } from './game.store';
import { CatalogService } from './catalog.service';
import { isNpcInSeason, TownNpc, VendorStockItem, NpcDialogueState, instanceNpcPayment, VENDOR_TRADE_SLOTS } from '@nanommo/shared';
import { LocaleService } from './locale.service';
import { GameAudioService } from '../shared/game-audio.service';
import { BrowserNotificationsService } from './browser-notifications.service';
import { ChatNoticeService } from './chat-notice.service';
import { TownStore } from './town.store';
import { firstValueFrom, timeout, TimeoutError } from 'rxjs';
import type { InventoryItem } from './game.models';

export interface VendorModal { itemId:string; quantity:number; maxQuantity:number; unitPrice:number; }
interface SaleStack {
  id: string;
  itemId: string;
  quantity: number;
  instanceData?: InventoryItem['instanceData'];
  unitPrice: number;
}
interface VendorSale { vendorId: string; stacks: SaleStack[]; expectedGold: number; }
export interface CookingState { progress:{level:number;xp:number;xpIntoLevel:number;xpToNextLevel:number;nextLevelXp:number}; recipes:any[]; session:any|null; otherSessionActive?: boolean; }
export interface ProfessionState { progress:any; recipes:any[]; session:any|null; profession:'alchemy'|'blacksmith'; otherSessionActive?:boolean; }

@Injectable({providedIn:'root'})
export class VendorStore {
  private readonly api=inject(ApiService);
  private readonly audio=inject(GameAudioService);
  readonly notifications=inject(BrowserNotificationsService);
  readonly locale=inject(LocaleService); private readonly notices=inject(ChatNoticeService);
  readonly character=inject(CharacterStore);
  readonly inventory=inject(InventoryStore);
  readonly catalog=inject(CatalogService);
  private readonly town=inject(TownStore);
  readonly npcs=signal<TownNpc[]>([]);
  readonly dialogue=signal<NpcDialogueState|null>(null);
  readonly questInteraction=signal<any|null>(null);
  /** Temporary speech override for an active quest fallback; the quest action list remains intact. */
  readonly questSpeechOverride=signal<any|null>(null);
  private readonly talkFailure=signal<string|null>(null);
  /** The error on the screen when it came from the conversation, and not from the shop. */
  readonly talkError=computed(()=>this.error()!==null&&this.error()===this.talkFailure()?this.error():null);
  /** The conversation has a place on the screen now; without it the panel shows its errors. */
  readonly talkOnScreen=signal(false);
  /** One more each time an NPC is chosen or left: an answer that comes after that is not for who is here now. */
  private selections=0;
  /** Grows with every choice of an NPC, the one already chosen included. */
  readonly talks=signal(0);
  private talkFailed(message:string,talk=this.selections){if(talk!==this.selections)return;this.talkFailure.set(message);this.error.set(message);}
  /** True only after /interaction successfully establishes whether this NPC has quest dialogue. */
  readonly questInteractionResolved=signal(false);
  readonly questInteractionLoading=signal(false);
  readonly questBusy=signal(false);
  readonly selectedNpcId=signal('');
  readonly stock=signal<VendorStockItem[]>([]);
  private readonly sales = signal<Record<string, SaleStack[]>>({});
  readonly saleConfirmation = signal<VendorSale | null>(null);
  readonly selling = signal(false);
  readonly settledTown = computed(() => {
    const character = this.character.character();
    return character?.status === 'town' && !character.pendingMapTransition && !character.travelIntent;
  });
  readonly firstVendor = computed(() => this.npcs().find(npc => npc.types.includes('vendor')));
  readonly storageNpc = computed(() => this.npcs().find(npc => npc.types.includes('storage')));
  private readonly liveSales = computed(() => {
    const inventory = new Map(this.inventory.items().map(row => [row.id, row]));
    return Object.fromEntries(Object.entries(this.sales()).map(([vendorId, stacks]) => [
      vendorId, stacks.filter(stack => {
        const row = inventory.get(stack.id);
        return row?.itemId === stack.itemId && Number(row.quantity) === stack.quantity
          && JSON.stringify(row.instanceData ?? null) === JSON.stringify(stack.instanceData ?? null);
      }),
    ]));
  });
  readonly saleRows = computed(() => this.liveSales()[this.selectedNpcId()] ?? []);
  readonly saleTotal = computed(() => Math.max(0, Math.min(
    1_000_000_000_000 - Number(this.character.character()?.gold ?? 0),
    this.saleRows().reduce((sum, row) => sum + row.quantity * row.unitPrice, 0),
  )));
  private readonly stagedIds = computed(() => new Set(Object.values(this.liveSales()).flat().map(row => row.id)));
  isStaged(id: string) { return this.settledTown() && this.stagedIds().has(id); }

  readonly warehouse=signal<import('./game.models').InventoryItem[]>([]);
  readonly modal=signal<VendorModal|null>(null);
  readonly cookingModal=signal(false);
  readonly cookingState=signal<CookingState|null>(null);
  readonly cookingNow=signal(Date.now());
  readonly cookingQuantities=signal<Record<string,number>>({});
  readonly professionModal=signal(false);
  readonly professionCraftQuantity=signal<Record<string,number>>({});
  readonly professionType=signal<'alchemy'|'blacksmith'>('alchemy');
  readonly alchemyCategory=signal<'potions'|'tonics'|'super_tonics'>('potions');
  readonly professionState=signal<ProfessionState|null>(null);
  readonly professionNow=signal(Date.now());
  private professionTimer:ReturnType<typeof setInterval>|null=null;
  private professionRefreshSessionId:string|null=null;
  readonly refinementModal=signal(false);
  readonly refinementSelectedId=signal('');
  readonly refinementUseDivineShard=signal(false);
  readonly refinementPreview=signal<any|null>(null);
  readonly refinementBusy=signal(false);
  readonly refinementConfirm=signal(false);
  readonly refinementResult=signal<string|null>(null);
  private cookingTimer:ReturnType<typeof setInterval>|null=null;
  private cookingRefreshSessionId:string|null=null;
  readonly mailboxMode=signal<'inbox'|'sent'|'compose'>('inbox');
  readonly availableQuestNotifications=signal<any[]>([]);
  readonly mailboxInbox=signal<any[]>([]);
  readonly mailboxSent=signal<any[]>([]);
  readonly mailboxUnread=signal(0);
  readonly mailboxBusy=signal(false);
  readonly mailboxRecipient=signal('');
  readonly mailboxSubject=signal('');
  readonly mailboxBody=signal('');
  readonly mailboxGold=signal('0');
  readonly mailboxItemId=signal('');
  readonly mailboxSendConfirm=signal(false);
  readonly mailboxIdempotencyKey=signal('');
  readonly error=signal<string|null>(null);
  readonly busy=signal(false);
  readonly respecConfirm=signal(false);
  /** Why the respec was refused, shown beside its Confirm button. */
  readonly respecError=signal<string|null>(null);
  readonly selectedNpc=computed(()=>this.npcs().find(n=>n.id===this.selectedNpcId())??null);
  private npcLoadSequence=0;
  private warehouseLoadSequence=0;
  private questInteractionRequestSequence=0;

  constructor() {
    let previousTown: string | null = null;
    effect(() => {
      const character = this.character.character();
      const town = this.settledTown() ? character?.currentMapId ?? null : null;
      if (previousTown !== null && town !== previousTown) {
        this.sales.set({});
        this.saleConfirmation.set(null);
      }
      previousTown = town;
    }, { allowSignalWrites: true });
  }

  /** Reset transient Town interaction state whenever the Town panel is entered. */
  resetForTownEntry(clearNpcCatalogue = true){
    // Invalidate any NPC catalogue request started for the previous Town.
    this.npcLoadSequence++;this.selections++;
    if(clearNpcCatalogue) { this.npcs.set([]); this.sales.set({}); }
    this.saleConfirmation.set(null);
    this.selectedNpcId.set('');
    this.stock.set([]);
    this.warehouse.set([]);
    this.dialogue.set(null);
    this.questInteraction.set(null);
    this.questSpeechOverride.set(null);
    this.questInteractionResolved.set(false);
    this.questInteractionLoading.set(false);
    this.modal.set(null);
    this.cookingModal.set(false);
    this.error.set(null);
    this.mailboxSendConfirm.set(false);
    this.respecConfirm.set(false);
  }
  private async loadTownNpcFallback(mapId:string):Promise<TownNpc[]> {
    const get=async(path:string)=>{const response=await fetch('/data/'+path);if(!response.ok)throw new Error('Unable to load Town NPC fallback '+path);return response.json();};
    const [mapsData,npcData,vendor]=await Promise.all([get('maps.json'),get('npc_catalog.json'),get('npc_vendor.json')]);
    const map=(mapsData.maps??[]).find((row:any)=>row.id===mapId);
    const catalogue=Array.isArray(npcData.npcs)?npcData.npcs:[];
    const ids:string[]=Array.isArray(map?.npcIds)?map.npcIds:(mapId==='map_town'?[String(vendor.id??'william'),...catalogue.map((row:any)=>String(row.id))]:[]);
    return ids.filter(id=>isNpcInSeason(catalogue,id,Date.now())).map(id=>id===vendor.id?{id:vendor.id,name:vendor.name,location:vendor.location,types:['vendor'],greeting:vendor.greeting??vendor.vendor?.greeting} as TownNpc:catalogue.find((row:any)=>row.id===id&&row.location==='town') as TownNpc|undefined).filter((row):row is TownNpc=>!!row);
  }

  async load(){
    const requestSequence=++this.npcLoadSequence;
    try{
      // Seed the panel from the same canonical public JSON used by the backend.
      // The API response then confirms/replaces it; a transient request/transition
      // race can no longer blank an otherwise valid Town NPC list.
      let catalogLoadError:any=null;
      try { await this.catalog.load(); } catch(error) { catalogLoadError=error; }
      const characterAtRequest=this.character.character?.();
      const mapIdAtRequest=characterAtRequest?.currentMapId;
      let catalogueNpcs:TownNpc[]=mapIdAtRequest?this.catalog.townNpcsForMap(mapIdAtRequest) as TownNpc[]:[];
      if(!catalogueNpcs.length && mapIdAtRequest) {
        try { catalogueNpcs=await this.loadTownNpcFallback(mapIdAtRequest); } catch { /* API request below remains the authoritative attempt. */ }
      }
      if(requestSequence!==this.npcLoadSequence) return;
      if(catalogueNpcs.length) { this.npcs.set(catalogueNpcs as TownNpc[]); void this.refreshMailboxInbox(); }
      const [npcs,availableQuests]=await Promise.all([
        this.api.get<TownNpc[]>('/town/npcs').toPromise(),
        this.api.get<any[]>('/quests/available').toPromise().catch(()=>[]),
      ]);
      this.availableQuestNotifications.set(availableQuests??[]);
      const latestCharacter=this.character.character?.();
      if(requestSequence!==this.npcLoadSequence) return;
      // A Town-to-Town transition can overlap an HTTP response from the previous
      // Town. Never let that response replace the destination's NPC catalogue.
      if(mapIdAtRequest && (latestCharacter?.currentMapId!==mapIdAtRequest || latestCharacter?.status!=='town')) {
        // If the response raced with arrival at a different, already-settled Town,
        // fetch that Town's catalogue instead of leaving a placeholder catalogue behind.
        if(latestCharacter?.status==='town' && latestCharacter.currentMapId && latestCharacter.currentMapId!==mapIdAtRequest && !latestCharacter.travelIntent && !latestCharacter.pendingMapTransition) void this.load();
        return;
      }
      if(Array.isArray(npcs) && npcs.length) {
        this.npcs.set(npcs);
        if(!catalogueNpcs.length) void this.refreshMailboxInbox();
        this.error.set(null);
      } else if(catalogueNpcs.length) {
        // A successful HTTP response with an empty NPC list is still inconsistent
        // with a Town whose map JSON names residents. Keep the canonical map list
        // visible and make the API/catalogue inconsistency diagnosable.
        this.npcs.set(catalogueNpcs as TownNpc[]);
        this.error.set(catalogLoadError ? 'Town catalogue load failed; showing NPCs from the standalone map/catalogue files.' : 'Town NPC endpoint returned an empty list; showing the map catalogue.');
      } else this.npcs.set([]);
      if(this.selectedNpcId() && !this.npcs().some(n=>n.id===this.selectedNpcId())) this.resetForTownEntry(false);
      // Mail indicators must be ready with the NPC list, not delayed until Mailbox selection.
      // The Inbox refresh was started as soon as the Town NPC catalogue became visible.
      // An empty ID is intentional: never silently select the first NPC.
      await this.loadSelectedNpc();
    }catch(e:any){
      if(requestSequence===this.npcLoadSequence){
        // Keep the map-specific public-JSON entries displayed if the API is
        // temporarily unavailable, but surface the API error instead of hiding it.
        this.error.set(e?.error?.message??'Unable to refresh Town NPCs');
      }
    }
  }
  async loadSelectedNpc(){
    const id=this.selectedNpcId();
    const npc=this.npcs().find(n=>n.id===id);
    this.stock.set([]);
    this.warehouse.set([]);
    this.dialogue.set(null); this.questInteraction.set(null); this.questSpeechOverride.set(null);
    this.questInteractionResolved.set(false);
    this.questInteractionLoading.set(!!npc);
    if(!npc){this.questInteractionLoading.set(false);return;}
    const requests: Promise<void>[]=[];
    if(npc.types.includes('vendor')) requests.push(this.loadStock(id));
    if(npc.types.includes('dialogue')) requests.push(this.loadDialogue(id));
    if(npc.types.includes('storage')) requests.push(this.loadWarehouse(id));
    if(npc.types.includes('cooking')) requests.push(this.loadCooking());
    if(npc.types.includes('alchemy') && id==='paje_piata') { /* service opens from its specialist action */ }
    if(npc.types.includes('blacksmith') && id==='whitesmith_spitz') { /* service opens from its specialist action */ }
    if(npc.types.includes('mailbox')) requests.push(this.loadMailbox());
    requests.push(this.loadQuestActions(id));
    await Promise.all(requests);
  }
  npcDiscoveryKey(id:string){return 'npc:'+id}
  questDiscoveryKey(id:string){return 'quest:'+id}
  npcHasNotification(id:string):boolean {
    const hasNewNpc=!['mailbox','storage'].includes(id)&&!this.notifications.hasAcknowledged(this.npcDiscoveryKey(id));
    const hasNewQuest=this.availableQuestNotifications().some(quest=>quest.giverNpcId===id&&!this.notifications.hasAcknowledged(this.questDiscoveryKey(String(quest.id))));
    return hasNewNpc||hasNewQuest;
  }
  hasUnreadMailNpcDot(id:string):boolean { return this.npcs().find(npc=>npc.id===id)?.types.includes('mailbox')===true && this.mailboxHasNotifications(); }
  mailNeedsAttention(mail:any):boolean { return !mail?.isRead || (!!(mail?.itemId||Number(mail?.attachedGold??0)>0) && !mail?.attachmentsCollected); }
  mailboxHasNotifications():boolean { return this.mailboxInbox().some(mail=>this.mailNeedsAttention(mail)); }
  questActionHasNotification(action:any):boolean { const id=String(action?.questId??action?.interaction?.questId??''); return !!id&&!this.notifications.hasAcknowledged(this.questDiscoveryKey(id)); }
  async refreshAvailableQuestNotifications(){try{const quests=await this.api.get<any[]>('/quests/available').toPromise();this.availableQuestNotifications.set(quests??[]);}catch{/* Keep the last authoritative snapshot if the optional refresh fails. */}}
  async loadQuestActions(npcId=this.selectedNpcId()){
    if(!npcId)return;
    const requestSequence=++this.questInteractionRequestSequence;
    if(this.selectedNpcId()===npcId){
      this.questInteractionResolved.set(false);
      this.questInteractionLoading.set(true);
    }
    try{
      const interaction=await this.api.get<any>('/quests/npc/'+encodeURIComponent(npcId)+'/interaction').toPromise()??null;
      if(requestSequence===this.questInteractionRequestSequence&&this.selectedNpcId()===npcId){
        this.questInteraction.set(interaction);
        this.questInteractionResolved.set(true);
      }
    }catch(e:any){
      if(requestSequence===this.questInteractionRequestSequence&&this.selectedNpcId()===npcId)this.talkFailed(e?.error?.message??'Unable to load quest dialogue');
    }finally{
      if(requestSequence===this.questInteractionRequestSequence&&this.selectedNpcId()===npcId)this.questInteractionLoading.set(false);
    }
  }
  async startQuestOffer(questId:string){
    if(this.questBusy())return;const talk=this.selections;this.questBusy.set(true);this.error.set(null);
    try{this.questSpeechOverride.set(null);const offer=await this.api.get<any>('/quests/'+encodeURIComponent(questId)+'/offer').toPromise();if(talk===this.selections)this.questInteraction.set(offer??null);}
    catch(e:any){this.talkFailed(e?.error?.message??'Unable to open quest offer',talk);}
    finally{this.questBusy.set(false);}
  }
  async chooseQuestInteraction(action?:any){
    const interaction=this.questInteraction(),talk=this.selections;if(!interaction||this.questBusy())return;
    if(interaction.kind==='select'){
      if(!action)return;
      if(action.questId) void this.notifications.acknowledge(this.questDiscoveryKey(String(action.questId)));
      if(action.type==='dialogue'){this.questInteraction.set(null);await this.loadDialogue();return;}
      if(action.type==='active'&&action.interaction){
        // The ready-state action is the real turn-in button: consume quest items and
        // grant rewards in the server transaction, then show the post-turn-in line.
        if(action.interaction.action==='turn_in') {
          this.questSpeechOverride.set(null);
          await this.turnInQuest(String(action.interaction.instanceId ?? action.instanceId));
          return;
        }
        // Show this quest's active line once per NPC selection. Remove only the
        // clicked quest action from the current local action list; changing NPCs
        // reloads the list from the API, so the action is available again on return.
        const current = this.questInteraction();
        if (current?.kind === 'select' && Array.isArray(current.actions)) {
          this.questInteraction.set({
            ...current,
            actions: current.actions.filter((entry: any) => {
              if (entry.type !== 'active') return true;
              if (action.instanceId != null && entry.instanceId != null) return entry.instanceId !== action.instanceId;
              return entry.questId !== action.questId;
            }),
          });
        }
        this.questSpeechOverride.set(action.interaction);
        this.audio.play('npcDialogue');
        return;
      }
      if(action.questId){await this.startQuestOffer(action.questId);return;}
      return;
    }
    if(interaction.kind==='completed'&&interaction.action==='close'){
      this.questInteraction.set(null);this.questSpeechOverride.set(null);await this.loadQuestActions();return;
    }
    if(interaction.kind==='active'&&interaction.action==='close'){
      this.questInteraction.set(null);
      await this.loadQuestActions();
      return;
    }
    if(interaction.questId) void this.notifications.acknowledge(this.questDiscoveryKey(String(interaction.questId)));
    this.questBusy.set(true);this.error.set(null);
    try{
      if(interaction.kind==='offer'){
        const payload=interaction.choices?.length && action?.id ? {choiceId:action.id} : {};
        const result=await this.api.post<any>('/quests/'+encodeURIComponent(interaction.questId)+'/offer',payload).toPromise();
        if(result?.closed) {
          if(talk===this.selections){this.questInteraction.set(null);this.questSpeechOverride.set(null);}
        } else if(result?.accepted) {
          this.audio.play('questAccepted');
          // Acceptance starts the quest; it should return to the shared NPC panel
          // with the readiness-sensitive quest action, rather than jumping straight
          // into the active fallback dialogue.
          if(talk===this.selections){this.questInteraction.set(null);this.questSpeechOverride.set(null);}
          await Promise.all([this.character.load(),this.inventory.load()]);
        } else if(talk===this.selections) { this.questSpeechOverride.set(null); this.questInteraction.set(result??null); if(result?.kind && result.kind !== 'select') this.audio.play('npcDialogue'); }
      }else if(interaction.kind==='active'&&interaction.action==='turn_in'){
        const result=await this.api.post<any>('/quests/'+encodeURIComponent(interaction.instanceId)+'/turn-in',{}).toPromise();
        if(talk===this.selections)this.questInteraction.set(result?.interaction??null);
        if(result?.interaction?.kind==='completed' || result?.completed) this.audio.play('questCompleted');
        await Promise.all([this.character.load(),this.inventory.load()]);
      }
      await Promise.all([this.loadQuestStateOnly(),this.refreshAvailableQuestNotifications()]);
    }catch(e:any){this.questError(e,'Quest interaction rejected',talk);}
    finally{this.questBusy.set(false);}
  }
  async loadQuestStateOnly(){
    // Character-page state is intentionally separate from the compact NPC dialogue.
    // Reload the active NPC dialogue after external turn-ins only when no post-action line is showing.
    if(!this.questInteraction()&&this.selectedNpcId())await this.loadQuestActions();
  }
  closeQuestSpeech(){ this.questSpeechOverride.set(null); }
  async performQuestAction(quest:any,objective:any){
    if(this.questBusy())return;this.questBusy.set(true);this.error.set(null);
    try{await this.api.post('/quests/'+quest.id+'/action',{npcId:this.selectedNpcId(),objectiveId:objective.id}).toPromise();await this.loadQuestActions();}
    catch(e:any){this.talkFailed(e?.error?.message??'Quest action rejected');}
    finally{this.questBusy.set(false);}
  }
  /** A rejected quest step: a full bag is a red System notice (chat and screen); anything else stays in the dialogue. */
  private questError(e:any,fallback:string,talk:number){
    const code=String(e?.error?.code??'');
    if(code==='QUEST_REWARD_NO_SPACE'){const text=this.locale.t(code);this.talkFailed(text,talk);this.notices.error(text);return;}
    this.talkFailed(e?.error?.message??fallback,talk);
  }
  async turnInQuest(instanceId:string){
    if(this.questBusy())return;const talk=this.selections;this.questBusy.set(true);this.error.set(null);
    try{
      this.questSpeechOverride.set(null);
      const result=await this.api.post<any>('/quests/'+encodeURIComponent(instanceId)+'/turn-in',{}).toPromise();
      if(result?.interaction?.kind==='completed' || result?.completed) this.audio.play('questCompleted');
      // The server commits item consumption, rewards, XP and completion atomically.
      // Keep the returned closing dialogue visible even though the quest is now complete.
      if(talk===this.selections)this.questInteraction.set(result?.interaction??null);
      await Promise.all([this.inventory.load(),this.character.load(),this.refreshAvailableQuestNotifications()]);
      if(!result?.interaction) await this.loadQuestActions();
    }
    catch(e:any){this.questError(e,'Quest turn-in rejected',talk);}
    finally{this.questBusy.set(false);}
  }

  async refreshMailboxInbox(){
    const character=this.character.character?.();
    if(character?.status!=='town'||character.travelIntent||character.pendingMapTransition)return;
    try{
      const [inbox,count]=await Promise.all([
        this.api.get<any[]>('/mail/inbox').toPromise(),
        this.api.get<{unreadCount:number}>('/mail/unread-count').toPromise(),
      ]);
      this.mailboxInbox.set(inbox??[]);
      this.mailboxUnread.set(Number(count?.unreadCount??0));
    }catch{/* Mail is town-only; preserve the last snapshot if a transition races this refresh. */}
  }
  async loadMailbox(){
    if(!this.selectedNpc()?.types.includes('mailbox'))return;
    try {
      const [inbox,sent,count]=await Promise.all([
        this.api.get<any[]>('/mail/inbox').toPromise(),
        this.api.get<any[]>('/mail/sent').toPromise(),
        this.api.get<{unreadCount:number}>('/mail/unread-count').toPromise(),
      ]);
      if(!this.selectedNpc()?.types.includes('mailbox'))return;
      this.mailboxInbox.set(inbox??[]);this.mailboxSent.set(sent??[]);this.mailboxUnread.set(Number(count?.unreadCount??0));
    } catch(e:any){this.error.set(e?.error?.message??'Unable to load Mailbox');}
  }
  async sendPlayerMail(confirmed = false){
    if(this.mailboxBusy())return;
    const recipientName=this.mailboxRecipient().trim(),subject=this.mailboxSubject().trim(),body=this.mailboxBody().trim();
    const attachedGold=Number(this.mailboxGold()||0),selectedAttachment=this.inventory.items().find(row=>row.id===this.mailboxItemId());
    const attachedItemId=selectedAttachment?.itemId??'';
    if(selectedAttachment && this.item(attachedItemId)?.questOnly===true){this.error.set('Quest-only items cannot be attached to Mail');return;}
    if(selectedAttachment?.instanceData?.questReward?.marketTradable===false){this.error.set('Quest-reward items cannot be attached to Mail');return;}
    // Attach the complete selected Inventory stack. For a partial attachment, the player
    // can split the stack first using the inventory's Shift+click workflow.
    const attachedItemQuantity=selectedAttachment?Number(selectedAttachment.quantity):0;
    if(!recipientName||!subject||!body){this.error.set('Recipient, subject, and message are required');return;}
    if(!Number.isSafeInteger(attachedGold)||attachedGold<0){this.error.set('Gold attachment must be a non-negative integer');return;}
    if(!attachedGold&&!selectedAttachment){this.error.set('Attach gold or an item');return;}
    if(!confirmed){this.mailboxSendConfirm.set(true);return;}
    this.mailboxBusy.set(true);this.error.set(null);
    if(!this.mailboxIdempotencyKey())this.mailboxIdempotencyKey.set(crypto.randomUUID());
    try{
      await this.api.post('/mail/send',{recipientName,subject,body,attachedGold,idempotencyKey:this.mailboxIdempotencyKey(), ...(selectedAttachment?{attachedItemId,attachedItemQuantity,attachedInventoryItemId:selectedAttachment.id}:{})}).toPromise();
      this.mailboxRecipient.set('');this.mailboxSubject.set('');this.mailboxBody.set('');this.mailboxGold.set('0');this.mailboxItemId.set('');this.mailboxIdempotencyKey.set('');this.mailboxSendConfirm.set(false);
      // The attached stack and gold left the sender: refresh both, as collecting does.
      this.mailboxMode.set('sent');await Promise.all([this.loadMailbox(),this.inventory.load(),this.character.load()]);
    }catch(e:any){this.error.set(e?.error?.message??'Unable to send mail');}
    finally{this.mailboxBusy.set(false);}
  }
  async collectPlayerMail(mail:any){
    if(this.mailboxBusy())return;this.mailboxBusy.set(true);this.error.set(null);
    try{await this.api.post('/mail/'+mail.id+'/collect',{}).toPromise();await this.loadMailbox();await Promise.all([this.inventory.load(),this.character.load()]);}
    catch(e:any){this.error.set(e?.error?.message??'Unable to collect attachments');}
    finally{this.mailboxBusy.set(false);}
  }
  async deletePlayerMail(mail:any){
    if(this.mailboxBusy())return;this.mailboxBusy.set(true);this.error.set(null);
    try{await this.api.delete('/mail/'+mail.id).toPromise();await this.loadMailbox();}
    catch(e:any){this.error.set(e?.error?.message??'Unable to delete mail');}
    finally{this.mailboxBusy.set(false);}
  }
  async openPlayerMail(mail:any){
    try{const opened=await this.api.get<any>('/mail/'+mail.id).toPromise();await this.loadMailbox();return opened??mail;}
    catch(e:any){this.error.set(e?.error?.message??'Unable to open mail');return null;}
  }
  async loadStock(id=this.selectedNpcId()){
    if(!id)return;
    try{
      const stock=await this.api.get<VendorStockItem[]>('/town/vendor/'+id+'/stock').toPromise()??[];
      if(this.selectedNpcId()===id) this.stock.set(stock);
    }catch(e:any){if(this.selectedNpcId()===id)this.error.set(e?.error?.message??'Unable to load vendor stock');}
  }
  async loadWarehouse(id=this.selectedNpcId()){
    const sequence = ++this.warehouseLoadSequence;
    if(!id || !this.npcs().find(n=>n.id===id)?.types.includes('storage')) { this.warehouse.set([]); return; }
    try {
      const rows=await this.api.get<import('./game.models').InventoryItem[]>('/town/warehouse/contents').toPromise() ?? [];
      if(sequence === this.warehouseLoadSequence && this.selectedNpcId()===id) this.warehouse.set(rows);
    }catch(e:any){if(sequence === this.warehouseLoadSequence && this.selectedNpcId()===id)this.error.set(e?.error?.message??'Unable to load Storage');}
  }
  moveWarehouseRow(itemId: string, targetSlotIndex: number) { return this.arrangeWarehouse('/town/warehouse/slot', { itemId, targetSlotIndex }); }
  sortWarehouse(itemIds: string[]) { return this.arrangeWarehouse('/town/warehouse/sort', { itemIds }); }
  /** Rows only change place inside Storage: the bag is not touched, so only Storage is read again. */
  private async arrangeWarehouse(path: string, body: object) {
    if (this.busy()) return;
    this.busy.set(true); this.error.set(null);
    try {
      const rows = await firstValueFrom(this.api.put<import('./game.models').InventoryItem[]>(path, body).pipe(timeout(8000)));
      this.warehouseLoadSequence++;
      this.warehouse.set(rows);
    } catch (e: any) {
      this.notices.error(this.t(e instanceof TimeoutError || e?.status === 0 || e?.status >= 500
        ? 'Could not complete the operation due to a connection error.' : e?.error?.message ?? 'Could not arrange Storage'));
      void this.loadWarehouse();
    } finally { this.busy.set(false); }
  }
  async transferWarehouseRow(rowId:string, direction:'deposit'|'withdraw'){
    if(this.busy()) return; this.busy.set(true); this.error.set(null);
    try { await firstValueFrom(this.api.post('/town/warehouse/transfer',{rowId,direction}).pipe(timeout(8000))); this.audio.play(direction==='deposit'?'putInStorage':'takeFromStorage'); void Promise.allSettled([this.inventory.load(),this.loadWarehouse(),this.character.load()]); }
    catch(e:any) {
      this.notices.error(this.t(e instanceof TimeoutError || e?.status === 0 || e?.status >= 500
        ? 'Could not complete the operation due to a connection error.'
        : e?.error?.message ?? 'Storage transfer rejected'));
      void Promise.allSettled([this.inventory.load(),this.loadWarehouse()]);
    }
    finally { this.busy.set(false); }
  }
  async loadDialogue(id=this.selectedNpcId()){
    if(!id)return;
    try{
      const dialogue=await this.api.get<NpcDialogueState>('/town/npcs/'+id+'/dialogue').toPromise()??null;
      if(this.selectedNpcId()===id) this.dialogue.set(dialogue);
    }catch(e:any){if(this.selectedNpcId()===id)this.talkFailed(e?.error?.message??'Unable to load NPC dialogue');}
  }
  /** Worn pieces the reset sends to the bag: at 5 STR nothing heavy can be worn. */
  respecUnequips():string[]{return this.inventory.equipment().filter(row=>Number((this.catalog.item(row.itemId) as {strReq?:number}|undefined)?.strReq??0)>5).map(row=>this.catalog.itemName(row.itemId,row.instanceData));}
  async performOracleRespec(){
    if(this.busy() || this.selectedNpcId()!=='oracle') return;
    this.busy.set(true); this.error.set(null); this.respecError.set(null);
    try {
      await this.api.post('/town/npcs/oracle/respec',{}).toPromise();
      await Promise.all([this.character.load(),this.inventory.load()]);
      this.audio.play('respec');
      this.respecConfirm.set(false);
    } catch(e:any) { this.respecError.set(this.locale.t(e?.error?.message ?? 'Respec rejected')); }
    finally { this.busy.set(false); }
  }
  /** Dona Zefa: keeps the piece or its essences and destroys the rest. Answers why it was refused, already translated, or null. */
  async splitEssence(row:InventoryItem,keep:'equipment'|'essence',essenceId?:string):Promise<string|null>{
    if(this.busy()) return this.t('One moment...');
    this.busy.set(true);
    try {
      const result=await firstValueFrom(this.api.post<{snapshot?:Parameters<InventoryStore['applyMutationSnapshot']>[0]}>('/town/essence/split',
        {inventoryItemId:row.id,itemId:row.itemId,instanceData:row.instanceData??null,keep,...(essenceId?{essenceId}:{})}).pipe(timeout(8000)));
      if(result?.snapshot) this.inventory.applyMutationSnapshot(result.snapshot);
      else await Promise.allSettled([this.character.load(),this.inventory.load()]);
      if(!this.audio.playMoment?.('essence_split')) this.audio.play('respec');
      return null;
    } catch(e:any) {
      // It may have gone through without an answer: the bag is read again either way.
      await Promise.allSettled([this.character.load(),this.inventory.load()]);
      return this.t(e instanceof TimeoutError || !e?.status || e.status>=500 ? 'Could not complete the operation due to a connection error.' : e?.error?.message ?? 'Vendor transaction rejected');
    } finally { this.busy.set(false); }
  }
  selectNpc(id:string){
    if(!id){this.resetForTownEntry(false);return;}
    // Choosing an NPC replaces a selected player (one blue ring at a time).
    this.town.selectCharacter(null);
    this.saleConfirmation.set(null);
    this.selections++;
    this.selectedNpcId.set(id);
    this.talks.update(count=>count+1);
    if(id==='dona_zefa') this.audio.playMoment?.('zefa_greeting');
    void this.notifications.acknowledge(this.npcDiscoveryKey(id));
    this.stock.set([]);
    this.warehouse.set([]);
    this.dialogue.set(null);
    this.modal.set(null);
    this.cookingModal.set(false);
    this.error.set(null);
    this.mailboxSendConfirm.set(false);
    this.respecConfirm.set(false);
    void this.loadSelectedNpc();
  }
  async chooseDialogue(choiceId:string){
    const d=this.dialogue();
    if(!d||this.busy())return;
    this.questSpeechOverride.set(null);
    const talk=this.selections;
    this.busy.set(true);this.error.set(null);
    try{
      const next=await this.api.post<NpcDialogueState & {consumedItemId?:string;openProfession?:'alchemy'|'blacksmith'}>('/town/npcs/'+d.npcId+'/dialogue',{nodeId:d.nodeId,choiceId}).toPromise();
      if(talk!==this.selections){await Promise.all([this.character.load(),this.inventory.load()]);return;}
      this.dialogue.set(next??null);
      if(next?.openProfession==='alchemy' || next?.openProfession==='blacksmith'){
        this.openProfession(next.openProfession);
      }
      await Promise.all([this.character.load(),this.inventory.load()]);
      if(choiceId==='hungry_response' || choiceId==='fine_response') this.audio.play('heal');
      else if(choiceId==='eat_bread') this.audio.play('eat');
    }catch(e:any){this.talkFailed(e?.error?.message??'NPC interaction rejected',talk);}
    finally{this.busy.set(false);}
  }
  private applyCookingState(state:CookingState|null){
    const previous=this.cookingState()?.session;
    const next=state?.session;
    if(previous){
      const previousCompleted=Math.max(0,Number(previous.completedQuantity??0));
      const nextCompleted=next?.id===previous.id?Math.max(0,Number(next.completedQuantity??0)):previousCompleted;
      const completedUnits=Math.max(0,nextCompleted-previousCompleted);
      const finalUnitCompleted=!next&&Date.now()>=Date.parse(String(previous.completesAt??''));
      for(let i=0;i<completedUnits+(finalUnitCompleted?1:0);i++)this.audio.play('foodCooked');
    }
    this.cookingState.set(state);
  }
  async loadCooking(){
    try {
      const state=await this.api.get<CookingState>('/town/npcs/uncle_phillip/cooking').toPromise();
      if(this.selectedNpcId()==='uncle_phillip'){
        this.applyCookingState(state??null);
        if(state?.session&&!this.cookingTimer)this.cookingTimer=setInterval(()=>{
          this.cookingNow.set(Date.now());
          const session=this.cookingState()?.session;
          if(session&&this.cookingRemaining()===0&&this.cookingRefreshSessionId!==session.id+':'+session.completesAt){
            this.cookingRefreshSessionId=session.id+':'+session.completesAt;
            void this.loadCooking().then(()=>Promise.all([this.inventory.load(),this.character.load()]));
          }
        },100);
        if(!state?.session&&this.cookingTimer){clearInterval(this.cookingTimer);this.cookingTimer=null;this.cookingRefreshSessionId=null;}
      }
    }catch(e:any){if(this.selectedNpcId()==='uncle_phillip')this.error.set(e?.error?.message??'Unable to load Cooking');}
  }
  openCooking(){this.cookingModal.set(true);void this.loadCooking();}
  async closeCooking(){
    if(this.cookingState()?.session){
      if(this.busy())return;
      await this.cancelCooking();
      // Keep the window open if the server could not confirm cancellation.
      if(this.cookingState()?.session)return;
    }
    this.cookingModal.set(false);
  }
  cookingRemaining(){const session=this.cookingState()?.session;if(!session)return 0;return Math.max(0,Math.ceil((Date.parse(session.completesAt)-this.cookingNow())/1000));}
  cookingPercent(){const session=this.cookingState()?.session;if(!session)return 0;const start=Date.parse(session.startedAt),end=Date.parse(session.completesAt);return Math.max(0,Math.min(100,(this.cookingNow()-start)/Math.max(1,end-start)*100));}
  cookingQuantity(recipe:any){return Math.max(1,Math.min(Number(recipe?.maxCookQuantity??1),Math.floor(Number(this.cookingQuantities()[recipe.id]??1))));}
  setCookingQuantity(recipe:any,value:any){const max=Math.max(1,Number(recipe?.maxCookQuantity??1));const quantity=Math.max(1,Math.min(max,Math.floor(Number(value)||1)));this.cookingQuantities.update(current=>({...current,[recipe.id]:quantity}));}
  async startCooking(recipeId:string){if(this.busy())return;const recipe=this.cookingState()?.recipes?.find((row:any)=>row.id===recipeId);const quantity=recipe?this.cookingQuantity(recipe):1;this.busy.set(true);this.error.set(null);try{const state=await this.api.post<CookingState>('/town/npcs/uncle_phillip/cooking/start',{recipeId,quantity}).toPromise();this.cookingState.set(state??null);this.cookingModal.set(true);if(!this.cookingTimer)this.cookingTimer=setInterval(()=>{this.cookingNow.set(Date.now());const session=this.cookingState()?.session;if(session&&this.cookingRemaining()===0&&this.cookingRefreshSessionId!==session.id+':'+session.completesAt){this.cookingRefreshSessionId=session.id+':'+session.completesAt;void this.loadCooking().then(()=>Promise.all([this.inventory.load(),this.character.load()]));}},100);}catch(e:any){this.error.set(e?.error?.message??'Unable to start Cooking');}finally{this.busy.set(false);}}
  async cancelCooking(){const session=this.cookingState()?.session;if(!session||this.busy())return;this.busy.set(true);this.error.set(null);try{const state=await this.api.post<CookingState>('/town/npcs/uncle_phillip/cooking/cancel',{sessionId:session.id}).toPromise();this.applyCookingState(state??null);await Promise.all([this.inventory.load(),this.character.load()]);if(!state?.session&&this.cookingTimer){clearInterval(this.cookingTimer);this.cookingTimer=null;}}catch(e:any){this.error.set(e?.error?.message??'Unable to cancel Cooking');await this.loadCooking();}finally{this.busy.set(false);}}
  async loadProfession(profession=this.professionType()){
    const npcId=this.selectedNpcId(); if(!npcId)return;
    try { const state=await this.api.get<ProfessionState>('/town/npcs/'+encodeURIComponent(npcId)+'/'+profession).toPromise(); this.professionState.set(state??null);
      const session=state?.session;
      if(session&&!this.professionTimer)this.professionTimer=setInterval(()=>{this.professionNow.set(Date.now());const active=this.professionState()?.session;if(active&&this.professionRemaining()===0&&this.professionRefreshSessionId!==active.id){this.professionRefreshSessionId=active.id;void this.loadProfession(profession).then(()=>Promise.all([this.inventory.load(),this.character.load()]));}},100);
      if(!session&&this.professionTimer){clearInterval(this.professionTimer);this.professionTimer=null;this.professionRefreshSessionId=null;}
    } catch(e:any){this.error.set(e?.error?.message??'Unable to load profession');}
  }
  openProfession(profession:'alchemy'|'blacksmith'){this.professionType.set(profession);if(profession==='alchemy')this.alchemyCategory.set('potions');this.professionModal.set(true);void this.loadProfession(profession);}
  setAlchemyCategory(category:'potions'|'tonics'|'super_tonics'){this.alchemyCategory.set(category);}
  professionRecipes(){const recipes=[...(this.professionState()?.recipes??[])].sort((a:any,b:any)=>Number(a.requiredLevel??1)-Number(b.requiredLevel??1));return this.professionType()==='alchemy'?recipes.filter((recipe:any)=>(recipe.category??'potions')===this.alchemyCategory()):recipes;}
  professionRemaining(){const session=this.professionState()?.session;if(!session)return 0;return Math.max(0,Math.ceil((Date.parse(session.completesAt)-this.professionNow())/1000));}
  professionPercent(){const session=this.professionState()?.session;if(!session)return 0;return Math.max(0,Math.min(100,(this.professionNow()-Date.parse(session.startedAt))/Math.max(1,Date.parse(session.completesAt)-Date.parse(session.startedAt))*100));}
  setProfessionCraftQuantity(recipe:any,value:any){const max=Math.max(1,Number(recipe?.maxCraftQuantity??1));const quantity=Math.max(1,Math.min(max,Math.floor(Number(value)||1)));this.professionCraftQuantity.update(current=>({...current,[recipe.id]:quantity}));}
  professionQuantity(recipe:any){return Math.max(1,Math.min(Number(recipe?.maxCraftQuantity??1),Math.floor(Number(this.professionCraftQuantity()[recipe.id]??1))));}
  async startProfession(recipeId:string){const profession=this.professionType();const npcId=this.selectedNpcId();if(!npcId||this.busy())return;this.busy.set(true);this.error.set(null);try{const recipe=this.professionState()?.recipes?.find((row:any)=>row.id===recipeId);const quantity=recipe?this.professionQuantity(recipe):1;const state=await this.api.post<ProfessionState>('/town/npcs/'+encodeURIComponent(npcId)+'/'+profession+'/start',{recipeId,quantity}).toPromise();this.professionState.set(state??null);if(!this.professionTimer)this.professionTimer=setInterval(()=>{this.professionNow.set(Date.now());const active=this.professionState()?.session;if(active&&this.professionRemaining()===0&&this.professionRefreshSessionId!==active.id){this.professionRefreshSessionId=active.id;void this.loadProfession(profession).then(()=>Promise.all([this.inventory.load(),this.character.load()]));}},100);}catch(e:any){this.error.set(e?.error?.message??'Unable to start crafting');}finally{this.busy.set(false);}}
  async cancelProfession(){const session=this.professionState()?.session;const npcId=this.selectedNpcId();if(!session||!npcId||this.busy())return;this.busy.set(true);try{const state=await this.api.post<ProfessionState>('/town/npcs/'+encodeURIComponent(npcId)+'/'+this.professionType()+'/cancel',{sessionId:session.id}).toPromise();this.professionState.set(state??null);await Promise.all([this.inventory.load(),this.character.load()]);if(!state?.session&&this.professionTimer){clearInterval(this.professionTimer);this.professionTimer=null;}}catch(e:any){this.error.set(e?.error?.message??'Unable to cancel crafting');}finally{this.busy.set(false);}}
  async closeProfession(){if(this.professionState()?.session){await this.cancelProfession();if(this.professionState()?.session)return;}this.professionModal.set(false);}
  async openRefinement(){this.refinementSelectedId.set(this.refinableInventoryRows()[0]?.id??'');this.refinementUseDivineShard.set(false);this.refinementModal.set(true);await this.refreshRefinementPreview();}
  refinableInventoryRows(){return this.inventory.items().filter((row:any)=>row.location==='inventory'&&this.catalog.item(row.itemId)?.type==='equipment'&&Number(row.quantity)===1);}
  refinementInstanceData(inventoryItemId:string){return this.inventory.items().find(row=>row.id===inventoryItemId)?.instanceData;}
  selectRefinement(inventoryItemId:string){this.refinementSelectedId.set(inventoryItemId);this.refinementConfirm.set(false);this.refinementResult.set(null);void this.refreshRefinementPreview();}
  setRefinementShard(use:boolean){this.refinementUseDivineShard.set(use);this.refinementConfirm.set(false);void this.refreshRefinementPreview();}
  async refreshRefinementPreview(){const id=this.refinementSelectedId();if(!id||!this.refinementModal()){this.refinementPreview.set(null);return;}try{const use=this.refinementUseDivineShard();const preview=await this.api.get<any>('/equipment/refine/preview/'+encodeURIComponent(id)+'?useDivineShard='+use).toPromise();this.refinementPreview.set(preview??null);}catch(e:any){this.refinementPreview.set(null);this.error.set(e?.error?.message??'Unable to preview refinement');}}
  requestRefinement(){const preview=this.refinementPreview();if(!preview||!preview.canAttempt||this.refinementBusy())return;if(Number(preview.chancePercent)<100){this.refinementConfirm.set(true);return;}void this.refineSelectedItem();}
  async confirmRefinement(){if(!this.refinementConfirm())return;this.refinementConfirm.set(false);await this.refineSelectedItem();}
  cancelRefinementConfirmation(){this.refinementConfirm.set(false);}
  async refineSelectedItem(){const id=this.refinementSelectedId();if(!id||this.refinementBusy())return;this.refinementBusy.set(true);this.error.set(null);this.refinementResult.set(null);try{const result=await this.api.post<any>('/equipment/refine',{inventoryItemId:id,useDivineShard:this.refinementUseDivineShard()}).toPromise();const outcome=result?.refinement;this.refinementResult.set(outcome?.outcome==='success'?'Refinement succeeded':outcome?.outcome==='destroyed'?'Equipment destroyed':'Refinement failed');
      if(outcome?.outcome==='success') this.audio.play('refineSuccess'); else if(outcome?.outcome) this.audio.play('refineFail');await Promise.all([this.character.load(),this.inventory.load()]);if(outcome?.destroyed){this.refinementSelectedId.set(this.refinableInventoryRows()[0]?.id??'');}await this.refreshRefinementPreview();}catch(e:any){this.error.set(e?.error?.message??'Refinement failed');await this.refreshRefinementPreview();}finally{this.refinementBusy.set(false);}}
  closeRefinement(){this.refinementConfirm.set(false);this.refinementModal.set(false);this.refinementPreview.set(null);this.refinementResult.set(null);}
  item(id:string){return this.catalog.item(id);}
  itemName(id:string,instanceData?:any){return this.catalog.itemName(id,instanceData);}
  t(text:string){return this.locale.t(text);}
  localized(record:any,field:string,fallback?:string){return this.locale.localized(record,field,fallback);}
  localizedInteraction(interaction:any,field:string){return this.locale.localized(interaction,field);}
  totalOwned(itemId: string) { return this.inventory.items().filter(row => row.itemId === itemId).reduce((sum, row) => sum + row.quantity, 0); }
  inventoryCapacity(itemId:string){
    const def=this.item(itemId); if(!def)return 0;
    const items=this.inventory.items();
    const free=50-items.length;
    if(!def.stackable)return free;
    let room=free*Number(def.maxStack??1);
    for(const row of items.filter(x=>x.itemId===itemId)) room+=Math.max(0,Number(def.maxStack??1)-row.quantity);
    return room;
  }
  stageSale(rowId: string, vendorId = this.selectedNpcId()) {
    if (!this.settledTown() || this.selling() || this.isStaged(rowId)) return;
    const row = this.inventory.items().find(item => item.id === rowId);
    if (!row || !this.npcs().some(npc => npc.id === vendorId && npc.types.includes('vendor'))) return;
    const data = this.catalog.npcPriceData;
    const william = data.getNpcVendor();
    const vendor = william?.id === vendorId ? william : data.getNpcCatalog().npcs.find(npc => npc.id === vendorId)?.vendor;
    const unitPrice = vendor?.buysAnyItem ? instanceNpcPayment(data, row.itemId, row.instanceData, Number(vendor.buyRatePercent ?? 0)) : 0;
    if (unitPrice <= 0) {
      this.notices.error(this.t(this.item(row.itemId)?.questOnly ? 'Quest-only items cannot be sold' : 'This vendor cannot buy this item'));
      return;
    }
    const stacks = this.liveSales()[vendorId] ?? [];
    if (stacks.length >= VENDOR_TRADE_SLOTS) {
      this.notices.error(this.t(`You can sell up to ${VENDOR_TRADE_SLOTS} stacks at once.`));
      return;
    }
    if (this.selectedNpcId() !== vendorId) this.selectNpc(vendorId);
    const { id, itemId, quantity, instanceData } = row;
    this.sales.set({ ...this.liveSales(), [vendorId]: [...stacks, { id, itemId, quantity, instanceData, unitPrice }] });
  }
  unstageSale(id: string) {
    const vendorId = this.selectedNpcId();
    if (!this.selling()) this.sales.update(sales => ({ ...sales, [vendorId]: (sales[vendorId] ?? []).filter(row => row.id !== id) }));
  }
  reviewSale() {
    if (this.selling() || !this.settledTown() || !this.saleRows().length) return;
    if (this.saleTotal() <= 0) {
      this.notices.error(this.t('You have reached the gold limit.'));
      return;
    }
    this.saleConfirmation.set({ vendorId: this.selectedNpcId(), stacks: this.saleRows(), expectedGold: this.saleTotal() });
  }
  closeSaleConfirmation() {
    if (!this.selling()) this.saleConfirmation.set(null);
  }
  async confirmSale() {
    const sale = this.saleConfirmation();
    if (!sale || this.selling() || !this.settledTown()) return;
    this.saleConfirmation.set(null);
    this.selling.set(true);
    try {
      const result = await firstValueFrom(this.api.post<{ snapshot?: Parameters<InventoryStore['applyMutationSnapshot']>[0] }>('/town/vendor/' + sale.vendorId + '/sell-stacks', {
        stacks: sale.stacks.map(({ id, itemId, quantity, instanceData }) => ({ id, itemId, quantity, instanceData })),
        expectedGold: sale.expectedGold,
      }).pipe(timeout(8000)));
      if (result.snapshot) this.inventory.applyMutationSnapshot(result.snapshot);
      else void Promise.allSettled([this.character.load(), this.inventory.load()]);
      this.sales.update(sales => ({ ...sales, [sale.vendorId]: [] }));
      this.audio.play('soldItemToNpc');
    } catch (error: any) {
      this.notices.error(this.t(error instanceof TimeoutError || error?.status === 0 || error?.status >= 500
        ? 'Could not complete the operation due to a connection error.'
        : error?.error?.message ?? 'Vendor transaction rejected'));
      void Promise.allSettled([this.character.load(), this.inventory.load()]);
    } finally {
      this.selling.set(false);
    }
  }
  async storeFromInventory(rowId: string) {
    const storage = this.storageNpc();
    if (!this.settledTown() || !storage) return;
    if (this.selectedNpcId() !== storage.id) this.selectNpc(storage.id);
    await this.transferWarehouseRow(rowId, 'deposit');
  }
  openBuy(entry:VendorStockItem){
    this.error.set(null);
    const gold=Number(this.character.character()?.gold??0);
    if(gold<entry.buyPrice){this.error.set('Not enough gold');return;}
    const capacity=this.inventoryCapacity(entry.itemId);
    if(capacity<=0){this.error.set('Inventory is full');return;}
    const affordable=Math.floor(gold/entry.buyPrice);
    const stockLimit=entry.infiniteStock||entry.quantity===null?Number.MAX_SAFE_INTEGER:Number(entry.quantity);
    const max=Math.min(affordable,stockLimit,entry.item?.['stackable']?capacity:1);
    if(max<1){this.error.set('Unable to buy this item');return;}
    this.modal.set({itemId:entry.itemId,quantity:1,maxQuantity:max,unitPrice:entry.buyPrice});
  }
  setQuantity(value:number){
    const m=this.modal(); if(!m)return;
    const q=Math.max(1,Math.min(m.maxQuantity,Math.trunc(Number(value)||1)));
    this.modal.set({...m,quantity:q});
  }
  all(){const m=this.modal();if(m)this.setQuantity(m.maxQuantity);}
  total(){const m=this.modal();return m?m.quantity*m.unitPrice:0;}
  async confirm(){
    const m=this.modal(); if(!m||this.busy())return;
    this.busy.set(true);this.error.set(null);
    try{
      await this.api.post('/town/vendor/' + this.selectedNpcId() + '/buy', { itemId: m.itemId, quantity: m.quantity }).toPromise();
      this.audio.play('boughtItemFromNpc');
      this.modal.set(null);
      await Promise.all([this.character.load(),this.inventory.load(),this.loadStock()]);
    }catch(e:any){this.error.set(e?.error?.message??'Vendor transaction rejected');}
    finally{this.busy.set(false);}
  }
  cancel(){if(!this.busy())this.modal.set(null);}
}
