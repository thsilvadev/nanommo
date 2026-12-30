/**
 * The battle arena scene: one WebGLRenderer, the scenery, one view per combatant,
 * the visual effects (vfx/). It draws what a frame source returns for `now`
 * (the pure projection: arena-phase / arena-actions) and computes nothing about
 * the battle itself. Loaded on demand (three.js stays out of the initial bundle).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CharacterAssetCache } from '../../../shared/character-viewer/character-asset-cache';
import { loadAppearanceCatalog } from '../../../shared/character-viewer/appearance-catalog';
import { MonsterModel } from '../../../shared/monster-viewer/monster-model';
import { TownCharacter, TownCharacterFactory } from '../town-scene/town-character';
import { AdaptiveResolution } from '../adaptive-resolution';
import { ArenaActorView, rosterEntry, type ArenaActorVisual } from './arena-actor-views';
import { ARENA_AUTO_ZOOM, ARENA_CAMERA_FOV_DEG, ARENA_CAMERA_PITCH_DEG, ArenaDamageHeat, cellToWorld, frameCells, headroomDistance, orbitCamera, withHeadroom, zoomedFrame } from './arena-camera';
import type { ArenaSceneFrame } from './arena-phase';
import type { ArenaRegionId } from './arena-region';
import type { ArenaBattle } from './arena.types';
import { ArenaScenery, arenaLight, fogShift } from './arena-scenery';
import { insideStadium, stadiumFrame } from './stadium/stadium-camera';
import { StadiumDirector } from './stadium/stadium-director';
import { STADIUM_BACKGROUND, TournamentStadium, type StadiumCrowdFrame } from './stadium/tournament-stadium';
import { PasserLayer, type PasserAnchor, type PasserPlayer } from './passers/passer-layer';
import { LevelUpLayer } from '../../../shared/character-viewer/level-up-layer';
import { VfxLayer } from './vfx/vfx-layer';
import { emitVfx, type VfxBody } from './vfx/vfx-quads';

export type { ArenaActorVisual } from './arena-actor-views';
export interface ArenaFrameInput { scene: ArenaSceneFrame; visuals: Map<string, ArenaActorVisual>; region: ArenaRegionId; /** The battle on screen, if any (the HUD's gambit cards follow it; the 3D scene does not read it). */ battle?: ArenaBattle | null; /** Tournament: time into the battle on screen (drives the stadium's sunset and night). */ battleElapsedMs?: number; /** Tournament: the two sides' colours and cheers in the stands. */ crowd?: StadiumCrowdFrame }
export type ArenaFrameSource = (nowMs: number) => ArenaFrameInput | null;
export interface ArenaAnchor { x: number; y: number; visible: boolean }

export interface ArenaRuntimeHandle {
  /** What to draw each frame (null: keep the last frame). */
  setSource(source: ArenaFrameSource | null): void;
  /** Head anchor of every drawn actor, CSS px relative to the canvas (HUD bars, names, numbers). */
  screenAnchors(): Map<string, ArenaAnchor>;
  /** Hidden arena: stop the render loop; showing it again resumes it. */
  setActive(active: boolean): void;
  isRendering(): boolean;
  /** Draw one frame now (tests, and the first frame before the loop runs). */
  renderOnce(nowMs: number): void;
  actorCount(): number;
  /** The player's camera: zoom 0…1 towards `focusId` (or `selfId` when that one is not a living fighter). */
  setView(view: ArenaView): void;
  /** Pixels at the bottom of the view covered by the chat: the camera centres on what is left above them (the stadium frames itself). */
  setBottomInset?(px: number): void;
  /** The scenery of `region` is on screen with every texture loaded (the map fade clears then). */
  sceneryReady(region: ArenaRegionId): boolean;
  /**
   * Gets these species ready to draw (textures on the GPU, shaders linked), one species per frame,
   * so none stalls the frame it first appears on. A newer call supersedes an unfinished one. Never throws.
   */
  warmMonsters(ids: string[]): Promise<void>;
  /** The light of someone who went up a level, on their body (`text`: the level, in the player's language). */
  levelUp?(id: string, text: string): void;
  /** Other players of this map, who now and then run by behind the fight (none in the stadium; null: nobody). */
  setPassers?(mapId: string | null, players: readonly PasserPlayer[], gone?: (characterId: string) => boolean): void;
  /** Those on screen now, as `screenAnchors` places the fighters. */
  passerAnchors?(): readonly PasserAnchor[];
  resize(): void;
  dispose(): void;
}

