import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, HostListener, InjectionToken, Injector, NgZone, OnDestroy, ViewChild, ViewEncapsulation, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { teleportActivityOf, teleportStartedAtMs } from '../../../core/party-projection';
import type { VisibleEquipment } from '@nanommo/shared';
import { soulCount, visibleEssence, type EssenceItem, wornStatuses } from '@nanommo/shared';
import { BattleStore, CharacterStore, InventoryStore } from '../../../core/game.store';
import { CatalogService } from '../../../core/catalog.service';
import { LevelUpStore } from '../../../core/level-up.store';
import { LocaleService } from '../../../core/locale.service';
import { PartyStore } from '../../../core/party.store';
import { ServerClockService } from '../../../core/server-clock.service';
import { isWebglAvailable } from '../../../shared/character-viewer/appearance-catalog';
import { loadMonsterManifest, monsterAttackStyle, monsterManifestKey, type MonsterManifestEntry } from '../../../shared/monster-viewer/monster-model';
import { portraitEquipment, portraitHandTypes, portraitRefinement } from '../character-portrait';
import { ArenaFeedbackOwner } from './arena-feedback-owner.service';
import { ArenaMonsterWarmup } from './arena-monster-warmup.service';
import { arenaMapFade, nextMapChange, settleMapChange, type ArenaMapChange } from './arena-map-fade';
import { arenaRegionOf } from './arena-region';
import { ARENA_ZOOM_STEP, ARENA_CAMERA_PITCH_DEG, arenaFocusOrder, arenaFocusSlot, clampOrbit } from './arena-camera';
import { STADIUM_PITCH_DEG } from './stadium/stadium-camera';
import { GameAudioService } from '../../../shared/game-audio.service';
import { ArenaSceneSource, type ArenaResolvedEntry, type ArenaSourceInputs } from './arena-scene-source';
import type { ArenaFrameInput, ArenaRuntimeHandle, ArenaRuntimeInit } from './arena-runtime';
import type { ArenaBattleOptions, ArenaCharacterLook } from './arena.types';
import { arenaLook } from './arena-battle';
import { FLEE_CAST_ID, castBarFill } from './arena-actions';
import { placeNumber, stackHud, NUMBER_HOLD_MS, type PlacedHud, type PlacedNumber } from './arena-number-layout';
import { ArenaCameraPreference } from './arena-camera-preference.service';
import { GambitCardBarComponent } from './gambit-cards/gambit-card-bar.component';
import { ArenaPassersComponent } from './passers/arena-passers.component';
import { GrindSpeech } from './grind-speech';
import { servantName } from '../../../shared/servants';

export interface ArenaSpectatorSource {
  now(): number;
  frame(nowMs: number): ArenaFrameInput | null;
  /** Speech bubbles over the fighters (tournament): lines, and owners' chat messages. */
  speech?(nowMs: number): ReadonlyArray<ArenaSpeechBubble>;
}

export interface ArenaSpeechBubble { id: string; actorId: string; text: string; kind: 'line' | 'chat' }

/** A bubble's centre stays this far from the stage's sides; it sits this far above the head anchor (over the name). */
const SPEECH_EDGE_PX = 112;
const SPEECH_ABOVE_PX = 46;

export interface ArenaSceneEnv {
  webglAvailable: () => boolean;
  /** three.js and the runtime load only when the arena is first shown. */
  createRuntime: (host: HTMLElement, init: ArenaRuntimeInit) => Promise<ArenaRuntimeHandle>;
}
export const ARENA_SCENE_ENV = new InjectionToken<ArenaSceneEnv>('ARENA_SCENE_ENV', {
  providedIn: 'root',
  factory: () => ({ webglAvailable: isWebglAvailable, createRuntime: async (host, init) => (await import('./arena-runtime')).createArenaRuntime(host, init) }),
});

/** HUD refresh rate (positions follow the 3D anchors; the canvas itself runs at the display rate). */
const HUD_MS = 33;
/** One wheel notch of zoom (0…1), and the zoom a focus key brings at least. */
const ZOOM_STEP = ARENA_ZOOM_STEP;
const FOCUS_ZOOM = 0.6;
/** A press that moves less than this is a click (follow the fighter under it), not an orbit drag. */
const CLICK_SLOP_PX = 5;
/** Click target round a fighter's head anchor (CSS px): the body hangs below it. */
const PICK_HALF_WIDTH_PX = 36, PICK_ABOVE_PX = 24, PICK_BELOW_PX = 140;
/** Degrees the camera turns per pixel dragged. */
const ORBIT_DEG_PER_PX = 0.35;
/** A key typed into a field (chat, search) is text, not a camera command. */
const typing = (target: EventTarget | null): boolean => target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/**
 * The battle arena view of the world panel: hosts the three.js runtime and an HTML
 * HUD over it (names, HP/SP/cast bars, floating numbers, the party-wipe fade). It
 * owns the floating numbers and hit flashes while it is shown (ArenaFeedbackOwner).
 */
