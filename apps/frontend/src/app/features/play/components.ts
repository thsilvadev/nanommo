import type { InventoryItem } from '../../core/game.models';
import { LevelUpGlowComponent } from './level-up-glow.component';
import { inventoryColumns } from './windows/inventory-shape';
import { servantLabel } from '../../shared/servants';
import { EssenceGlowDirective } from '../../shared/essence-glow.directive';
import { monsterSkillIds } from '../bestiary/bestiary-model';
import { MonsterPictureService } from './monster-picture.service';
import { FirstTripHintComponent } from './first-trip-hint.component';
import { HungerHelpComponent } from './hunger-help.component';
import { FirstTrip, FIRST_HUNT_MAP, confirmedDeparture, firstTripHint } from './first-trip';
import { GamePreloadService } from './game-preload.service';
import { isHotkeyPress } from '../../shared/typing-target';
import { EmblemIconComponent } from '../../shared/emblem-icon.component';
import { ItemTooltipComponent } from '../../shared/item-tooltip.component';
import { SkillTooltipComponent } from '../../shared/skill-tooltip.component';
import { ActionStateComponent } from '../../shared/action-state.component';
import { skillRangeLabel } from '../../core/skill-range';
import { CombatActionsStore } from '../../core/combat-actions.store';
import { CombatTimersComponent } from './combat-timers.component';
import { CombatTimersService } from './combat-timers.service';
import { CombatantDetailsComponent, combatantStatRows } from './combatant-details.component';
import { CombatantPortraitComponent } from './combatant-portrait.component';
import { CraftQuantityComponent } from './craft-quantity.component';
import { FollowLogDirective } from './follow-log.directive';
import { battleEventText, battleEventTone, battleSideName, visibleBattleEvent } from './battle-event-text';
import { CharacterViewerComponent } from '../../shared/character-viewer/character-viewer.component';
import { portraitAnimationSource, portraitEquipment, portraitHandTypes, portraitModel, portraitRefinement } from './character-portrait';
import { MonsterViewerComponent, loadMonsterManifest, monsterManifestKey, type MonsterManifestEntry, monsterAttackStyle } from '../../shared/monster-viewer/monster-viewer.component';
import { NpcPortraitComponent } from './town-scene/npc-portrait.component';
import { monsterAnimationState, monsterAsCharacterState } from '../../shared/monster-viewer/monster-animation-state';
import { battleTickAt, battleTickDurationMs, battleTickExpiryRemainingSeconds } from '../../shared/battle-timing';
import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, NgZone, OnDestroy, HostListener, computed, effect, inject, input, signal, untracked, ViewChild, ElementRef, AfterViewInit } from '@angular/core';
import { Router } from '@angular/router';
import { CharacterStore, BattleStore, InventoryStore } from '../../core/game.store';
import { CatalogService } from '../../core/catalog.service';
import { GmTeleportStore } from '../../core/gm-teleport.store';
import { UiClockService } from '../../core/ui-clock.service';
import { MAP_ART_URL } from './map-art';
import { installFogStyles } from './fog-sprites';
import { VendorStore } from '../../core/vendor.store';
import { BrowserNotificationsService } from '../../core/browser-notifications.service';
import { ElementBadgeComponent } from '../../shared/element-badge.component';
import { isNpcInSeason, VendorStockItem, VENDOR_TRADE_SLOTS, effectiveFoodStatValue, TOWN_MAP_ID, projectStatusTimeline, raiderName, visibleEssence, type EssenceItem } from '@nanommo/shared';
import { GameSocketService } from '../../core/game.socket.service';
import { ApiService } from '../../core/api.service';
import { TooltipPositionDirective } from './tooltip-position.directive';
import { BattleHitFeedbackDirective } from '../../shared/battle-hit-feedback';
import { GameAudioService } from '../../shared/game-audio.service';
import { LocaleService } from '../../core/locale.service';
import { PartyStore } from '../../core/party.store';
import { teleportProgress, teleportActivityOf, teleportStartedAtMs, isSharedBattleCurrent, sharedActorResources, sharedActorStatuses } from '../../core/party-projection';
import { SharedBattlePanelComponent } from './shared-battle-panel.component';
import { TownStore } from '../../core/town.store';
import { TownSceneComponent } from './town-scene/town-scene.component';
import { TownPlayerCardComponent } from './town-scene/town-player-card.component';
import type { TownPick } from './town-scene/town-scene.types';
import { TownViewToggleComponent, type MapViewMode } from './town-scene/town-view-toggle.component';
import { ArenaToggleComponent } from './arena/arena-toggle.component';
import { ArenaSceneComponent } from './arena/arena-scene.component';
import { arenaChoiceAfter, worldViewMode, type ArenaChoice, type ArenaPlace } from './arena/arena-view-mode';
import { WorldViewState } from './arena/world-view-state.service';
import { isWebglAvailable } from '../../shared/character-viewer/character-viewer.component';
import type { TownRosterEntry } from '@nanommo/shared';
import { CdkConnectedOverlay, CdkOverlayOrigin } from '@angular/cdk/overlay';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { GameWindowsStore } from '../../core/game-windows.store';
import { ScreenDialogDirective } from '../../shared/screen-dialog.directive';
import { EssenceDialogComponent } from './essence-dialog.component';
import { EssenceSplitComponent } from './essence-split.component';
import { TownTeleportComponent } from './town-teleport.component';
import { QuestTrackerComponent } from './quest-tracker.component';
import { MapPlayersStore } from '../../core/map-players.store';
import { MapSpot, WorldPlayersComponent } from './world-map/world-players.component';
import { WorldTilesComponent } from './world-map/world-tiles.component';
import { TILE, clampZoom, maxZoom, zoomBand } from './world-map/world-zoom';
import { NpcDialogueComponent } from './npc-dialogue/npc-dialogue.component';
import { NpcSpeechStore } from './npc-dialogue/npc-speech.store';
import { PlayersButtonComponent } from './players/players-button.component';
import { PlayersPanelComponent } from './players/players-panel.component';
import { QuestGuideStore } from '../../core/quest-guide.store';
import { WindowButtonComponent } from './windows/window-button.component';
import { ChatNoticeService } from '../../core/chat-notice.service';
import { ChatDraftStore } from './chat/chat-draft.store';
import { CdkDrag, CdkDropList, CdkDropListGroup, CdkDragDrop, CdkDragStart, CdkDragPreview, CdkDragPlaceholder } from '@angular/cdk/drag-drop';

/** Dragging something that goes to the bag shows the bag (closed, it cannot take the drop). Pages with their own grid keep it shut. */
/** The order the sort buttons ask for: by type, then by the name on screen. */
function byTypeAndName(rows: readonly InventoryItem[], catalog: CatalogService, title: (row: InventoryItem) => string): string[] {
  const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
  const type = (row: InventoryItem) => String(catalog.item(row.itemId)?.type ?? 'unknown');
  return [...rows].sort((a, b) => type(a).localeCompare(type(b), 'en', { sensitivity: 'base' })
    || collator.compare(title(a), title(b)) || a.itemId.localeCompare(b.itemId) || a.id.localeCompare(b.id)).map(row => row.id);
}
function openBagForDrop(windows: GameWindowsStore): void { if (windows.isAvailable('inventory')) windows.open('inventory'); }

/** What to say when equipping or using an item fails. */
function itemActionMessage(error: any, fallback: string): string {
  return error?.combatActionUncertain || error?.name === 'TimeoutError' || error?.status === 0
    ? 'Could not complete the operation due to a connection error.'
    : error?.error?.message ?? error?.message ?? fallback;
}

@Component({ selector: 'app-character-summary', standalone: true, imports: [LevelUpGlowComponent, EssenceGlowDirective, EmblemIconComponent, ItemTooltipComponent, CommonModule, ActionStateComponent, CombatTimersComponent, CdkDrag, CdkDropList, CdkDragPreview, CdkDragPlaceholder, TooltipPositionDirective, BattleHitFeedbackDirective, CharacterViewerComponent], templateUrl: './character-summary.html', styleUrls: ['./character-summary.css', './auto-feed-tip.css'] })
export class CharacterSummary implements OnDestroy {
  private readonly windows = inject(GameWindowsStore);
  private readonly notices = inject(ChatNoticeService); readonly locale = inject(LocaleService);
  readonly actions=inject(CombatActionsStore);
  readonly timers = inject(CombatTimersService);
  readonly party = inject(PartyStore);
  readonly character = inject(CharacterStore); readonly inventory = inject(InventoryStore); readonly battle = inject(BattleStore); readonly catalog = inject(CatalogService); readonly router = inject(Router); readonly battleDisplayNow = inject(UiClockService).now; 
  private lastDietBoundary = 0;
  private lastTownRefreshAt = 0;
  private readonly townTimer = setInterval(() => {
    const now = Date.now();
    const c = this.character.character();
    // lastSeenAt is a server snapshot and does not change locally. Without a local
    // throttle, once it is 10s old this 1s timer would GET /characters every second.
    if (!document.hidden && c?.status === 'town' && Date.parse(c.lastSeenAt) + 10000 <= now
      && now - this.lastTownRefreshAt >= 10000 && this.character.state() !== 'loading') {
      this.lastTownRefreshAt = now;
      void this.character.load();
    }
    this.checkDietBoundary();
  }, 1000);
  // Fires once per digestUntil the server reported, so a slot empties at the boundary
  // instead of waiting for the next poll, snapshot or battle resolve. Nothing is decided
  // locally; this only schedules a re-read of authoritative state.
  private checkDietBoundary() { const entries = this.character.character()?.diet ?? []; const now = Date.now(); for (const e of entries) { const t = Date.parse(e.digestUntil); if (!Number.isFinite(t) || t > now || t <= this.lastDietBoundary) continue; this.lastDietBoundary = t; void this.character.refreshDiet(); return } }
  slots = [
    { key: 'head', label: 'Head', icon: '/assets/ui/character-slots/head.png' },
    { key: 'body', label: 'Body', icon: '/assets/ui/character-slots/body.png' },
    { key: 'mainHand', label: 'Main Hand', icon: '/assets/ui/character-slots/hand.png' },
    { key: 'offHand', label: 'Off Hand', icon: '/assets/ui/character-slots/hand.png' },
    { key: 'shoes', label: 'Shoes', icon: '/assets/ui/character-slots/boots.png' },
    { key: 'cape', label: 'Cape', icon: '/assets/ui/character-slots/cape.png' },
    { key: 'accessoryLeft', label: 'Ring', icon: '/assets/ui/character-slots/accessory.png' },
    { key: 'accessoryRight', label: 'Ring', icon: '/assets/ui/character-slots/accessory.png' },
  ];
  // The character's physical right hand is displayed to the left of the portrait.
  // Keep the main-hand item on that side for right-handed characters.
  get leftEquipmentSlots() {
    const rightHand = this.character.character()?.dominantHand === 'right';
    return [this.slots[0], rightHand ? this.slots[2] : this.slots[3], this.slots[5], this.slots[6]];
  }
  get rightEquipmentSlots() {
    const rightHand = this.character.character()?.dominantHand === 'right';
    return [this.slots[1], rightHand ? this.slots[3] : this.slots[2], this.slots[4], this.slots[7]];
  }
  isMirroredHandSlot(slot: string) {
    if (slot !== 'mainHand' && slot !== 'offHand') return false;
    const mainHandIsPhysicalRight = this.character.character()?.dominantHand === 'right';
    return (slot === 'mainHand') !== mainHandIsPhysicalRight;
  }
  dietSlots = [0, 1, 2]; dietRainDrops = [0, 1, 2, 3, 4, 5]; equipmentPredicates = Object.fromEntries(this.slots.map(s => [s.key, (drag: CdkDrag) => this.canEnterEquipmentSlot(s.key, drag)]));
  initial() { return (this.character.character()?.name || '?').slice(0, 1).toUpperCase() }
  /** 3D portrait (animated by game state) for characters that have an appearance; the initial stays until it has loaded. */
  readonly portrait = computed(() => portraitModel(this.character.character()));
  readonly portraitEquipment = computed(() => portraitEquipment(this.inventory.equipment()));
  readonly portraitRefinement = computed(() => portraitRefinement(this.inventory.equipment()));
  readonly portraitEssence = computed(() => visibleEssence(this.inventory.equipment(), (id) => this.catalog.item(id) as EssenceItem | undefined));
  readonly portraitHands = computed(() => portraitHandTypes(this.inventory.equipment(), (id) => this.catalog.item(id) as { weaponType?: string } | undefined));
  /** Pose of the portrait: a pure function of the stores and the clock, evaluated by the rig every frame. */
  readonly portraitAnimation = portraitAnimationSource(() => this.character.character(), () => this.battle.active(), () => this.portraitHands(), () => teleportStartedAtMs(teleportActivityOf(this.party.party(), this.character.character())));
  readonly portraitLoaded = signal(false);
  readonly portraitFailed = signal(false);
  showPortraitInitial() { return !this.portrait() || !this.portraitLoaded() || this.portraitFailed() }
  onPortraitLoaded() { this.portraitFailed.set(false); this.portraitLoaded.set(true) }
  onPortraitFailed() { this.portraitLoaded.set(false); this.portraitFailed.set(true) }
  sharedResources(){const shared=this.party.battle(),id=this.character.character()?.id;return shared && id && isSharedBattleCurrent(shared,this.battleDisplayNow())?sharedActorResources(shared,id,this.battleDisplayNow()):null;}
  displayHp() { const now = this.battleDisplayNow(); const projected = this.sharedResources() ?? this.battle.currentBattleCharacterResources(now); return projected?.hp ?? this.character.character()?.hpCurrent ?? null }
  displaySp() { const now = this.battleDisplayNow(); const projected = this.sharedResources() ?? this.battle.currentBattleCharacterResources(now); return projected?.sp ?? this.character.character()?.spCurrent ?? null }
  hpPct() { const c = this.character.character(); const hp = this.displayHp(); return c?.maxHp && hp !== null ? Math.max(0, Math.min(100, hp / c.maxHp * 100)) : 0 }
  spPct() { const c = this.character.character(); const sp = this.displaySp(); return c?.maxSp && sp !== null ? Math.max(0, Math.min(100, sp / c.maxSp * 100)) : 0 }
  statusLabel() { const s = this.character.character()?.status; return s === 'grinding' ? 'Grinding' : s === 'dead_pending_return' ? 'Dead — return pending' : 'In Town' }
  activeStatusEffects(target: 'character' | 'monster' = 'character') {
    const now = this.battleDisplayNow();
    const shared=this.party.battle();
    const ownId=this.character.character()?.id;
    const entry: any = target==='character' && shared && ownId && isSharedBattleCurrent(shared,now)
      ? {startAt:shared.startAt,endAt:shared.endAt,tickDurationMs:shared.snapshot.tickDurationMs??500,log:{header:{characterSnapshot:{statusEffects:sharedActorStatuses(shared,ownId,now)}},events:[]}}
      : this.battle.active();
    if (!entry) return [];
    const startMs = Date.parse(entry.startAt);
    const tickDurationMs = battleTickDurationMs(entry);
    const tick = battleTickAt(entry, now);
    if (tickDurationMs === null || tick === null || now < startMs || now >= Date.parse(entry.endAt)) return [];
    const snapshot = target === 'character' ? entry.log?.header?.characterSnapshot : entry.log?.header?.monsterSnapshot;
    const active = projectStatusTimeline(snapshot?.statusEffects, entry.log?.events, target, tick);
    return [...active.entries()].map(([id, stacks]) => {
      const def: any = this.catalog.statusEffect(id) ?? {name:id, maxStacks:1};
      const durations = stacks.map(status => Number.isFinite(status.expiresAtTick) ? (battleTickExpiryRemainingSeconds(entry, status.expiresAtTick, now) ?? Number.POSITIVE_INFINITY) : Number.POSITIVE_INFINITY);
      const remaining = Math.max(0, ...durations);
      const movePenalty = Number(def.moveSpeedPenaltyPerStack ?? def.moveSpeedPenalty ?? 0);
      const attackPenalty = Number(def.attackSpeedPenaltyPerStack ?? def.attackSpeedPenalty ?? 0);
      const share = (percent: unknown) => Math.min(100, (Number(percent) || 0) * stacks.length);
      const moveShare = share(def.moveSpeedPercentPerStack), attackShare = share(def.attackSpeedPercentPerStack);
      const timeLabel = Number.isFinite(remaining) ? `${remaining}s remaining` : 'until removed';
      return { id, name:String(def.name ?? id.replace(/_/g,' ')), stacks:stacks.length, maxStacks:Number(def.maxStacks ?? 1), durations, remaining, movePenalty, attackPenalty, tooltip:`${String(def.name ?? id)} · ${stacks.length}/${Number(def.maxStacks ?? 1)} stacks · ${timeLabel}${movePenalty ? ` · Move Speed -${movePenalty * stacks.length}` : ''}${attackPenalty ? ` · Attack Speed -${attackPenalty * stacks.length}` : ''}${moveShare ? ` · Move Speed -${moveShare}%` : ''}${attackShare ? ` · Attack Speed -${attackShare}%` : ''}` };
    }).filter(status => status.stacks > 0 && status.remaining > 0);
  }
  trackStatusEffect(_index: number, status: { id: string }) { return status.id; }
  freezeStatus() { return this.activeStatusEffects('character').find(status => status.id === 'freeze') ?? null; }