/** yawDeg / pitchDeg: the player's orbit round the look point (0 / ARENA_CAMERA_PITCH_DEG: the broadcast camera). */
/** `auto`: the camera drifts to where the most damage is dealt; `follow`: it stays on `focusId` (or `selfId`). */
export type ArenaCameraMode = 'auto' | 'follow';
/** The name and bars hang this far above the head. */
const PLATE_ABOVE_HEAD_M = 0.35;

export interface ArenaView { focusId: string | null; selfId: string; zoom: number; yawDeg: number; pitchDeg: number; mode?: ArenaCameraMode }

export interface ArenaRuntimeInit { assetBase: string; catalogUrl?: string; /** The tournament's stadium instead of a region's scenery. */ stadium?: boolean; onContextLost: () => void; now?: () => number }

const MAX_PIXEL_RATIO = 1.5;
/** Camera follow time constant (≈ 95 % of the way in 3×). */
const CAMERA_FOLLOW_MS = 260;
/** The automatic camera glides slower, so a burst of hits elsewhere is a pan, not a cut. */
const AUTO_FOLLOW_MS = 900;
/** The director's moves (close-ups, sweeps): slower, a broadcast camera operator rather than a snap. */
const DIRECTOR_FOLLOW_MS = 650;
/** Clear colour behind the painted sky (regions without painted layers set their own, arenaLight). */
const ARENA_SKY_COLOR = '#9fc8ec';

export async function createArenaRuntime(host: HTMLElement, init: ArenaRuntimeInit): Promise<ArenaRuntimeHandle> {
  const loader = new GLTFLoader();
  const cache = CharacterAssetCache.shared(init.assetBase, (url) => loader.loadAsync(url));
  const catalog = await loadAppearanceCatalog(init.catalogUrl);
  return new ArenaRuntime(host, init, new TownCharacterFactory(cache, catalog));
}

class ArenaRuntime implements ArenaRuntimeHandle {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(ARENA_CAMERA_FOV_DEG, 16 / 9, 0.5, 400);
  private readonly scenery?: ArenaScenery;
  private readonly stadium?: TournamentStadium;
  private readonly hemi = new THREE.HemisphereLight('#fff6e6', '#5a6a3a', 1.6);
  private readonly sun = new THREE.DirectionalLight('#ffffff', 2.2);
  private litRegion: ArenaRegionId | null = null;
  private readonly views = new Map<string, ArenaActorView>();
  private readonly vfx = new VfxLayer();
  private readonly levelUps = new LevelUpLayer();
  private readonly passers: PasserLayer | null = null;
  private readonly anchors = new Map<string, ArenaAnchor>();
  private readonly cleanups: Array<() => void> = [];
  private source: ArenaFrameSource | null = null;
  private frame: number | null = null;
  private active = false;
  private disposed = false;
  private lastMs: number | null = null;
  /** Camera framing: follows `target` smoothly; re-aimed per battle, and outwards when someone leaves the frame. */
  private readonly heat = new ArenaDamageHeat();
  private cam = { key: '', at: { x: 0, z: 0, d: 30, lens: 0 }, target: { x: 0, z: 0, d: 30, lens: 0 } };
  /** The tournament's automatic director (stadium, auto mode, in battle), one per battle; and its eased angles. */
  private director: StadiumDirector | null = null;
  private directorKey = '';
  private directorShotStart = -1;
  private angle = { yaw: 0, pitch: ARENA_CAMERA_PITCH_DEG };
  private readonly now: () => number;
  private warmRun = 0;
  private readonly resolution: AdaptiveResolution | null = null;

