/**
 * The town scene itself: one WebGLRenderer, one scene, the world, the camera,
 * NPCs and up to 200 characters animated from the shared deterministic
 * `positionAt` and the server clock (fewer drawn on a phone: town-draw-cap). Loaded on demand (three.js stays out of
 * the initial bundle).
 */
import * as THREE from 'three';
import { LevelUpLayer } from '../../../shared/character-viewer/level-up-layer';
import type { NpcMark, NpcMarks } from '../../../core/quest-guide.store';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { isSeasonallyAvailable, TOWN_MOVE_RESUME_MS, TOWN_WANDERER_NPC_IDS, TownNav, mulberry32Seed, positionAt, townMoveArrival, type TownDeck, type TownMove, type TownEventVase, type TownPose, type TownRosterEntry, type TownFaunaLeg } from '@nanommo/shared';
import { CharacterAssetCache } from '../../../shared/character-viewer/character-asset-cache';
import { loadAppearanceCatalog } from '../../../shared/character-viewer/character-viewer.component';
import { AdaptiveResolution } from '../adaptive-resolution';
import { TOWN_CAMERA_MIN_DISTANCE, TownCamera } from './town-camera';
import { TownCharacter, TownCharacterFactory, townLod, type TownPickInfo } from './town-character';
import { churchStrikesBetween } from './church-bell';
import { CLOSE_UP_HIDDEN_KINDS, buildTownWorld, type TownWorld } from './town-world';
import { TownFader } from './town-fade';
import { TownInteriors } from './town-interiors';
import { TOWN_TO_CAMERA } from './npc-occlusion';
import { NPC_VISUALS, NPC_PROPS_ASSET, buildNpcVisual, npcAppearance, npcDancing, npcOutfitAsset } from './npc-visuals';
import { VASE_CONTACT_MS, type TownPick, type TownSceneRuntimeHandle, type TownSceneRuntimeInit, type TownWalkPoint } from './town-scene.types';
import { TownVases, buildShards } from './town-vases';
import { TownFauna } from './town-fauna';
import { loadBubbleFont } from './town-speech-bubble';
import { TownStatusAuras, type TownAuraBearer } from './town-status-auras';
import { TOWN_DRAW_CAP, drawnCharacterIds, townDeviceTier } from './town-draw-cap';
import { loadTownStress, townStressCount } from './town-stress';
import { TownPerfMeter, townPerfEnabled } from './town-perf';

const MAX_PIXEL_RATIO = 1.5;
/** Below this camera pitch, obstacles between the camera and the characters it looks at are hidden. */
const CLOSE_UP_PITCH_DEG = 40;
/** Spawn / vanish aura around a character entering or leaving the town. */
export const TOWN_AURA_MS = 500;
/** A roster entry that joined less than this long ago still gets the spawn aura when first drawn. */
const JOIN_AURA_WINDOW_MS = 1500;
/** Ground marker where a click-to-move was sent. */
/** Depth pull of the move marker: stronger than every ground layer's polygonOffset (paving goes to -4 - layer). */
export const MARKER_POLYGON_OFFSET = -24;
const MARKER_MS = 700;
/** Shards fly and fade for this long after the swing lands. */
const SHATTER_MS = 950;
/** Vases fade out this fast when the event ends. */
const VASE_FADE_MS = 400;
const GRAVITY = 9.8;
/** The drawn set (town-draw-cap) is re-evaluated at most this often, not every frame. */
const DRAW_CAP_REFRESH_MS = 1000;

let dustTexture: THREE.CanvasTexture | null = null;
let sparkTexture: THREE.CanvasTexture | null = null;

/** Soft round puff (dust) or a bright point (prize sparkle). */
function radialTexture(kind: 'dust' | 'spark'): THREE.CanvasTexture {
  const cached = kind === 'dust' ? dustTexture : sparkTexture;
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (kind === 'dust') { g.addColorStop(0, 'rgba(214,180,140,0.9)'); g.addColorStop(0.6, 'rgba(190,150,110,0.35)'); g.addColorStop(1, 'rgba(180,140,100,0)'); }
  else { g.addColorStop(0, 'rgba(255,250,220,1)'); g.addColorStop(0.25, 'rgba(255,214,90,0.9)'); g.addColorStop(1, 'rgba(255,190,40,0)'); }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  if (kind === 'dust') dustTexture = texture; else sparkTexture = texture;
  return texture;
}

interface TownEffect { object: THREE.Object3D; startedAt: number; durationMs: number; step: (t: number) => void; done?: () => void }

let auraGeometry: THREE.CylinderGeometry | null = null;
let auraTexture: THREE.CanvasTexture | null = null;
let markerGeometry: THREE.RingGeometry | null = null;

/** Vertical gradient (bright at the feet, gone at the top) for the aura column. */
function auraGradient(): THREE.CanvasTexture {
  if (auraTexture) return auraTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 4; canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,1)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 64);
  auraTexture = new THREE.CanvasTexture(canvas);
  return auraTexture;
}

export async function createTownRuntime(host: HTMLElement, init: TownSceneRuntimeInit): Promise<TownRuntime> {
  const loader = new GLTFLoader();
  const cache = CharacterAssetCache.shared(init.assetBase, (url) => loader.loadAsync(url));
  const catalog = await loadAppearanceCatalog(init.catalogUrl);
  const runtime = new TownRuntime(host, init, new TownCharacterFactory(cache, catalog));
  await runtime.warmUp();
  return runtime;
}

/** Resolves when the browser is idle (or after `timeout` ms), to spread warm-up work. */
function whenIdle(timeout = 1500): Promise<void> {
  const idle = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  return new Promise((resolve) => (idle ? idle(() => resolve(), { timeout }) : setTimeout(resolve, 0)));
}

/**
 * Loads (and keeps in the shared asset cache) what every town needs: both
 * bodies with their clips, the appearance catalogue, the NPC outfits and props, the players' gear.
 */
export async function warmTownAssets(assetBase: string, catalogUrl?: string, onProgress?: (done: number, total: number) => void): Promise<void> {
  const loader = new GLTFLoader();
  const cache = CharacterAssetCache.shared(assetBase, (url) => loader.loadAsync(url));
  const outfits = new Set<string>();
  for (const visual of Object.values(NPC_VISUALS)) if (visual.figure.kind === 'body' && visual.figure.outfit) outfits.add(npcOutfitAsset(visual.figure.outfit));
  for (const visual of Object.values(NPC_VISUALS)) if (visual.figure.kind === 'model') outfits.add(visual.figure.asset);
  const tasks: Promise<unknown>[] = [
    loadAppearanceCatalog(catalogUrl),
    cache.body('male'),
    cache.body('female'),
    cache.animations(),
    cache.glb(NPC_PROPS_ASSET),
    ...[...outfits].map((asset) => cache.glb(asset)),
    cache.gear(),
  ];
  let done = 0;
  onProgress?.(0, tasks.length);
  for (const task of tasks) void task.then(() => undefined, () => undefined).then(() => onProgress?.(++done, tasks.length));
  const [catalog] = await Promise.allSettled(tasks) as [PromiseSettledResult<Awaited<ReturnType<typeof loadAppearanceCatalog>>>, ...PromiseSettledResult<unknown>[]];
  // Recolouring the NPC outfits took ~160 ms on the main thread the moment a town opened:
  // do it now, one NPC per idle slot, into the page-wide cache the town scene reads.
  if (catalog.status !== 'fulfilled') return;
  const factory = new TownCharacterFactory(cache, catalog.value);
  for (const visual of Object.values(NPC_VISUALS)) {
    if (visual.figure.kind !== 'body' || !visual.figure.outfit) continue;
    await whenIdle();
    await factory.warmOutfit(visual.figure).catch(() => undefined);
  }
}

