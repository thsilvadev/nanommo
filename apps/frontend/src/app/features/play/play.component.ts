import { EmblemIconComponent } from '../../shared/emblem-icon.component';
import { CombatActionsStore } from '../../core/combat-actions.store';
import { CommonModule } from '@angular/common';
import { Component, ElementRef, HostListener, OnInit, OnDestroy, ViewChild, computed, inject, signal } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { AuthStore } from '../../core/auth.store';
import { BattleStore, CharacterStore, InventoryStore } from '../../core/game.store';
import { CatalogService } from '../../core/catalog.service';
import { ApiService } from '../../core/api.service';
import { LoginMusicControlComponent } from '../../shared/login-music-control.component';
import { GameSocketService } from '../../core/game.socket.service';
import { LocaleService } from '../../core/locale.service';
import { PatchNotesService } from '../../core/patch-notes.service';
import { GameAudioService } from '../../shared/game-audio.service';
import { LoginMusicService } from '../../shared/login-music.service';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';
import { availableMasterySkillPoints, masteryLevelForXp } from '@nanommo/shared';
import { VendorStore } from '../../core/vendor.store';
import { Subscription, auditTime, filter, merge, tap } from 'rxjs';
import { MailArrivalNoticeComponent } from './mail-arrival-notice.component';
import { GrindInfo } from './components';
import { PartyPanelComponent } from './party-panel.component';
import { PartyInvitePopupComponent } from './party-invite-popup.component';
import { PartyStore } from '../../core/party.store';
import { TownStore } from '../../core/town.store';
import { TOWN_SCENE_ENV } from './town-scene/town-scene.types';
import { GamePreloadService, combinePreloads, type PreloadProgress } from './game-preload.service';
import { UiImagePreload } from './ui-image-preload.service';
import { CharacterFaceService } from './arena/character-face.service';
import { ArenaMonsterWarmup } from './arena/arena-monster-warmup.service';
import { GameLoadingScreenComponent } from './game-loading-screen.component';
import { NotificationMessagesComponent } from './notification-messages.component';
import { ItemObtainedToastComponent } from './item-obtained-toast.component';
import { ConnectionTipComponent } from './connection-tip.component';
import { ConnectionTipsService, ConnectionTip } from '../../core/connection-tips.service';
/**
 * What a party socket event still requires over HTTP. Hydrated events (outbox attaches the
 * recipient's Character/Inventory) need only the battle queue; teammate regeneration notices
 * need nothing (the regenerated character gets battle:queueUpdated, the roster comes from GET
 * /party in PartyStore); bare events keep the full read.
 */
export function partyEventReads(payload: any): { snapshot: boolean; state: boolean; queue: boolean } {
  if (payload?.reason === 'resources') return { snapshot: false, state: false, queue: false };
  const snapshot = !!payload?.characterAfter && Array.isArray(payload?.inventoryAfter) && typeof payload?.stateRevision === 'number';
  return { snapshot, state: !snapshot, queue: true };
}