@Component({
  selector: 'app-arena-scene', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [GambitCardBarComponent, ArenaPassersComponent],
  templateUrl: './arena-scene.component.html', styleUrl: './arena-scene.component.css',
  // The HUD is written straight to the DOM (no change detection at 30 Hz), so its styles cannot be
  // emulated-encapsulated: every selector is scoped under `app-arena-scene` instead.
  encapsulation: ViewEncapsulation.None,
})
export class ArenaSceneComponent implements AfterViewInit, OnDestroy {
  readonly active = input(false);
  /** Pixels at the bottom covered by the chat. */
  readonly bottomInset = input(0);
  readonly mapId = input<string | null>(null);
  readonly spectator = input<ArenaSpectatorSource | null>(null);
  readonly focusChanged = output<string | null>();
  @ViewChild('stage', { static: true }) stage!: ElementRef<HTMLElement>;
  @ViewChild('hudLayer', { static: true }) hudLayer!: ElementRef<HTMLElement>;
  @ViewChild('wipe', { static: true }) wipe!: ElementRef<HTMLElement>;
  @ViewChild('flash', { static: true }) flash!: ElementRef<HTMLElement>;
  /** The player's gambit cards (HUD slot, bottom left): painted with the HUD. */
  @ViewChild(ArenaPassersComponent) passers?: Pick<ArenaPassersComponent, 'paint' | 'pick'>;
  protected readonly passersRuntime = signal<ArenaRuntimeHandle | null>(null);
  @ViewChild('cards', { static: true }) cards?: Pick<GambitCardBarComponent, 'paint'>;

  readonly failed = signal(false);
  private readonly hudViews = new Map<string, HudView>();
  /** Floating numbers on screen, by feedback key (each removes itself when its animation ends). */
  private readonly announcedNumbers = new Set<string>();
  private readonly shownNumbers = new Map<string, { element: HTMLElement; timer: ReturnType<typeof setTimeout> }>();
  /** Start spots of the numbers that just appeared, so the next ones do not overlap them. */
  private placedNumbers: PlacedNumber[] = [];
  readonly locale = inject(LocaleService);
  private readonly levelUps = inject(LevelUpStore).happened$.subscribe(({ characterId, level }) => {
    if (!this.spectator()) this.runtime?.levelUp?.(characterId, this.locale.t('Level {n}').replace('{n}', String(level)));
  });