/** A click this far below a deck's walkway (Caelum's wall top), or above it on its merlons, lands on the deck. */
export const TOWN_DECK_SNAP_M = 1;
/** A wall hit this far outside a deck's rects still counts as that deck (the merlons stand outside the walkway). */
const DECK_RECT_MARGIN_M = 1.5;
/** ...and up to this high above the walkway (the merlons' tops); higher is a tower or the gatehouse. */
const DECK_TOP_MARGIN_M = 2;

export class TownRuntime implements TownSceneRuntimeHandle {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly world: TownWorld;
  /** Dims the obstacles between the camera and your own character (close-up hiding still applies on top). */
  private readonly fader: TownFader;
  /** Roof / front-wall reveal near a building's door, and the pick rules for what stands inside. */
  private readonly interiors: TownInteriors;
  private readonly cam: TownCamera;
  private readonly nav: TownNav;
  private readonly characters = new Map<string, TownCharacter>();
  private readonly npcs = new Map<string, TownCharacter>();
  private readonly npcMarkers = new Map<string, THREE.Sprite>();
  private readonly npcMarkMaterials = new Map<NpcMark, THREE.SpriteMaterial>();
  private talkId: string | null = null;
  private readonly npcPoses = new Map<string, TownPose>();
  /** NPCs that walk like players (William): posed each frame from positionAt with their own seed. */
  private readonly wanderers = new Set<string>();
  /** Per click-to-move record: until when it holds the character (arrival + the stand before wandering again). */
  private readonly manualUntil = new WeakMap<TownMove, number>();
  private readonly npcProps: Promise<void>[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly frustum = new THREE.Frustum();
  /** World obstacles with their bounds, for the close-up camera to hide what stands in front of it. */
  private obstacleBounds: Array<{ object: THREE.Object3D; box: THREE.Box3; tall: boolean }> | null = null;
  private readonly cleanups: Array<() => void> = [];
  private readonly effects: TownEffect[] = [];
  private readonly levelUps = new LevelUpLayer();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly vases: TownVases;
  /** Server-driven town animals (never pick targets). */
  private readonly fauna: TownFauna;
  private readonly auras: TownStatusAuras;
  private hasVases = false;
  /** False until the first roster is drawn: who is already there when the scene opens gets no aura. */
  private populated = false;
  private selfId: string | null;
  private selection: TownPick | null = null;
  private centred = false;
  private frame: number | null = null;
  private lastFrameAt: number | null = null;
  /** Server time of the last frame that checked the church bell (null before the first). */
  private bellCheckedAt: number | null = null;
  private disposed = false;
  private active = true;
  /** The render loop waits for the world's shaders (warmUp). */
  private started = false;
  /** Most characters drawn at once (self, party, then nearest); the rest are hidden, not disposed. */
  private drawCap = TOWN_DRAW_CAP[townDeviceTier()];
  /** Ids drawn now (null: not evaluated yet); refreshed every DRAW_CAP_REFRESH_MS or when the roster changes. */
  private drawn: Set<string> | null = null;
  private drawnAt = -Infinity;
  private partyIds: Set<string> | undefined;
  /** The roster as last given (without the dev stress entries), to re-apply when the stress feed arrives. */
  private roster: { entries: TownRosterEntry[]; selfId: string | null } | null = null;
  /** Dev only (`?townStress=<n>`): synthetic entries appended to the roster. */
  private stress: TownRosterEntry[] = [];
  /** Dev only (`?townPerf=1`, or set by the harness): fps / calls / triangles readout. */
  private perf: TownPerfMeter | null = null;
  private readonly resolution = new AdaptiveResolution(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO), 'town');

  constructor(private readonly host: HTMLElement, private readonly init: TownSceneRuntimeInit, private readonly factory: TownCharacterFactory) {
    this.selfId = init.selfId;
    this.nav = new TownNav(init.def);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.resolution.ratio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);

    // A season's scenery stops being drawn when it ends; the nav above keeps its footprint, like the server's.
    const openedAt = init.now();
    this.world = buildTownWorld({ ...init.def, obstacles: init.def.obstacles.filter((o) => isSeasonallyAvailable(o, openedAt)) });
    // No shimmer on the paving at the max zoom-out (mipmaps are on; anisotropy keeps the grazing view sharp).
    const anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    for (const texture of this.world.anisotropic) { texture.anisotropy = anisotropy; texture.needsUpdate = true; }
    this.fader = new TownFader(this.world.fadeables);
    const faderIndex = new Map<string, number>();
    this.world.fadeables.forEach((e, i) => { if (e.buildingId) faderIndex.set(e.buildingId, i); });
    this.interiors = new TownInteriors(init.def, this.world.group, (id) => { const i = faderIndex.get(id); return i === undefined ? 1 : this.fader.fadeOf(i); });
    void loadBubbleFont();
    this.scene.add(this.world.group);
    this.scene.fog = this.world.fog;
    this.scene.background = this.world.background;
    this.vases = new TownVases(this.scene);
    const faunaLoader = new GLTFLoader();
    this.auras = new TownStatusAuras(this.scene, townDeviceTier());
    this.fauna = new TownFauna(
      this.scene,
      init.faunaBase ?? init.assetBase.replace(/character\/?$/, 'fauna/'),
      init.onFaunaSound ? { playAt: (name, opts) => init.onFaunaSound?.(name, opts) } : undefined,
      (url) => faunaLoader.loadAsync(url),
      new Set((init.def.fauna ?? []).filter((a) => a.pair).map((a) => a.id)),
    );

    const { w, h } = this.size();
    this.cam = new TownCamera(w, h, init.def);
    // Shaders link off the frame: objects are compiled (KHR_parallel_shader_compile when
    // available) before they are first drawn, instead of stalling the frame they appear in.
    factory.prepare = (object) => this.renderer.compileAsync(object, this.cam.camera, this.scene).catch(() => undefined);
    this.cam.centerOn(init.def.spawn.x, init.def.spawn.z);
    this.renderer.setSize(w, h, false);

