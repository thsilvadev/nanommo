import {
  ChangeDetectionStrategy, Component, ElementRef, EventEmitter, NgZone, OnDestroy, OnInit, Output, ViewChild, computed, effect, inject, input, signal, untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import type { Subscription } from 'rxjs';
import { isNpcInSeason, TOWN_WANDERER_NPC_IDS, mulberry32Seed, type TownRosterEntry } from '@nanommo/shared';
import { GameAudioService } from '../../../shared/game-audio.service';
import { CatalogService } from '../../../core/catalog.service';
import { chatPlainText } from '../../../core/chat-items';
import { CharacterStore } from '../../../core/game.store';
import { LevelUpStore } from '../../../core/level-up.store';
import { LocaleService } from '../../../core/locale.service';
import { PartyStore } from '../../../core/party.store';
import { ServerClockService } from '../../../core/server-clock.service';
import type { NpcMarks } from '../../../core/quest-guide.store';
import { TownStore } from '../../../core/town.store';
import { rankForRender } from './town-render-order';
import { TOWN_SCENE_ENV, VASE_CONTACT_MS, type TownPick, type TownSceneRuntimeHandle } from './town-scene.types';

/** A shattering vase this far away (world units) is at the quietest. */
const SHATTER_HEARING_RANGE = 20;
const SHATTER_MIN_VOLUME = 0.15;

/** A click on a walking NPC (William) walks you this far short of where he is now. */
export const TOWN_WANDERER_APPROACH_DISTANCE = 1.6;

/**
 * Where to walk to meet someone at `target`: `distance` short of it on the line
 * from `self` (the target itself when self is unknown; null when already that close).
 * The server's `town:move` takes a ground point from the client (it has no client
 * `approach`, and a wanderer has no npcSpot for `{ npcId }`); it snaps the point.
 */
export function approachPoint(self: [number, number] | null, target: [number, number], distance: number): { x: number; z: number } | null {
  if (!self) return { x: target[0], z: target[1] };
  const dx = target[0] - self[0], dz = target[1] - self[1];
  const length = Math.hypot(dx, dz);
  if (length <= distance) return null;
  const k = (length - distance) / length;
  return { x: self[0] + dx * k, z: self[1] + dz * k };
}

/** A pointer that moved more than this between down and up is a drag, never a click. */
export const TOWN_CLICK_TOLERANCE_PX = 5;

const DOUBLE_CLICK_MS = 500;

@Component({
  selector: 'app-town-scene',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './town-scene.component.html',
  styleUrl: './town-scene.component.css',
})
export class TownSceneComponent implements OnInit, OnDestroy {
  readonly mapId = input.required<string>();
  /** False while the map view is shown: the scene stays mounted (instant switch) but stops rendering. */
  readonly active = input(true);
  /** Pixels at the bottom covered by the chat. */
  readonly bottomInset = input(0);
  /** Player or NPC wearing the blue selection ring. */
  readonly selection = input<TownPick | null>(null);
  /** NPC in conversation: the camera stands in front of them until it ends. */
  readonly talkingTo = input('');
  private talkingSince = -Infinity;
  readonly npcMarks = input<NpcMarks>({});
  @Output() readonly npcSelected = new EventEmitter<string>();
  /** A click that sends the character walking. */
  @Output() readonly groundClicked = new EventEmitter<void>();
  @Output() readonly characterSelected = new EventEmitter<{ entry: TownRosterEntry; screen: [number, number] }>();
  @ViewChild('host', { static: true }) private hostRef!: ElementRef<HTMLDivElement>;

  private readonly env = inject(TOWN_SCENE_ENV);
  private readonly town = inject(TownStore);
  private readonly characters = inject(CharacterStore);
  private readonly party = inject(PartyStore);
  private readonly clock = inject(ServerClockService);
  private readonly catalog = inject(CatalogService);
  private readonly zone = inject(NgZone);
  private readonly audio = inject(GameAudioService);
  private readonly router = inject(Router);
  private readonly listeners: Array<() => void> = [];
  private breakSubscription: Subscription | null = null;
  private speechSubscription: Subscription | null = null;
  private readonly soundTimers = new Set<ReturnType<typeof setTimeout>>();
  readonly locale = inject(LocaleService);
  private readonly levelUps = inject(LevelUpStore).happened$.subscribe(({ characterId, level }) => {
    if (this.active()) this.runtime()?.levelUp?.(characterId, this.locale.t('Level {n}').replace('{n}', String(level)));
  });

  readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  /** The pointer is over another player or an NPC: show a pointer cursor. */
  readonly hovering = signal(false);
  private readonly runtime = signal<TownSceneRuntimeHandle | null>(null);
  private readonly selfId = computed(() => this.characters.character()?.id ?? null);
  private readonly partyIds = computed(() => new Set((this.party.members() ?? []).map((m: { characterId: string }) => m.characterId)));
  private readonly rendered = computed(() => rankForRender(this.town.entries(), this.selfId(), this.partyIds()));
  private generation = 0;
  private destroyed = false;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private press: { x: number; y: number; moved: number } | null = null;
  private pinchDistance: number | null = null;

  constructor() {
    effect(() => {
      const mapId = this.mapId();
      untracked(() => void this.mount(mapId));
    });
    effect(() => {
      const runtime = this.runtime();
      const rendered = this.rendered();
      const selfId = this.selfId();
      const partyIds = this.partyIds();
      // Character models load asynchronously: keep their promise chains out of the Angular zone.
      if (runtime) this.zone.runOutsideAngular(() => runtime.setCharacters(rendered, selfId, partyIds));
    });
    effect(() => {
      const runtime = this.runtime();
      const active = this.active();
      // Restarts the render loop: it must start outside the zone too.
      if (runtime) this.zone.runOutsideAngular(() => runtime.setActive(active));
    });
    effect(() => {
      const asked = this.town.npcToApproach(), selection = this.selection();
      // Chosen on another page: the scene is still loading.
      if (!asked || !this.runtime()) return;
      untracked(() => { this.town.npcToApproach.set(null); if (selection?.kind === 'npc' && selection.id === asked) this.walkToNpc(asked); });
    }, { allowSignalWrites: true });
    effect(() => {
      const inset = this.bottomInset();
      this.runtime()?.setBottomInset?.(inset);
    });
    effect(() => {
      const runtime = this.runtime();
      const selection = this.selection();
      runtime?.setSelection(selection);
    });
    effect(() => {
      const npcId = this.talkingTo();
      this.talkingSince = performance.now();
      this.runtime()?.talkTo?.(npcId || null);
    });
    effect(() => {
      const runtime = this.runtime();
      const marks = this.npcMarks();
      runtime?.setNpcMarks?.(marks);
    });
    // Smashing Spree: the live vases follow the store; the store reads where I stand from the scene.
    effect(() => {
      // Town animals: the server's legs (TownStore) drawn by the runtime.
      const runtime = this.runtime();
      const legs = this.town.fauna();
      if (runtime?.setFauna) this.zone.runOutsideAngular(() => runtime.setFauna!(legs));
    });
    effect(() => {
      const runtime = this.runtime();
      const event = this.town.vaseEvent();
      if (runtime) this.zone.runOutsideAngular(() => runtime.setVases(event?.vases ?? null));
    });
    effect(() => {
      const runtime = this.runtime();
      untracked(() => this.town.setSelfPosition(runtime ? () => runtime.selfPosition() : null));
    });
  }

  /**
   * pointermove and wheel fire dozens of times a second while the pointer is
   * over the scene. Inside the Angular zone each event re-checked the whole app;
   * outside it, only `hovering` (a signal, changed when the hover target
   * changes) reaches Angular.
   */
  ngOnInit(): void {
    const host = this.hostRef.nativeElement;
    this.zone.runOutsideAngular(() => {
      const move = (event: PointerEvent) => this.onPointerMove(event);
      const wheel = (event: WheelEvent) => this.onWheel(event);
      host.addEventListener('pointermove', move);
      host.addEventListener('wheel', wheel, { passive: false });
      this.listeners.push(() => host.removeEventListener('pointermove', move), () => host.removeEventListener('wheel', wheel));
      this.breakSubscription = this.town.vaseBreaks.subscribe((b) => this.onVaseBroken(b.vaseId, b.byCharacterId, b.prize));
      this.speechSubscription = this.town.speech.subscribe((s) => this.runtime()?.say(s.characterId, chatPlainText(s.message, s.items, (id, data) => this.catalog.itemName(id, data))));
    });
  }

  /** Everyone in town sees (and hears) every vase break: the swing, the shards at contact, a shatter that fades with distance. */
  private onVaseBroken(vaseId: string, byCharacterId: string, prize: boolean): void {
    const runtime = this.runtime();
    const at = runtime?.breakVase(vaseId, byCharacterId, prize) ?? null;
    if (!runtime || !at) return;
    const self = runtime.selfPosition();
    const distance = self ? Math.hypot(self[0] - at[0], self[1] - at[1]) : SHATTER_HEARING_RANGE;
    const volume = Math.max(SHATTER_MIN_VOLUME, Math.min(1, 1 - distance / SHATTER_HEARING_RANGE));
    // Same pitch on every client: seeded by the vase, 0.92–1.08.
    const rate = 0.92 + ((Math.abs(mulberry32Seed(vaseId)) % 1000) / 1000) * 0.16;
    const timer = setTimeout(() => { this.soundTimers.delete(timer); this.audio.playAt('pot_shatter', { volume, rate }); }, VASE_CONTACT_MS);
    this.soundTimers.add(timer);
  }

  ngOnDestroy(): void {
    for (const remove of this.listeners.splice(0)) remove();
    this.breakSubscription?.unsubscribe();
    this.speechSubscription?.unsubscribe();
    this.levelUps.unsubscribe();
    for (const timer of this.soundTimers) clearTimeout(timer);
    this.soundTimers.clear();
    this.town.setSelfPosition(null);
    this.destroyed = true;
    this.generation++;
    this.runtime()?.dispose();
    this.runtime.set(null);
  }

  // ---- input ----------------------------------------------------------------

  onPointerDown(event: PointerEvent): void {
    this.pointers.set(event.pointerId, this.local(event));
    if (this.pointers.size === 1) this.press = { ...this.local(event), moved: 0 };
    else { this.press = null; this.pinchDistance = this.currentPinch(); }
    (event.target as Element | null)?.setPointerCapture?.(event.pointerId);
  }

  onPointerMove(event: PointerEvent): void {
    const previous = this.pointers.get(event.pointerId);
    if (!previous) {
      if (this.pointers.size === 0 && event.pointerType !== 'touch') this.hover(this.local(event));
      return;
    }
    const point = this.local(event);
    this.pointers.set(event.pointerId, point);
    const runtime = this.runtime();
    if (this.pointers.size >= 2) {
      const distance = this.currentPinch();
      if (runtime && this.pinchDistance && distance) runtime.zoom(this.pinchDistance / distance, this.pinchCentre());
      this.pinchDistance = distance;
      return;
    }
    const dx = point.x - previous.x, dy = point.y - previous.y;
    if (this.press) this.press.moved += Math.hypot(dx, dy);
    if (this.press && this.press.moved > TOWN_CLICK_TOLERANCE_PX) runtime?.pan(dx, dy);
  }

  onPointerUp(event: PointerEvent): void {
    const point = this.local(event);
    this.pointers.delete(event.pointerId);
    if (this.pointers.size < 2) this.pinchDistance = null;
    const press = this.press;
    this.press = null;
    if (!press || event.type === 'pointercancel') return;
    // Path length (wiggles count) or straight distance, whichever is larger.
    const travelled = Math.max(press.moved, Math.hypot(point.x - press.x, point.y - press.y));
    if (travelled > TOWN_CLICK_TOLERANCE_PX) return;
    this.click(point.x, point.y);
  }

  onWheel(event: WheelEvent): void {
    event.preventDefault();
    const point = this.local(event);
    // deltaMode 1 (lines, Firefox) and 2 (pages) to pixels, so a notch is ~100 px everywhere.
    const deltaPx = event.deltaY * (event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 800 : 1);
    this.runtime()?.zoom(Math.exp(deltaPx * 0.0015), [point.x, point.y]);
  }

  onPointerLeave(): void { this.hovering.set(false); }

  private hover(point: { x: number; y: number }): void {
    const runtime = this.runtime();
    const picked = runtime?.pick(point.x, point.y) ?? null, hit = picked?.kind !== 'npc' && runtime?.talking?.() ? null : picked;
    runtime?.setHoveredVase(hit?.kind === 'vase' ? hit.id : null);
    this.hovering.set(!!hit && (hit.kind !== 'character' || hit.id !== this.selfId()));
  }

  private click(x: number, y: number): void {
    const runtime = this.runtime();
    const hit = runtime?.pick(x, y);
    if (runtime?.talking?.()) {
      // A double click on them is still one hello.
      if (hit?.kind === 'npc' && hit.id === this.talkingTo() && performance.now() - this.talkingSince < DOUBLE_CLICK_MS) return;
      // Beside the box only another NPC is somebody to go to: any other click just closes it.
      if (hit?.kind !== 'npc' || hit.id === this.talkingTo()) { this.groundClicked.emit(); return; }
    }
    if (!hit) {
      // Empty ground: walk there (the server snaps the point to somewhere reachable).
      // In Caelum a click on the wall top walks up there (`level`: the deck), through the stair.
      const point = runtime?.walkPoint(x, y);
      if (!point) return;
      this.groundClicked.emit();
      runtime!.markDestination(point.x, point.z, point.y);
      void this.town.moveTo(point.level ? { x: point.x, z: point.z, level: point.level } : { x: point.x, z: point.z }).catch(() => undefined);
      return;
    }
    if (hit.kind === 'vase') {
      void this.town.breakVase(hit.id).catch(() => undefined);
      return;
    }
    if (hit.kind === 'fauna') {
      // Only the monkey is clickable: the server makes it flee for everyone. The character stays put.
      void this.town.clickFauna(hit.id).catch(() => undefined);
      return;
    }
    if (hit.kind === 'shop') {
      // A shop sign opens the Market showing only that seller's listings.
      const name = this.town.entries().find((e) => e.characterId === hit.id)?.name ?? '';
      this.zone.run(() => void this.router.navigate(['/play/market'], { queryParams: { seller: hit.id, sellerName: name } }));
      return;
    }
    if (hit.kind === 'npc') {
      this.npcSelected.emit(hit.id);
      this.walkToNpc(hit.id);
      return;
    }
    const entry = this.town.entries().find((e) => e.characterId === hit.id);
    if (entry) this.characterSelected.emit({ entry, screen: [x, y] });
  }

  /** Clicked here or chosen in the selector of the side panel. */
  private walkToNpc(npcId: string): void {
    const runtime = this.runtime();
    if ((TOWN_WANDERER_NPC_IDS as readonly string[]).includes(npcId)) {
      // He walks: head for where he is now (he has no spot the server could walk you to).
      const at = runtime?.worldPositionOf('npc', npcId);
      const point = at ? approachPoint(runtime!.selfPosition(), at, TOWN_WANDERER_APPROACH_DISTANCE) : null;
      // He strolls on Caelum's wall too: follow him up there.
      const level = runtime?.levelOf('npc', npcId);
      if (point) void this.town.moveTo(level ? { ...point, level } : point).catch(() => undefined);
      return;
    }
    void this.town.moveTo({ npcId }).catch(() => undefined);
  }

  // ---- lifecycle ------------------------------------------------------------

  private async mount(mapId: string): Promise<void> {
    const generation = ++this.generation;
    this.runtime()?.dispose();
    this.runtime.set(null);
    this.state.set('loading');
    try {
      if (!this.env.webglAvailable()) throw new Error('WebGL is not available');
      const scene = await this.env.loadScene(mapId);
      if (!scene) throw new Error(`No town scene for ${mapId}`);
      // On a cold reload straight into a town the catalogue may still be loading (the promise is cached).
      await this.catalog.load?.().catch(() => undefined);
      if (generation !== this.generation || this.destroyed) return;
      const npcIds: string[] = this.catalog.maps?.().find((m: { id?: string }) => m?.id === mapId)?.npcIds ?? [];
      // A seasonal NPC (Santa) leaves the square when his season ends.
      const catalogue = this.catalog.npcCatalog?.() ?? [];
      const def = { ...scene, npcSpots: Object.fromEntries(Object.entries(scene.npcSpots).filter(([id]) => isNpcInSeason(catalogue, id, this.clock.now()))) };
      const npcNames: Record<string, string> = {};
      for (const npc of this.catalog.npcCatalog?.() ?? []) {
        if (npc?.id) npcNames[npc.id] = this.locale.localized(npc, 'name', npc.name) || npc.id;
      }
      // William lives in npc_vendor.json, not npc_catalog.json; npc_catalog names win on a clash.
      const vendor = this.catalog.npcVendor?.();
      if (vendor?.id && !npcNames[vendor.id]) npcNames[vendor.id] = this.locale.localized(vendor, 'name', vendor.name) || vendor.id;
      // The render loop (requestAnimationFrame), its ResizeObserver and model loads run outside
      // the Angular zone: inside it, every frame triggered change detection of the whole app.
      const runtime = await this.zone.runOutsideAngular(() => this.env.createRuntime(this.hostRef.nativeElement, {
        def, now: () => this.clock.now(), assetBase: this.env.assetBase ?? '/assets/character/', npcNames, npcIds, selfId: this.selfId(),
        // Sierra's church strikes the hours (Brasília time from the server clock): each strike is a synthesised bell.
        onChurchBell: () => this.audio.playChurchBell(),
        onFaunaSound: (name, opts) => this.audio.playAt(name, opts),
      }));
      if (generation !== this.generation || this.destroyed) { runtime.dispose(); return; }
      this.runtime.set(runtime);
      this.state.set('ready');
    } catch {
      if (generation === this.generation) this.state.set('failed');
    }
  }

  private local(event: { clientX: number; clientY: number }): { x: number; y: number } {
    const box = this.hostRef.nativeElement.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  private currentPinch(): number | null {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null;
  }

  private pinchCentre(): [number, number] | undefined {
    const [a, b] = [...this.pointers.values()];
    return a && b ? [(a.x + b.x) / 2, (a.y + b.y) / 2] : undefined;
  }
}