  /** The player's camera: zoom 0 (automatic frame) … 1 (close shot), on `focusId` (null: their own character). */
  private zoom = 0;
  private focusId: string | null = null;
  /** The player's orbit round the centred fighter (click and drag); the broadcast camera at 0 / the default pitch. */
  private yawDeg = 0;
  private pitchDeg = ARENA_CAMERA_PITCH_DEG;
  private orbitDrag: { id: number; x: number; y: number; startX: number; startY: number } | null = null;
  /** Automatic camera or follow a character: the player's choice, kept for the next battles. */
  readonly cameraPrefs = inject(ArenaCameraPreference);
  private announcedDefault = false;
  private readonly env = inject(ARENA_SCENE_ENV);
  private readonly injector = inject(Injector);
  private get character() { return this.injector.get(CharacterStore); }
  private get inventory() { return this.injector.get(InventoryStore); }
  private get battles() { return this.injector.get(BattleStore); }
  private get party() { return this.injector.get(PartyStore); }
  private get catalog() { return this.injector.get(CatalogService); }
  private get clock() { return this.injector.get(ServerClockService); }
  private get owner() { return this.injector.get(ArenaFeedbackOwner); }
  private get warmup() { return this.injector.get(ArenaMonsterWarmup); }
  private readonly zone = inject(NgZone);
  private runtime: ArenaRuntimeHandle | null = null;
  private wasActive = false;
  private manifest: Record<string, MonsterManifestEntry> = {};
  private readonly battleOptions: ArenaBattleOptions = {
    monsterStyle: (id) => monsterAttackStyle(this.manifest[monsterManifestKey(id)]),
    handTypes: (equipment) => portraitHandTypes(rows(equipment), (id) => this.catalog.item(id) as { weaponType?: string } | undefined),
  };
  private readonly source = new ArenaSceneSource(this.battleOptions);
  /** The party members' looks, converted once per party snapshot (the frame loop reads them 60 times a second). */
  private memberLooksOf: { members: unknown; looks: Record<string, ArenaCharacterLook | null> } | null = null;
  private latest: ArenaFrameInput | null = null;
  private latestAtMs = 0;
  private hudTimer: ReturnType<typeof setInterval> | null = null;
  private gatherAtMs: number | null = null;
  private lastCycle: number | null = null;
  private lastCycleMapId: string | null = null;
  /** The last map change (white fade, scene swapped at the peak) and the map seen before any change. */
  private mapChange: ArenaMapChange | null = null;
  private seenMapId: string | null = null;
  private shared: { id: string; atMs: number } | null = null;
  /**
   * Recently resolved solo entries (a flee or cancellation cuts the cached battle short). Read from the
   * store, which updates it with the queue in one handler: a frame never sees an entry gone from the queue
   * whose resolution is not known yet (the arena would take it for a deleted battle).
   */
  private readonly resolved = computed<ArenaResolvedEntry[]>(() => this.battles.recentResolved().map((r) => ({ entryId: r.entryId, cancelledAt: r.cancelledAt ?? null, cancellationReason: r.cancellationReason ?? null })));
  private destroyed = false;

  constructor() {
    // A completed gather (the cycle index grows on the same map): the viewing character kneels.
    // Entering a map also starts a new cycle (map.service), which is not a gather.
    effect(() => {
      if (this.spectator()) return;
      const c = this.character.character();
      const cycle = Number(c?.gatheringCycle?.cycleIndex);
      if (!Number.isFinite(cycle)) return;
      const mapId = c?.currentMapId ?? null;
      if (this.lastCycle !== null && cycle > this.lastCycle && mapId === this.lastCycleMapId) this.gatherAtMs = this.clock.now();
      this.lastCycle = cycle;
      this.lastCycleMapId = mapId;
    });
    // A map change fades the arena to white and swaps the scene at the peak.
    effect(() => {
      if (this.spectator()) return;
      const mapId = this.mapId() ?? this.character.character()?.currentMapId ?? null;
      if (!mapId) return;
      untracked(() => {
        const shown = this.mapChange ? this.mapChange.toMapId : this.seenMapId;
        if (shown === mapId) return;
        if (this.seenMapId === null) { this.seenMapId = mapId; return; }
        this.mapChange = nextMapChange(this.mapChange, mapId, this.clock.now(), this.seenMapId);
      });
    });
    // Party battles are only known once created: remember when this client first saw each one.
    effect(() => {
      if (this.spectator()) return;
      const battle = this.party.battle();
      if (battle && battle.id !== this.shared?.id) this.shared = { id: battle.id, atMs: Math.max(this.clock.now(), Date.parse(battle.startAt)) };
    });
    effect(() => {
      const active = this.active();
      untracked(() => this.setActive(active));
    });
    effect(() => { const inset = this.bottomInset(); this.runtime?.setBottomInset?.(inset); });
    // Camera mode: automatic frames the hottest action; follow centres one fighter (by default the player's own
    // character, in the tournament the first fighter) until a key or a click picks another.
    effect(() => {
      const mode = this.cameraPrefs.mode();
      untracked(() => {
        this.announcedDefault = false;
        if (mode === 'auto') {
          this.focusId = null;
          this.zoom = 0;
          this.yawDeg = 0;
          this.pitchDeg = this.restingPitch();
          this.focusChanged.emit(null);
        } else {
          this.zoom = Math.max(this.zoom, FOCUS_ZOOM);
          this.focusChanged.emit(this.focusId ?? this.defaultFollowId());
        }
        this.pushView();
      });
    });
    // The species the player can meet soon: textures uploaded and shaders linked before they appear.
    effect(() => {
      if (this.spectator()) return;
      const ids = this.warmup.wanted();
      untracked(() => { const runtime = this.runtime; if (runtime && !this.failed()) this.zone.runOutsideAngular(() => void runtime.warmMonsters(ids)); });
    });

  }