    for (const [npcId, spot] of Object.entries(init.def.npcSpots)) {
      const visual = NPC_VISUALS[npcId];
      const npc = this.buildNpc(npcId);
      npc.elevation = spot.y ?? 0;
      if (visual) {
        this.npcProps.push(buildNpcVisual(visual, { factory }).then(async (props) => {
          await factory.prepare?.(props);
          if (this.disposed) return;
          props.position.set(spot.x, spot.y ?? 0, spot.z);
          props.rotation.y = (spot.facing * Math.PI) / 180;
          this.scene.add(props);
        }));
      }
      npc.object3d.position.set(spot.x, npc.elevation, spot.z);
      this.npcs.set(npcId, npc);
      this.npcPoses.set(npcId, { x: spot.x, z: spot.z, facing: (spot.facing * Math.PI) / 180, state: 'idle' });
      this.scene.add(npc.object3d);
    }
    // Wanderers (William) walk like players, from a seed fixed per town: no spot and no ground
    // props (his body costume, the backpack, stays on him). Only in towns whose map lists him.
    for (const npcId of TOWN_WANDERER_NPC_IDS) {
      if (!init.npcIds?.includes(npcId)) continue;
      const npc = this.buildNpc(npcId);
      npc.entry.seed = mulberry32Seed(`npc:${npcId}:${init.def.mapId}`);
      const pose = this.pose(npc.entry);
      npc.object3d.position.set(pose.x, 0, pose.z);
      this.npcs.set(npcId, npc);
      this.wanderers.add(npcId);
      this.scene.add(npc.object3d);
    }

    const resize = new ResizeObserver(() => this.resize());
    resize.observe(host);
    this.cleanups.push(() => resize.disconnect());
    const visibility = () => (document.hidden || !this.active ? this.stopLoop() : this.startLoop());
    document.addEventListener('visibilitychange', visibility);
    this.cleanups.push(() => document.removeEventListener('visibilitychange', visibility));