  constructor(private readonly host: HTMLElement, init: ArenaRuntimeInit, private readonly factory: TownCharacterFactory) {
    this.now = init.now ?? Date.now;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    // The tournament's stadium keeps its own fixed sharpness.
    if (!init.stadium) this.resolution = new AdaptiveResolution(ratio, 'arena');
    this.renderer.setPixelRatio(this.resolution?.ratio ?? ratio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    const lost = (event: Event) => { event.preventDefault(); init.onContextLost(); };
    canvas.addEventListener('webglcontextlost', lost);
    this.cleanups.push(() => canvas.removeEventListener('webglcontextlost', lost));
    // Shaders link before a model is first drawn (no stall on the frame it appears).
    factory.prepare = (object) => this.prepare(object);

    this.scene.background = new THREE.Color(ARENA_SKY_COLOR);
    if (init.stadium) {
      this.stadium = new TournamentStadium(this.renderer.capabilities.getMaxAnisotropy());
      this.scene.add(this.stadium.group);
      (this.scene.background as THREE.Color).set(STADIUM_BACKGROUND);
      // The fighters cast shadows too, so the map is drawn on every frame: a map drawn once stayed painted on the
      // ring where they had stood, and redrawn only when the light turned it jumped in blocks.
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.shadowMap.autoUpdate = true;
    } else {
      this.sun.position.set(-8, 16, 12);
      this.scene.add(this.hemi, this.sun);
      this.scenery = new ArenaScenery(this.renderer.capabilities.getMaxAnisotropy());
      this.scene.add(this.scenery.group);
      this.passers = new PasserLayer((player) => new TownCharacter(factory, rosterEntry(player.characterId, player.name, player.look), { arena: true }));
      this.passers.reduced = (this.resolution?.ratio ?? ratio) < ratio;
      this.scene.add(this.passers.group);
    }
    this.scene.add(this.vfx.group, this.levelUps.group);

    const resize = new ResizeObserver(() => this.resize());
    resize.observe(host);
    this.cleanups.push(() => resize.disconnect());
    const visibility = () => (document.hidden || !this.active ? this.stopLoop() : this.startLoop());
    document.addEventListener('visibilitychange', visibility);
    this.cleanups.push(() => document.removeEventListener('visibilitychange', visibility));
    this.resize();
  }

  setSource(source: ArenaFrameSource | null): void { this.source = source; }
  levelUp(id: string, text: string): void { this.levelUps.play(id, text); }
  setPassers(mapId: string | null, players: readonly PasserPlayer[], gone?: (characterId: string) => boolean): void { this.passers?.setPlayers(mapId, players, gone); }
  passerAnchors(): readonly PasserAnchor[] { return this.passers?.anchors(this.camera, this.host.clientWidth, this.host.clientHeight) ?? []; }

  async warmMonsters(ids: string[]): Promise<void> {
    const run = ++this.warmRun;
    for (const id of ids) {
      if (this.disposed || run !== this.warmRun) return;
      try {
        const model = await MonsterModel.load(id);
        try { if (!this.disposed) await this.prepare(model.object3d); } finally { model.dispose(); }
      } catch { /* no model of its own: drawn as a character or a capsule */ }
      // One species per frame: a warm never makes one long frame.
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }

  /** Before an object is first drawn: its textures on the GPU and its shaders linked. */
  private prepare(object: THREE.Object3D): Promise<unknown> {
    if (this.disposed) return Promise.resolve();
    const textures = new Set<THREE.Texture>();
    object.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        for (const value of Object.values(m ?? {})) if ((value as THREE.Texture | null)?.isTexture) textures.add(value as THREE.Texture);
      }
    });
    for (const texture of textures) { try { this.renderer.initTexture(texture); } catch { /* drawn (and uploaded) on first use instead */ } }
    return this.renderer.compileAsync(object, this.camera, this.scene).catch(() => undefined);
  }
  screenAnchors(): Map<string, ArenaAnchor> { return this.anchors; }
  isRendering(): boolean { return this.frame !== null; }
  actorCount(): number { return this.views.size; }
  sceneryReady(region: ArenaRegionId): boolean { return (this.scenery?.ready(region) ?? true); }
  private view: ArenaView = { focusId: null, selfId: '', zoom: 0, yawDeg: 0, pitchDeg: ARENA_CAMERA_PITCH_DEG };
  private bottomInset = 0;
  setView(view: ArenaView): void {
    // The viewer turned or zoomed the automatic camera: the director steps aside for a while.
    const prev = this.view;
    if (this.director && prev.mode === 'auto' && view.mode === 'auto' && (prev.zoom !== view.zoom || prev.yawDeg !== view.yawDeg || prev.pitchDeg !== view.pitchDeg)) this.director.pause(this.now());
    this.view = { ...view };
  }

  setBottomInset(px: number): void {
    if (this.stadium) return;
    this.bottomInset = Math.max(0, px);
    this.applyInset();
  }

  /** The picture slides up by half of what is covered, so the fight sits in the middle of the rest. */
  private applyInset(): void {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    if (this.bottomInset) this.camera.setViewOffset(w, h, 0, this.bottomInset / 2, w, h);
    else if (!this.stadium) this.camera.clearViewOffset();
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active && !document.hidden) this.startLoop(); else this.stopLoop();
  }

  resize(): void {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.applyInset();
  }

  renderOnce(nowMs: number, frameAt = nowMs): void {
    if (this.disposed) return;
    const input = this.source?.(nowMs);
    const dt = this.lastMs === null ? 0 : Math.min(250, Math.max(0, frameAt - this.lastMs));
    this.lastMs = frameAt;
    if (input) {
      this.apply(input, nowMs, dt);
      this.camera.updateMatrixWorld();
      this.passers?.update(nowMs, frameAt, input.region, this.scenery!.walkedM, this.camera);
    }
    this.levelUps.update(frameAt, this.camera, this.host.clientHeight, (id) => {
      const view = this.views.get(id);
      if (view) return view.hidden ? null : { x: view.object3d.position.x, y: 0, z: view.object3d.position.z, head: view.headHeight() };
      return this.passers?.bodyOf(id) ?? null;
    });
    this.renderer.render(this.scene, this.camera);
    this.updateAnchors();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    for (const view of this.views.values()) view.dispose();
    this.views.clear();
    this.vfx.dispose();
    this.levelUps.dispose();
    this.passers?.dispose();
    this.scenery?.dispose();
    this.stadium?.dispose();
    for (const c of this.cleanups) c();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  private startLoop(): void {
    if (this.frame !== null || this.disposed) return;
    const loop = (frameAt: number) => {
      // Somebody running by must not cost the fight its sharpness for good: those frames do not count.
      const ratio = this.passers?.running ? null : this.resolution?.frame(frameAt) ?? null;
      if (ratio !== null) {
        this.renderer.setPixelRatio(ratio);
        if (this.passers) this.passers.reduced = ratio < Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      }
      this.renderOnce(this.now(), frameAt);
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  private stopLoop(): void {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
  }

  private apply(input: ArenaFrameInput, nowMs: number, dtMs: number): void {
    const { scene } = input;
    this.scenery?.setRegion(input.region, nowMs);
    if (this.stadium) {
      this.stadium.update(nowMs, input.battleElapsedMs ?? null, input.crowd);
      (this.scene.background as THREE.Color).set(this.stadium.background);
    }
    if (this.scenery && input.region !== this.litRegion) {
      this.litRegion = input.region;
      const light = arenaLight(input.region);
      this.hemi.color.set(light.sky); this.hemi.groundColor.set(light.ground); this.hemi.intensity = light.hemi;
      this.sun.color.set(light.sun); this.sun.intensity = light.sunIntensity;
      const background = light.background ?? ARENA_SKY_COLOR;
      (this.scene.background as THREE.Color).set(background);
      this.scene.fog = light.fog ? new THREE.Fog(background, light.fog.near, light.fog.far) : null;
    }

    // Views: create for new actors, drop the ones that left the frame.
    const seen = new Set<string>();
    for (const actor of scene.frame.actors) {
      const visual = input.visuals.get(actor.id) ?? { id: actor.id, team: 'a', kind: 'character', name: actor.id, look: null, monsterId: null } as ArenaActorVisual;
      let view = this.views.get(actor.id);
      if (!view) { view = new ArenaActorView(visual, this.factory); this.views.set(actor.id, view); this.scene.add(view.object3d); }
      // Gear only changes between battles: the walkers are re-dressed outside battles.
      if (scene.phase !== 'battle' && visual.kind === 'character') view.setLook(visual.look);
      seen.add(actor.id);
      const p = cellToWorld(actor);
      view.object3d.position.set(p.x, 0, p.z);
      view.update(actor, nowMs, scene.frame.feedback);
    }
    for (const [id, view] of this.views) if (!seen.has(id)) { view.dispose(); this.views.delete(id); }

    this.updateCamera(scene, dtMs, nowMs);
    this.updateVfx(scene, nowMs);
    // The scenery follows the camera along x (the party travels right battle after battle).
    this.scenery?.update(scene.scroll, dtMs, nowMs, this.cam.at.x, (this.view.yawDeg * Math.PI) / 180);
  }

  /** Effects of this instant, placed on the bodies as they were just drawn (after the camera: quads face it). */
  private updateVfx(scene: ArenaSceneFrame, nowMs: number): void {
    const poses = new Map(scene.frame.actors.map(actor => [actor.id, actor]));
    const frame = emitVfx({
      cues: scene.frame.vfx, actors: scene.frame.actors, nowMs,
      world: {
        body: (id): VfxBody | null => {
          const view = this.views.get(id);
          const pose = poses.get(id);
          return view ? { hands: view.visual.kind === 'character', x: view.object3d.position.x, z: view.object3d.position.z, facing: pose?.facing ?? 1, headingRad: pose?.headingRad, feet: view.feetHeight(), head: view.headHeight(), aim: view.aimHeight() } : null;
        },
        cell: (cell) => cellToWorld({ row: cell.row, column: cell.column + scene.origin }),
      },
    });
    this.vfx.update(frame, this.camera);
  }

  private updateCamera(scene: ArenaSceneFrame, dtMs: number, nowMs: number): void {
    const living = scene.frame.actors.filter((a) => a.deadAtMs === null && !a.fleeing && !a.veil?.hidden);
    const cells = (living.length ? living : scene.frame.actors).map((a) => ({ row: a.row, column: a.column }));
    const shot = this.stadium ? stadiumFrame(cells, { width: Math.max(1, this.host.clientWidth), height: Math.max(1, this.host.clientHeight) }) : null;
    const framed = shot ?? frameCells(cells, this.camera.aspect, scene.origin, Math.max(0.25, 1 - this.bottomInset / Math.max(1, this.host.clientHeight)));
    // The player's zoom: towards the focused fighter, or their own character when that one is down.
    const battle = scene.phase === 'battle' || scene.phase === 'wipe';
    const key = battle ? `battle:${scene.battleId}` : 'walk';
    if (key !== this.cam.key) this.heat.reset();
    // Automatic camera: towards the heat of recent damage; none, the whole fight.
    const auto = this.view.mode === 'auto';
    if (auto) this.heat.update(scene.frame.feedback, nowMs);
    // Tournament: the director picks the shot (null while the viewer has the camera, or outside a battle).
    const directing = !!this.stadium && auto && battle;
    if (directing && this.directorKey !== key) {
      this.director = new StadiumDirector(scene.battleId ?? key, { calm: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false });
      this.directorKey = key;
    } else if (!directing) { this.director = null; this.directorKey = ''; }
    this.director?.observe(scene.frame.actors, scene.frame.feedback, nowMs);
    const directed = this.director?.shot(nowMs) ?? null;
    const framing = directed && (directed.kind === 'close' || directed.kind === 'low') && directed.focusId ? this.director!.focusCell(directed.focusId) : null;
    const hot = auto && battle && directed?.kind !== 'orbit' && !framing ? this.heat.hotspot(living) : null;
    const focused = auto ? null : living.find((a) => a.id === this.view.focusId) ?? living.find((a) => a.id === this.view.selfId) ?? null;
    const point = framing ?? hot ?? focused;
    const zoom = framing ? directed!.zoom : hot ? Math.max(ARENA_AUTO_ZOOM, this.view.zoom) : this.view.zoom;
    const zoomed = zoom > 0 && !!point;
    const aimed = zoomed ? zoomedFrame(framed, cellToWorld(point!), zoom) : framed;
    // Tall fighters (a treant face to face) push the camera back until their bars are in the picture. The stadium frames its own.
    const want = shot ? aimed : withHeadroom(aimed, headroomDistance(this.heads(living), { x: aimed.targetX, z: aimed.targetZ }, this.host.clientHeight, this.bottomInset, this.view.yawDeg, this.view.pitchDeg), this.view.zoom);
    // Zoomed in, the focused fighter comes to the middle of the picture.
    const lens = (shot?.lens ?? 0) * (1 - (zoomed ? zoom : 0));
    const first = this.cam.key === '';
    if (key !== this.cam.key || !battle || zoomed) {
      // Walking, entering, leaving: follow the ideal frame. A new battle: aim at its frame.
      this.cam.target = { x: want.targetX, z: want.targetZ, d: want.distance, lens };
    } else if (want.distance > this.cam.target.d * 1.02 || lens < this.cam.target.lens - 0.02) {
      // Someone left the frame during the battle: open up, never close in.
      this.cam.target = { x: want.targetX, z: want.targetZ, d: want.distance, lens };
    }
    this.cam.key = key;
    if (first) this.cam.at = { ...this.cam.target };
    // Critically damped follow: smooth whatever the frame rate.
    const k = 1 - Math.exp(-dtMs / (directed ? DIRECTOR_FOLLOW_MS : hot ? AUTO_FOLLOW_MS : CAMERA_FOLLOW_MS));
    const at = this.cam.at, to = this.cam.target;
    // A kill close-up is a cut: on its first frame the camera is simply there.
    const cut = !!directed?.cut && directed.startMs !== this.directorShotStart;
    if (directed) this.directorShotStart = directed.startMs;
    if (cut) Object.assign(at, to); else { at.x += (to.x - at.x) * k; at.z += (to.z - at.z) * k; at.d += (to.d - at.d) * k; }
    at.lens += (to.lens - at.lens) * k;
    // Angles: the director's eased (an orbit sweeps across its shot); otherwise the viewer's, as they set them.
    if (directed) {
      const sweep = directed.yawToDeg === undefined ? 0 : Math.min(1, Math.max(0, (nowMs - directed.startMs) / Math.max(1, directed.untilMs - directed.startMs)));
      const yaw = directed.yawToDeg === undefined ? directed.yawDeg : directed.yawDeg + (directed.yawToDeg - directed.yawDeg) * (sweep * sweep * (3 - 2 * sweep));
      const pitch = directed.pitchDeg ?? this.view.pitchDeg;
      if (cut) this.angle = { yaw, pitch };
      else { this.angle.yaw += (yaw - this.angle.yaw) * k; this.angle.pitch += (pitch - this.angle.pitch) * k; }
    } else {
      this.angle = { yaw: this.view.yawDeg, pitch: this.view.pitchDeg };
    }
    if (this.scenery && this.litRegion && this.scene.fog instanceof THREE.Fog) {
      const haze = arenaLight(this.litRegion).fog!, back = fogShift(at.d);
      this.scene.fog.near = haze.near + back; this.scene.fog.far = haze.far + back;
      this.scenery.fogBack.value = back;
    }
    const { position: orbit, lookAt } = orbitCamera(at, this.angle.yaw, this.angle.pitch);
    const position = this.stadium ? insideStadium(orbit, lookAt) : orbit;
    this.camera.position.set(position.x, position.y, position.z);
    this.camera.lookAt(lookAt.x, lookAt.y, lookAt.z);
    if (this.stadium) this.shiftLens(at.lens);
  }

  /** Where the bars of each living fighter hang, as `updateAnchors` places them. */
  private heads(living: ReadonlyArray<{ id: string }>): Array<{ x: number; y: number; z: number }> {
    return living.flatMap(({ id }) => {
      const view = this.views.get(id);
      return view && !view.hidden ? [{ x: view.object3d.position.x, y: view.headHeight() + PLATE_ABOVE_HEAD_M, z: view.object3d.position.z }] : [];
    });
  }

  /** Slides the picture down by `shift` of half its height without tilting the camera. */
  private shiftLens(shift: number): void {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.camera.setViewOffset(w, h, 0, (-shift * h) / 2, w, h);
  }

  private updateAnchors(): void {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    const v = new THREE.Vector3();
    this.anchors.clear();
    for (const [id, view] of this.views) {
      v.copy(view.object3d.position).setY(view.headHeight() + PLATE_ABOVE_HEAD_M).project(this.camera);
      const visible = !view.hidden && v.z < 1 && v.x > -1.1 && v.x < 1.1 && v.y > -1.1 && v.y < 1.1;
      this.anchors.set(id, { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, visible });
    }
  }
}