  async ngAfterViewInit(): Promise<void> {
    const spectator = this.spectator();
    if (!spectator) void loadMonsterManifest().then((m) => { this.manifest = m; });
    if (!this.env.webglAvailable()) { this.failed.set(true); return; }
    try {
      const runtime = await this.zone.runOutsideAngular(() => this.env.createRuntime(this.stage.nativeElement, {
        assetBase: '/assets/character/', stadium: !!spectator, onContextLost: () => this.contextLost(),
        now: spectator ? () => spectator.now() : () => this.clock.now(),
      }));
      if (this.destroyed) { runtime.dispose(); return; }
      this.runtime = runtime;
      this.passersRuntime.set(runtime);
      runtime.setBottomInset?.(untracked(this.bottomInset));
      runtime.setSource(now => {
        this.latestAtMs = now;
        this.latest = spectator ? spectator.frame(now) : this.source.build(this.inputs(now));
        // Following in the tournament starts on its first fighter, known once the first frame is drawn.
        if (spectator && !this.announcedDefault && this.cameraPrefs.mode() === 'follow' && !this.focusId) {
          const id = this.defaultFollowId();
          if (id) { this.announcedDefault = true; this.zone.run(() => this.focusChanged.emit(id)); }
        }
        return this.latest;
      });
      if (spectator) { this.pitchDeg = this.restingPitch(); this.pushView(); }
      this.setActive(this.active());
      if (!spectator) void runtime.warmMonsters(untracked(() => this.warmup.wanted()));
    } catch {
      this.failed.set(true);
    }
  }

  /** Wheel over the arena: zoom in (up) / out (down); all the way out goes back to the automatic frame. */
  onWheel(event: WheelEvent): void {
    if (!this.runtime || !event.deltaY) return;
    event.preventDefault();
    const follow = this.cameraPrefs.mode() === 'follow';
    // Following someone never zooms all the way out (that is the automatic camera's job).
    this.zoom = Math.max(follow ? ZOOM_STEP : 0, Math.min(1, this.zoom + (event.deltaY < 0 ? 1 : -1) * ZOOM_STEP));
    if (this.zoom === 0) {
      this.focusId = null;
      this.yawDeg = 0;
      this.pitchDeg = this.restingPitch();
      this.focusChanged.emit(null);
    }
    this.pushView();
  }