  queuedEquipmentName(slot:string) { const target=this.actions.slot(slot)?.target;if(!target?.itemId)return '';const row=this.inventory.items().find(row=>row.id===target.inventoryItemId);return this.catalog.itemName(target.itemId,row?.instanceData); }
  private readonly draft = inject(ChatDraftStore);
  /** Ctrl+click on something worn puts it in the chat line. */
  onWornClick(event: MouseEvent, worn: { id: string; itemId: string; instanceData?: unknown }) { if (event.ctrlKey || event.metaKey) { event.preventDefault(); this.draft.addItem(worn); } }
  itemName(slot: string) { const e = this.equipped(slot); return e ? this.catalog.itemName(e.itemId, e.instanceData) : '' }
  itemDefinition(slot: string) { const e = this.equipped(slot); return e ? this.catalog.item(e.itemId) : null }
  itemTierClass(slot: string) { const tier = Number((this.itemDefinition(slot) as any)?.tier ?? 0); return tier >= 2 && tier <= 5 ? 'tier-' + tier : '' }
  dietEntry(index: number) { return this.character.character()?.diet?.[index] ?? null }
  dietIcon(index: number) { const e = this.dietEntry(index); return e ? this.catalog.itemIcon(e.itemId) : '/assets/ui/character-slots/food.png' }
  dietName(index: number) { const e = this.dietEntry(index); return e ? (this.catalog.item(e.itemId)?.name ?? e.itemId) : this.locale.t('Empty food slot') }
  dietStars(index: number) { const e = this.dietEntry(index); return e ? '★'.repeat(Math.max(0, Math.min(3, e.dietLevel))) : '' }
  dietLevel(index: number) { const e = this.dietEntry(index); return Math.max(0, Math.min(3, Number(e?.dietLevel ?? 0))) }
  dietRainAlpha(index: number) { return Math.min(1, 0.555 + 0.15 * this.dietLevel(index)).toFixed(3) }
  dietRemainingSeconds(index: number) { const e = this.dietEntry(index); if (!e) return 0; return Math.max(0, Math.ceil((Date.parse(e.digestUntil) - this.battleDisplayNow()) / 1000)) }
  dietTimerLabel(index: number) { return Math.ceil(this.dietRemainingSeconds(index) / 60) + 'm' }
  formatDuration(seconds: number) { if (!Number.isFinite(seconds)) return this.locale.t('Until removed'); const s = Math.max(0, seconds); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const sec = s % 60; return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m ${String(sec).padStart(2, '0')}s` }
  trackIndex(index: number) { return index }
  dietTooltipLines(index: number) { const e = this.dietEntry(index); if (!e) return []; const d: any = this.catalog.item(e.itemId); const effect = d?.effect; if (!effect) return []; const lines: any[] = []; if (effect.type === 'food_buff') { const level = this.dietLevel(index), every = this.locale.t(' every 10 seconds'); lines.push({ label: 'HP', value: `+${effectiveFoodStatValue(effect.hpRegenPerTenTicks, level)}${every}` }); lines.push({ label: 'SP', value: `+${effectiveFoodStatValue(effect.spRegenPerTenTicks, level)}${every}` }); } lines.push({ label: this.locale.t('Diet'), value: e.dietLevel > 0 ? '★'.repeat(Math.min(3, e.dietLevel)) : '—' }); lines.push({ label: this.locale.t('Time left'), value: this.formatDuration(this.dietRemainingSeconds(index)) }); return lines }
  autoFeedLocked() { const c = this.character.character(); return !c?.autoFeed && !((c?.cookingXp ?? 0) > 0) }
  async toggleAutoFeed(event: Event) { const c = this.character.character(); if (!c) return; try { await this.character.setAutoFeed(!c.autoFeed) } catch { (event.target as HTMLInputElement).checked = !!this.character.character()?.autoFeed } }
  foodLabel() { const now = this.battleDisplayNow(); const count = (this.character.character()?.diet ?? []).filter(e => { const digestUntil = Date.parse(e.digestUntil); return Number.isFinite(digestUntil) && digestUntil > now }).length; return count <= 0 ? 'HUNGRY' : count === 1 ? 'FED' : count === 2 ? 'SATISFIED' : 'FULL' }
  go(p: string) { void this.router.navigateByUrl(p) } equipped(slot: string) { return this.inventory.equipment().find(x => x.slot === slot) } canEnterEquipmentSlot(slot: string, drag: CdkDrag) { if(this.actions.isSlotBusy(slot))return false; const data: any = drag?.data; if (data?.source !== 'inventory') return false; const item: any = this.catalog.item(data.itemId); return item?.type === 'equipment' && (item.slot === slot || (slot === 'offHand' && item.secondaryHand === true) || (item.slot === 'accessory' && (slot === 'accessoryLeft' || slot === 'accessoryRight'))) } itemIcon(slot: string, fallback: string) { const e = this.equipped(slot); return e ? this.catalog.itemIcon(e.itemId) : fallback } slotDropId(slot: string) { return `character-slot-${slot}` } isSlotFocused(slot: string) { const id = this.inventory.draggedItemId(); const item: any = id ? this.catalog.item(id) : null; return item?.type === 'equipment' && (item.slot === slot || (slot === 'offHand' && item.secondaryHand === true) || (item.slot === 'accessory' && (slot === 'accessoryLeft' || slot === 'accessoryRight'))) } onEquipmentDragStart(itemId: string) { openBagForDrop(this.windows); this.inventory.beginDrag(itemId); document.dispatchEvent(new Event('nm:drag-start')) } onEquipmentDragEnd() { this.inventory.endDrag(); document.dispatchEvent(new Event('nm:drag-end')) } equipDragData(slot: string, it: any) { return { source: 'equipment', slot, ...it } } async dropEquipment(slot: string, ev: CdkDragDrop<any>) { const data = ev.item.data; try { if (data?.source === 'inventory') { await this.inventory.equip(slot, data.itemId, data.id) } } catch (error: any) { this.notices.error(this.locale.t(itemActionMessage(error, 'Unable to equip item'))) } finally { this.inventory.endDrag() } } async unequip(slot: string) { if(this.actions.isSlotBusy(slot))return; try { await this.inventory.unequip(slot) } catch { } } ngOnDestroy() { clearInterval(this.townTimer) }
}

/** Screen pixels the world map can be dragged past each edge of its art. */
const MAP_ROOM = { x: 240, y: 180 };

/** Green at the map's level or above, yellow up to 5 levels below it, red further down. */
function recommendedLevelColor(recommended: number, level: number | undefined): string {
  if (level == null) return '';
  return level >= recommended ? '#86c97a' : recommended - level <= 5 ? '#f0c85a' : '#ff7a68';
}

@Component({ selector: 'app-map-board', standalone: true, imports: [FirstTripHintComponent, QuestTrackerComponent, HungerHelpComponent, CommonModule, TownSceneComponent, TownViewToggleComponent, ArenaToggleComponent, ArenaSceneComponent, WindowButtonComponent, WorldPlayersComponent, WorldTilesComponent, NpcDialogueComponent, PlayersButtonComponent, PlayersPanelComponent], templateUrl: './map-board.html', styleUrl: './map-board.css', 
  // Here because map-board.css is at its size budget.
  styles: [`
/* Clouds past the art's edges, which fade into them; again on top, over the ends of the mist. Farther out, the plain colour. */
.map-showing { background: #e8ebf2; }
.world::after {
  content: "";
  --rim: #000 1105px, #0000 1175px calc(100% - 1175px), #000 calc(100% - 1105px);
  mask: linear-gradient(90deg, var(--rim)), linear-gradient(var(--rim));
}
.map-clouds,
.world::after {
  position: absolute;
  inset: -1200px;
  pointer-events: none;
  background:
    radial-gradient(#fff, #fff0 70%) 0 0 / 230px 190px,
    radial-gradient(#d3d9e6, #d3d9e600 70%) 110px 90px / 310px 250px,
    #f1f3f8;
}
.world-art {
  --edge: #0000, #000 60px calc(100% - 60px), #0000;
  mask: linear-gradient(90deg, var(--edge)) intersect, linear-gradient(var(--edge));
}
`] })
export class MapBoard implements OnChanges, OnDestroy, AfterViewInit {
  protected readonly players = inject(MapPlayersStore);
  protected readonly windows = inject(GameWindowsStore);
  /** Pixels at the bottom of the canvas covered by the chat. The canvas is drawn there, but nothing important is framed there. */
  readonly bottomInset = input(0);
  private readonly firstTrip = inject(FirstTrip);
  private readonly preload = inject(GamePreloadService);
  private readonly tripWaited = signal(false);
  readonly firstHuntMap = FIRST_HUNT_MAP;
  readonly departureNeedsFood = signal(false);
  readonly returnedHungry = computed(() => {
    const character = this.character.character();
    const resolved = this.battle.lastResolved();
    return !!character?.hungry && character.status === 'town' && resolved?.outcome === 'win'
      && resolved.characterAfter?.id === character.id && resolved.characterAfter.hungry
      && resolved.characterAfter.status === 'town' && resolved.characterAfter.currentMapId === character.currentMapId;
  });

  private readonly tripCandidate = computed(() => {
    const c = this.character.character();
    return !!c && c.currentMapId === TOWN_MAP_ID && !c.travelIntent && !c.pendingMapTransition
      && this.firstTrip.eligible(c.id, c.level === 1 && (c.discoveredMapIds ?? []).every(id => id === TOWN_MAP_ID));
  });
  readonly tripHint = computed(() => {
    const eligible = this.tripCandidate() && this.partyCanTravel() && !this.gmTeleport.enabled();
    const ready = this.preload.ready();
    if (!eligible || !ready) return null;
    const choice = this.viewMode();
    return firstTripHint({
      eligible, ready, choice,
      busy: (choice === 'town' && !!this.vendor.selectedNpcId()) || !!this.vendor.modal() || this.returnedHungry()
        || (this.departureNeedsFood() && !!this.character.character()?.hungry),
      waited: this.tripWaited(),
    });
  });
  finishTripHint() {
    const id = this.character.character()?.id;
    if (id) this.firstTrip.finish(id);
  }
  /** What each NPC wears over its head, and so what the map points at. */
  protected readonly guide = inject(QuestGuideStore);
  protected readonly speech = inject(NpcSpeechStore);
  /** On the button that opens the map: a quest to take or to hand in waits in a town the player is not looking at. */
  readonly mapHasQuestNews = computed(() => {
    const c = this.character.character();
    const here = this.inTownScene() ? c?.currentMapId : null;
    const known = new Set([TOWN_MAP_ID, c?.currentMapId, ...(c?.discoveredMapIds ?? [])]);
    const marks = this.guide.marks();
    return this.viewMode() !== 'map' && this.catalog.maps().some((map: any) => map.type === 'town' && map.id !== here && known.has(map.id)
      && (map.npcIds ?? []).some((id: string) => marks[id] === 'available' || marks[id] === 'ready'));
  });

  readonly party = inject(PartyStore);
  readonly gmTeleport = inject(GmTeleportStore);
  // ---- Town scene (map | house toggle) ----
  readonly town = inject(TownStore);
  /** View choices outlive this component (it is destroyed when another page opens). */
  private readonly worldView = inject(WorldViewState);
  readonly inTownScene = computed(() => this.town.isTown(this.character.character()?.currentMapId));
  // ---- Battle arena (map | arena toggle on non-town maps) ----
  readonly webgl = isWebglAvailable();
  /** The arena is mounted the first time it is shown, then only hidden (its renderer and models stay warm). */
  readonly arenaMounted = signal(false);
  readonly viewMode = computed(() => worldViewMode({ inTown: this.inTownScene(), mapId: this.character.character()?.currentMapId, townChoice: this.worldView.townChoice(), arenaChoice: this.worldView.arenaChoice(), webgl: this.webgl }));
  /** Map ↔ arena: an instant switch (the arena stays mounted and warm once shown). */
  setArenaMode(mode: ArenaChoice) { this.worldView.arenaChoice.set(mode); }
  showMap() { if (this.inTownScene()) this.setViewMode('map'); else this.setArenaMode('map'); }
  /** M: the same as the button at the top right (map ↔ arena, or map ↔ town). */
  @HostListener('document:keydown', ['$event'])
  onMapKey(event: KeyboardEvent) {
    if (event.key?.toLowerCase() !== 'm' || !this.preload.ready() || !isHotkeyPress(event)) return;
    event.preventDefault();
    if (this.viewMode() !== 'map') this.showMap();
    else if (this.inTownScene()) this.setViewMode('town');
    else if (this.webgl) this.setArenaMode('arena');
  }
  /** Where the character is now; arriving at a travel destination opens the arena, entering a town forgets it. */
  trackArenaPlace(place: ArenaPlace) {
    const previous = this.worldView.arenaPlace;
    this.worldView.arenaPlace = place;
    const next = arenaChoiceAfter(previous, place, this.worldView.arenaChoice());
    if (next === this.worldView.arenaChoice()) return;
    if (next === 'arena') { if (this.webgl) this.setArenaMode('arena'); }
    else this.worldView.arenaChoice.set(next);
  }
  /** Who wears the blue ring: the selected player, else the NPC chosen in the selector. */
  readonly townSelection = computed<TownPick | null>(() => {
    const player = this.town.selectedCharacter();
    if (player) return { kind: 'character', id: player.characterId };
    const npcId = this.vendor.selectedNpcId();
    return npcId ? { kind: 'npc', id: npcId } : null;
  });
  /** A manual map/town choice only lasts while the character stays on that map: arriving anywhere forgets it. */
  forgetViewChoiceOnMapChange(previousMapId: string | null | undefined, nextMapId: string | null | undefined) { if (previousMapId !== nextMapId) this.worldView.townChoice.set(null); }
  private viewChoiceMapId: string | null | undefined = undefined;
  setViewMode(mode: MapViewMode) {
    const mapId = this.character.character()?.currentMapId;
    if (!mapId) return;
    this.worldView.townChoice.set({ mapId, mode });
    if (mode !== 'map' || this.tripHint() !== 'destination') return;
    const tile = this.maps.find(map => map.id === FIRST_HUNT_MAP);
    if (!tile) return;
    const z = this.zoom();
    const x = this.gridColumn(tile) * 153 + 76.5;
    const y = this.gridRow(tile) * 153 + 76.5;
    const inFrame = (x - this.cameraX()) * z >= 32 && (x - this.cameraX()) * z <= this.viewportWidth - 32
      && (y - this.cameraY()) * z >= 32 && (y - this.cameraY()) * z <= this.viewportHeight - 32;
    if (inFrame) return;
    const position = this.clampCamera(x - this.viewportWidth / z / 2, y - this.viewportHeight / z / 2, z);
    this.cameraX.set(position.x);
    this.cameraY.set(position.y);
  }
  tripHintAnchor() {
    const tile = this.maps.find(map => map.id === FIRST_HUNT_MAP);
    if (!tile || this.viewportHeight < 155 || this.viewportWidth < 265) return null;
    const z = this.zoom();
    const x = (this.gridColumn(tile) * 153 - this.cameraX()) * z;
    const y = (this.gridRow(tile) * 153 - this.cameraY()) * z;
    const below = y + 153 * z + 8;
    if (x < -153 * z || x > this.viewportWidth || y < -153 * z || y > this.viewportHeight) return null;
    return {
      left: Math.max(8, Math.min(x, this.viewportWidth - 232)),
      top: below < this.viewportHeight - 80 ? Math.max(8, below) : Math.max(8, y - 80),
    };
  }
  /** Clicked in the scene: the scene also walks the character up to the NPC (which wakes it from /sleep). */
  onTownNpcSelected(npcId: string) {
    this.vendor.selectNpc(npcId);
  }
  /** Beside the box: it closes and the camera goes back; the NPC stays in the panel. With no box, the character walks away from them. */
  onTownGroundClicked() {
    if (this.speech.talkingTo()) { this.speech.close(); return; }
    if (this.vendor.selectedNpcId()) this.vendor.selectNpc('');
  }
  /** Clicking another player selects it (shown under the NPC selector, which goes back to "Choose NPC"). */
  onTownCharacterSelected(selection: { entry: TownRosterEntry; screen: [number, number] }) {
    if (selection.entry.characterId === this.character.character()?.id) return;
    this.vendor.selectNpc('');
    this.town.selectCharacter(selection.entry.characterId);
  }
  partyCanTravel(){const party=this.party.party();return !party || party.kind==='auto' || party.leaderCharacterId===this.character.character()?.id;}
  teleportActivity() { return teleportActivityOf(this.party.party(), this.character.character()); }
  teleportProgress() {
    const activity = this.teleportActivity();
    return activity ? teleportProgress(activity, this.activityNow()) : 0;
  }
  readonly character = inject(CharacterStore); readonly battle = inject(BattleStore); readonly locale = inject(LocaleService); private readonly api = inject(ApiService); private readonly socket = inject(GameSocketService); private readonly catalog = inject(CatalogService); private readonly notifications = inject(BrowserNotificationsService); private readonly vendor = inject(VendorStore);
  readonly mapArtUrl = MAP_ART_URL;
  /** As the server sent them; `maps` has their names in the player's language. */
  private readonly mapRows=signal<any[]>([]);
  private named(rows:any[]){return rows.map(row=>({...row,name:this.locale.localized(row,'name',row.name)}));}
  private readonly mapNames=effect(()=>{const rows=this.mapRows();this.locale.locale();if(rows.length)untracked(()=>{this.maps=this.named(rows);});});
  maps: any[] = []; readonly cells = Array.from({length:195},(_,i)=>({col:i%15,row:Math.floor(i/15),x:i%15-7,y:6-Math.floor(i/15)}));
  /** Every cell of the mist, one more on each side of the art so it does not stop dead there (that one hides or shows with the place beside it).
   *  In reading order: each cloud covers the grey underside of those before it. */
  readonly fogCells = Array.from({length:17*15},(_,i)=>({col:i%17-1,row:Math.floor(i/17)-1}))
    .map(c=>({...c,x:Math.max(0,Math.min(14,c.col))-7,y:6-Math.max(0,Math.min(12,c.row))}));
  readonly selected = signal<string|null>(null); readonly error = signal<string|null>(null); readonly mapTransitionPending = signal(false); readonly destinationMapId = signal<string|null>(null); readonly routeOriginMapId = signal<string|null>(null);
  readonly cameraX = signal(0); readonly cameraY = signal(0); readonly zoom = signal(1); readonly hoveredMap = signal<any|null>(null); readonly activityNow = inject(UiClockService).now; readonly fleeNotice = signal<string|null>(null); readonly pinArrivalFromMapId = signal<string|null>(null); private discovered = new Set<string>();
  private pinArrivalCharacterId: string|null = null; private pinArrivalMapId: string|null = null; private pinArrivalPreviousIntent: any = null;
  private tooltipEl: HTMLElement|null = null; private tooltipPointer = {x:0,y:0};
  private mapRequestSequence=0; private latestMapRequestSequence=0; private lastRequestedAt=0; private transitionOriginMapId:string|null=null;
  private lastQuestNotificationLevel:number|null=null;
  private transitionPoll:ReturnType<typeof setInterval>|null=null; private transitionPollBusy=false; private fleeNoticeTimeout:ReturnType<typeof setTimeout>|null=null; private lastFleeNoticeEntryId:string|null=null;
  private drag: {id:number; startX:number; startY:number; cameraX:number; cameraY:number; moved:boolean}|null = null; private suppressClickUntil = 0; private lastCenteredMapId: string|null = null;
  @ViewChild('viewport') viewportElement?: ElementRef<HTMLElement>;
  @ViewChild('world') worldElement?: ElementRef<HTMLElement>;
  private readonly worldWidth=2295; private readonly worldHeight=1989; private viewportWidth=0; private viewportHeight=0; private viewportResizeObserver:ResizeObserver|null=null;
  constructor() {
    effect(onCleanup => {
      if (!this.preload.ready() || !this.tripCandidate() || this.viewMode() !== 'town'
        || this.vendor.selectedNpcId() || this.vendor.modal() || !this.partyCanTravel() || this.gmTeleport.enabled()) return;
      const timeout = setTimeout(() => this.tripWaited.set(true), 2500);
      onCleanup(() => { clearTimeout(timeout); this.tripWaited.set(false); });
    }, { allowSignalWrites: true });
    // lastResolved is a retained store snapshot; don't replay an old FLEE toast
    // merely because Grind was mounted again after navigation.
    this.lastFleeNoticeEntryId=this.battle.lastResolved()?.entryId??null;
    this.api.get<any[]>('/maps').subscribe({next:m=>{this.mapRows.set(m);this.maps=this.named(m);this.rebuildDiscovery();this.centerOnCurrentMap();},error:e=>this.error.set(e?.error?.message??'Unable to load maps')});
    effect(()=>{
      const c=this.character.character();
      untracked(()=>this.gmTeleport.forCharacter(c?.id));
      if(!c)return;
      this.trackLocationArrival(c);
      untracked(()=>this.worldView.forCharacter(c.id));
      untracked(()=>{const inTown=this.town.isTown(c.currentMapId)||this.catalog.maps().find((map:any)=>map.id===c.currentMapId)?.type==='town';this.trackArenaPlace({inTown,traveling:!!c.travelIntent,isGrind:!inTown});});
      this.rebuildDiscovery(c.discoveredMapIds);
      const level=Number(c.level??0);
      if(level!==this.lastQuestNotificationLevel){
        this.lastQuestNotificationLevel=level;
        this.api.get<any[]>('/quests/available').subscribe({next:quests=>this.vendor.availableQuestNotifications.set(quests??[])});
      }
      this.centerOnCurrentMap();
      // Travel arrival normally lands here first: the server pushes the Character over the socket.
      this.reconcileAndHandleArrival(c);
    }, { allowSignalWrites: true });
    effect(()=>{
      const mapId=this.character.character()?.currentMapId;
      if(mapId===undefined)return;
      if(this.viewChoiceMapId!==undefined)this.forgetViewChoiceOnMapChange(this.viewChoiceMapId,mapId);
      const id = this.character.character()?.id;
      if (id && this.viewChoiceMapId === TOWN_MAP_ID && mapId !== TOWN_MAP_ID) this.firstTrip.finish(id);
      this.viewChoiceMapId=mapId;
    }, { allowSignalWrites: true });
    // The tile tooltip lives on <body>; leaving the map view (e.g. arriving in a town) removes the
    // tiles without a pointerleave, so drop it here or it stays floating over the town scene.
    effect(()=>{if(this.viewMode()!=='map')untracked(()=>this.hideTileTooltip());}, { allowSignalWrites: true });
    effect(()=>{if(this.viewMode()==='arena')untracked(()=>this.arenaMounted.set(true));}, { allowSignalWrites: true });
    effect(()=>{
      const resolved=this.battle.lastResolved();
      if(!resolved||resolved.entryId===this.lastFleeNoticeEntryId)return;
      this.lastFleeNoticeEntryId=resolved.entryId;
      if(resolved.cancellationReason!=='flee')return;
      this.fleeNotice.set('You managed to flee battle!');
      if(this.fleeNoticeTimeout!==null)clearTimeout(this.fleeNoticeTimeout);
      this.fleeNoticeTimeout=setTimeout(()=>{this.fleeNotice.set(null);this.fleeNoticeTimeout=null;},4500);
    });
  }
  private destinationRequestedAt:string|null=null;
  private destinationTransitionWasDeferred=false;
  private readonly suppressedPendingTransitionKeys=new Set<string>();

  private transitionIntentKey(destinationMapId:string,requestedAt?:string|null){
    const normalizedAt=requestedAt&&Number.isFinite(Date.parse(requestedAt))
      ?new Date(requestedAt).toISOString()
      :requestedAt||'legacy';
    return `${destinationMapId}|${normalizedAt}`;
  }
  private isPendingTransitionSuppressed(pending:any){
    return !!pending?.destinationMapId&&this.suppressedPendingTransitionKeys.has(
      this.transitionIntentKey(String(pending.destinationMapId),pending.requestedAt??null),
    );
  }
  private suppressPendingTransition(destinationMapId:string,requestedAt?:string|null){
    this.suppressedPendingTransitionKeys.add(this.transitionIntentKey(destinationMapId,requestedAt));
    while(this.suppressedPendingTransitionKeys.size>64){
      const oldest=this.suppressedPendingTransitionKeys.values().next().value;
      if(oldest===undefined)break;
      this.suppressedPendingTransitionKeys.delete(oldest);
    }
  }
  private pendingIntentIsNewerThan(pending:any,referenceAt?:string|null,referenceDestination?:string|null){
    if(!pending?.requestedAt)return false;
    const pendingAt=Date.parse(pending.requestedAt);
    const referenceTime=Date.parse(String(referenceAt??''));
    if(!Number.isFinite(pendingAt))return false;
    if(!Number.isFinite(referenceTime)||pendingAt>referenceTime)return true;
    // Independent clients can generate the same millisecond timestamp. If the targets
    // differ, preserve the currently reported server intent rather than guessing that
    // the in-flight HTTP response is newer.
    return pendingAt===referenceTime&&!!referenceDestination&&pending.destinationMapId!==referenceDestination;
  }
  private pendingTransitionIsNewer(pending:any){
    return this.pendingIntentIsNewerThan(pending,this.destinationRequestedAt,this.destinationMapId());
  }
  private mapIntentResponseFreshness(latestCharacter:any,origin:string,characterPatch:any,responseIntentAt:string,responseDestination:string){
    return {
      newerRealtimeIntent:this.pendingIntentIsNewerThan(latestCharacter?.pendingMapTransition,responseIntentAt,responseDestination),
      responseBehindLocation:!!latestCharacter
        &&!!characterPatch?.currentMapId
        &&characterPatch.currentMapId===origin
        &&latestCharacter.currentMapId!==origin,
    };
  }
  private finishDestinationPreview(pending?:any){
    const destination=this.destinationMapId();
    if(destination)this.suppressPendingTransition(destination,this.destinationRequestedAt);
    if(pending?.destinationMapId)this.suppressPendingTransition(String(pending.destinationMapId),pending.requestedAt??null);
    this.clearDestinationPreview();
    this.destinationRequestedAt=null;
    this.destinationTransitionWasDeferred=false;
    this.mapTransitionPending.set(false);
    this.stopTransitionPoll();
    this.transitionOriginMapId=null;
  }
  private reconcileDestinationPreview(c:any){
    const travel=c.travelIntent??null;
    const pending=travel?{destinationMapId:String(travel.destinationMapId??''),requestedAt:travel.requestedAt??null,waitingForBattle:travel.waitingForBattle===true,routeMapIds:travel.routeMapIds,segmentIndex:travel.segmentIndex}:c.pendingMapTransition??null;
    let destination=this.destinationMapId();

    // Another accepted intent can supersede the one currently drawn. Only a newer
    // server request timestamp may replace the local destination; old snapshots must
    // never roll the route back to a previous map.
    if(destination&&pending&&pending.destinationMapId!==destination&&(!!travel||this.pendingTransitionIsNewer(pending))){
      // An active server travelIntent is the latest authoritative route. Do not let an
      // old local pending-transition timestamp or suppression key override it.
      destination=String(pending.destinationMapId);
      this.destinationMapId.set(destination);
      this.destinationRequestedAt=pending.requestedAt??null;
      this.routeOriginMapId.set(c.currentMapId);
      this.transitionOriginMapId=c.currentMapId;
      this.destinationTransitionWasDeferred=true;
    }

    if(destination){
      const origin=this.routeOriginMapId()??this.transitionOriginMapId;
      // Unlike legacy pendingMapTransition metadata, travelIntent remains live across
      // battle resolution and intermediate segment commits. Historical suppression only
      // applies after the server has no active travel intent.
      const activeTravelMatchesDestination=!!travel
        &&String(travel.destinationMapId??'')===destination
        &&c.currentMapId!==destination;
      const pendingIsSuppressed=travel?false:this.isPendingTransitionSuppressed(pending);
      const pendingMatchesDestination=activeTravelMatchesDestination|| (!!pending
        &&pending.destinationMapId===destination
        &&!pendingIsSuppressed
        &&(!pending.requestedAt||!this.destinationRequestedAt
          ||Date.parse(pending.requestedAt)>=Date.parse(this.destinationRequestedAt)));

      // The only arrival rule is map identity. It deliberately does not branch on
      // Town/Grind/activity status, and stale pending metadata cannot undo the arrival.
      if(c.currentMapId===destination){
        this.finishDestinationPreview(pending);
        return;
      }

      // A server-directed fallback/redirect completed somewhere other than both the
      // origin and requested destination. This is also type-independent.
      if(origin&&c.currentMapId!==origin&&!pendingMatchesDestination){
        this.finishDestinationPreview(pending);
        return;
      }

      if(pending&&!pendingMatchesDestination&&!this.pendingTransitionIsNewer(pending)){
        this.suppressPendingTransition(String(pending.destinationMapId),pending.requestedAt??null);
      }
      if(pendingMatchesDestination){
        this.destinationRequestedAt=this.destinationRequestedAt??pending.requestedAt??null;
        this.destinationTransitionWasDeferred=true;
        this.transitionOriginMapId=origin??c.currentMapId;
        if(travel&&Array.isArray(travel.routeMapIds)&&travel.routeMapIds[Number(travel.segmentIndex??0)]===c.currentMapId)this.routeOriginMapId.set(c.currentMapId);
        this.mapTransitionPending.set(travel?travel.waitingForBattle===true:true);
      }else{
        // If a previously confirmed deferred intent disappeared but the character is
        // still at its origin, the server has ended/cancelled that transition.
        if(this.destinationTransitionWasDeferred&&!pending&&(!origin||c.currentMapId===origin)){
          this.finishDestinationPreview();
          return;
        }
        this.mapTransitionPending.set(false);
      }
      this.startTransitionPoll();
      return;
    }

    // On reload there is no local preview yet. Resume a genuine pending intent, but
    // never show a route if the character is already at that destination.
    if(pending&&(travel||!this.isPendingTransitionSuppressed(pending))){
      const pendingDestination=String(pending.destinationMapId);
      if(c.currentMapId===pendingDestination){
        this.finishDestinationPreview(pending);
        return;
      }
      this.destinationMapId.set(pendingDestination);
      this.destinationRequestedAt=pending.requestedAt??null;
      this.routeOriginMapId.set(c.currentMapId);
      this.transitionOriginMapId=c.currentMapId;
      this.destinationTransitionWasDeferred=true;
      this.mapTransitionPending.set(travel?travel.waitingForBattle===true:true);
      this.startTransitionPoll();
    }
  }
  private key(x:number,y:number){return `${x},${y}`}
  private rebuildDiscovery(ids?:string[]){const c=this.character.character();this.discovered=new Set(Array.isArray(ids??c?.discoveredMapIds)?(ids??c?.discoveredMapIds??[]):[TOWN_MAP_ID]);if(!this.discovered.size)this.discovered.add(TOWN_MAP_ID);if(c?.currentMapId)this.discovered.add(c.currentMapId);if(c?.currentMapId===TOWN_MAP_ID&&[...this.discovered].every(id=>id===TOWN_MAP_ID||id==='map_green_grounds_4'))this.discovered.delete('map_green_grounds_4');}
  trackMap(_i:number,m:any){return m.id} trackCell(_i:number,c:any){return `${c.x},${c.y}`}
  gridColumn(map:any){return Number(map?.coordinates?.x??0)+7} gridRow(map:any){return 6-Number(map?.coordinates?.y??0)}
  private activeBattleAt(now=this.activityNow()){const shared=this.party?.battle?.();if(shared?.state==='started'&&now>=Date.parse(String(shared.startAt))&&now<Date.parse(String(shared.endAt)))return true;const b=this.battle.active();return !!b&&now>=Date.parse(String(b.startAt))&&now<Date.parse(String(b.endAt));}
  private nonBattleElapsedSeconds(fromMs:number,toMs:number){
    if(!Number.isFinite(fromMs)||!Number.isFinite(toMs)||toMs<=fromMs)return 0;
    const intervals:Array<{start:number;end:number}>=[
      ...((()=>{const shared=this.party?.battle?.();return shared?.state==='started'?[{start:Date.parse(String(shared.startAt)),end:Date.parse(String(shared.endAt))}]:[];})()),
      ...this.battle.queue().map((entry:any)=>({
        start:Date.parse(String(entry.startAt??'')),
        end:Date.parse(String(entry.cancellationReason==='flee'&&entry.cancelledAt?entry.cancelledAt:entry.endAt??'')),
      })),
      ...this.battle.recentBattleIntervals().map((entry:any)=>({start:Date.parse(String(entry.startAt??'')),end:Date.parse(String(entry.endAt??''))})),
    ].filter(interval=>Number.isFinite(interval.start)&&Number.isFinite(interval.end)&&interval.end>interval.start)
      .sort((a,b)=>a.start-b.start);
    let busyMs=0;let unionStart:number|null=null;let unionEnd:number|null=null;
    for(const interval of intervals){
      const start=Math.max(fromMs,interval.start);const end=Math.min(toMs,interval.end);
      if(end<=start)continue;
      if(unionStart===null){unionStart=start;unionEnd=end;continue;}
      if(start<=Number(unionEnd)){unionEnd=Math.max(Number(unionEnd),end);continue;}
      busyMs+=Number(unionEnd)-unionStart;unionStart=start;unionEnd=end;
    }
    if(unionStart!==null)busyMs+=Number(unionEnd)-unionStart;
    return Math.max(0,(toMs-fromMs-busyMs)/1000);
  }
  activityKind():'traveling'|'gathering'|null{const c=this.character.character();if(!c)return null;if(c.travelIntent)return 'traveling';return c.status==='grinding'&&this.currentMap()?.type==='grind'?'gathering':null;}
  activityGaugeVisible(){return this.activityKind()!==null;}
  /** A fight stops the walk and the gathering (`activityProgress`), and the bar says so. */
  activityPaused(){const c=this.character.character();if(!c)return false;if(this.activeBattleAt(this.activityNow()))return true;const route=this.party?.party?.()?.routeActivity;return !!c.travelIntent&&(c.travelIntent.waitingForBattle===true||(!!c.travelIntent.partyId&&route?.kind==='route'&&route.paused===true));}
  activityLabel(){return this.locale.t(this.activityKind()==='traveling'?'Traveling…':'Gathering…')+(this.activityPaused()?' · '+this.locale.t('Paused during battle'):'');}
  activityProgress(){
    const c:any=this.character.character();const now=this.activityNow();if(!c)return 0;
    const activeBattle=this.activeBattleAt(now);let progress=0;let duration=300;
    const route=this.party?.party?.()?.routeActivity;
    if(c.travelIntent&&route?.kind==='route'&&c.travelIntent.partyId){const total=Number(c.travelIntent.lastDurationSeconds)*1000;const remaining=route.paused?Number(route.remainingMs):Math.max(0,Number(route.segmentDueAt)-now);return Number.isFinite(total)&&total>0?Math.round(Math.max(0,Math.min(1,1-remaining/total))*1000)/10:0;}
    if(c.travelIntent){const intent=c.travelIntent;progress=Math.max(0,Math.min(1,Number(intent.segmentProgress??0)));duration=Number(intent.lastDurationSeconds??30);const last=Date.parse(String(intent.lastAccruedAt??now));if(!activeBattle&&!intent.waitingForBattle&&intent.speedPaused!==true&&Number.isFinite(duration)&&duration>0&&Number.isFinite(last))progress=Math.min(1,progress+Math.max(0,now-last)/1000/duration);}
    else{const map=this.currentMap();const cycle=c.gatheringCycle??{};const population=this.playersInMap();duration=Math.max(30,12*Number(map?.mapLength??25)+30*(population-1)-(Math.max(1,Number(c.gatheringLevel??1))-1))+Math.max(0,Number(cycle.varianceSeconds??0));progress=Math.max(0,Math.min(1,Number(cycle.progress??0)));const last=Date.parse(String(cycle.lastUpdatedAt??now));if(Number.isFinite(last)&&duration>0)progress=Math.min(1,progress+this.nonBattleElapsedSeconds(last,now)/duration);}
    return Math.round(progress*1000)/10;
  }
  currentMap(){return this.maps.find(m=>m.id===this.character.character()?.currentMapId)??this.maps.find(m=>m.id===TOWN_MAP_ID)??null}
  mapName(){return this.currentMap()?.name??'Unknown'}
  private pinArrivalStorageKey(characterId:string){return `nanommo:location-pin-arrival:${characterId}`}
  private trackLocationArrival(character:any){
    const characterId=String(character?.id??'');const mapId=String(character?.currentMapId??'');
    if(!characterId||!mapId)return;
    const intent=character.travelIntent?{kind:character.travelIntent.kind,routeMapIds:Array.isArray(character.travelIntent.routeMapIds)?[...character.travelIntent.routeMapIds]:[],segmentIndex:Number(character.travelIntent.segmentIndex??0)}:null;
    if(characterId!==this.pinArrivalCharacterId){
      this.pinArrivalCharacterId=characterId;this.pinArrivalMapId=mapId;this.pinArrivalPreviousIntent=intent;
      try{const stored=JSON.parse(localStorage.getItem(this.pinArrivalStorageKey(characterId))??'null');this.pinArrivalFromMapId.set(stored?.mapId===mapId&&typeof stored?.fromMapId==='string'?stored.fromMapId:null);}catch{this.pinArrivalFromMapId.set(null);}
      return;
    }
    if(this.pinArrivalMapId&&this.pinArrivalMapId!==mapId){
      const oldMapId=this.pinArrivalMapId;const oldIntent=this.pinArrivalPreviousIntent;
      const expectedNext=oldIntent?.kind==='route'?oldIntent.routeMapIds?.[Number(oldIntent.segmentIndex??0)+1]:null;
      if(expectedNext===mapId){
        this.pinArrivalFromMapId.set(oldMapId);
        try{localStorage.setItem(this.pinArrivalStorageKey(characterId),JSON.stringify({mapId,fromMapId:oldMapId}));}catch{}
      }else{
        this.pinArrivalFromMapId.set(null);
        try{localStorage.removeItem(this.pinArrivalStorageKey(characterId));}catch{}
      }
      this.pinArrivalMapId=mapId;
    }
    this.pinArrivalPreviousIntent=intent;
  }
  /** Whether the icon is currently traversing a valid, cardinal server route leg. */
  isLocationPinTraveling():boolean{
    const character:any=this.character.character();
    const intent:any=character?.travelIntent;
    const routeIds:string[]=Array.isArray(intent?.routeMapIds)?intent.routeMapIds.map(String):[];
    const index=Math.max(0,Math.floor(Number(intent?.segmentIndex??0)));
    if(intent?.kind!=='route'||routeIds[index]!==character?.currentMapId)return false;
    const current=this.maps.find(m=>m.id===routeIds[index]);
    const next=this.maps.find(m=>m.id===routeIds[index+1]);
    if(!current||!next)return false;
    const dx=Math.abs(Number(current.coordinates?.x)-Number(next.coordinates?.x));
    const dy=Math.abs(Number(current.coordinates?.y)-Number(next.coordinates?.y));
    return dx+dy===1;
  }

  /** The 88px marker's artwork sits slightly below the CSS box anchor; compensate only in motion. */
  locationPinRenderY():number{
    return this.locationPinPosition().y-(this.isLocationPinTraveling()?7/Math.max(1,this.zoom()):0);
  }

  /** Pin follows the current authoritative route leg, not a client-created route/timer. */
  locationPinPosition():{x:number;y:number}{
    const current=this.currentMap();
    if(!current)return{x:0,y:0};
    const left=this.gridColumn(current)*153;const top=this.gridRow(current)*153;
    const center={x:left+76.5,y:top+76.5};
    if(!this.isLocationPinTraveling())return center;
    const character:any=this.character.character();const intent:any=character?.travelIntent;
    const routeIds:string[]=Array.isArray(intent?.routeMapIds)?intent.routeMapIds.map(String):[];
    const segmentIndex=Math.max(0,Math.floor(Number(intent?.segmentIndex??0)));
    if(intent?.kind!=='route'||routeIds[segmentIndex]!==current.id)return this.locationPinArrivalPosition(current,left,top,center);
    const next=this.maps.find(m=>m.id===routeIds[segmentIndex+1]);
    if(!next)return this.locationPinArrivalPosition(current,left,top,center);
    const cx=Number(current.coordinates.x),cy=Number(current.coordinates.y),nx=Number(next.coordinates.x),ny=Number(next.coordinates.y);
    if(Math.abs(cx-nx)+Math.abs(cy-ny)!==1)return center;
    const previous=segmentIndex>0
      ?this.maps.find(m=>m.id===routeIds[segmentIndex-1])
      :this.maps.find(m=>m.id===this.pinArrivalFromMapId());
    const px=Number(previous?.coordinates?.x),py=Number(previous?.coordinates?.y);
    let start={...center};
    if(previous&&Math.abs(cx-px)+Math.abs(cy-py)===1){
      if(px<cx)start={x:left,y:center.y};else if(px>cx)start={x:left+153,y:center.y};
      else if(py>cy)start={x:center.x,y:top};else start={x:center.x,y:top+153};
    }else if(nx>cx)start={x:left,y:center.y};
    else if(nx<cx)start={x:left+153,y:center.y};
    else if(ny>cy)start={x:center.x,y:top+153};
    else start={x:center.x,y:top};
    let end={...center};
    if(nx>cx)end={x:left+153,y:center.y};else if(nx<cx)end={x:left,y:center.y};
    else if(ny>cy)end={x:center.x,y:top};else end={x:center.x,y:top+153};
    const progress=Math.max(0,Math.min(1,this.activityProgress()/100));
    // Move from the entry edge to the center, then to the exit edge. On a
    // corner this creates the same cardinal turn as the map path, never a diagonal.
    if(progress<=0.5){const leg=progress*2;return{x:start.x+(center.x-start.x)*leg,y:start.y+(center.y-start.y)*leg};}
    const leg=(progress-0.5)*2;
    return{x:center.x+(end.x-center.x)*leg,y:center.y+(end.y-center.y)*leg};
  }
  private locationPinArrivalPosition(current:any,left:number,top:number,center:{x:number;y:number}){
    const from=this.maps.find(m=>m.id===this.pinArrivalFromMapId());
    if(!from)return center;
    const cx=Number(current.coordinates.x),cy=Number(current.coordinates.y),fx=Number(from.coordinates.x),fy=Number(from.coordinates.y);
    if(Math.abs(cx-fx)+Math.abs(cy-fy)!==1)return center;
    if(fx<cx)return{x:left,y:center.y};
    if(fx>cx)return{x:left+153,y:center.y};
    if(fy>cy)return{x:center.x,y:top};
    return{x:center.x,y:top+153};
  }
  /** Counting me: never zero, even before the server says. */
  playersInMap(){const id=this.character.character()?.currentMapId,presence=this.battle.mapPresence();return Math.max(1,id&&presence?.mapId===id?presence.playersOnMap??1:1)}
  /**
   * Fog of war. The template asks this for each of the 195 cells on every change
   * detection; the answer only changes with the maps or the discovered set, so it is
   * computed once per (maps, discovered) pair instead of scanning every map per cell.
   */
  isRevealed(x:number,y:number){if(!this.discovered.size)return x===0&&y===0;const grid=this.revealedGrid();const key=x+','+y;return grid.cells.has(key)?grid.revealed.has(key):this.revealedSlow(x,y)}
  /** For the sharp squares of the art; null: a GM sees everything. */
  revealedSquares(){return this.gmTeleport.enabled()?null:this.revealedGrid().revealed}
  private revealedCache:{maps:any[];discovered:Set<string>;cells:Set<string>;revealed:Set<string>}|null=null;
  private revealedGrid(){const c=this.revealedCache;if(c&&c.maps===this.maps&&c.discovered===this.discovered)return c;const cells=new Set<string>(),revealed=new Set<string>();for(const cell of this.cells){const key=cell.x+','+cell.y;cells.add(key);if(this.revealedSlow(cell.x,cell.y))revealed.add(key)}return this.revealedCache={maps:this.maps,discovered:this.discovered,cells,revealed}}
  private revealedSlow(x:number,y:number){for(const id of this.discovered){const m=this.maps.find(v=>v.id===id);if(!m)continue;const dx=Math.abs(Number(m.coordinates.x)-x),dy=Math.abs(Number(m.coordinates.y)-y);if(dx+dy<=1)return true;}return false}
  private clampCamera(x:number,y:number,zoom=this.zoom()){
    // Room past the art's edges (clouds are drawn there), so a place in a corner can be dragged clear of what lies over the canvas.
    const clamp=(value:number,free:number,room:number)=>Math.max(Math.min(0,free)-room,Math.min(Math.max(0,free)+room,value));
    return {x:clamp(x,this.worldWidth-this.viewportWidth/zoom,MAP_ROOM.x/zoom),y:clamp(y,this.worldHeight-this.viewportHeight/zoom,MAP_ROOM.y/zoom)};
  }
  private centerOnCurrentMap(){const m=this.currentMap();if(!m||this.viewportWidth<=0||this.viewportHeight<=0||this.lastCenteredMapId===m.id)return;this.lastCenteredMapId=m.id;const z=this.zoom();const p=this.clampCamera(this.gridColumn(m)*153+76.5-this.viewportWidth/(2*z),this.gridRow(m)*153+76.5-this.viewportHeight/(2*z),z);this.cameraX.set(p.x);this.cameraY.set(p.y)}
  onPointerDown(e:PointerEvent){if(this.viewMode()!=='map')return;if(e.button!==0&&e.pointerType==='mouse')return;this.hideTileTooltip();this.stopApproach();if(e.pointerType==='touch'){this.fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(this.fingers.size===2){this.drag=null;return}}this.drag={id:e.pointerId,startX:e.clientX,startY:e.clientY,cameraX:this.cameraX(),cameraY:this.cameraY(),moved:false}}
  onPointerMove(e:PointerEvent){if(this.viewMode()!=='map')return;if(this.fingers.size===2&&this.fingers.has(e.pointerId)){this.pinch(e);return}const d=this.drag;if(!d||d.id!==e.pointerId)return;const dx=e.clientX-d.startX,dy=e.clientY-d.startY;if(Math.abs(dx)+Math.abs(dy)>5)d.moved=true;if(!d.moved)return;const viewport=e.currentTarget as HTMLElement;if(!viewport.hasPointerCapture(e.pointerId))viewport.setPointerCapture(e.pointerId);const z=this.zoom();const p=this.clampCamera(d.cameraX-dx/z,d.cameraY-dy/z,z);this.cameraX.set(p.x);this.cameraY.set(p.y)}
  onPointerUp(e:PointerEvent){if(this.fingers.size===2)this.suppressClickUntil=Date.now()+250;this.fingers.delete(e.pointerId);if(this.viewMode()!=='map')return;const d=this.drag;if(!d||d.id!==e.pointerId)return;if(d.moved)this.suppressClickUntil=Date.now()+250;this.drag=null}
  /** Capturing a touch takes it from the tile under the finger, whose own loss bubbles up here: the drag goes on. */
  onPointerCancel(e:PointerEvent){if(e.type==='lostpointercapture'&&e.target!==e.currentTarget)return;this.fingers.delete(e.pointerId);if(this.viewMode()!=='map')return;if(this.drag?.id===e.pointerId)this.drag=null}
  onViewportClick(e:MouseEvent){if(this.viewMode()!=='map')return;if(Date.now()<this.suppressClickUntil){e.preventDefault();e.stopPropagation();return}const target=e.target as HTMLElement;const button=target.closest?.('.map-tile') as HTMLButtonElement|null;if(!button||button.disabled)return;const tile=this.maps.find(m=>m.id===button.getAttribute('data-map-id'));if(tile)this.onTileClick(e,tile)}
  onTileClick(e:MouseEvent,tile:any){if(Date.now()<this.suppressClickUntil){e.preventDefault();e.stopPropagation();return}if(tile.isClickable===false||(!this.gmTeleport.enabled()&&!this.isRevealed(tile.coordinates.x,tile.coordinates.y)))return;this.selected.set(tile.id);this.enter(tile.id)}
  onWheel(e:WheelEvent){
    if(this.viewMode()!=='map')return;
    e.preventDefault();
    const rect=(e.currentTarget as HTMLElement).getBoundingClientRect();
    this.zoomAt(this.zoom()*(e.deltaY>0?.9:1.1),e.clientX-rect.left,e.clientY-rect.top);
  }
  /** What is under the point stays under it. */
  private zoomAt(wanted:number,localX:number,localY:number){
    this.stopApproach();
    const oldZoom=this.zoom(),nextZoom=clampZoom(Number(wanted.toFixed(4)),this.viewportWidth,this.viewportHeight);
    if(nextZoom===oldZoom)return;
    const p=this.clampCamera(this.cameraX()+localX/oldZoom-localX/nextZoom,this.cameraY()+localY/oldZoom-localY/nextZoom,nextZoom);
    this.zoom.set(nextZoom);this.cameraX.set(p.x);this.cameraY.set(p.y);
  }
  /** Two fingers: there is no wheel to go back with on a touch screen. */
  private readonly fingers=new Map<number,{x:number;y:number}>();
  private pinch(e:PointerEvent){
    const before=[...this.fingers.values()];
    this.fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const [a,b]=this.fingers.values(),rect=(e.currentTarget as HTMLElement).getBoundingClientRect(),was=Math.hypot(before[0].x-before[1].x,before[0].y-before[1].y);
    if(was>0)this.zoomAt(this.zoom()*Math.hypot(a.x-b.x,a.y-b.y)/was,(a.x+b.x)/2-rect.left,(a.y+b.y)/2-rect.top);
  }
  private approachFrame=0;
  private stopApproach(){cancelAnimationFrame(this.approachFrame);this.approachFrame=0}
  /** Goes up to a map until it almost fills the canvas. */
  zoomToTile(mapId:string){
    const tile=this.maps.find(m=>m.id===mapId);
    // The end of a drag over a pin is not a click on it.
    if(!tile||Date.now()<this.suppressClickUntil)return;
    this.stopApproach();
    const from=this.zoom(),to=maxZoom(this.viewportWidth,this.viewportHeight),w=this.viewportWidth,h=this.viewportHeight;
    const start={x:this.cameraX()+w/(2*from),y:this.cameraY()+h/(2*from)},end={x:(this.gridColumn(tile)+.5)*TILE,y:(this.gridRow(tile)+.5)*TILE};
    const show=(done:number)=>{const zoom=from*(to/from)**done,p=this.clampCamera(start.x+(end.x-start.x)*done-w/(2*zoom),start.y+(end.y-start.y)*done-h/(2*zoom),zoom);this.zoom.set(done===1?to:zoom);this.cameraX.set(p.x);this.cameraY.set(p.y)};
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){show(1);return}
    const began=performance.now(),step=()=>{const t=Math.min(1,(performance.now()-began)/300);show(t*(2-t));this.approachFrame=t<1?requestAnimationFrame(step):0};
    this.approachFrame=requestAnimationFrame(step);
  }
  readonly mapSize=signal({width:0,height:0});
  readonly mapCamera=computed(()=>({x:this.cameraX(),y:this.cameraY(),zoom:this.zoom(),...this.mapSize()}));
  readonly showWorldPlayers=computed(()=>this.viewMode()==='map'&&this.mapSize().width>0&&zoomBand(this.zoom(),this.mapSize().width,this.mapSize().height)!=='far');
  private spotsOf:any[]|null=null; private spots:ReadonlyMap<string,MapSpot>=new Map();
  mapSpots(){if(this.spotsOf!==this.maps){this.spotsOf=this.maps;this.spots=new Map(this.maps.map(m=>[m.id,{col:this.gridColumn(m),row:this.gridRow(m),name:m.name}]))}return this.spots}
  showTileTooltip(tile:any,e:PointerEvent|FocusEvent){this.hoveredMap.set(tile);if(e instanceof PointerEvent)this.tooltipPointer={x:e.clientX,y:e.clientY};else{const r=(e.target as HTMLElement).getBoundingClientRect();this.tooltipPointer={x:r.left+r.width/2,y:r.top+r.height/2}}this.renderTileTooltip()}
  moveTileTooltip(e:PointerEvent){this.tooltipPointer={x:e.clientX,y:e.clientY};this.positionTileTooltip()}
  hideTileTooltip(){this.hoveredMap.set(null);this.tooltipEl?.remove();this.tooltipEl=null}
  private renderTileTooltip(){const map=this.hoveredMap();this.tooltipEl?.remove();this.tooltipEl=null;if(!map)return;const el=document.createElement('div');el.className='nm-map-tooltip';el.style.cssText='position:fixed;z-index:10000;display:flex;flex-direction:column;gap:5px;min-width:190px;max-width:min(320px,calc(100vw - 20px));padding:12px 15px;background:linear-gradient(145deg,#21170f,#100b07);border:1px solid #a98750;box-shadow:0 6px 22px #000c,inset 0 0 0 1px #4b3521;color:#c9b79a;pointer-events:none;box-sizing:border-box;';const title=document.createElement('strong');title.textContent=map.name;title.style.cssText='color:#f0d9ac;font:bold 25px/1.05 Georgia,serif;letter-spacing:.4px;text-shadow:0 2px 3px #000;';el.appendChild(title);const sub=document.createElement('small');const mapType=String(map.type??'location').replace(/[_-]+/g,' ');sub.style.cssText='color:#b9a17a;font:12px/1.3 Arial,sans-serif;';if(map.type==='grind'){const recommended=map.recommendedLevel??1;const level=document.createElement('b');level.className='recommended-level';level.textContent=String(recommended);level.style.color=recommendedLevelColor(recommended,this.character.character()?.level);sub.style.fontSize='15px';sub.append('Recommended level: ',level);}else sub.textContent=mapType.charAt(0).toUpperCase()+mapType.slice(1);el.appendChild(sub);if(map.type!=='town'&&map.mapLength!=null){const size=document.createElement('small');size.textContent='Map Size: '+map.mapLength;size.style.cssText='color:#b9a17a;font:12px Arial';el.appendChild(size)}if(map.type==='town'&&map.id===this.character.character()?.savedTownMapId){const waypoint=document.createElement('small');waypoint.textContent=this.locale.t('Saved here — click to teleport here');waypoint.style.cssText='color:#e2c66c;font:12px/1.35 Arial,sans-serif;margin-top:3px;';el.appendChild(waypoint)}if(map.type==='grind'&&map.gatheringPool&&map.gatheringPool.length>0){const resourcesEl=document.createElement('small');const resourceNames=map.gatheringPool.map((r:any)=>{const item=this.catalog.item(r.itemId);return item?.name??r.itemId;});resourcesEl.textContent='Gatherable Resources: '+resourceNames.join(', ');resourcesEl.style.cssText='color:#a89968;font:12px/1.3 Arial,sans-serif;margin-top:4px;';el.appendChild(resourcesEl)}document.body.appendChild(el);this.tooltipEl=el;this.positionTileTooltip()}
  private positionTileTooltip(){const el=this.tooltipEl;if(!el)return;const margin=10,gap=14;el.style.left='0px';el.style.top='0px';const r=el.getBoundingClientRect(),vw=document.documentElement.clientWidth,vh=document.documentElement.clientHeight;const x=this.tooltipPointer.x+gap+r.width<=vw-margin?this.tooltipPointer.x+gap:Math.max(margin,this.tooltipPointer.x-r.width-gap);const y=this.tooltipPointer.y+gap+r.height<=vh-margin?this.tooltipPointer.y+gap:Math.max(margin,this.tooltipPointer.y-r.height-gap);el.style.left=x+'px';el.style.top=y+'px'}
  enter(id:string){this.requestMapTransition(id)}
  enterTownMap(id:string){this.requestMapTransition(id)}
  enterTown(){this.requestMapTransition(TOWN_MAP_ID)}
  private requestMapTransition(id:string){
    const map=this.maps.find(m=>m.id===id); const current=this.character.character();
    const gmTeleport=this.gmTeleport.enabled();
    if(!map||!current||(!gmTeleport&&!this.partyCanTravel()))return;
    if(!gmTeleport&&this.party.party() && id===current.savedTownMapId && id!==current.currentMapId){void this.party.teleport();return;}
    if(current.currentMapId===id&&!current.pendingMapTransition&&!current.travelIntent)return;
    this.error.set(null);
    this.departureNeedsFood.set(false);
    const finishingTrip = !gmTeleport && (current.currentMapId === TOWN_MAP_ID && id !== TOWN_MAP_ID) && this.tripCandidate();
    const requestSequence=++this.mapRequestSequence;
    this.latestMapRequestSequence=requestSequence;
    const previousIntentAt=Date.parse(String(current.pendingMapTransition?.requestedAt??''))||0;
    this.lastRequestedAt=Math.max(Date.now(),this.lastRequestedAt+1,previousIntentAt+1);
    const requestedAt=new Date(this.lastRequestedAt).toISOString();
    const origin=current.currentMapId;
    this.routeOriginMapId.set(origin);this.destinationRequestedAt=requestedAt;this.destinationMapId.set(id);this.mapTransitionPending.set(false);
    this.api.post<any>(`/maps/${id}/${gmTeleport?'gm-teleport':'enter'}`,{requestedAt}).subscribe({
      next:async result=>{
        if(requestSequence!==this.latestMapRequestSequence)return;
        const characterPatch=result?.character??{};
        const latestCharacter=this.character.character();
        const responsePending=characterPatch?.pendingMapTransition??null;
        const responseIntentAt=responsePending?.requestedAt??requestedAt;
        const latestPending=latestCharacter?.pendingMapTransition??null;
        const responseDestination=String(result?.destinationMapId??responsePending?.destinationMapId??characterPatch?.currentMapId??id);
        const freshness=this.mapIntentResponseFreshness(latestCharacter,origin,characterPatch,responseIntentAt,responseDestination);
        const newerRealtimeIntent=freshness.newerRealtimeIntent;
        const responseBehindLocation=freshness.responseBehindLocation;

        let acceptedDestination=String(result?.destinationMapId??responsePending?.destinationMapId??characterPatch?.currentMapId??id);
        let acceptedPending=responsePending;
        // Character realtime snapshots can commit the move while this HTTP request is
        // still in flight. Never patch that newer map state back to the origin using an
        // older "deferred" response (a common race during "searching for monsters").
        if(newerRealtimeIntent&&latestPending){
          acceptedPending=latestPending;
          acceptedDestination=String(latestPending.destinationMapId);
        }else if(responseBehindLocation&&latestCharacter){
          acceptedPending=latestPending;
          acceptedDestination=String(latestCharacter.currentMapId);
        }

        this.destinationRequestedAt=acceptedPending?.destinationMapId===acceptedDestination
          ?acceptedPending?.requestedAt??responseIntentAt
          :requestedAt;
        this.routeOriginMapId.set(newerRealtimeIntent&&latestCharacter?latestCharacter.currentMapId:origin);
        this.transitionOriginMapId=latestCharacter?.currentMapId??characterPatch.currentMapId??origin;
        this.destinationTransitionWasDeferred=newerRealtimeIntent||(!responseBehindLocation&&!!result?.deferred);
        this.destinationMapId.set(acceptedDestination);
        if(!newerRealtimeIntent&&!responseBehindLocation)this.character.applyPatch(characterPatch);

        // Reconcile synchronously with the freshest known Character state as well as
        // through the signal effect. Arrival is keyed only by currentMapId and is atomic
        // across Town/Grind/any future location type.
        const acceptedCharacter=this.character.character();
        if (finishingTrip && acceptedCharacter?.id === current.id) {
          if (confirmedDeparture(acceptedCharacter, origin)) this.firstTrip.finish(current.id);
          else if (acceptedCharacter.hungry && this.party.party()) this.departureNeedsFood.set(true);
        }
        if(acceptedCharacter)this.reconcileDestinationPreview(acceptedCharacter);
        if(result?.deferred||this.mapTransitionPending()){
          // Keep polling only if there is still an active preview. If a newer state
          // already confirmed arrival, continue the ordinary post-transition refresh
          // instead of leaving early or re-enabling the waiting state.
          if(this.destinationMapId()){
            this.mapTransitionPending.set(true);
            this.startTransitionPoll();
            return;
          }
        }
        await Promise.all([this.character.load(),this.battle.load(),...(gmTeleport?[this.party.refresh()]:[])]);
        this.rebuildDiscovery();
        this.centerOnCurrentMap();
        const acceptedMap=this.maps.find(candidate=>candidate.id===acceptedDestination);
        // Session loot belongs to one physical map visit, including Town-to-Town
        // travel. Clear only after the transition response is accepted.
        if(acceptedDestination !== origin) this.battle.beginGrindSession();
        if(acceptedMap?.type==='grind'){
          try{await this.socket.emit('map:syncPresence',{mapId:acceptedDestination})}catch{}
        }
      },
      error:e=>{if(requestSequence===this.latestMapRequestSequence){const message=String(e?.error?.message??'Map entry rejected by server');const hungry = message.startsWith('Town Guard:');this.departureNeedsFood.set(hungry);if(hungry)void this.character.load();this.error.set(hungry?'':message);this.finishDestinationPreview();if(gmTeleport&&e?.status===403)void this.gmTeleport.refreshFor(current.id);}}
    });
  }
  /**
   * Fallback only. The server pushes the Character (battle:queueUpdated) on every travel segment
   * commit, arrival, cancel and encounter; the character effect above reconciles those. Polling
   * GET /characters every second used to consume the whole per-route throttler budget (60/min)
   * during a long route and lock the client out for 60 s.
   */
  private static readonly TRANSITION_FALLBACK_POLL_MS=15_000;
  private startTransitionPoll(){
    if(this.transitionPoll!==null)return;
    this.transitionPoll=setInterval(()=>{
      // Hidden tab: nothing to show; the server keeps travelling, the next visible tick catches up.
      if(this.transitionPollBusy||document.hidden)return;
      this.transitionPollBusy=true;
      void this.character.load().then(()=>{
        const c=this.character.character();
        if(c)this.reconcileAndHandleArrival(c);
      }).finally(()=>{this.transitionPollBusy=false});
    },MapBoard.TRANSITION_FALLBACK_POLL_MS);
  }
  /** Reconciles the drawn route and, when that finishes the transition, runs the arrival work once. */
  private reconcileAndHandleArrival(c:any){
    const previousTarget=this.destinationMapId();
    const previousOrigin=this.routeOriginMapId();
    // Use the exact same, type-agnostic reconciliation as socket/HTTP updates.
    // "Town" is not a special arrival signal: only currentMapId determines arrival.
    this.reconcileDestinationPreview(c);
    if(!previousTarget||this.destinationMapId()!==null)return;
    untracked(()=>void this.afterTransitionFinished(c,previousOrigin));
  }
  private async afterTransitionFinished(c:any,previousOrigin:string|null){
    const arrivedMap=this.maps.find(m=>m.id===c.currentMapId);
    if(c.currentMapId!==previousOrigin){
      this.battle.beginGrindSession();
      if(arrivedMap?.type==='grind') try{await this.socket.emit('map:syncPresence',{mapId:c.currentMapId})}catch{}
    }
    await this.battle.load();
    this.rebuildDiscovery();
    this.centerOnCurrentMap();
  }
  private clearDestinationPreview(){this.destinationMapId.set(null);this.routeOriginMapId.set(null)}
  private stopTransitionPoll(){if(this.transitionPoll!==null){clearInterval(this.transitionPoll);this.transitionPoll=null}}

  /** Active server travel always wins over local preview bookkeeping that can be stale after battle events. */
  displayDestinationMapId():string|null{
    const character:any=this.character.character();
    const intent:any=character?.travelIntent;
    if(intent?.destinationMapId&&String(intent.destinationMapId)!==String(character?.currentMapId??''))return String(intent.destinationMapId);
    return this.destinationMapId();
  }

  /** Active server route is the source of truth; local BFS is only a preview before the server intent arrives. */
  destinationRoute():Array<{x:number;y:number}>{
    const character:any=this.character.character();
    const intent:any=character?.travelIntent;
    const activeRouteIds:string[]=Array.isArray(intent?.routeMapIds)?intent.routeMapIds.map(String):[];
    const target=this.displayDestinationMapId();
    if(intent&&activeRouteIds.length>1&&activeRouteIds[activeRouteIds.length-1]===target){
      const startIndex=Math.max(0,Math.min(activeRouteIds.length-1,Math.floor(Number(intent.segmentIndex??0))));
      const remaining=activeRouteIds.slice(startIndex);
      const route=remaining.map((id:string)=>this.maps.find(m=>m.id===id)).filter(Boolean) as any[];
      return route.map((map:any)=>({x:(Number(map.coordinates.x)+7)*153+76.5,y:(6-Number(map.coordinates.y))*153+76.5}));
    }
    const routeOriginId=intent?String(character?.currentMapId??''):this.routeOriginMapId();
    const origin=(routeOriginId?this.maps.find(m=>m.id===routeOriginId):null)??this.currentMap();
    const destination=this.maps.find(m=>m.id===target);
    if(!origin||!destination||origin.id===destination.id)return [];
    const pos=(m:any)=>({x:Number(m.coordinates.x),y:Number(m.coordinates.y)});
    const key=(m:any)=>m.id;
    const queue=[origin];const previous=new Map<string,string|null>([[key(origin),null]]);const byId=new Map(this.maps.map(m=>[m.id,m]));
    while(queue.length){
      const current=queue.shift()!;if(current.id===destination.id)break;
      const a=pos(current);
      const neighbors=this.maps.filter(candidate=>candidate.isClickable!==false)
        .filter(candidate=>{const b=pos(candidate);return Math.abs(a.x-b.x)+Math.abs(a.y-b.y)===1})
        .sort((left,right)=>left.id.localeCompare(right.id));
      for(const neighbor of neighbors){if(previous.has(key(neighbor)))continue;previous.set(key(neighbor),key(current));queue.push(neighbor)}
    }
    let route:any[]=[];
    if(!previous.has(destination.id))return [];
    let current:string|null=destination.id;
    while(current){const node=byId.get(current);if(node)route.unshift(node);current=previous.get(current)??null}
    return route.map(node=>({x:(Number(node.coordinates.x)+7)*153+76.5,y:(6-Number(node.coordinates.y))*153+76.5}));
  }
  destinationRoutePoints(){return this.destinationRoute().map(point=>`${point.x},${point.y}`).join(' ')}
  mapHasNpcNotification(tile:any):boolean {
    if(tile?.type!=='town'||!this.isRevealed(Number(tile.coordinates?.x),Number(tile.coordinates?.y)))return false;
    const definition=this.catalog.maps().find((map:any)=>map.id===tile.id);
    const ids:Array<string>=(Array.isArray(definition?.npcIds)?definition.npcIds as string[]:[]).filter(id=>isNpcInSeason(this.catalog.npcCatalog(),id,Date.now()));
    const hasNewNpc=ids.some(id=>!['mailbox','storage'].includes(id)&&!this.notifications.hasAcknowledged('npc:'+id));
    const marks=this.guide.marks();
    return hasNewNpc||ids.some(id=>marks[id]==='available'||marks[id]==='ready');
  }
    destinationPinStyle(map:any){return map.id===this.displayDestinationMapId()}
  private updateViewportSize(){
    const element=this.viewportElement?.nativeElement;
    if(!element)return;
    // Everything that frames the 2D map works on what is left above the chat.
    const width=element.clientWidth,height=element.clientHeight-this.bottomInset();
    if(width<=0||height<=0||(width===this.viewportWidth&&height===this.viewportHeight))return;
    const previousWidth=this.viewportWidth,previousHeight=this.viewportHeight,old=this.zoom(),z=clampZoom(old,width,height);
    this.viewportWidth=width;this.viewportHeight=height;this.mapSize.set({width,height});this.zoom.set(z);
    if(previousWidth>0&&previousHeight>0){
      const centerX=this.cameraX()+previousWidth/(2*old),centerY=this.cameraY()+previousHeight/(2*old);
      const p=this.clampCamera(centerX-width/(2*z),centerY-height/(2*z),z);
      this.cameraX.set(p.x);this.cameraY.set(p.y);
    }else{
      this.lastCenteredMapId=null;
      this.centerOnCurrentMap();
    }
  }
  @HostListener('window:resize')onWindowResize(){this.updateViewportSize()}
  ngOnChanges(){this.updateViewportSize()}
  ngAfterViewInit(){
    this.updateViewportSize();
    this.applyBakedFog();
    if(typeof ResizeObserver!=='undefined'&&this.viewportElement?.nativeElement){
      this.viewportResizeObserver=new ResizeObserver(()=>this.updateViewportSize());
      this.viewportResizeObserver.observe(this.viewportElement.nativeElement);
    }
  }
  /** Fog cells draw pre-rendered cloud images instead of re-blurring CSS gradients every frame (see fog-sprites.ts). */
  private applyBakedFog(){const world=this.worldElement?.nativeElement;if(!world||!installFogStyles())return;world.classList.add('fog-baked')}
  ngOnDestroy(){this.stopApproach();this.viewportResizeObserver?.disconnect();this.stopTransitionPoll();this.hideTileTooltip();if(this.fleeNoticeTimeout!==null)clearTimeout(this.fleeNoticeTimeout)}
}

@Component({ selector: 'app-inventory-grid', standalone: true, imports: [EssenceGlowDirective, EssenceDialogComponent, ItemTooltipComponent, CommonModule, ActionStateComponent, CdkDropList, CdkDrag, CdkDragPreview, CdkDragPlaceholder, CdkConnectedOverlay, CdkOverlayOrigin, CdkTrapFocus, TooltipPositionDirective, ScreenDialogDirective], templateUrl: './inventory-grid.html', styleUrl: './inventory-grid.css', styles: [':host(.market-inventory-grid) .panel{height:auto;min-height:0;padding:0;background:transparent}:host(.market-inventory-grid) .panel-title{font-size:15px;letter-spacing:1px;margin-bottom:5px}:host(.market-inventory-grid) .inventory-sort-button{width:25px;height:23px}:host(.market-inventory-grid) .inv-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));grid-template-rows:none;grid-auto-flow:row;grid-auto-rows:min-content;align-content:start;gap:3px;height:123px;max-height:123px;min-height:123px;box-sizing:border-box;overflow-y:auto;overflow-x:hidden;flex:0 0 240px}:host(.market-inventory-grid) .inv-slot{width:100%;height:auto;min-height:0;aspect-ratio:1/1;align-self:start;box-sizing:border-box}:host(.market-inventory-grid) .item b{font-size:12px;right:2px;bottom:1px}'] })
export class InventoryGrid implements OnDestroy {
  private readonly dragZone = inject(NgZone);
  readonly actions=inject(CombatActionsStore);
  readonly inventory = inject(InventoryStore); readonly catalog = inject(CatalogService); readonly battle = inject(BattleStore); readonly vendor = inject(VendorStore);
  private readonly character = inject(CharacterStore);
  private readonly accountSlots = computed(() => Array.from({ length: this.character.character()?.inventoryCapacity ?? 50 }, (_, i) => i));
  get slots() { return this.accountSlots(); }
  readonly columns = computed(() => inventoryColumns(this.accountSlots().length));
  readonly characterSlotIds = ['character-slot-head', 'character-slot-body', 'character-slot-mainHand', 'character-slot-offHand', 'character-slot-shoes', 'character-slot-cape', 'character-slot-accessoryLeft', 'character-slot-accessoryRight'];
  readonly vendorDropListIds = ['vendor-drop-list', 'storage-drop-list', 'market-sell-drop', 'mail-attachment-drop'];
  readonly storageDropListIds = ['storage-drop-list'];
  readonly now = inject(UiClockService).now;
  readonly highlightedSlot = signal<number | null>(null);
  readonly sorting = signal(false);
  readonly sortError = signal<string | null>(null);
  private sortErrorTimer: ReturnType<typeof setTimeout> | null = null;
  /** Inventory errors fade after a few seconds instead of staying under the title forever. */
  private showInventoryError(message: string) {
    this.sortError.set(message);
    if (this.sortErrorTimer) clearTimeout(this.sortErrorTimer);
    this.sortErrorTimer = setTimeout(() => { this.sortError.set(null); this.sortErrorTimer = null; }, 6000);
  }
  private readonly notices = inject(ChatNoticeService);
  readonly draft = inject(ChatDraftStore);
  readonly menuItemId = signal<string | null>(null);
  private readonly splitItemId = signal<string | null>(null);
  readonly splitItem = computed(() => this.inventory.items().find(item => item.id === this.splitItemId()) ?? null);
  readonly splitQuantity = signal(1);
  readonly locale = inject(LocaleService);
  /** Stack awaiting the "throw it on the ground" confirmation; confirming destroys it for good. */
  private readonly discardItemId = signal<string | null>(null);
  /** Live row, so the modal shows the quantity that will actually be destroyed (closes if the stack vanishes). */
  readonly discardItem = computed(() => { const id = this.discardItemId(); return id ? this.inventory.items().find(row => row.id === id) ?? null : null; });
  readonly discarding = signal(false);
  private groundTarget: HTMLElement | null = null;
  /** Slot → item, rebuilt only when the inventory changes (the grid asks for each of its 50 slots on every pass). */
  private readonly itemsBySlot = computed(() => new Map(this.inventory.items().map(x => [x.slotIndex, x] as const)));
  item(i: number) { return this.itemsBySlot().get(i) }
  itemTitle(i: any) { return this.catalog.itemName(i.itemId, i.instanceData) }
  itemDefinition(i: any) { return this.catalog.item(i.itemId) }
  itemTierClass(i: any) { const tier = Number((this.itemDefinition(i) as any)?.tier ?? 0); return tier >= 2 && tier <= 5 ? 'tier-' + tier : '' }
  glyph(i: any) { return this.catalog.itemIcon(i.itemId) }
  elapsedTick() { const b = this.battle.active(); return b ? (battleTickAt(b, this.now()) ?? -1) : -1 }
  displayQuantity(it: any) { return Number(it.quantity ?? 0) }
  canUse(item: any) {
    const definition: any = this.itemDefinition(item);
    // A foe-only item is thrown by the Gambit; the server refuses it from the bag.
    return ['consumable', 'food'].includes(definition?.type ?? '') && !definition.effect?.foeOnly;
  }
  canSplit(item: any) {
    const definition = this.itemDefinition(item);
    return definition?.questOnly !== true && definition?.stackable === true && Number(item.quantity) > 1;
  }
  isEssence(item: any) { return this.itemDefinition(item)?.type === 'essence'; }
  readonly usedEssenceId = signal<string | null>(null);
  readonly usedEssence = computed(() => this.inventory.items().find(row => row.id === this.usedEssenceId() && this.isEssence(row)) ?? null);
  useEssence(item: any) { this.menuItemId.set(null); this.usedEssenceId.set(item.id); }
  canEquip(item: any) {
    const definition = this.itemDefinition(item);
    return definition?.type === 'equipment' && !!definition.slot;
  }
  townItemActions(item: any) {
    return this.itemDefinition(item)?.questOnly !== true && this.vendor.settledTown();
  }
  canOpenMenu(item: any) {
    return !this.itemUnavailable(item) && (this.draft.onScreen() || this.canUse(item) || this.isEssence(item) || this.canSplit(item) || this.canEquip(item) || this.townItemActions(item));
  }
  itemUnavailable(item: any) {
    return this.actions.isItemBusy(item.itemId, item.id) || this.vendor.isStaged(item.id);
  }
  onItemClick(event: MouseEvent, item: any) {
    if (event.ctrlKey || event.metaKey) { event.preventDefault(); event.stopPropagation(); this.showInChat(item); return; }
    if (this.itemUnavailable(item)) return;
    if (event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      this.openSplitModal(item);
    } else {
      this.toggleItemMenu(item);
    }
  }
  showInChat(item: any) { this.menuItemId.set(null); this.draft.addItem(item); }
  toggleItemMenu(item: any) {
    if (this.canOpenMenu(item)) this.menuItemId.update(id => id === item.id ? null : item.id);
  }
  closeMenuFromOutside(event: MouseEvent, origin: HTMLElement) {
    if (!origin.contains(event.target as Node)) this.menuItemId.set(null);
  }
  openSplitModal(item: any) {
    this.menuItemId.set(null);
    if (!this.canSplit(item) || this.itemUnavailable(item)) return;
    if (this.inventory.items().length >= this.slots.length) {
      this.notices.error(this.locale.t('Inventory is full; free a slot before splitting a stack'));
      return;
    }
    this.splitItemId.set(item.id);
    this.splitQuantity.set(Math.floor(Number(item.quantity) / 2));
  }
  setSplitQuantity(event: Event) {
    const value = Number((event.target as HTMLInputElement).value);
    this.splitQuantity.set(Number.isInteger(value) ? value : 0);
  }
  closeSplitModal() { this.splitItemId.set(null); }
  async confirmSplit() {
    const item = this.splitItem();
    const quantity = this.splitQuantity();
    if (!item || quantity < 1 || quantity >= Number(item.quantity)) return;
    this.closeSplitModal();
    try { await this.inventory.splitStack(item.id, quantity); }
    catch (error: any) {
      if (error?.combatActionUncertain) this.notices.error(this.locale.t('Could not complete the operation due to a connection error.'));
    }
  }
  sellFromMenu(item: any) {
    this.menuItemId.set(null);
    const vendor = this.vendor.firstVendor();
    if (vendor) this.vendor.stageSale(item.id, vendor.id);
  }
  storeFromMenu(item: any) {
    this.menuItemId.set(null);
    void this.vendor.storeFromInventory(item.id);
  }
  async useFromMenu(item: any) {
    this.menuItemId.set(null);
    try { await this.inventory.useConsumable(item.itemId, item.id); }
    catch (error: any) { this.itemActionError(error, 'Unable to use item'); }
  }
  async equipFromMenu(item: any) {
    this.menuItemId.set(null);
    const definition: any = this.itemDefinition(item);
    if (!definition?.slot) return;
    const slot = definition.slot === 'accessory' ? this.accessorySlot()
      : definition.slot === 'mainHand' && definition.secondaryHand ? this.secondaryCapableSlot(definition) : definition.slot;
    try { await this.inventory.equip(slot, item.itemId, item.id); }
    catch (error: any) { this.itemActionError(error, 'Unable to equip item'); }
  }
  private itemActionError(error: any, fallback: string) {
    this.notices.error(this.locale.t(itemActionMessage(error, fallback)));
  }
  onDragStart(ev: CdkDragStart<any>) {
    this.menuItemId.set(null);
    this.inventory.beginDrag(ev.source.data.itemId);
    this.sortError.set(null);
    document.dispatchEvent(new Event('nm:drag-start'));
  }
  onDragEnd() {
    this.inventory.endDrag();
    this.highlightedSlot.set(null);
    this.setGroundTarget(null);
    document.dispatchEvent(new Event('nm:drag-end'));
  }

  @HostListener('document:nm:drag-start')
  startDragTracking() {
    this.dragZone.runOutsideAngular(() => document.addEventListener('pointermove', this.trackDragPointer));
  }

  @HostListener('document:nm:drag-end')
  stopDragTracking() {
    document.removeEventListener('pointermove', this.trackDragPointer);
    this.highlightedSlot.set(null);
    this.setGroundTarget(null);
  }

  ngOnDestroy() { this.stopDragTracking(); if (this.sortErrorTimer) clearTimeout(this.sortErrorTimer); }

  private readonly trackDragPointer = (event: PointerEvent) => this.onPointerMove(event);

  onPointerMove(event: PointerEvent) {
    if (!this.inventory.draggedItemId()) { this.highlightedSlot.set(null); this.setGroundTarget(null); return; }
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('.inv-slot[data-slot-index]');
    const grid = document.getElementById('inventory-drop-list');
    this.highlightedSlot.set(target && grid?.contains(target) ? Number(target.dataset['slotIndex']) : null);
    this.setGroundTarget(this.groundAtPoint(event.clientX, event.clientY));
  }

  /** The "ground" is the whole map/arena/town viewport on the grind screen (never another drop list, its round buttons or an NPC talking). */
  private groundAtPoint(x: number, y: number): HTMLElement | null {
    const element = document.elementFromPoint(x, y);
    if (!element || element.closest('.cdk-drop-list, .map-buttons, app-npc-dialogue')) return null;
    return element.closest<HTMLElement>('.grind-map');
  }
  private setGroundTarget(target: HTMLElement | null) {
    if (target === this.groundTarget) return;
    this.groundTarget?.classList.remove('discard-drop-target');
    target?.classList.add('discard-drop-target');
    this.groundTarget = target;
  }

  closeDiscardModal() { this.discardItemId.set(null); }
  @HostListener('document:keydown.escape')
  onEscape() {
    this.menuItemId.set(null);
    this.closeSplitModal();
    if (this.discardItem()) this.closeDiscardModal();
  }
  async confirmDiscard() {
    const item = this.discardItem();
    if (!item || this.discarding()) return;
    // Close first: a slow or stuck request must never trap the player behind the modal.
    this.discardItemId.set(null);
    this.discarding.set(true);
    try { await this.inventory.discardStack(item.id); }
    catch (error: any) { if (!error?.combatActionUncertain) this.showInventoryError(this.locale.t(error?.error?.message ?? error?.message ?? 'Unable to discard item')); }
    finally { this.discarding.set(false); }
  }

  private slotAtPoint(x: number, y: number): number | null {
    const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('.inv-slot[data-slot-index]');
    const grid = document.getElementById('inventory-drop-list');
    if (!target || !grid?.contains(target)) return null;
    const slot = Number(target.dataset['slotIndex']);
    return Number.isInteger(slot) && slot >= 0 && slot < this.slots.length ? slot : null;
  }

  async sortInventory() {
    if (this.sorting()) return;
    this.sorting.set(true);
    this.sortError.set(null);
    try {
      await this.inventory.sortInventory(byTypeAndName(this.inventory.items(), this.catalog, row => this.itemTitle(row)));
    } catch (error: any) {
      this.showInventoryError(error?.error?.message ?? 'Unable to sort inventory');
    } finally {
      this.sorting.set(false);
    }
  }

  async dropInventory(ev: CdkDragDrop<any>) {
    const data = ev.item.data;
    try {
      if (data?.source === 'inventory') {
        const targetSlot = this.slotAtPoint(ev.dropPoint.x, ev.dropPoint.y);
        if (targetSlot !== null && data.id) {
          const target = this.item(targetSlot);
          if (target && this.vendor.isStaged(target.id)) {
            this.notices.error(this.locale.t('Remove this stack from the sale before moving it.'));
            return;
          }
          await this.inventory.moveItemToSlot(data.id, targetSlot);
        }
        else if (targetSlot === null && data.id && this.groundAtPoint(ev.dropPoint.x, ev.dropPoint.y)) {
          const stack = this.inventory.items().find(row => row.id === data.id);
          if (stack && !this.itemUnavailable(stack)) {
            if (this.itemDefinition(stack)?.questOnly) this.notices.error(this.locale.t('Quest-only items cannot be discarded'));
            else this.discardItemId.set(stack.id);
          }
        }
      } else if (data?.source === 'equipment') {
        await this.inventory.unequip(data.slot);
      } else if (data?.source === 'vendor') {
        await this.vendor.openBuy(data.stock);
      } else if (data?.source === 'warehouse' && data.id && this.vendor.selectedNpc()?.types.includes('storage')) {
        await this.vendor.transferWarehouseRow(data.id, 'withdraw');
      }
    } catch (error: any) {
      // Queued combat actions (equip/unequip) reject with a plain Error carrying the server reason.
      if (error?.name === 'TimeoutError' || error?.status === 0) this.itemActionError(error, 'Unable to move inventory item');
      else if (!error?.combatActionUncertain) this.showInventoryError(this.locale.t(error?.error?.message ?? error?.message ?? 'Unable to move inventory item'));
    } finally {
      this.onDragEnd();
    }
  }
  /** Dagger-like items: empty primary first; with a compatible one-handed primary, fill an empty secondary; otherwise swap the primary. */
  secondaryCapableSlot(definition: any): 'mainHand' | 'offHand' {
    const equipped = this.inventory.equipment();
    const main = equipped.find(x => x.slot === 'mainHand');
    if (!main || equipped.some(x => x.slot === 'offHand')) return 'mainHand';
    const mainDefinition: any = this.catalog.item(main.itemId);
    return !mainDefinition?.twoHanded && Array.isArray(mainDefinition?.allowedOffHandTypes) && mainDefinition.allowedOffHandTypes.includes(definition.weaponType) ? 'offHand' : 'mainHand';
  }
  accessorySlot() { const equipped = this.inventory.equipment(); return equipped.some(x => x.slot === 'accessoryLeft') ? 'accessoryRight' : 'accessoryLeft' }
  async doubleClick(it: any) {
    this.menuItemId.set(null);
    if(this.itemUnavailable(it))return;
    this.sortError.set(null);
    // The Storage chosen in town stays selected on the road: out there a double-click uses the item.
    if (this.vendor.settledTown() && this.vendor.selectedNpc()?.types.includes('storage')) {
      try { await this.vendor.transferWarehouseRow(it.id, 'deposit'); }
      catch (error: any) { this.showInventoryError(error?.error?.message ?? 'Unable to transfer item'); }
      return;
    }
    if (this.canUse(it)) await this.useFromMenu(it);
    else if (this.isEssence(it)) this.useEssence(it);
    else if (this.canEquip(it)) await this.equipFromMenu(it);
  }
  dragData(it: any) { return { source: 'inventory', ...it } }
}

@Component({ selector: 'app-vendor-panel', standalone: true, imports: [EssenceGlowDirective, EssenceSplitComponent, TownTeleportComponent, ItemTooltipComponent, CraftQuantityComponent, TownPlayerCardComponent, NpcPortraitComponent, CommonModule, CdkDropList, CdkDrag, CdkDragPreview, CdkDragPlaceholder, TooltipPositionDirective], templateUrl: './vendor-panel.html', host: { '[class.has-vendor-trade]': "vendor.selectedNpc()?.types.includes('vendor')" }, styleUrls: ['./vendor-panel.css', './vendor-trade.css'] , styles: [
`/* Refinement workbench: a proper RPG inventory + selected-item forge. */
.refinement-modal { width:min(900px,94vw); min-width:0; padding:22px; background:radial-gradient(ellipse at top,#292016 0,#17100b 52%,#100b08 100%); border-color:#a47a3d; }
.refinement-workbench { display:grid; grid-template-columns:minmax(230px, .85fr) minmax(300px, 1.25fr); gap:18px; align-items:start; }
.refinement-inventory,.refinement-details { min-width:0; padding:13px; border:1px solid #4c3824; border-radius:5px; background:linear-gradient(145deg,#17110c,#0e0b08); box-shadow:inset 0 0 0 1px #24190f; }
.refinement-section-heading { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:12px; padding-bottom:9px; border-bottom:1px solid #493521; color:#e1c58e; font:17px Georgia,serif; }
.refinement-section-heading small,.refinement-drag-hint { color:#9c896d; font:11px Arial,sans-serif; }
.refinement-inventory-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:6px; min-height:116px; }
.refinement-inventory-item { position:relative; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:4px; min-width:0; min-height:76px; padding:5px 3px; border:1px solid #473522; border-radius:3px; color:#cdbb9c; background:linear-gradient(145deg,#241a11,#100c08); cursor:grab; }
.refinement-inventory-item:hover { border-color:#a7834b; background:#332416; }
.refinement-inventory-item.selected { border-color:#e0b95e; box-shadow:inset 0 0 0 1px #a67c38,0 0 12px #c18b3329; background:linear-gradient(145deg,#423019,#21170e); }
.refinement-inventory-item img { width:38px; height:38px; object-fit:contain; image-rendering:pixelated; }
.refinement-inventory-item span { width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; text-align:center; font:10px Arial,sans-serif; }
.refinement-inventory-item small { position:absolute; top:3px; right:4px; color:#f2d18a; font:bold 10px Arial,sans-serif; }
.refinement-drag-hint { display:block; margin-top:10px; line-height:1.45; }
.refinement-drag-preview { width:48px; height:48px; object-fit:contain; filter:drop-shadow(0 4px 4px #0009); }
.refinement-details .refinement-summary { display:grid; grid-template-columns:1fr 1fr; gap:8px 12px; margin-bottom:14px; padding:12px; border:1px solid #4c3824; background:#0b0806; }
.refinement-details .refinement-summary strong { grid-column:1/-1; color:#f0d49b; font:20px Georgia,serif; }
.refinement-details .refinement-summary span { color:#bba786; font:12px/1.4 Arial,sans-serif; }
.refinement-details .refinement-stats { display:flex; flex-direction:column; gap:7px; margin:12px 0; padding:10px; border-left:2px solid #8d6935; background:#0d0a07; color:#cbb999; font:12px Arial,sans-serif; }
.refinement-details .refinement-stats strong { color:#e0c58e; }
.refinement-details .refinement-attempt { width:100%; min-height:42px; margin-top:10px; border:1px solid #d5ad5d; background:linear-gradient(#9c7134,#5c3b1a); color:#fff0ca; font-weight:bold; letter-spacing:.5px; }
.refinement-details .refinement-attempt:hover:not(:disabled) { filter:brightness(1.15); box-shadow:0 0 18px #b98b3a33; }
.refinement-details .refinement-result { margin:10px 0 0; color:#e8c77f; font:13px Georgia,serif; }
@media(max-width:650px) { .refinement-workbench { grid-template-columns:1fr; } .refinement-inventory-grid { grid-template-columns:repeat(5,minmax(0,1fr)); } .refinement-modal { max-height:92vh; padding:12px; } }
`, ".mailbox-attachment{display:flex;gap:6px;align-items:center;flex-wrap:wrap;color:#d9c39e;font-size:11px}.mailbox-attachment img{width:24px;height:24px;object-fit:contain}.mailbox-tabs{display:flex;gap:5px;margin:8px 0}.mailbox-tabs button{flex:1 1 auto;white-space:nowrap;font:14px Arial}.mailbox-tabs button,.mailbox-actions button,.mailbox-compose button{background:#28221b;color:#d9c39e;border:1px solid #715532;padding:6px 8px;cursor:pointer}.mailbox-tabs button.active{background:#594225;border-color:#c49a53}.mailbox-compose{display:grid;gap:8px}.mailbox-compose label{display:grid;gap:3px;color:#bfa982;font-size:12px}.mailbox-compose input,.mailbox-compose textarea{width:100%;box-sizing:border-box;background:#100e0c;color:#e5d6b8;border:1px solid #57442d;padding:7px}.mailbox-list{display:grid;gap:5px;max-height:480px;overflow:auto}.mailbox-message{border:1px solid #57442d;background:#17130f;padding:7px}.mailbox-message.unread{border-color:#c49a53}.mailbox-open{display:grid;gap:4px;width:100%;text-align:left;color:#d9c39e;background:transparent;border:0;cursor:pointer}.mailbox-open small{color:#9b8a70}.mailbox-open span{white-space:pre-wrap;overflow-wrap:anywhere}.mailbox-actions{display:flex;gap:5px;margin-top:6px}.mail-attachment-drop{display:flex;align-items:center;justify-content:center;gap:9px;min-height:72px;padding:10px;margin:4px 0 10px;border:1px dashed #8c704a;background:linear-gradient(145deg,#211a13,#100e0c);color:#bca57e;text-align:center;transition:border-color .15s,background .15s}.mail-attachment-drop p{margin:0;font-size:11px;line-height:1.45}.mail-attachment-drop img{width:36px;height:36px;object-fit:contain}.mail-attachment-drop div{display:grid;gap:4px;text-align:left;min-width:0}.mail-attachment-drop small{color:#a9987c;font-size:11px}.mail-attachment-drop button{margin-left:auto;background:transparent;border:1px solid #715532;color:#d9c39e;padding:4px 7px;cursor:pointer}.mail-attachment-drop.cdk-drop-list-receiving{border-color:#d8b66c;background:#302315;box-shadow:0 0 0 2px #c49a5344}.mail-attachment-drop.has-item{border-style:solid;border-color:#78603c}", ".mail-attachment-row{display:flex;flex-direction:column;align-items:center;gap:6px;margin:8px 0}.mail-attachment-drop{position:relative;display:grid;place-items:center;box-sizing:border-box;width:48px;height:48px;min-height:48px;padding:2px;margin:0;border:1px dashed #8c704a;background:linear-gradient(145deg,#211a13,#100e0c);transition:border-color .15s,background .15s,box-shadow .15s;overflow:visible}.mail-attachment-drop.has-item{border-style:solid;border-color:#78603c}.mail-attachment-drop.drop-hover{border-color:#e2c17b;background:#332719;box-shadow:0 0 0 2px #c49a5344,inset 0 0 20px #c49a531f}.mail-attachment-drop .mailbox-item-icon{width:100%;height:100%}.mail-attachment-drop .mailbox-item-icon img{width:38px;height:38px;object-fit:contain}.mail-attachment-drop .mailbox-item-icon b{position:absolute;right:1px;bottom:0;font:700 11px Arial;color:#fff;text-shadow:0 1px 2px #000}.mail-attachment-drop .mail-attachment-remove{position:absolute;right:-7px;top:-7px;width:18px;height:18px;padding:0;margin:0;border-radius:50%;border:1px solid #9b7a46;background:#21170e;color:#f0d7a6;font-size:14px;line-height:16px}.mail-attachment-hint{margin:0 0 4px;text-align:center;font-size:10px;color:#8f7b5e}.mailbox-message{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:'counterpart item' 'subject item';align-items:center;gap:4px 12px;width:100%;box-sizing:border-box;text-align:left;cursor:pointer;color:#d9c39e;background:#17130f;border:1px solid #57442d;padding:7px 10px;transition:border-color .14s,background .14s,box-shadow .14s}.mailbox-message:hover,.mailbox-message:focus-visible{border-color:#c49a53;background:#251b12;box-shadow:0 0 0 1px #c49a5333;outline:none}.mailbox-message.unread{border-color:#c49a53}.mailbox-message-counterpart{grid-area:counterpart;min-width:0;color:#bda780;font-size:10px;letter-spacing:.3px;overflow-wrap:anywhere}.mailbox-message-subject{grid-area:subject;min-width:0;font:15px Georgia,serif;color:#f0dfbf;overflow-wrap:anywhere}.mailbox-message-item{grid-area:item;display:flex;align-items:center;justify-content:center;min-width:36px}.mailbox-item-icon{position:relative;width:36px;height:36px;display:grid;place-items:center;flex:0 0 auto}.mailbox-item-icon img{display:block;width:32px;height:32px;object-fit:contain}.mailbox-item-icon b{position:absolute;right:-2px;bottom:-2px;min-width:12px;text-align:center;font:700 10px Arial;color:#fff;text-shadow:0 1px 2px #000}.mailbox-item-icon .item-tooltip{position:absolute}.mailbox-message-no-item{grid-area:item;color:#b99759;font-size:11px}.mailbox-modal-backdrop,.mailbox-confirm-backdrop{position:fixed;inset:0;z-index:3000;display:grid;place-items:center;padding:20px;box-sizing:border-box;background:#000b;backdrop-filter:blur(2px)}.mailbox-modal,.mailbox-confirm-modal{width:min(520px,100%);max-height:min(82vh,740px);overflow:auto;box-sizing:border-box;padding:20px;border:1px solid #9b7849;background:linear-gradient(180deg,#211710,#120e0b);color:#e5d5b9;box-shadow:0 18px 52px #000d,inset 0 0 0 1px #382719;font:13px Arial,sans-serif}.mailbox-modal-header,.mailbox-confirm-header{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid #4d3823}.mailbox-modal-header small,.mailbox-confirm-header small{display:block;color:#b99759;letter-spacing:1.8px;text-transform:uppercase}.mailbox-modal h2,.mailbox-confirm-modal h2{margin:4px 0 0;color:#f0d9a7;font:22px Georgia,serif;overflow-wrap:anywhere}.mailbox-modal-close{width:28px;height:28px;border:1px solid #5e472e;background:#17110d;color:#d9bf8e;font-size:20px;cursor:pointer}.mailbox-modal-meta{margin:0 0 10px;color:#bda780;line-height:1.45}.mailbox-modal-body{padding:12px;background:#19130e;border:1px solid #43311f;color:#e5d5b9;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.55}.mailbox-modal-attachments{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}.mailbox-modal-attachment{display:flex;align-items:center;gap:8px;min-width:0;padding:8px 10px;background:#19130e;border:1px solid #43311f;color:#e0c998}.mailbox-modal-attachment small{display:block;color:#ad997a;margin-top:3px}.mailbox-modal-actions,.mailbox-confirm-actions{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;margin-top:18px}.mailbox-modal-actions button,.mailbox-confirm-actions button{border:1px solid #765632;background:#261c12;color:#d9c39e;padding:9px 13px;font:12px Arial;cursor:pointer}.mailbox-modal-actions .primary,.mailbox-confirm-actions .primary{background:linear-gradient(#76542b,#4d351c);border-color:#c49a53;color:#fff0c9;font-weight:bold}.mailbox-modal-actions button:disabled,.mailbox-confirm-actions button:disabled{opacity:.45;cursor:not-allowed}.mailbox-delete-confirm{margin-top:12px;padding:10px;border:1px solid #8e493b;background:#24130f;color:#e5b4a2}.mailbox-delete-confirm p{margin:0 0 8px}.mailbox-error{margin-top:10px;color:#e49a88;line-height:1.4}.mailbox-confirm-summary{display:grid;gap:6px;padding:10px;background:#19130e;border:1px solid #43311f;color:#d7c29f;overflow-wrap:anywhere}.mailbox-confirm-summary strong{color:#f0d9a7}"] })
export class VendorPanel {
  readonly locale = inject(LocaleService);
  /** Only the game's own letters are translated: what a player wrote is shown as it is. */
  letterText(mail: { senderCharacterId?: string | null }, text: string): string { return mail.senderCharacterId ? text : this.locale.t(text); }
  /** What the NPC does, under its name. */
  npcTrades(types: string[]): string { return types.map(type => this.locale.t(type)).join(' / '); }
  /** The respec refusal can land below the fold of the panel: its box is scrolled into sight (the panel only, not the page). */
  @ViewChild('respecRefusal') set respecRefusal(message: ElementRef<HTMLElement> | undefined) {
    const box = message?.nativeElement.parentElement;
    if (!box) return;
    let panel = box.parentElement;
    while (panel && !(panel.scrollHeight > panel.clientHeight && /auto|scroll/.test(getComputedStyle(panel).overflowY))) panel = panel.parentElement;
    if (!panel) return;
    const hidden = box.getBoundingClientRect().bottom - Math.min(panel.getBoundingClientRect().bottom, window.innerHeight);
    if (hidden > 0) panel.scrollTop += hidden;
  }
  private readonly windows = inject(GameWindowsStore);
  private readonly router = inject(Router);
  private readonly worldView = inject(WorldViewState);
  readonly town = inject(TownStore);
  readonly openedMail = signal<any|null>(null);
  readonly mailboxDeleteConfirm = signal(false);
  readonly mailDropHovered = signal(false);
  mailAttachment(){ return this.inventory.items().find(row=>row.id===this.vendor.mailboxItemId())??null; }
  @HostListener('document:nm:drag-end') onMailboxInventoryDragEnd(){this.mailDropHovered.set(false)}
  mailboxGoldAmount(){return Number(this.vendor.mailboxGold()||0)}
  dropMailAttachment(event:CdkDragDrop<any>){
    this.mailDropHovered.set(false);
    const data=event.item.data;
    if(data?.source!=='inventory'||!data.id)return;
    const row=this.inventory.items().find(item=>item.id===data.id);
    if(!row)return;
    this.vendor.mailboxItemId.set(row.id);
  }
  dropRefinementEquipment(event:CdkDragDrop<any>){
    const data=event.item.data;
    if(data?.source!=='inventory'||!data.id)return;
    const row=this.inventory.items().find(item=>item.id===data.id);
    if(!row||this.catalog.item(row.itemId)?.type!=='equipment'||Number(row.quantity)!==1)return;
    this.vendor.selectRefinement(row.id);
  }
  refinementDragData(row:any){return {source:'inventory',...row};}
  onRefinementDragStart(row:any){this.inventory.beginDrag(row.itemId);document.dispatchEvent(new Event('nm:drag-start'));}
  onRefinementDragEnd(){this.inventory.endDrag();document.dispatchEvent(new Event('nm:drag-end'));}

  openMail(mail:any){
    this.openedMail.set(mail);this.mailboxDeleteConfirm.set(false);
    void this.vendor.openPlayerMail(mail).then(opened=>{if(opened&&this.openedMail()?.id===mail.id)this.openedMail.set(opened)});
  }
  closeMail(){this.openedMail.set(null);this.mailboxDeleteConfirm.set(false)}
  async collectOpenedMail(){
    const mail=this.openedMail();if(!mail)return;
    await this.vendor.collectPlayerMail(mail);
    const refreshed=[...this.vendor.mailboxInbox(),...this.vendor.mailboxSent()].find(row=>row.id===mail.id);
    if(refreshed)this.openedMail.set(refreshed);
  }
  requestDeleteOpenedMail(){this.mailboxDeleteConfirm.set(true)}
  async confirmDeleteOpenedMail(){
    const mail=this.openedMail();if(!mail)return;
    await this.vendor.deletePlayerMail(mail);
    if(!this.vendor.error()){this.openedMail.set(null);this.mailboxDeleteConfirm.set(false)}
  }

  readonly vendor = inject(VendorStore); readonly inventory = inject(InventoryStore); readonly catalog = inject(CatalogService); readonly character = inject(CharacterStore); private readonly accountStorageSlots = computed(() => Array.from({ length: this.character.character()?.warehouseCapacity ?? 15 }, (_, i) => i)); get storageSlots() { return this.accountStorageSlots(); } readonly slots = Array.from({ length: VENDOR_TRADE_SLOTS }, (_, i) => i);
  readonly storageDropListIds = ['storage-drop-list'];
  private lastTownMapId: string|null = null;
  constructor() {
    // GrindInfo and its Town panel stay mounted when moving directly between Towns.
    // Reload on physical map identity changes, not only component construction.
    // Angular 18 requires allowSignalWrites when an effect resets store signals.
    effect(() => {
      const c = this.character.character();
      if (!c || c.status !== 'town' || !c.currentMapId || c.currentMapId === this.lastTownMapId) return;
      this.lastTownMapId = c.currentMapId;
      this.closeMail();
      this.mailDropHovered.set(false);
      this.vendor.mailboxSendConfirm.set(false);
      this.vendor.resetForTownEntry();
      void this.vendor.load();
    }, { allowSignalWrites: true });
  }
  /** The selector was opened with the mouse: once chosen, the keys go to the conversation. */
  protected npcByPointer = false;
  /** Same as clicking the NPC in the town: the character walks up to them. */
  chooseNpc(select: HTMLSelectElement) {
    const id = select.value;
    this.vendor.selectNpc(id);
    if (this.npcByPointer) select.blur();
    const mapId = this.vendor.character.character()?.currentMapId;
    if (!id || !mapId) return;
    this.town.approachNpc(id);
    // They speak over the town, whatever page or view this panel is beside.
    this.worldView.townChoice.set({ mapId, mode: 'town' });
    void this.router.navigateByUrl('/play/grind');
  }
  stockAt(slot: number) { return this.vendor.stock().find(x => x.slotIndex === slot); }
  warehouseAt(slot:number) { return this.vendor.warehouse().find(x=>x.slotIndex===slot); }
  private storageSlotAt(x: number, y: number): number | null {
    const slot = document.elementFromPoint(x, y)?.closest<HTMLElement>('#storage-drop-list [data-storage-slot]')?.dataset['storageSlot'];
    return slot === undefined ? null : Number(slot);
  }
  sortWarehouse() { void this.vendor.sortWarehouse(byTypeAndName(this.vendor.warehouse(), this.catalog, row => this.vendor.itemName(row.itemId, row.instanceData))); }
  warehouseDragData(row:any) { return { source:'warehouse', ...row }; }
  async doubleClickWarehouse(row:any) { await this.vendor.transferWarehouseRow(row.id,'withdraw'); }
  itemTierClass(itemId: string) { const tier = Number((this.catalog.item(itemId) as any)?.tier ?? 0); return tier >= 2 && tier <= 5 ? 'tier-' + tier : ''; }
  dragData(item: VendorStockItem) { return { source: 'vendor', vendorId: this.vendor.selectedNpcId(), itemId: item.itemId, stock: item }; }
  shouldHighlightDropTarget() {
    return this.inventory.draggedItemId() !== null && !!this.vendor.selectedNpc()?.types.some(type=>type==='vendor'||type==='storage');
  }
  onVendorDragStart(item: { itemId: string }) {
    openBagForDrop(this.windows);
    this.inventory.beginDrag(item.itemId);
    document.dispatchEvent(new Event('nm:drag-start'));
  }
  onVendorDragEnd() {
    this.inventory.endDrag();
    document.dispatchEvent(new Event('nm:drag-end'));
  }
  dropSale(ev: CdkDragDrop<any>) {
    const data = ev.item.data;
    if (data?.source === 'inventory' && data.id) this.vendor.stageSale(data.id);
    this.onVendorDragEnd();
  }
  drop(ev: CdkDragDrop<any>) {
    const data = ev.item.data;
    if (data?.source === 'inventory') { if (this.vendor.selectedNpc()?.types.includes('storage') && data.id) void this.vendor.transferWarehouseRow(data.id,'deposit');  }
    else if (data?.source === 'warehouse' && data.id) {
      const slot = this.storageSlotAt(ev.dropPoint.x, ev.dropPoint.y);
      if (slot !== null && slot !== data.slotIndex) void this.vendor.moveWarehouseRow(data.id, slot);
    }
    this.inventory.endDrag();
    document.dispatchEvent(new Event('nm:drag-end'));
  }
}

@Component({ selector: 'app-battle-progress', standalone: true, imports: [CommonModule], templateUrl: './battle-progress.html', styleUrl: './battle-progress.css' })
export class BattleProgress { @Input() entry!: any; readonly locale = inject(LocaleService); readonly now = inject(UiClockService).now; progress() { const s = Date.parse(this.entry.startAt), e = Date.parse(this.entry.endAt); return Math.max(0, Math.min(100, (this.now() - s) / Math.max(1, e - s) * 100)) } remaining() { const sec = Math.max(0, Math.ceil((Date.parse(this.entry.endAt) - this.now()) / 1000)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') } }

@Component({ selector: 'app-grind-info', standalone: true, imports: [HungerHelpComponent, SkillTooltipComponent, CommonModule, CdkTrapFocus, CombatTimersComponent, BattleProgress, VendorPanel, TooltipPositionDirective, BattleHitFeedbackDirective, SharedBattlePanelComponent, FollowLogDirective, CombatantPortraitComponent, CombatantDetailsComponent, MonsterViewerComponent, CharacterViewerComponent, ElementBadgeComponent], templateUrl: './grind-info.html', styleUrl: './grind-info.css', styles:[`.foe-mana{height:8px;background:#10131c;border:1px solid #294c70;margin-top:3px}.foe-mana i{display:block;height:100%;background:#3e91df}.mana-label{margin-top:5px}.status-icons,.skill-icons{display:flex;gap:5px;flex-wrap:wrap}.status-icon,.monster-skill-icon{position:relative;width:34px;height:34px;display:grid;place-items:center}.status-icon img,.monster-skill-icon img{width:30px;height:30px;object-fit:contain}.status-icon .status-tooltip,.monster-skill-icon .skill-tooltip{display:none;position:absolute;z-index:100;bottom:calc(100% + 7px);left:0;min-width:180px;max-width:260px;padding:8px;background:#120d09;border:1px solid #80613a;box-shadow:0 4px 14px #000;color:#c9b79a;white-space:normal;pointer-events:none;text-align:left}.monster-skill-icon:hover .skill-tooltip,.monster-skill-icon:focus .skill-tooltip,.monster-skill-icon:focus-within .skill-tooltip{display:flex;flex-direction:column;gap:4px}.status-tooltip strong,.skill-tooltip b{color:#e1cfad;font:15px Georgia}.status-tooltip small,.skill-tooltip small{font:12px Arial;line-height:1.3}.status-icon b{position:absolute;right:-3px;bottom:-3px;font-size:10px}`] })
export class GrindInfo {
  readonly timers = inject(CombatTimersService);
  readonly party = inject(PartyStore);
  sharedBattleActive(){return isSharedBattleCurrent(this.party.battle(),this.now());}
  isGathering(){return this.character.character()?.lastGrindStance==='gathering' && !this.character.character()?.travelIntent;}
  recentFleeNotice(){const c:any=this.character.character();const raw=c?.encounterCycle?.lastFleeSuccessAt??c?.travelIntent?.lastFleeSuccessAt;const at=Date.parse(String(raw??''));const now=Date.now();return Number.isFinite(at)&&at<=now&&now-at<5000;}

  readonly battle = inject(BattleStore);
  readonly character = inject(CharacterStore);
  private readonly pictures = inject(MonsterPictureService);
  /** 3D foe (tools/monster-assets) posed from the battle log every frame. */
  readonly foePose = (nowMs: number) => { const b: any = this.battle.active(); return monsterAnimationState(b, nowMs, monsterAttackStyle(this.foeManifest()[monsterManifestKey(String(b?.monsterId ?? ''))])); };
  /** The foe whose model is on screen: until it is ready the previous one is hidden. */
  readonly foe3dReady = signal<string | null>(null);
  /** Monsters drawn as a regular character in gear (manifest rig 'char', e.g. the Bandit). */
  readonly foeManifest = signal<Record<string, MonsterManifestEntry>>({});
  private readonly foeManifestLoad = loadMonsterManifest().then((m) => this.foeManifest.set(m));
  foeCharacter(monsterId: string) { const e = this.foeManifest()[monsterManifestKey(monsterId)]; return e?.rig === 'char' ? e.character ?? null : null; }
  readonly foeCharacterPose = (nowMs: number) => monsterAsCharacterState(monsterAnimationState(this.battle.active() as any, nowMs), nowMs);
  readonly inventory = inject(InventoryStore);
  readonly catalog = inject(CatalogService); readonly vendor = inject(VendorStore);
  private readonly api = inject(ApiService);
  private readonly gameAudio = inject(GameAudioService);
  readonly locale = inject(LocaleService);
  readonly now = inject(UiClockService).now;
  readonly savingTown = signal(false);
  readonly townSaveError = signal<string|null>(null);

  isCurrentTownSaved(){const c=this.character.character();return !!c&&c.status==='town'&&c.currentMapId===c.savedTownMapId;}
  async saveTown(){
    const c=this.character.character();
    if(!c||c.status!=='town'||this.savingTown()||this.isCurrentTownSaved())return;
    this.savingTown.set(true);this.townSaveError.set(null);
    try{const result=await this.api.post<any>('/maps/save-town',{}).toPromise();if(result?.character)this.character.applyPatch(result.character);else if(result?.savedTownMapId)this.character.applyPatch({savedTownMapId:result.savedTownMapId});this.gameAudio.play('saveTown');}
    catch(error:any){this.townSaveError.set(error?.error?.message??'Unable to save this Town');}
    finally{this.savingTown.set(false);}
  }

  readonly recentDefeat = computed(() => {
    const death = this.battle.death()?.deathLog;
    if (!death?.respawnTownId || death.xpLoss === undefined) return null;
    if (death.respawnTownId !== this.character.character()?.currentMapId || this.now() - Date.parse(death.timestamp) > 20_000) return null;
    return { xp: death.xpLoss, town: this.catalog.maps().find(map => map.id === death.respawnTownId)?.name ?? this.locale.t('Saved town') };
  });

  readonly earlyHunt = computed(() => {
    const c = this.character.character();
    return c?.currentMapId === FIRST_HUNT_MAP && c.level === 1 && c.lastGrindStance !== 'gathering' && !this.battle.lastResolved();
  });

  stateLabel() { const b = this.battle.active(); if (this.battle.state() === 'reconnecting') return 'RECONNECTING'; if (b && this.isSearching(b)) return 'SEARCHING'; return b ? 'ACTIVE' : 'IDLE' }
  isSearching(entry: any) { return Date.now() < Date.parse(entry.startAt) }
  searchEntry(entry: any) { return { startAt: entry.log?.searchStartAt ?? new Date(Date.parse(entry.startAt) - 2000).toISOString(), endAt: entry.startAt } }
  monsterSnapshot(entry: any) { return (entry.log as any)?.header?.monsterSnapshot ?? {} }
  monsterStatusEffects(entry: any) {
    const now=this.now(); const start=Date.parse(entry.startAt); const tick=battleTickAt(entry,now); if(tick===null||now<start||now>=Date.parse(entry.endAt)) return [];
    const active=projectStatusTimeline(this.monsterSnapshot(entry).statusEffects, this.events(entry), 'monster', tick);
    return [...active.entries()].map(([id,stacks])=>{
      const def:any=this.catalog.statusEffect(id)??{name:id,maxStacks:1};
      const expiresAtTick=Math.max(...stacks.map(x=>Number(x.expiresAtTick??tick)));
      const remaining=Number.isFinite(expiresAtTick)?Math.max(0,expiresAtTick-tick):Number.POSITIVE_INFINITY;
            const remainingLabel=Number.isFinite(remaining)?this.locale.fill('{n}s remaining', {n: remaining}):this.locale.t('Until removed');
      return {id,type:id,stacks:stacks.length,expiresAtTick,maxStacks:Number(def.maxStacks??1),remaining,name:String(def.name??id.replace(/_/g,' ')),tooltip:`${String(def.name??id)} · ${stacks.length}/${Number(def.maxStacks??1)} · ${remainingLabel}${def.description?' · '+def.description:''}`};
    }).filter(x=>x.stacks>0&&x.remaining>0);
  }
  trackMonsterStatusEffect(_index: number, effect: { id: string }) { return effect.id; }
  monsterSp(entry:any){return Number(this.lastEvent(entry)?.spRemaining?.monster??this.monsterSnapshot(entry).sp??0)}
  monsterMaxSp(entry:any){return Number(this.monsterSnapshot(entry).maxSp??0)}
  monsterSkills(entry:any){return monsterSkillIds(this.monster(entry.monsterId)).map(id=>this.catalog.skills().find((s:any)=>s.id===id)).filter(Boolean)}
  skillTooltip(skill:any){const range=skillRangeLabel(skill);return String(skill.description??`${skill.name} · ${Number(skill.spCost??0)} SP · ${Number(skill.baseCastTicks??0)} cast ticks · ${Number(skill.cooldownTicks??0)} cooldown · ${skill.effect?.type??''}`)+(range?' · '+this.locale.fill('Range: {range}',{range}):'')}
  skillIcon(skill:any){return '/assets/ui/skill-icons/'+skill.id+'.svg'}
  monsterStats(entry: any) { return combatantStatRows({ ...this.monster(entry.monsterId), ...this.monsterSnapshot(entry) }); }

  isTown() { const c = this.character.character(); return !!c && c.status === 'town' && !c.travelIntent && !c.pendingMapTransition }
  activeGambitTitle() { return this.character.character()?.activeGambitPageId ? 'Configured' : 'Not configured' }
  xpText() { const c = this.character.character(); return c ? `${c.xp} / ${c.xpToNext}` : '—' }
  monster(id: string) { return this.catalog.monster(id) }
  consumableItems() { return this.inventory.items().filter(x => this.catalog.item(x.itemId)?.type === 'consumable').slice(0, 3) } displayQuantity(it: any) { return Number(it.quantity ?? 0) }
  elapsedTicks(entry: any) { const tick = battleTickAt(entry,this.now()); if(tick===null)return -1; const start=Date.parse(entry.startAt); const tickMs=battleTickDurationMs(entry); const duration=Number(entry.log?.durationTicks ?? (tickMs ? Math.ceil((Date.parse(entry.endAt)-start)/tickMs) : 0)); return Math.max(0,Math.min(duration,tick)); }
  events(entry: any) { return Array.isArray(entry.log?.events) ? entry.log.events : [] }
  lastEvent(entry: any) { const tick = this.elapsedTicks(entry); let state = entry.log?.header?.characterSnapshot && { tick: -1, hpRemaining: { character: Number(entry.log.header.characterSnapshot.hp ?? 0), monster: Number(entry.log.header.monsterSnapshot?.hp ?? 0) } }; for (const e of this.events(entry)) { if (Number(e.tick ?? 0) <= tick) state = e; else break } return state }
  characterHp(entry: any) { return Number(this.lastEvent(entry)?.hpRemaining?.character ?? entry.hpAfter ?? 0) }
  monsterHp(entry: any) { return Number(this.lastEvent(entry)?.hpRemaining?.monster ?? entry.log?.header?.monsterSnapshot?.hp ?? 0) }
  characterMaxHp(entry: any) { return Number(entry.log?.header?.characterSnapshot?.maxHp ?? 0) }
  monsterMaxHp(entry: any) { return Number(entry.log?.header?.monsterSnapshot?.maxHp ?? entry.log?.header?.monsterSnapshot?.hp ?? 0) }
  monsterLevel(entry: any) { return Number(this.monsterSnapshot(entry).level ?? 0) }
  percent(v: number, max: number) { return max > 0 ? Math.max(0, Math.min(100, v / max * 100)) : 0 }
  recentEvents(entry: any) { const tick = this.elapsedTicks(entry); return this.events(entry).filter((e: any) => visibleBattleEvent(e) && Number(e.tick ?? 0) <= tick) }
  eventTone = battleEventTone;
  eventText(e: any) {
    const player = this.character.character()?.name ?? 'Character';
    const entry: any = this.battle.active();
    const names = { character: player, monster: this.monster(entry?.monsterId ?? '')?.name ?? 'Monster', raid: entry && this.raider(entry)?.name };
    const nameOf = (side: string, id?: string) => battleSideName(side, { ...names, servant: servantLabel(entry && this.events(entry), id, () => player, this.catalog, this.locale) });
    return battleEventText(e, nameOf(e.actor, e.actorId), nameOf(e.target, e.targetIds?.[0]),
      (id, kind) => String(kind === 'item' ? this.catalog.itemName(id) : kind === 'status' ? this.catalog.statusEffect(id)?.name ?? id.replace(/_/g, ' ') : this.catalog.skills().find((s: any) => s.id === id)?.name ?? id.replace(/_/g, ' ')), this.locale.locale(), e.actor === 'character');
  }
  /** Whether that monster has already got away at this point of the replay. */
  escaped(entry: any, side: 'monster' | 'raid') { const tick = this.elapsedTicks(entry); return this.events(entry).some((e: any) => e.action === 'flee_success' && e.actor === side && Number(e.tick ?? 0) <= tick); }
  /** Second monster of a raid with its HP at this tick, or null when the main one fights alone. */
  raider(entry: any) {
    const header = entry.log?.header, id = header?.raidMonsterId, snapshot = header?.raidSnapshot;
    if (!id || !snapshot) return null;
    const hp = Number(this.lastEvent(entry)?.hpRemaining?.raid ?? snapshot.hp ?? 0), maxHp = Number(snapshot.maxHp ?? snapshot.hp ?? 0);
    return { id: String(id), name: raiderName(this.monster(id)?.name ?? String(id), this.monster(entry.monsterId)?.name), element: this.monster(String(id))?.element, level: Number(snapshot.level ?? 0), hp, maxHp, src: this.pictures.url(String(id)), stats: combatantStatRows({ ...this.monster(id), ...snapshot }), drops: this.monsterDrops({ monsterId: id }) };
  }
  monsterDrops(entry: any) { return (this.monster(entry.monsterId)?.drops ?? []).map((drop: any) => ({ ...drop, name: this.catalog.itemName(drop.itemId), percent: Number(drop.chance) * 100 })); }
  sessionDrops() { return this.battle.sessionDrops() }
  sessionDropName(it: any) { return this.catalog.itemName(it.itemId, it.instanceData) }
  sessionDropIcon(it: any) { return this.catalog.itemIcon(it.itemId) }
  // Every food digests for the same duration, so the most recent entry always carries the
  // latest digestUntil. That makes the pruned diet length and the authoritative hungry flag
  // the same fact, and the label stays identical to what the slots render.
  foodLabel() { const count = this.character.character()?.diet?.length ?? 0; return count <= 0 ? 'HUNGRY' : count === 1 ? 'FED' : count === 2 ? 'SATISFIED' : 'FULL' }
}
