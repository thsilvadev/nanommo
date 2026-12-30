import { EmblemIconComponent } from '../../shared/emblem-icon.component';
import { SoulTokenPillComponent } from './soul-token-pill.component';
import { CombatActionsStore } from '../../core/combat-actions.store';
import { CommonModule } from '@angular/common';
import { Component, ElementRef, HostListener, ViewChild, OnInit, OnDestroy, computed, inject, signal, effect, untracked } from '@angular/core';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { GameWindowsStore } from '../../core/game-windows.store';
import { QuestsStore } from '../../core/quests.store';
import { ProgressionStore } from '../../core/progression.store';
import { WindowLayerComponent } from './windows/window-layer.component';
import { AuthStore } from '../../core/auth.store';
import { BattleStore, CharacterStore, InventoryStore } from '../../core/game.store';
import { CatalogService } from '../../core/catalog.service';
import { ApiService } from '../../core/api.service';
import { GameSettingsComponent } from '../../shared/game-settings.component';
import { GameSocketService } from '../../core/game.socket.service';
import { LocaleService } from '../../core/locale.service';
import { PatchNotesService } from '../../core/patch-notes.service';
import { GameAudioService } from '../../shared/game-audio.service';
import { LoginMusicService } from '../../shared/login-music.service';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';
import { VendorStore } from '../../core/vendor.store';
import { Subscription, auditTime, filter, merge, tap } from 'rxjs';
import { MailArrivalNoticeComponent } from './mail-arrival-notice.component';
import { GrindInfo } from './components';
import { PartyPanelComponent } from './party-panel.component';
import { SocialPopupComponent } from '../social/social-popup.component';
import { SocialStore } from '../../core/social.store';
import { PartyStore } from '../../core/party.store';
import { LevelUpStore } from '../../core/level-up.store';
import { TownStore } from '../../core/town.store';
import { TOWN_SCENE_ENV } from './town-scene/town-scene.types';
import { GamePreloadService, combinePreloads, type PreloadProgress } from './game-preload.service';
import { UiImagePreload } from './ui-image-preload.service';
import { CharacterFaceService } from './arena/character-face.service';
import { ArenaMonsterWarmup } from './arena/arena-monster-warmup.service';
import { GameLoadingScreenComponent } from './game-loading-screen.component';
import { NotificationMessagesComponent } from './notification-messages.component';
import { ItemObtainedToastComponent } from './item-obtained-toast.component';
import { LessonTipComponent } from './lesson-tip.component';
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
    selector: 'app-play', standalone: true, imports: [EmblemIconComponent, CommonModule, RouterOutlet, PartyPanelComponent, SocialPopupComponent, GrindInfo, GameSettingsComponent, MailArrivalNoticeComponent, GameLoadingScreenComponent, NotificationMessagesComponent, ItemObtainedToastComponent, SoulTokenPillComponent, WindowLayerComponent, LessonTipComponent],
    providers: [ArenaMonsterWarmup, CharacterFaceService],
    templateUrl: './play.component.html', styleUrl: './play.component.css'
})
export class PlayComponent implements OnInit, OnDestroy {
    private readonly actions=inject(CombatActionsStore);
    readonly party = inject(PartyStore); readonly town = inject(TownStore); readonly auth = inject(AuthStore); readonly vendor = inject(VendorStore); readonly character = inject(CharacterStore); private readonly battle = inject(BattleStore);
    private readonly inventory = inject(InventoryStore); private readonly catalog = inject(CatalogService); private readonly api = inject(ApiService); private readonly socket = inject(GameSocketService); readonly localeService = inject(LocaleService);
    private readonly router = inject(Router); readonly browserNotifications = inject(BrowserNotificationsService); private readonly gameAudio = inject(GameAudioService); private readonly loginMusic = inject(LoginMusicService); readonly progression = inject(ProgressionStore); private readonly quests = inject(QuestsStore);
    private readonly social = inject(SocialStore);
    readonly mailArrivalNotice = signal<any|null>(null);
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
    @ViewChild('centre', { static: true }) private centre!: ElementRef<HTMLElement>;
    /** Where the game canvas is on screen: the windows open over it. */
    readonly canvas = () => this.centre.nativeElement.getBoundingClientRect();
    constructor() {
        const levels = inject(LevelUpStore);
        effect(() => {
            const me = this.character.character(), rows = [...(me ? [{ characterId: me.id, level: me.level }] : []), ...this.party.members(), ...this.town.entries()];
            untracked(() => levels.observe(rows));
        });
      const windows = inject(GameWindowsStore);
      windows.setPath(this.router.url);
      this.router.events.pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd), takeUntilDestroyed())
        .subscribe(event => windows.setPath(event.urlAfterRedirects));
    }
    ngOnInit() {
      void this.loginMusic.fadeOut(500); void this.browserNotifications.syncExistingSubscription(); void this.patchNotes.load();
      this.socket.connect();
      this.party.start(); this.social.start(); this.town.start();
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
            this.inventory.applyRealtimeSnapshot(payload.inventoryAfter, payload.stateRevision, payload.equipmentAfter);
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
        // An ally's weapons come from the look the shared battle carries for each character (main and off hand).
        weaponTypesOf: (actorId: string) => {
          const actor = (this.party.battle()?.snapshot.actors ?? []).find((value: any) => value.id === actorId) as { look?: { equipment?: Record<string, string> | null } | null } | undefined;
          const equipment = actor?.look?.equipment ?? {};
          return [equipment['mainHand'], equipment['offHand']].filter((id): id is string => !!id)
            .map((id) => String((this.catalog.item(id) as { weaponType?: string } | undefined)?.weaponType ?? '')).filter((type) => !!type);
        },
      });
      void Promise.all([this.character.load(), this.inventory.load(), this.battle.load(), this.catalog.load()]).then(() => { void this.progression.loadMastery(); void this.quests.fresh().catch(() => undefined); });
    }
    ngOnDestroy() { this.actions.stop(); this.partyResourceSubscription?.unsubscribe(); this.party.stop(); this.social.stop(); this.town.stop(); this.battle.unbindEvents(); this.mailArrivalSubscription?.unsubscribe(); this.gameAudio.destroy(); }
    go(path: string) { void this.router.navigateByUrl(path) } is(path: string) { return this.router.url.split('?')[0] === path }
    xpWidth() { const c = this.character.character(); return c?.xpToNext ? Math.max(0, Math.min(100, c.xp / c.xpToNext * 100)) : 0 }
    xpTitle() { const c = this.character.character(); return c ? `XP ${c.xp} / ${c.xpToNext}` : 'XP' }
    @HostListener('document:keydown.escape')
    closeSaleConfirmationOnEscape() { this.vendor.closeSaleConfirmation(); }
}