  /** Click and drag over the arena: turn the camera round the centred fighter (centring the player first). */
  onPointerDown(event: PointerEvent): void {
    if (!this.runtime || event.button !== 0) return;
    event.stopPropagation();
    this.orbitDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY };
    try { (event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId); } catch { /* a synthetic pointer cannot be captured */ }
  }

  onPointerMove(event: PointerEvent): void {
    const drag = this.orbitDrag;
    if (!drag || drag.id !== event.pointerId) return;
    const orbit = clampOrbit(this.yawDeg - (event.clientX - drag.x) * ORBIT_DEG_PER_PX, this.pitchDeg + (event.clientY - drag.y) * ORBIT_DEG_PER_PX);
    drag.x = event.clientX; drag.y = event.clientY;
    this.yawDeg = orbit.yawDeg; this.pitchDeg = orbit.pitchDeg;
    this.pushView();
  }

  onPointerUp(event: PointerEvent): void {
    const drag = this.orbitDrag;
    if (drag?.id !== event.pointerId) return;
    this.orbitDrag = null;
    // A click (no drag) on a fighter follows that fighter; on somebody running by behind them, opens their card.
    if (event.type !== 'pointerup' || Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > CLICK_SLOP_PX) return;
    const id = this.fighterAt(event.clientX, event.clientY);
    if (id) { this.follow(id); return; }
    const stage = this.stage.nativeElement.getBoundingClientRect();
    this.passers?.pick(event.clientX - stage.left, event.clientY - stage.top);
  }

  /** The fighter drawn under a point of the stage (by the head anchors the HUD uses), if any. */
  private fighterAt(clientX: number, clientY: number): string | null {
    const runtime = this.runtime;
    if (!runtime) return null;
    const rect = this.stage.nativeElement.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    const living = new Set((this.latest?.scene.frame.actors ?? []).filter((a) => a.deadAtMs === null && !a.fleeing).map((a) => a.id));
    let best: string | null = null, bestDistance = Infinity;
    for (const [id, anchor] of runtime.screenAnchors()) {
      if (!anchor.visible || !living.has(id)) continue;
      // The anchor sits over the head: the body hangs below it.
      const dx = Math.abs(x - anchor.x), dy = y - anchor.y;
      if (dx > PICK_HALF_WIDTH_PX || dy < -PICK_ABOVE_PX || dy > PICK_BELOW_PX) continue;
      const distance = Math.hypot(dx, dy - PICK_BELOW_PX / 2);
      if (distance < bestDistance) { bestDistance = distance; best = id; }
    }
    return best;
  }

  /** Follow a fighter: switches the camera to "follow character". */
  private follow(id: string): void {
    this.focusId = id;
    this.zoom = Math.max(this.zoom, FOCUS_ZOOM);
    if (this.cameraPrefs.mode() !== 'follow') this.cameraPrefs.set('follow');
    this.focusChanged.emit(id);
    this.pushView();
  }

  /** Whom "follow character" starts on: the player's own character, or the tournament's first fighter. */
  private defaultFollowId(): string | null {
    if (this.spectator()) return this.latest?.scene.frame.actors.find((a) => a.deadAtMs === null)?.id ?? null;
    return this.character.character()?.id ?? null;
  }

  /** 1…9, 0, -, =, [, ], \\ and Numpad1…5: centre on the 1st…20th living fighter (never while typing). */
  @HostListener('window:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (!this.runtime || !this.active() || event.ctrlKey || event.altKey || event.metaKey || typing(event.target)) return;
    const slot = arenaFocusSlot(event);
    if (slot === null) return;
    const actors = this.latest?.scene.frame.actors ?? [];
    const team = (id: string) => this.latest?.visuals.get(id)?.team ?? 'a';
    const id = arenaFocusOrder(actors.map((a) => ({ id: a.id, team: team(a.id), deadAtMs: a.deadAtMs, fleeing: a.fleeing })))[slot];
    if (!id) return;
    event.preventDefault();
    this.follow(id);
  }

  /** The automatic camera's pitch: the tournament is seen from higher up than a hunt. */
  private restingPitch(): number { return this.spectator() ? STADIUM_PITCH_DEG : ARENA_CAMERA_PITCH_DEG; }

  private pushView(): void {
    const firstLiving = this.spectator() ? this.latest?.scene.frame.actors.find(a => a.deadAtMs === null)?.id ?? '' : null;
    this.runtime?.setView({ focusId: this.focusId, selfId: firstLiving ?? this.character.character()?.id ?? 'self', zoom: this.zoom, yawDeg: this.yawDeg, pitchDeg: this.pitchDeg, mode: this.cameraPrefs.mode() });
  }

  /** The GPU dropped the arena: show the message and hand the numbers back to the side panels. */
  private contextLost(): void {
    this.failed.set(true);
    this.setActive(false);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.levelUps.unsubscribe();
    this.setActive(false);
    this.runtime?.dispose();
    this.clearNumbers();
  }

  private setActive(active: boolean): void {
    // The arena closed (another view, or gone): what it was holding stops at once.
    if (this.wasActive && !active) this.injector.get(GameAudioService).stopLoops();
    this.wasActive = active;
    const usable = active && !!this.runtime && !this.failed();
    this.runtime?.setActive(usable);
    if (!this.spectator()) this.owner.arenaVisible.set(usable);
    this.updateHudTimer(usable);
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange(): void {
    this.updateHudTimer(this.active() && !!this.runtime && !this.failed());
    if (document.hidden) {
      this.latest = null;
      this.clearNumbers();
    }
  }

  private clearNumbers(): void {
    for (const { element, timer } of this.shownNumbers.values()) {
      clearTimeout(timer);
      element.remove();
    }
    this.shownNumbers.clear();
    this.announcedNumbers.clear();
    this.placedNumbers = [];
  }

  private updateHudTimer(active: boolean): void {
    if (active && !document.hidden) {
      if (this.hudTimer === null) this.zone.runOutsideAngular(() => {
        this.hudTimer = setInterval(() => this.refreshHud(), HUD_MS);
      });
    } else if (this.hudTimer !== null) {
      clearInterval(this.hudTimer);
      this.hudTimer = null;
    }
  }

  /** Store snapshot for the frame at `now` (read outside any reactive context). */
  inputs(nowMs: number): ArenaSourceInputs {
    const c = this.character.character();
    const party = this.party.party();
    return {
      nowMs, mapId: (this.mapChange ? arenaMapFade(this.mapChange, nowMs).mapId : null) ?? this.mapId() ?? c?.currentMapId ?? null, selfId: c?.id ?? 'self',
      selfLook: this.selfLook(), selfAttackStyle: this.selfAttackStyle(),
      soloQueue: party ? [] : this.battles.queue(), resolved: this.resolved(),
      shared: party ? this.party.battle() : null,
      sharedReceivedAtMs: this.shared && this.shared.id === this.party.battle()?.id ? this.shared.atMs : null,
      nextEncounterAt: party ? this.party.nextEncounterAt() : null,
      partyIds: party ? this.party.members().map((m) => m.characterId) : [],
      memberLooks: party ? this.memberLooks() : {},
      gatherAtMs: this.gatherAtMs,
      teleportAtMs: teleportStartedAtMs(teleportActivityOf(party, c)),
    };
  }

  /** HUD positions and contents from the latest drawn frame (30 Hz), written straight to the DOM. */
  refreshHud(): void {
    // A region change holds the white until the new scene has loaded (hidden: nothing to wait for).
    if (this.mapChange?.readyAtMs === null) {
      const change = this.mapChange;
      this.mapChange = settleMapChange(change, !this.active() || !!this.runtime?.sceneryReady(arenaRegionOf(change.toMapId)), this.clock.now());
    }
    const frame = this.latest;
    if (!frame || !this.runtime || !this.active()) return;
    const anchors = this.runtime.screenAnchors();
    const now = this.latestAtMs;
    const spectator = this.spectator();
    const self = spectator ? null : this.character.character();
    const party = spectator ? null : this.party;
    const scene = frame.scene;
    const seen = new Set<string>();
    if (scene.hud) {
      const huds: PlacedHud[] = [];
      const isOwn = (id: string) => id === self?.id || (!spectator && !party?.party() && id === 'character');
      const nameOf = (id: string): string => {
        const visual = frame.visuals.get(id);
        if (visual?.servantOf) return servantName(this.locale.localized(this.catalog.monster(visual.monsterId!), 'name', visual.name), nameOf(visual.servantOf), this.locale);
        return (visual?.kind === 'character' ? (isOwn(id) ? self?.name : party?.members().find(m => m.characterId === id)?.name) : null) ?? (visual ? this.catalog.localName(visual.name) : id);
      };
      for (const a of scene.frame.actors) {
        const anchor = anchors.get(a.id);
        const visual = frame.visuals.get(a.id);
        if (!anchor?.visible || !visual || a.deadAtMs !== null || (a.exit ?? 0) > 0) continue;
        seen.add(a.id);
        const maxHp = visual.maxHp ?? 0, maxSp = visual.maxSp ?? 0;
        const own = isOwn(a.id);
        const member = party?.members().find(m => m.characterId === a.id);
        const emblem = visual.kind === 'character' ? ((own ? self?.selectedEmblem : member?.selectedEmblem) ?? visual.selectedEmblem) : null;
        const displayName = nameOf(a.id);
        const hud = this.hudView(a.id, displayName, visual.team);
        hud.setIdentity(displayName, emblem ?? null);
        // Name and two bars; a cast adds its bar and label below.
        const height = a.cast ? 47 : 32;
        const y = stackHud(huds, anchor.x, anchor.y, height);
        huds.push({ x: anchor.x, y, height });
        hud.update(anchor.x, y,
          maxHp > 0 ? a.hp / maxHp : 0, maxSp > 0 ? a.sp / maxSp : null,
          a.cast ? castBarFill(a.cast, now) : null,
          a.cast?.skillId === FLEE_CAST_ID ? this.locale.t('Fleeing') : '');
      }
    }
    for (const [id, view] of this.hudViews) if (!seen.has(id)) { view.root.remove(); this.hudViews.delete(id); }
    const feedbackKeys = new Set<string>();
    const nowMs = performance.now();
    this.placedNumbers = this.placedNumbers.filter((n) => nowMs - n.atMs < NUMBER_HOLD_MS);
    for (const f of scene.frame.feedback) {
      const key = `${scene.battleId}:${f.key}`;
      feedbackKeys.add(key);
      const anchor = anchors.get(f.targetId);
      if (!anchor?.visible || this.announcedNumbers.has(key)) continue;
      this.announcedNumbers.add(key);
      const x = anchor.x, y = anchor.y + 24;
      const spot = placeNumber(this.placedNumbers, x, y, nowMs);
      this.placedNumbers.push({ x: x + spot.dx, y: y + spot.dy, atMs: nowMs });
      this.showNumber(key, x, y, ['Miss', 'Interrupted!', 'Immune', 'Parry!', 'Too healthy!'].includes(f.text) ? this.locale.t(f.text) : f.text, f.style, spot.dx, spot.dy, spot.mirror);
    }
    for (const key of this.announcedNumbers) if (!feedbackKeys.has(key)) this.announcedNumbers.delete(key);
    this.drawSpeech(spectator ? spectator.speech?.(now) ?? [] : this.huntSpeech(frame, now), anchors);
    this.cards?.paint(frame.battle ?? null, now);
    this.passers?.paint();
    const white = String(Math.round(arenaMapFade(this.mapChange, now).white * 100) / 100);
    if (this.flash.nativeElement.style.opacity !== white) this.flash.nativeElement.style.opacity = white;
    const fade = String(scene.fade);
    if (this.wipe.nativeElement.style.opacity !== fade) this.wipe.nativeElement.style.opacity = fade;
  }

  private readonly speechViews = new Map<string, HTMLElement>();
  private readonly grindSpeech = new GrindSpeech();

  /** What the party and the monsters of the battle on screen are saying (none while the battle's HUD is off). */
  private huntSpeech(frame: ArenaFrameInput, now: number): ArenaSpeechBubble[] {
    return this.grindSpeech.bubbles(frame.battle ?? null, now).map((b) => {
      const item = b.item ? this.catalog.item(b.item)?.name : undefined;
      const text = (this.locale.locale() === 'pt-BR' ? b.line?.pt : b.line?.en) ?? b.text ?? '';
      return { id: b.id, actorId: b.actorId, kind: b.kind, text: text.replace('{item}', item ? this.locale.t(item) : '') };
    });
  }

  /** Speech bubbles over their fighters' heads, kept inside the stage; a bubble without a visible fighter is not drawn. */
  private drawSpeech(speech: ReadonlyArray<ArenaSpeechBubble>, anchors: ReadonlyMap<string, { x: number; y: number; visible: boolean }>): void {
    const width = this.hudLayer.nativeElement.clientWidth;
    const shown = new Set<string>();
    for (const bubble of speech) {
      const anchor = anchors.get(bubble.actorId);
      if (!anchor?.visible) continue;
      shown.add(bubble.id);
      let el = this.speechViews.get(bubble.id);
      if (!el) {
        el = document.createElement('div');
        el.className = bubble.kind === 'chat' ? 'arena-speech arena-speech--chat' : 'arena-speech';
        el.textContent = bubble.text;
        this.hudLayer.nativeElement.appendChild(el);
        this.speechViews.set(bubble.id, el);
      }
      const x = width > 2 * SPEECH_EDGE_PX ? Math.min(Math.max(anchor.x, SPEECH_EDGE_PX), width - SPEECH_EDGE_PX) : anchor.x;
      el.style.left = `${Math.round(x)}px`;
      el.style.top = `${Math.round(anchor.y - SPEECH_ABOVE_PX)}px`;
    }
    for (const [id, el] of this.speechViews) if (!shown.has(id)) { el.remove(); this.speechViews.delete(id); }
  }

  private hudView(id: string, name: string, team: 'a' | 'b'): HudView {
    let view = this.hudViews.get(id);
    if (!view) { view = new HudView(name, team); this.hudLayer.nativeElement.appendChild(view.root); this.hudViews.set(id, view); }
    return view;
  }

  /** A floating number at the actor, in the panels' style; its CSS animation carries it and it then removes itself. */
  private showNumber(key: string, x: number, y: number, text: string, style: string, offsetX: number, offsetY: number, mirror: boolean): void {
    const el = document.createElement('span');
    el.className = `floating-damage arena-number floating-damage--${style}`;
    el.textContent = text;
    el.style.left = `${x}px`; el.style.top = `${y}px`;
    el.style.setProperty('--damage-offset-x', `${offsetX}px`);
    el.style.setProperty('--damage-offset-y', `${offsetY}px`);
    if (mirror) el.classList.add('arena-number--mirror');
    this.hudLayer.nativeElement.appendChild(el);
    el.addEventListener('animationend', () => el.remove(), { once: true });
    const timer = setTimeout(() => { el.remove(); this.shownNumbers.delete(key); }, 2000);
    this.shownNumbers.set(key, { element: el, timer });
  }

  private memberLooks(): Record<string, ArenaCharacterLook | null> {
    const members = this.party.members();
    if (this.memberLooksOf?.members !== members) {
      this.memberLooksOf = { members, looks: Object.fromEntries(members.filter((m) => m.look !== undefined).map((m) => [m.characterId, arenaLook(m.look ?? null, this.battleOptions)])) };
    }
    return this.memberLooksOf.looks;
  }

  private selfLook(): ArenaCharacterLook | null {
    const c = this.character.character();
    if (!c?.appearance || !c.sex) return null;
    const equipment = this.inventory.equipment();
    const hands = portraitHandTypes(equipment, (id) => this.catalog.item(id) as { weaponType?: string } | undefined);
    return {
      sex: c.sex, heightCm: c.heightCm ?? (c.sex === 'female' ? 168 : 178), appearance: c.appearance, dominantHand: c.dominantHand === 'left' ? 'left' : 'right',
      equipment: portraitEquipment(equipment), refinement: portraitRefinement(equipment),
      essence: visibleEssence(equipment, (id) => this.catalog.item(id) as EssenceItem | undefined), souls: soulCount(c.statusEffects), statuses: wornStatuses(c.statusEffects, this.clock.now()), mainHandType: hands.main, offHandType: hands.off,
    };
  }

  private selfAttackStyle(): 'melee' | 'bow' {
    const look = this.selfLook();
    return look?.mainHandType === 'bow' || look?.offHandType === 'bow' ? 'bow' : 'melee';
  }
}