    // Dev-only tools (both read the URL only outside production builds).
    if (townPerfEnabled()) {
      const perf = new TownPerfMeter();
      perf.attach(host);
      this.perf = perf;
      this.cleanups.push(() => perf.dispose());
    }
    if (townStressCount()) {
      void loadTownStress(init.now(), factory.catalog).then((stress) => {
        if (this.disposed || !stress.length) return;
        this.stress = stress;
        if (this.roster) this.setCharacters(this.roster.entries, this.roster.selfId, this.partyIds);
      });
    }
  }

  /** An NPC's body: its catalogue look (seeded by id) dressed in its visual's outfit. */
  private buildNpc(npcId: string): TownCharacter {
    const visual = NPC_VISUALS[npcId];
    const entry = this.factory.npcEntry(npcId, this.init.npcNames[npcId] ?? npcId);
    if (visual?.figure.kind === 'body') {
      entry.sex = visual.figure.sex;
      entry.heightCm = visual.figure.heightCm;
      entry.appearance = npcAppearance(this.factory.npcEntry(npcId, '').appearance!, visual.figure);
    }
    return new TownCharacter(this.factory, entry, { npc: true, visual: visual?.figure });
  }

  /** Compiles the town's own shaders, then starts the render loop (first frame without a stall). */
  async warmUp(): Promise<void> {
    await this.factory.prepare?.(this.scene);
    this.started = true;
    this.startLoop();
  }

  // ---- roster ---------------------------------------------------------------

  setCharacters(entries: TownRosterEntry[], selfId: string | null, partyIds?: Set<string>): void {
    if (this.disposed) return;
    this.roster = { entries, selfId };
    this.partyIds = partyIds;
    if (this.stress.length && entries.length) entries = [...entries, ...this.stress];
    this.selfId = selfId;
    this.drawn = null; // re-evaluated on the next frame
    const wanted = new Set(entries.map((e) => e.characterId));
    // Everyone gone at once is the scene closing (left town), not people leaving: no auras then.
    const leaving = entries.length > 0;
    for (const [id, character] of this.characters) {
      if (!wanted.has(id) || character.opts.self !== (id === selfId)) {
        // A character the draw cap hides leaves without an aura (nobody sees it go).
        if (!wanted.has(id) && leaving && this.active) this.vanish(character, character.object3d.visible);
        else character.dispose();
        this.characters.delete(id);
      }
    }
    const joinAuras: { id: string; x: number; y: number; z: number; colour: string }[] = [];
    for (const entry of entries) {
      const existing = this.characters.get(entry.characterId);
      if (existing && existing.entry.sex === entry.sex && JSON.stringify(existing.entry.appearance) === JSON.stringify(entry.appearance)) {
        existing.setEntry(entry);
        continue;
      }
      existing?.dispose();
      const character = new TownCharacter(this.factory, entry, { self: entry.characterId === selfId });
      this.characters.set(entry.characterId, character);
      this.scene.add(character.object3d);
      const now = this.init.now();
      const justJoined = entry.joinedAt != null && now - entry.joinedAt < JOIN_AURA_WINDOW_MS;
      if (!existing && (this.populated || justJoined)) {
        const pose = this.pose(entry);
        if (pose.state !== 'stairs') joinAuras.push({ id: entry.characterId, x: pose.x, y: pose.y ?? 0, z: pose.z, colour: character.opts.self ? '#ffd36a' : '#9fd8ff' });
      }
    }
    if (joinAuras.length) {
      // Over the cap, only characters in the drawn set get their aura.
      const drawn = this.characters.size > this.drawCap ? this.drawnSet(this.init.now()) : null;
      for (const a of joinAuras) if (!drawn || drawn.has(a.id)) this.aura(a.x, a.y, a.z, a.colour);
    }
    if (entries.length > 0) this.populated = true;
    this.applySelection();
    if (!this.centred && selfId && this.characters.has(selfId)) {
      const pose = this.pose(this.characters.get(selfId)!.entry);
      // Up on a deck: aim at the ground point behind the character, so it (not the ground below it) is centred.
      const back = (pose.y ?? 0) / TOWN_TO_CAMERA.y;
      this.cam.centerOn(pose.x - TOWN_TO_CAMERA.x * back, pose.z - TOWN_TO_CAMERA.z * back);
      this.centred = true;
    }
  }

  /** Resolves when every character and NPC finished loading (tests, first frame). */
  async settled(): Promise<void> {
    await Promise.all([...[...this.characters.values(), ...this.npcs.values()].map((c) => c.ready), ...this.npcProps]);
    this.tick(0);
  }

  setBottomInset(px: number): void {
    this.cam.setBottomInset(px);
    this.renderNow();
  }

  setActive(active: boolean): void {
    if (this.active === active || this.disposed) return;
    this.active = active;
    if (active) { this.resize(); this.startLoop(); } else this.stopLoop();
  }

  isActive(): boolean { return this.active && this.frame !== null; }

  talkTo(npcId: string | null): void {
    const npc = npcId ? this.npcs.get(npcId) : undefined;
    this.talkId = npc ? npcId : null;
    this.interiors.forceOpen((npc && this.init.def.npcSpots[npcId!]?.interior) || null);
    this.cam.focusOn(npc ? () => {
      const pose = this.npcPoses.get(npcId!) ?? positionAt(this.init.def, this.nav, npc.entry, this.init.now());
      return { x: pose.x, y: pose.y ?? 0, z: pose.z, facing: pose.facing };
    } : null);
  }
  talking(): boolean { return this.cam.focused; }

  /** Between the camera and whoever is talking (your own character walks right up to them). */
  private inTheWay(x: number, z: number): boolean {
    if (!this.cam.facingSomebody) return false;
    const { centre, camera: { position } } = this.cam, dx = position.x - centre.x, dz = position.z - centre.z, length = Math.hypot(dx, dz) || 1;
    const along = ((x - centre.x) * dx + (z - centre.z) * dz) / length, aside = Math.abs((x - centre.x) * dz - (z - centre.z) * dx) / length;
    return along > 0.4 && along < length + 1 && aside < 1.1;
  }

  /** Blue ring under one player or NPC (null clears it). */
  setNpcMarks(marks: NpcMarks): void {
    for (const [id, marker] of this.npcMarkers) {
      if (marker.userData['mark'] === marks[id]) continue;
      marker.removeFromParent();
      this.npcMarkers.delete(id);
    }
    for (const [id, mark] of Object.entries(marks)) {
      const npc = this.npcs.get(id);
      if (!npc || this.npcMarkers.has(id)) continue;
      const material = this.npcMarkMaterial(mark);
      if (!material) return;
      const marker = new THREE.Sprite(material);
      marker.name = 'npc-mark';
      marker.userData['mark'] = mark;
      marker.position.set(0, 2.95, 0);
      marker.scale.set(0.75, 0.75, 1);
      npc.object3d.add(marker);
      this.npcMarkers.set(id, marker);
    }
  }

  /** A new quest: yellow "!". Under way: grey "!". Ready to hand in: yellow "?". */
  private npcMarkMaterial(mark: NpcMark): THREE.SpriteMaterial | null {
    const known = this.npcMarkMaterials.get(mark);
    if (known) return known;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d');
    if (!context) return null;
    const sign = mark === 'ready' ? '?' : '!';
    context.font = 'bold 54px Georgia';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineJoin = 'round';
    context.lineWidth = 7;
    context.strokeStyle = '#27190e';
    context.fillStyle = mark === 'active' ? '#a9a9ad' : '#ffdc79';
    context.strokeText(sign, 32, 35);
    context.fillText(sign, 32, 35);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({ map: texture, depthWrite: false, fog: false, alphaTest: 0.1 });
    this.npcMarkMaterials.set(mark, material);
    return material;
  }

  setSelection(target: TownPick | null): void {
    this.selection = target;
    this.applySelection();
  }

  selectedOf(kind: 'npc' | 'character', id: string): boolean {
    return (kind === 'npc' ? this.npcs : this.characters).get(id)?.isSelected() ?? false;
  }

  private applySelection(): void {
    const sel = this.selection;
    for (const [id, c] of this.characters) c.setSelected(sel?.kind === 'character' && sel.id === id);
    for (const [id, c] of this.npcs) c.setSelected(sel?.kind === 'npc' && sel.id === id);
  }

  /** Farthest horizontal distance of any mesh of an NPC from where it stands (tests: costume pieces stay on the body). */
  npcSpreadOf(id: string): number | null {
    const npc = this.npcs.get(id);
    if (!npc) return null;
    npc.object3d.updateMatrixWorld(true);
    const at = npc.object3d.getWorldPosition(new THREE.Vector3());
    let spread = 0;
    const p = new THREE.Vector3();
    npc.object3d.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.visible) { o.getWorldPosition(p); spread = Math.max(spread, Math.hypot(p.x - at.x, p.z - at.z)); } });
    return spread;
  }

  activeCount(): number { return this.characters.size; }
  npcCount(): number { return this.npcs.size; }
  npcDressed(id: string): boolean { return this.npcs.get(id)?.dressed() ?? false; }
  animationOf(id: string): string | null { return this.characters.get(id)?.animation() ?? null; }
  deadProgressOf(id: string): number | null { return this.characters.get(id)?.deadProgress() ?? null; }
  stoolShownFor(id: string): boolean { return this.characters.get(id)?.stoolShown() ?? false; }

  // ---- input ----------------------------------------------------------------

  pan(dxPx: number, dyPx: number): void { this.cam.pan(dxPx, dyPx); }
  centerOn(x: number, z: number): void { this.cam.centerOn(x, z); }

  /** Tests/print harness: keeps a building open (its interior NPCs pickable) whatever the player does. */
  forceOpenBuilding(buildingId: string | null): void { this.interiors.forceOpen(buildingId); }
  zoom(factor: number, atPx?: [number, number]): void { this.cam.zoomBy(factor, atPx); }

  /** Shop signs first (they float above heads); then NPCs; then the nearest of a vase and a player; empty ground picks nothing. */
  pick(x: number, y: number): TownPick | null {
    const { w, h } = this.size();
    this.raycaster.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), this.cam.camera);
    const shown = [...this.characters.values()].filter((c) => c.object3d.visible);
    const signs = shown.map((c) => c.shopPickObject()).filter((o): o is THREE.Object3D => !!o);
    const sign = signs.length ? this.raycaster.intersectObjects(signs, false)[0] : undefined;
    if (sign) return sign.object.userData['pick'] as TownPickInfo;
    // A wanderer inside a deck's stair is not drawn: it must not catch the click either.
    const targets = [...[...this.npcs.values()].filter((c) => c.object3d.visible), ...shown].map((c) => c.hitObject);
    // A closed building's shell stops the ray: nothing behind its first hit can be picked.
    const shellHit = this.raycaster.intersectObjects(this.interiors.shellTargets(), false)
      .find((hit) => {
        // Raycaster ignores `visible`: a shell hidden by the close-up camera, or faded see-through, must not stop the click.
        for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) if (!o.visible) return false;
        return this.interiors.blocksClick(hit.object);
      });
    const hits = this.raycaster.intersectObjects(targets, false).filter((hit) => {
      if (shellHit && hit.distance > shellHit.distance) return false;
      const info = hit.object.userData['pick'] as TownPickInfo;
      const interior = info.kind === 'npc' ? this.init.def.npcSpots[info.id]?.interior : undefined;
      return !interior || this.interiors.isRevealed(interior);
    });
    const infos = hits.map((hit) => hit.object.userData['pick'] as TownPickInfo);
    const npc = infos.find((p) => p.kind === 'npc');
    if (npc) return npc;
    const vaseHit = this.raycaster.intersectObjects(this.vases.pickTargets(), false).find((hit) => this.vases.idOf(hit));
    if (vaseHit && (!hits.length || vaseHit.distance <= hits[0].distance)) return { kind: 'vase', id: this.vases.idOf(vaseHit)! };
    // The monkey (the only clickable animal) comes after NPCs and before characters; a closed shell still stops it.
    const faunaHit = this.raycaster.intersectObjects(this.fauna.pickTargets(), false)
      .find((hit) => !shellHit || hit.distance <= shellHit.distance);
    if (faunaHit) return { kind: 'fauna', id: faunaHit.object.userData['faunaId'] as string };
    return infos[0] ?? null;
  }

  // ---- Town animals ------------------------------------------------------------

  setFauna(legs: readonly TownFaunaLeg[]): void {
    if (this.disposed) return;
    this.fauna.setLegs(legs);
  }

  /** Resolves once every animal handed so far has its model, posed at the current clock (tests). */
  async faunaLoaded(): Promise<void> {
    await this.fauna.whenLoaded();
    this.fauna.update(this.init.now(), 0, this.cam.centre);
  }

  /** What is drawn for an animal (tests). */
  faunaInspect(id: string) { return this.fauna.inspect(id); }

  /** Screen pixel of an animal's middle (tests). */
  faunaScreenPosition(id: string): [number, number] | null {
    const seen = this.fauna.inspect(id);
    if (!seen) return null;
    const point = seen.position.clone().setY(seen.position.y + 0.2).project(this.cam.camera);
    const { w, h } = this.size();
    return [((point.x + 1) / 2) * w, ((1 - point.y) / 2) * h];
  }

  // ---- Smashing Spree vases ---------------------------------------------------

  setVases(vases: TownEventVase[] | null): void {
    if (this.disposed) return;
    if (vases && vases.length) {
      this.vases.setOpacity(1);
      this.vases.set(vases);
      this.hasVases = true;
      return;
    }
    if (!this.hasVases) return;
    this.hasVases = false;
    this.addEffect(new THREE.Group(), VASE_FADE_MS, (t) => this.vases.setOpacity(1 - t), () => { if (!this.hasVases) this.vases.set(null); });
  }

  levelUp(characterId: string, text: string): void {
    if (!this.levelUps.group.parent) this.scene.add(this.levelUps.group);
    this.levelUps.play(characterId, text);
  }

  setHoveredVase(vaseId: string | null): void { this.vases.setHovered(vaseId); }

  say(characterId: string, text: string): void {
    // The first bubble waits for its font (loaded once, page-wide); later ones draw at once.
    void loadBubbleFont().then(() => { if (!this.disposed) this.characters.get(characterId)?.say(text); });
  }

  /** Text of the speech bubble over a character, or null (tests). */
  speechOf(characterId: string): string | null { return this.characters.get(characterId)?.speech() ?? null; }

  /** The character's shop sign shows (tests). */
  shopShownOf(characterId: string): boolean { return !!this.characters.get(characterId)?.shopPickObject(); }

  /** Screen point (px) at the middle of a character's shop sign, or null when it does not show (tests). */
  shopScreenPositionOf(characterId: string): [number, number] | null {
    const sprite = this.characters.get(characterId)?.shopPickObject();
    if (!sprite) return null;
    sprite.updateMatrixWorld(true);
    const point = sprite.getWorldPosition(new THREE.Vector3());
    point.y += sprite.scale.y / 2;
    point.project(this.cam.camera);
    const { w, h } = this.size();
    return [((point.x + 1) / 2) * w, ((1 - point.y) / 2) * h];
  }

  /** On-screen height (px) of a character's speech bubble, or null (tests). */
  speechScreenHeightOf(characterId: string): number | null {
    const sprite = this.characters.get(characterId)?.object3d.getObjectByName('speech-bubble');
    if (!sprite) return null;
    sprite.updateMatrixWorld(true);
    const base = sprite.getWorldPosition(new THREE.Vector3());
    const top = base.clone().setY(base.y + sprite.scale.y);
    const { h } = this.size();
    return Math.abs(base.project(this.cam.camera).y - top.project(this.cam.camera).y) / 2 * h;
  }

  breakVase(vaseId: string, byCharacterId: string, prize: boolean): [number, number] | null {
    if (this.disposed) return null;
    const at = this.vases.positionOf(vaseId);
    if (!at) return null;
    this.vases.hide(vaseId);
    this.characters.get(byCharacterId)?.punch(at);
    this.shatter(vaseId, at, prize);
    return at;
  }

  selfPosition(): [number, number] | null {
    const pose = this.selfPose();
    return pose ? [pose.x, pose.z] : null;
  }

  /** Pose of the local character now (with its height on a deck), or null. */
  private selfPose(): TownPose | null {
    const self = this.selfId ? this.characters.get(this.selfId) : undefined;
    return self ? this.pose(self.entry) : null;
  }

  /**
   * The vase stays whole until the swing lands (VASE_CONTACT_MS), then: clay shards
   * fly out, bounce once and fade, a dust puff rises, and a prize vase sparkles gold.
   */
  private shatter(vaseId: string, at: [number, number], prize: boolean): void {
    const group = new THREE.Group();
    group.name = 'vase-shatter';
    group.position.set(at[0], 0, at[1]);
    group.rotation.y = this.vases.rotationOf(vaseId);
    group.visible = false;
    const shardMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, transparent: true });
    const shards = buildShards(vaseId, this.vases.variantOf(vaseId), shardMaterial);
    for (const shard of shards) group.add(shard.mesh);
    const dustMaterial = new THREE.SpriteMaterial({ map: radialTexture('dust'), transparent: true, depthWrite: false, opacity: 0 });
    const dust = Array.from({ length: 8 }, (_, i) => {
      const sprite = new THREE.Sprite(dustMaterial);
      const a = (i / 8) * Math.PI * 2;
      sprite.position.set(Math.cos(a) * 0.15, 0.2, Math.sin(a) * 0.15);
      group.add(sprite);
      return { sprite, dir: new THREE.Vector3(Math.cos(a), 0.45 + (i % 3) * 0.15, Math.sin(a)) };
    });
    // Fine clay chips: one Points cloud, a burst faster and lower than the shards.
    const chipCount = 36;
    const chipBase = new Float32Array(chipCount * 6); // start xyz + velocity xyz
    for (let i = 0; i < chipCount; i++) {
      const a = (i / chipCount) * Math.PI * 2 + (i % 5) * 0.21;
      const speed = 1.6 + (i % 7) * 0.32;
      chipBase.set([Math.cos(a) * 0.18, 0.12 + (i % 4) * 0.12, Math.sin(a) * 0.18, Math.cos(a) * speed, 1.2 + (i % 5) * 0.55, Math.sin(a) * speed], i * 6);
    }
    const chipGeometry = new THREE.BufferGeometry();
    chipGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(chipCount * 3), 3));
    const chipMaterial = new THREE.PointsMaterial({ color: '#a2481f', size: 0.07, transparent: true, depthWrite: false });
    const chips = new THREE.Points(chipGeometry, chipMaterial);
    chips.frustumCulled = false;
    group.add(chips);
    // Impact ring on the ground.
    markerGeometry ??= new THREE.RingGeometry(0.28, 0.4, 28);
    const ringMaterial = new THREE.MeshBasicMaterial({ color: prize ? '#ffd76a' : '#f2c79a', transparent: true, opacity: 0, depthWrite: false, fog: false });
    const ring = new THREE.Mesh(markerGeometry, ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    group.add(ring);
    let spark: THREE.Points | null = null;
    let sparkMaterial: THREE.PointsMaterial | null = null;
    let sparkBase: Float32Array | null = null;
    if (prize) {
      const n = 40;
      sparkBase = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 * 3;
        const r = 0.08 + (i % 5) * 0.07;
        sparkBase.set([Math.cos(a) * r, 0.15 + (i % 8) * 0.09, Math.sin(a) * r], i * 3);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(sparkBase.slice(), 3));
      sparkMaterial = new THREE.PointsMaterial({ map: radialTexture('spark'), size: 0.34, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffd76a', fog: false });
      spark = new THREE.Points(geometry, sparkMaterial);
      group.add(spark);
    }
    const total = VASE_CONTACT_MS + SHATTER_MS;
    let landed = false;
    const p = new THREE.Vector3();
    this.addEffect(group, total, (t) => {
      const elapsed = t * total;
      if (elapsed < VASE_CONTACT_MS) return;
      if (!landed) { landed = true; group.visible = true; this.vases.hideInstance(vaseId); }
      const s = (elapsed - VASE_CONTACT_MS) / 1000;
      const k = s / (SHATTER_MS / 1000);
      for (const shard of shards) {
        const { start, velocity, spin } = shard;
        // Ballistic until it meets the ground, then one damped bounce.
        const tHit = (velocity.y + Math.sqrt(velocity.y * velocity.y + 2 * GRAVITY * start.y)) / GRAVITY;
        if (s < tHit) {
          p.set(start.x + velocity.x * s, start.y + velocity.y * s - 0.5 * GRAVITY * s * s, start.z + velocity.z * s);
        } else {
          const s2 = s - tHit;
          const vy = (GRAVITY * tHit - velocity.y) * 0.32;
          p.set(start.x + velocity.x * (tHit + s2 * 0.45), Math.max(0.01, vy * s2 - 0.5 * GRAVITY * s2 * s2), start.z + velocity.z * (tHit + s2 * 0.45));
        }
        shard.mesh.position.copy(p);
        const turn = Math.min(s, tHit + 0.15);
        shard.mesh.rotation.set(spin.x * turn, spin.y * turn, spin.z * turn);
      }
      shardMaterial.opacity = k < 0.65 ? 1 : Math.max(0, 1 - (k - 0.65) / 0.35);
      const d = Math.min(1, s / 0.6);
      dustMaterial.opacity = 0.8 * Math.sin(Math.PI * d);
      for (const puff of dust) {
        const spread = 0.15 + 0.6 * (1 - (1 - d) * (1 - d));
        puff.sprite.position.set(puff.dir.x * spread, 0.2 + puff.dir.y * d * 0.8, puff.dir.z * spread);
        puff.sprite.scale.setScalar(0.45 + 0.75 * d);
      }
      const chipPositions = chipGeometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < chipCount; i++) {
        const o = i * 6;
        chipPositions.setXYZ(i, chipBase[o] + chipBase[o + 3] * s, Math.max(0.02, chipBase[o + 1] + chipBase[o + 4] * s - 0.5 * GRAVITY * s * s), chipBase[o + 2] + chipBase[o + 5] * s);
      }
      chipPositions.needsUpdate = true;
      chipMaterial.opacity = Math.max(0, 1 - k * 1.2);
      const r = Math.min(1, s / 0.35);
      ring.scale.setScalar(1 + 2.6 * r);
      ringMaterial.opacity = 0.75 * (1 - r);
      if (spark && sparkMaterial && sparkBase) {
        const positions = spark.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < positions.count; i++) {
          positions.setXYZ(i, sparkBase[i * 3] * (1 + k * 1.6), sparkBase[i * 3 + 1] + k * 0.9, sparkBase[i * 3 + 2] * (1 + k * 1.6));
        }
        positions.needsUpdate = true;
        sparkMaterial.opacity = Math.sin(Math.PI * Math.min(1, k * 1.1));
      }
    }, () => {
      for (const shard of shards) shard.mesh.geometry.dispose();
      shardMaterial.dispose();
      dustMaterial.dispose();
      chipGeometry.dispose();
      chipMaterial.dispose();
      ringMaterial.dispose();
      spark?.geometry.dispose();
      sparkMaterial?.dispose();
    });
  }

  /**
   * Where a click at a pixel of the scene element walks to, or null off the town. In a town with decks the
   * city walls are raycast first: a hit on the walkway, on its merlons or within TOWN_DECK_SNAP_M below its top
   * lands on that deck (snapped onto its grid); a hit lower down a wall face lands on the ground in front of it.
   * Anything else is the ground under the pixel (towns without decks: always).
   */
  walkPoint(x: number, y: number): TownWalkPoint | null {
    const { w, h } = this.size();
    const def = this.init.def;
    this.raycaster.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), this.cam.camera);
    const ground = this.raycaster.ray.intersectPlane(this.groundPlane, new THREE.Vector3());
    if (def.decks?.length && this.world.walls.length) {
      const groundDistance = ground ? ground.distanceTo(this.raycaster.ray.origin) : Infinity;
      const wallHit = this.raycaster.intersectObjects(this.world.walls, true).find((hit) => {
        // Raycaster ignores `visible`: a wall hidden by the close-up camera must not catch the click.
        for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) if (!o.visible) return false;
        return true;
      });
      if (wallHit && wallHit.distance < groundDistance) {
        const p = wallHit.point;
        const deck = this.deckUnder(p.x, p.y, p.z);
        const onDeck = deck ? this.nav.nearestReachableOn(deck.id, p.x, p.z, def.spawn.x, def.spawn.z) : null;
        if (deck && onDeck) return { x: onDeck[0], z: onDeck[1], level: deck.id, y: deck.y };
        const clampX = Math.max(0, Math.min(def.size.w, p.x));
        const clampZ = Math.max(0, Math.min(def.size.h, p.z));
        const front = this.nav.nearestReachable(clampX, clampZ, def.spawn.x, def.spawn.z);
        if (front) return { x: front[0], z: front[1], level: null, y: 0 };
      }
    }
    if (!ground || ground.x < 0 || ground.z < 0 || ground.x > def.size.w || ground.z > def.size.h) return null;
    return { x: ground.x, z: ground.z, level: null, y: 0 };
  }

  /** The deck a wall hit at (x, y, z) belongs to: high enough, and over (or just beside) one of its rects. */
  private deckUnder(x: number, y: number, z: number): TownDeck | null {
    const m = DECK_RECT_MARGIN_M;
    for (const deck of this.init.def.decks ?? []) {
      if (y < deck.y - TOWN_DECK_SNAP_M || y > deck.y + DECK_TOP_MARGIN_M) continue;
      if (deck.rects.some((r) => x >= r.x - m && x <= r.x + r.w + m && z >= r.z - m && z <= r.z + r.d + m)) return deck;
    }
    return null;
  }

  /** Short ring where a click-to-move was sent (local feedback; the server decides the walk), at the level's height `y`. */
  markDestination(x: number, z: number, y = 0): void {
    if (this.disposed) return;
    markerGeometry ??= new THREE.RingGeometry(0.28, 0.4, 28);
    // Paved ground (Sierra's square, paths) is pulled towards the camera with polygonOffset so it wins over the
    // grass; the ring needs a stronger pull than any ground layer or the paving covers it.
    const material = new THREE.MeshBasicMaterial({
      color: '#ffe7a0', transparent: true, opacity: 0.9, depthWrite: false, fog: false,
      polygonOffset: true, polygonOffsetFactor: MARKER_POLYGON_OFFSET, polygonOffsetUnits: MARKER_POLYGON_OFFSET,
    });
    const ring = new THREE.Mesh(markerGeometry, material);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.05, z);
    ring.name = 'move-marker';
    this.addEffect(ring, MARKER_MS, (t) => {
      ring.scale.setScalar(1.4 - 0.6 * t);
      material.opacity = 0.9 * (1 - t);
    }, () => material.dispose());
  }

  /** Effects still playing (tests). */
  effectCount(): number { return this.effects.length; }

  screenPositionOf(kind: 'npc' | 'character', id: string): [number, number] | null {
    const character = (kind === 'npc' ? this.npcs : this.characters).get(id);
    if (!character) return null;
    const point = character.hitObject.getWorldPosition(new THREE.Vector3()).project(this.cam.camera);
    const { w, h } = this.size();
    return [((point.x + 1) / 2) * w, ((1 - point.y) / 2) * h];
  }

  /** Vertical extent of a character's click box in world units (tests: elevated NPCs). */
  hitBoxOf(kind: 'npc' | 'character', id: string): { minY: number; maxY: number } | null {
    const character = (kind === 'npc' ? this.npcs : this.characters).get(id);
    if (!character) return null;
    character.object3d.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(character.hitObject);
    return { minY: box.min.y, maxY: box.max.y };
  }

  worldPositionOf(kind: 'npc' | 'character', id: string): [number, number] | null {
    const character = (kind === 'npc' ? this.npcs : this.characters).get(id);
    return character ? [character.object3d.position.x, character.object3d.position.z] : null;
  }

  levelOf(kind: 'npc' | 'character', id: string): string | null {
    const character = (kind === 'npc' ? this.npcs : this.characters).get(id);
    if (!character || (kind === 'npc' && !this.wanderers.has(id))) return null;
    return this.pose(character.entry).level ?? null;
  }

  resize(): void {
    if (this.disposed) return;
    const { w, h } = this.size();
    this.renderer.setSize(w, h, false);
    this.cam.resize(w, h);
    this.renderNow();
  }

  renderNow(): void {
    if (this.disposed) return;
    this.renderer.render(this.scene, this.cam.camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    for (const effect of this.effects.splice(0)) { effect.object.removeFromParent(); effect.done?.(); }
    this.levelUps.dispose();
    for (const character of [...this.characters.values(), ...this.npcs.values()]) character.dispose();
    for (const material of this.npcMarkMaterials.values()) { material.map?.dispose(); material.dispose(); }
    this.npcMarkMaterials.clear();
    this.npcMarkers.clear();
    this.vases.dispose();
    this.fauna.dispose();
    this.auras.dispose();
    this.characters.clear();
    this.npcs.clear();
    this.factory.dispose();
    this.world.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  // ---- loop -----------------------------------------------------------------

  private pose(entry: TownRosterEntry): TownPose {
    return positionAt(this.init.def, this.nav, entry, this.init.now());
  }

  /**
   * Aura: a glowing column and a ring that widens from the feet, TOWN_AURA_MS
   * long. Purely visual and local: every client plays it when the roster says
   * someone arrived or left.
   */
  private aura(x: number, y: number, z: number, color: string): void {
    auraGeometry ??= new THREE.CylinderGeometry(0.75, 0.75, 2.6, 24, 1, true);
    markerGeometry ??= new THREE.RingGeometry(0.28, 0.4, 28);
    const column = new THREE.MeshBasicMaterial({
      color, map: auraGradient(), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    });
    const ringMaterial = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const group = new THREE.Group();
    group.name = 'aura';
    const cylinder = new THREE.Mesh(auraGeometry, column);
    cylinder.position.y = 1.3;
    const ring = new THREE.Mesh(markerGeometry, ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    group.add(cylinder, ring);
    group.position.set(x, y, z);
    this.addEffect(group, TOWN_AURA_MS, (t) => {
      const fade = Math.sin(Math.PI * t); // in and out
      column.opacity = 0.85 * fade;
      cylinder.scale.set(1 - 0.35 * t, 0.6 + 0.6 * t, 1 - 0.35 * t);
      cylinder.rotation.y = t * 2;
      ringMaterial.opacity = 0.9 * (1 - t);
      ring.scale.setScalar(1 + 3 * t);
    }, () => { column.dispose(); ringMaterial.dispose(); });
  }

  /** A character that left: aura where it stood, and it disappears halfway through it. */
  private vanish(character: TownCharacter, withAura = true): void {
    const at = character.object3d.position;
    if (withAura) this.aura(at.x, at.y, at.z, '#9fd8ff');
    this.addEffect(new THREE.Group(), TOWN_AURA_MS / 2, () => undefined, () => character.dispose());
  }

  private addEffect(object: THREE.Object3D, durationMs: number, step: (t: number) => void, done?: () => void): void {
    this.scene.add(object);
    step(0);
    this.effects.push({ object, startedAt: performance.now(), durationMs, step, done });
  }

  private updateEffects(): void {
    const now = performance.now();
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const effect = this.effects[i];
      const t = Math.min(1, (now - effect.startedAt) / effect.durationMs);
      effect.step(t);
      if (t >= 1) {
        effect.object.removeFromParent();
        effect.done?.();
        this.effects.splice(i, 1);
      }
    }
  }

  /** Reports each church-bell strike that fell since the last frame (the sound is the component's: town-scene). */
  private ringChurchBell(now: number): void {
    if (!this.world.hasChurchBell || !this.init.onChurchBell) return;
    const from = this.bellCheckedAt;
    this.bellCheckedAt = now;
    if (from === null) return;
    for (const strike of churchStrikesBetween(from, now)) this.init.onChurchBell(strike.strike, strike.of);
  }

  private tick(dtMs: number): void {
    this.cam.step(dtMs);
    const camera = this.cam.camera;
    this.frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const selfPose = this.selfPose();
    const self: [number, number] | null = selfPose ? [selfPose.x, selfPose.z] : null;
    this.fader.update(camera.position, selfPose ? { x: selfPose.x, z: selfPose.z, y: selfPose.y ?? 0 } : null, dtMs);
    // After the fader: the reveal composes with the occlusion fade and writes the final uFade.
    this.interiors.update(self ? { x: self[0], z: self[1] } : null, dtMs);
    // After the reveal: the close-up never hides a building that is open this frame.
    this.applyCloseUp();
    const target = this.cam.centre;
    const point = new THREE.Vector3();
    const lodOf = (pose: TownPose) => townLod(Math.hypot(pose.x - target.x, pose.z - target.z), this.frustum.containsPoint(point.set(pose.x, (pose.y ?? 0) + 1, pose.z)));
    const now = this.init.now();
    const drawn = this.drawnSet(now);
    const bearers: TownAuraBearer[] = [];
    const around = new THREE.Sphere(new THREE.Vector3(), 1.6); // a character with its weapon
    for (const [id, character] of this.characters) {
      // Over the cap: hidden (no pose, no mixer), kept loaded so it comes back at once.
      const show = drawn.has(id);
      character.object3d.visible = show;
      if (!show) continue;
      const pose = positionAt(this.init.def, this.nav, character.entry, now);
      if (this.inTheWay(pose.x, pose.z)) { character.object3d.visible = false; continue; }
      const lod = lodOf(pose);
      character.update(pose, dtMs, lod, now, this.walkingByHand(character.entry.move, now));
      const worn = !!character.entry.statuses?.length && pose.state !== 'stairs';
      if (!worn && !character.hasGearGlow()) continue;
      // Everyone on screen glows, however many they are.
      around.center.set(pose.x, (pose.y ?? 0) + 1, pose.z);
      const onScreen = this.frustum.intersectsSphere(around);
      if (character.hasGearGlow()) character.showGearGlow(onScreen);
      if (worn && onScreen) bearers.push({ entry: character.entry, pose, self: id === this.selfId });
    }
    for (const [id, npc] of this.npcs) {
      const standing = this.npcPoses.get(id);
      const pose = !standing ? positionAt(this.init.def, this.nav, npc.entry, now)
        : NPC_VISUALS[id]?.dances && npcDancing(now) ? { ...standing, state: 'dance' as const } : standing;
      npc.update(pose, dtMs, lodOf(pose), now);
      if (id !== this.talkId && this.inTheWay(pose.x, pose.z)) npc.object3d.visible = false;
    }
    this.auras.update(bearers, now, camera, target);
    this.fauna.update(now, dtMs, target);
    this.world.update(now);
    this.ringChurchBell(now);
    this.updateEffects();
    this.levelUps.update(performance.now(), camera, this.host.clientHeight, (id) => {
      const body = this.characters.get(id)?.object3d;
      return body?.visible ? { x: body.position.x, y: body.position.y, z: body.position.z, head: body.position.y + 1.9 } : null;
    });
    this.renderNow();
  }

  /** Characters drawn this frame: everyone under the cap; over it, re-ranked at most once a second. */
  private drawnSet(now: number): Set<string> {
    const at = performance.now();
    if (this.drawn && (this.characters.size <= this.drawCap || at - this.drawnAt < DRAW_CAP_REFRESH_MS)) return this.drawn;
    if (this.characters.size <= this.drawCap) {
      this.drawn = new Set(this.characters.keys());
    } else {
      const positions = new Map<string, { x: number; z: number }>();
      for (const [id, character] of this.characters) {
        const pose = positionAt(this.init.def, this.nav, character.entry, now);
        positions.set(id, { x: pose.x, z: pose.z });
      }
      const entries = [...this.characters.values()].map((c) => c.entry);
      this.drawn = drawnCharacterIds(entries, this.selfId, positions, this.cam.centre, this.drawCap, this.partyIds);
    }
    this.drawnAt = at;
    return this.drawn;
  }

  /** Characters drawn now and in the scene (tests, perf readout). */
  drawnCount(): number {
    let n = 0;
    for (const character of this.characters.values()) if (character.object3d.visible) n++;
    return n;
  }

  /**
   * Close-up camera: name plates shrink with the distance (keeping their
   * closest top-down screen size), and obstacles wholly between the camera
   * and the characters it looks at are hidden, so a house or a tree crown
   * never fills the frame. A revealed building is never hidden: its own reveal
   * fade already opens it, and its interior must stay drawn.
   */
  private applyCloseUp(): void {
    // Every frame (a no-op when unchanged): characters that joined since get it too.
    const plateScale = Math.min(1, this.cam.viewDistance / TOWN_CAMERA_MIN_DISTANCE);
    // Speech bubbles keep one size on screen at every zoom (zooming out never makes them unreadable).
    const bubbleScale = this.cam.viewDistance / TOWN_CAMERA_MIN_DISTANCE;
    for (const character of this.characters.values()) { character.setPlateScale(plateScale); character.setBubbleScale(bubbleScale); }
    // Up close the box says who talks: their plate would hang half out of the picture.
    for (const [id, npc] of this.npcs) npc.setPlateScale(id === this.talkId && this.cam.facingSomebody ? 1e-3 : plateScale);
    const closeUp = this.cam.pitchDeg < CLOSE_UP_PITCH_DEG;
    if (!closeUp && !this.obstacleBounds) return;
    this.obstacleBounds ??= this.world.group.children
      .filter((o) => o.name.startsWith('obstacle:'))
      // Only tall kinds: a well, a bench or a flower bed never fills the frame, and hiding one made it blink out as you zoomed in.
      // In a conversation those too, when they cover the one who talks (the fountain, a post).
      .map((object) => ({ object, box: new THREE.Box3().setFromObject(object), tall: CLOSE_UP_HIDDEN_KINDS.has(object.name.slice('obstacle:'.length)) }));
    const camera = this.cam.camera;
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const focusDepth = this.cam.viewDistance - 0.6;
    const corner = new THREE.Vector3();
    const { centre } = this.cam, sight = this.cam.facingSomebody
      ? [0.7, 1.6].map((up) => new THREE.Ray(camera.position.clone(), corner.set(centre.x, this.cam.floor + up, centre.z).sub(camera.position).normalize().clone())) : [];
    for (const { object, box, tall } of this.obstacleBounds) {
      let hide = false;
      // A revealed building already dissolves its roof and front walls; hiding it would take its floor,
      // furniture and opaque back wall with it while you stand inside (its box is the whole 90 m tower).
      const building = object.userData['buildingId'] as string | undefined;
      if (closeUp && (tall || sight.some((ray) => ray.intersectsBox(box))) && !(building && this.interiors.isRevealed(building)) && (box.containsPoint(camera.position) || this.frustum.intersectsBox(box))) {
        // Farthest corner along the view: in front of the characters if it is closer than they are.
        let far = -Infinity;
        for (let i = 0; i < 8; i++) {
          corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
          far = Math.max(far, corner.sub(camera.position).dot(forward));
        }
        hide = far < focusDepth || box.containsPoint(camera.position);
      }
      object.visible = !hide;
    }
    if (!closeUp) this.obstacleBounds = null;
  }

  private startLoop(): void {
    if (!this.started || this.frame !== null || this.disposed || document.hidden || !this.active) return;
    const step = (at: number) => {
      this.frame = requestAnimationFrame(step);
      const dt = this.lastFrameAt === null ? 0 : Math.min(250, at - this.lastFrameAt);
      this.lastFrameAt = at;
      const ratio = this.resolution.frame(at);
      if (ratio !== null) this.renderer.setPixelRatio(ratio);
      const started = this.perf ? performance.now() : 0;
      this.tick(dt);
      this.perf?.frame(at, performance.now() - started, this.renderer.info.render, this.drawnCount(), this.characters.size);
    };
    this.frame = requestAnimationFrame(step);
  }

  /**
   * Whether a click-to-move still drives the character: from the click until it wanders on its own again
   * (TOWN_MOVE_RESUME_MS after arriving). The player shop sign hides meanwhile.
   */
  private walkingByHand(move: TownMove | null | undefined, now: number): boolean {
    if (!move) return false;
    let until = this.manualUntil.get(move);
    if (until === undefined) {
      until = townMoveArrival(this.nav, move) + TOWN_MOVE_RESUME_MS;
      this.manualUntil.set(move, until);
    }
    return now < until;
  }

  private stopLoop(): void {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    this.lastFrameAt = null;
  }

  private size(): { w: number; h: number } {
    return { w: Math.max(1, this.host.clientWidth), h: Math.max(1, this.host.clientHeight) };
  }
}