@Component({
    selector: 'app-play', standalone: true, imports: [EmblemIconComponent, CommonModule, RouterOutlet, PartyPanelComponent, PartyInvitePopupComponent, GrindInfo, LoginMusicControlComponent, MailArrivalNoticeComponent, GameLoadingScreenComponent, NotificationMessagesComponent, ItemObtainedToastComponent, ConnectionTipComponent],
    providers: [ArenaMonsterWarmup, CharacterFaceService],
    templateUrl: './play.component.html', styleUrl: './play.component.css'
})
export class PlayComponent implements OnInit, OnDestroy {
    private readonly actions=inject(CombatActionsStore);
    readonly party = inject(PartyStore); readonly town = inject(TownStore); readonly auth = inject(AuthStore); readonly vendor = inject(VendorStore); readonly character = inject(CharacterStore); private readonly battle = inject(BattleStore);
    private readonly inventory = inject(InventoryStore); private readonly catalog = inject(CatalogService); private readonly api = inject(ApiService); private readonly socket = inject(GameSocketService); readonly localeService = inject(LocaleService);
    private readonly router = inject(Router); private readonly connectionTips = inject(ConnectionTipsService); readonly browserNotifications = inject(BrowserNotificationsService); private readonly gameAudio = inject(GameAudioService); private readonly loginMusic = inject(LoginMusicService); readonly gambitPages = signal<any[]>([]); readonly masteryRows = signal<any[]>([]); readonly gambitTitle = computed(() => { const id = this.character.character()?.activeGambitPageId; const page = this.gambitPages().find(p => p.id === id); return page?.title?.trim() || 'No Gambit Active' }); readonly hasMasteryPoints = computed(() => this.masteryRows().some((row: any) => availableMasterySkillPoints(masteryLevelForXp(Number(row?.xp ?? 0)), Number(row?.spentSkillPoints ?? 0)) > 0)); readonly hasAttributePoints = computed(() => Number(this.character.character()?.unspentAttributePoints ?? 0) > 0); readonly hasGambitDiscoveries = computed(() => { const known=new Set((this.character.character() as any)?.knownItemIds??[]); const newItems=this.catalog.items().some((item:any)=>known.has(item.id)&&item.type==='consumable'&&!String(item.id).startsWith('food_')&&!this.browserNotifications.hasAcknowledged('gambit:item:'+item.id)); const newSkills=this.catalog.skills().some((skill:any)=>skill.kind==='active'&&Number(this.masteryRows().find((row:any)=>row.weaponType===skill.category)?.skillRanks?.[skill.id]??0)>0&&!this.browserNotifications.hasAcknowledged('gambit:skill:'+skill.id)); return newItems||newSkills; }); readonly activeGambitEquipmentWarning = computed(() => { const id=this.character.character()?.activeGambitPageId; const page=this.gambitPages().find(p=>p.id===id); if(!page)return false; const ranks=new Map(this.masteryRows().map(row=>[row.weaponType,row.skillRanks??{}])); const equipped=new Set(this.inventory.equipment().map(row=>this.catalog.item(row.itemId)?.weaponType).filter(Boolean)); return (page.lines??[]).some((line:any)=>{ if(line?.action?.id!=='use_skill')return false; const skillId=line.action.params?.skillId??line.action.skillId; const skill=this.catalog.skills().find((row:any)=>row.id===skillId); if(!skill||skill.kind!=='active'||Number((ranks.get(skill.category) as any)?.[skill.id]??0)<1)return false; return !equipped.has(String(skill.requiresWeaponEquipped??skill.category)); }); }); readonly settingsOpen = signal(false); readonly deleteAccountOpen = signal(false); readonly deleteConfirm = signal(''); readonly deleteAccountError = signal<string | null>(null);
    readonly mailArrivalNotice = signal<any|null>(null);
    readonly connectionTip = signal<ConnectionTip|null>(null);
    private firstConnectionSeen = false;
    private tipCharacterId: string | null = null;
    private tipConnectionSubscription?: Subscription;
    readonly hideFutureMailArrivalNotices = signal(this.readMailArrivalPreference());
    private mailArrivalSubscription?: Subscription;
    private partyResourceSubscription?: Subscription; private pendingPartyStateRead = false; private pendingPartyQueueRead = false;
    private readonly townScene = inject(TOWN_SCENE_ENV);
    readonly gamePreload = inject(GamePreloadService);
    readonly patchNotes = inject(PatchNotesService);
    private readonly characterFace = inject(CharacterFaceService);
    private readonly uiImages = inject(UiImagePreload);
    private readonly monsterWarmup = inject(ArenaMonsterWarmup);
    private readonly seenMailIds = new Set<string>();
    private readMailArrivalPreference(): boolean { try { return localStorage.getItem('nanommo:hide-mail-arrival-notice') === 'true'; } catch { return false; } }
    dismissMailArrivalNotice() { try { if (this.hideFutureMailArrivalNotices()) localStorage.setItem('nanommo:hide-mail-arrival-notice', 'true'); else localStorage.removeItem('nanommo:hide-mail-arrival-notice'); } catch { } this.mailArrivalNotice.set(null); }
    ngOnInit() {
      document.addEventListener('click', this.closeSettingsFromOutside, true);
      void this.loginMusic.fadeOut(500); void this.browserNotifications.syncExistingSubscription(); void this.patchNotes.load();
      this.socket.connect();
      this.tipConnectionSubscription = this.socket.onConnectionState().subscribe(state => {
        if (state !== 'connected' || this.firstConnectionSeen) return;
        this.firstConnectionSeen = true;
        this.tryShowConnectionTip();
      });
      this.party.start(); this.town.start();
      this.actions.start(this.socket,async()=>{
        const [confirmed,inventoryVersion]=await Promise.all([this.character.loadForConfirmation(),this.inventory.loadForConfirmation()]);
        if(!confirmed||inventoryVersion===undefined||this.character.state()!=='loaded'||this.inventory.state()!=='loaded'||Number(this.character.character()?.stateVersion??-1)<confirmed.stateVersion||this.inventory.confirmedRevision<inventoryVersion)throw new Error('Confirmation unavailable');
      });
      this.mailArrivalSubscription = this.socket.on<any>('mail:newItem').subscribe(payload => {
        const mailId = String(payload?.mailId ?? '');
        if (!mailId || this.seenMailIds.has(mailId)) return;
        this.seenMailIds.add(mailId);
        if (this.seenMailIds.size > 100) this.seenMailIds.delete(this.seenMailIds.values().next().value!);
        this.gameAudio.play('mailInbox');
        if (this.character.character()?.status === 'town') void this.vendor.refreshMailboxInbox();
        if (!this.hideFutureMailArrivalNotices()) this.mailArrivalNotice.set(payload);
      });
      // Party events carry the recipient's authoritative snapshot (outbox hydration): apply it at once
      // instead of re-reading GET /characters + /inventory, which fed the per-route throttler.
      // Only events without a snapshot still read state; teammate regeneration notices read nothing.
      // Needs accumulate across the 80 ms burst so a light event never cancels a heavier one.
      this.partyResourceSubscription = merge(
        this.socket.on<any>('party:updated'), this.socket.on<any>('party:actionUpdated'), this.socket.on<any>('battle:sharedUpdated'),
      ).pipe(
        tap(payload => {
          const need = partyEventReads(payload);
          if (need.snapshot) {
            this.character.applyRealtimeSnapshot(payload.characterAfter, payload.stateRevision);
            this.inventory.applyRealtimeSnapshot(payload.inventoryAfter, payload.stateRevision);
          }
          this.pendingPartyStateRead ||= need.state; this.pendingPartyQueueRead ||= need.queue;
        }),
        filter(() => this.pendingPartyStateRead || this.pendingPartyQueueRead),
        auditTime(80),
      ).subscribe(() => {
        const state = this.pendingPartyStateRead, queue = this.pendingPartyQueueRead;
        this.pendingPartyStateRead = false; this.pendingPartyQueueRead = false;
        void Promise.all([...(state ? [this.character.load(), this.inventory.load()] : []), ...(queue ? [this.battle.load()] : [])]);
      });
      // BattleStore owns reconnect resync; observing connections here too doubled every read.
      // Loading screen: three.js, the town catalogue, bodies, animations and every player's gear are
      // downloaded and prepared once before the game shows (a town with 200 players never waits on them).
      // The monsters of the current map and its neighbours too (then kept in step with every map change):
      // none of them stalls a battle the first time it appears.
      // And every icon, item illustration and interface image: no panel opens on alt text.
      const townPreload = this.townScene.preload;
      this.gamePreload.start(combinePreloads([...(townPreload ? [(onProgress?: PreloadProgress) => townPreload(onProgress)] : []), (onProgress?: PreloadProgress) => this.monsterWarmup.preload(onProgress), (onProgress?: PreloadProgress) => this.characterFace.preload(onProgress), (onProgress?: PreloadProgress) => this.uiImages.preload(onProgress)]));
      this.battle.bindEvents(this.character, this.inventory); this.gameAudio.start(this.character, this.battle, this.inventory, this.town, {
        battle: () => (this.party.party() ? this.party.battle() : null), selfId: () => this.character.character()?.id ?? null,
        selfWeaponTypes: () => this.inventory.equipment().map((row) => String((this.catalog.item(row.itemId) as { weaponType?: string } | undefined)?.weaponType ?? '')).filter((type) => !!type),
      });
      void Promise.all([this.character.load(), this.inventory.load(), this.battle.load(), this.catalog.load()]).then(() => { this.tryShowConnectionTip(); void this.loadActiveGambitTitle(); });
    }
    ngOnDestroy() { document.removeEventListener('click', this.closeSettingsFromOutside, true); this.tipConnectionSubscription?.unsubscribe(); this.actions.stop(); this.partyResourceSubscription?.unsubscribe(); this.party.stop(); this.town.stop(); this.battle.unbindEvents(); this.mailArrivalSubscription?.unsubscribe(); this.gameAudio.destroy(); }
    private tryShowConnectionTip() {
      if (!this.firstConnectionSeen || this.connectionTip() || this.tipCharacterId) return;
      const characterId = this.character.character()?.id;
      if (!characterId) return;
      const tip = this.connectionTips.takeTip(characterId);
      if (tip) { this.tipCharacterId = characterId; this.connectionTip.set(tip); }
    }
    dismissConnectionTip() { const tip=this.connectionTip(); if(tip&&this.tipCharacterId)this.connectionTips.markDismissed(this.tipCharacterId,tip.id); this.connectionTip.set(null); }
    async loadActiveGambitTitle() { try { const [pages, mastery] = await Promise.all([this.api.get<any[]>('/gambits').toPromise(), this.api.get<any[]>('/characters/weapon-proficiency').toPromise()]); this.gambitPages.set(pages ?? []); this.masteryRows.set(mastery ?? []) } catch { this.gambitPages.set([]); this.masteryRows.set([]) } }
    go(path: string) { void this.router.navigateByUrl(path) } goCharacter() { void this.router.navigate(['/play/character'], { queryParams: { tab: 'character' } }) } is(path: string) { return this.router.url.split('?')[0] === path }
    xpWidth() { const c = this.character.character(); return c?.xpToNext ? Math.max(0, Math.min(100, c.xp / c.xpToNext * 100)) : 0 }
    xpTitle() { const c = this.character.character(); return c ? `XP ${c.xp} / ${c.xpToNext}` : 'XP' }
    activeGambitTitle() { return this.gambitTitle() } openUnavailableGambits(event: MouseEvent) { event.stopPropagation(); void this.router.navigate(['/play/character'], { queryParams: { tab: 'gambits' } }); }
    enableBrowserNotifications() { void this.browserNotifications.enable(); }
    changeLocale(locale: 'pt-BR' | 'en-US') { this.localeService.setLocale(locale); void this.browserNotifications.syncExistingSubscription(); }
    @ViewChild('settingsWrap') private settingsWrap?: ElementRef<HTMLElement>;
    private readonly closeSettingsFromOutside = (event: MouseEvent) => {
        if (this.settingsOpen() && !this.settingsWrap?.nativeElement.contains(event.target as Node)) this.settingsOpen.set(false);
    };
    @HostListener('document:keydown.escape')
    closeSettingsOnEscape() { this.settingsOpen.set(false); this.vendor.closeSaleConfirmation(); }

    openDeleteAccount() { this.settingsOpen.set(false); this.deleteConfirm.set(''); this.deleteAccountError.set(null); this.deleteAccountOpen.set(true) }
    cancelDeleteAccount() { this.deleteAccountOpen.set(false); this.deleteConfirm.set(''); this.deleteAccountError.set(null) }
    confirmDeleteAccount() { if (this.deleteConfirm() !== 'DELETE') return; this.deleteAccountError.set(null); this.auth.deleteAccount().subscribe({ next: () => { this.cancelDeleteAccount(); this.auth.logout() }, error: (err) => this.deleteAccountError.set(err.error?.message || 'Unable to delete account') }) }
}