function rows(equipment: VisibleEquipment): Array<{ slot: string; itemId: string }> {
  return Object.entries(equipment).filter(([, id]) => !!id).map(([slot, itemId]) => ({ slot, itemId: itemId as string }));
}

/** One combatant's name and bars, updated in place (no Angular in the 30 Hz path). */
class HudView {
  readonly root = document.createElement('div');
  private readonly label: HTMLElement;
  private identity = '';
  private readonly hp: HTMLElement;
  private readonly sp: HTMLElement;
  private readonly cast: HTMLElement;
  private readonly castLabel = document.createElement('span');
  private last = '';
  constructor(name: string, team: 'a' | 'b') {
    this.root.className = `arena-hud${team === 'b' ? ' arena-hud--foe' : ''}`;
    const label = document.createElement('span'); label.className = 'arena-hud-name'; this.label = label;
    this.setIdentity(name, null);
    const bar = (kind: string) => { const outer = document.createElement('span'); outer.className = `arena-bar arena-bar--${kind}`; const inner = document.createElement('i'); outer.appendChild(inner); this.root.appendChild(outer); return inner; };
    this.root.appendChild(label);
    this.hp = bar('hp'); this.sp = bar('sp'); this.cast = bar('cast');
    this.castLabel.className = 'arena-cast-label'; this.root.appendChild(this.castLabel);
  }
  setIdentity(name: string, emblem: string | null): void {
    const identity = `${name}|${emblem ?? ''}`; if (identity === this.identity) return; this.identity = identity;
    this.label.replaceChildren();
    if (emblem === 'pre_alpha') { const icon = document.createElement('img'); icon.src = '/assets/ui/emblems/pre-alpha.svg'; icon.alt = ''; icon.className = 'arena-emblem'; this.label.appendChild(icon); }
    const text = document.createElement('span');
    text.className = 'arena-name-text';
    text.textContent = name;
    this.label.appendChild(text);
  }
  /** `castName`: what the cast bar is for, when it needs saying ('' hides it). */
  update(x: number, y: number, hp: number, sp: number | null, cast: number | null, castName = ''): void {
    const pct = (v: number) => `${Math.round(Math.max(0, Math.min(1, v)) * 1000) / 10}%`;
    const key = `${Math.round(x)}|${Math.round(y)}|${pct(hp)}|${sp === null ? '-' : pct(sp)}|${cast === null ? '-' : pct(cast)}|${castName}`;
    if (key === this.last) return;
    this.last = key;
    this.root.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
    this.hp.style.width = pct(hp);
    (this.sp.parentElement as HTMLElement).style.display = sp === null ? 'none' : '';
    if (sp !== null) this.sp.style.width = pct(sp);
    (this.cast.parentElement as HTMLElement).style.display = cast === null ? 'none' : '';
    if (cast !== null) this.cast.style.width = pct(cast);
    this.castLabel.textContent = castName;
    this.castLabel.style.display = castName ? '' : 'none';
  }
}
