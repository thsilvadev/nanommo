import * as THREE from 'three';
import { mulberry32Seed } from '@nanommo/shared';
import { CLIP_SECONDS, type AnimationState } from '../../../../shared/character-animation/animation-state';
import type { ArenaRegionId } from '../arena-region';
import { ARENA_RELIEF } from '../arena-scenery';
import { arenaShore, terrainHeight } from '../arena-terrain';
import type { ArenaCharacterLook } from '../arena.types';
import { PASSER_GAP_M, PASSER_WALK_MS, passerMove, passingRun, slotAt, type PasserStopKind, type PassingRun } from './passer-schedule';

export interface PasserPlayer { characterId: string; name: string; level: number; online: boolean; partyId: string | null; partyLeaderId: string | null; look: ArenaCharacterLook }
/** Over the head of somebody running by; `feetY`: where they step (CSS px, like the fighters' anchors). */
export interface PasserAnchor { player: PasserPlayer; x: number; y: number; feetY: number; visible: boolean }

/** What the layer needs of a body (TownCharacter). */
export interface PasserBody {
  readonly object3d: THREE.Object3D; readonly ready: Promise<void>; elevation: number;
  gearReady(): Promise<void>;
  drive(state: AnimationState, nowMs: number, x: number, z: number, yaw: number): void;
  setShadowCast(on: boolean): void;
  dispose(): void;
}

export const MAX_PASSERS = 3;
/** Behind the last row (−10.8 m) and its feet: from … to. */
const STRIP: readonly [number, number] = [-17, -20];
/** On Gods' Bridge just before the parapet (−14.6 m); in the two forests before the undergrowth (from −14.3 m), which would hide them. */
const STRIPS: Partial<Record<ArenaRegionId, readonly [number, number]>> = { gods_bridge: [-13.8, -13.8], kwaioua_forest: [-13.4, -14.2], caete: [-13.4, -14.2] };
/** Bodies load this long before they are due; one that is not ready this long after misses its turn. */
const LEAD_MS = 8_000, LATE_MS = 6_000;
/** Nobody runs for longer, a stop aside (a camera turned along the strip meanwhile never sees them leave). */
const RUN_MAX_MS = 30_000;
/** A camera turned so far that it sees more of the strip than this has no near edge to come from: nobody runs. */
const VIEW_MAX_M = 110;
/** A longer gap between frames is a hidden tab: whoever was running is gone, not teleported. */
const HIDDEN_MS = 1_000;
/** The fight comes first: this slow for this long, nobody new for a while (a screen of 30 frames a second is not slow). */
const SLOW_FRAME_MS = 38, SLOW_WINDOW_MS = 3_000, REST_MS = 60_000;
/** Out of the picture by this much before they appear or disappear (metres). */
const MARGIN_M = 2;

interface Runner { /** Their place in the group: it stays when somebody else is taken out. */ index: number; player: PasserPlayer; body: PasserBody; ready: boolean }
interface Pass { run: PassingRun; runners: Runner[]; failed: boolean; /** Null until they run. */ from: { atMs: number; x: number; walkedM: number; /** Where the first of them stops, from `x`. */ stopM: number | null } | null }

/** Kneeling takes this much of the Gather clip, the hands are busy up to the second instant, and then they get up. */
const KNELT_MS = 1_200, RISE_MS = 3_600, GATHER_MS = CLIP_SECONDS.Gather * 1000, SIT_DOWN_MS = CLIP_SECONDS.SitDown * 1000, TURN_MS = 500;

/** Somebody who stopped for `stayMs`, `ms` into it. The clips play there and back, so they last as long as the stop. */
function stayState(kind: PasserStopKind, ms: number, stayMs: number, nowMs: number, loopOffsetMs: number): AnimationState {
  const at = (clip: 'Gather' | 'SitDown', clipMs: number): AnimationState => ({ base: 'Idle', loopOffsetMs, oneShot: { clip, startedAtMs: nowMs - clipMs, speed: 1 } });
  if (kind === 'sit') return ms < SIT_DOWN_MS ? at('SitDown', ms) : ms > stayMs - SIT_DOWN_MS ? at('SitDown', stayMs - ms) : { base: 'Sit', loopOffsetMs };
  const riseAt = stayMs - (GATHER_MS - RISE_MS), busy = riseAt - KNELT_MS, reach = RISE_MS - KNELT_MS;
  if (ms < KNELT_MS) return at('Gather', ms);
  if (ms >= riseAt) return at('Gather', RISE_MS + ms - riseAt);
  // An odd number of halves, there and back, ends where they get up.
  const halves = Math.max(1, 2 * Math.floor(busy / reach / 2) + 1), phase = (ms - KNELT_MS) / busy * halves, half = Math.floor(phase), part = phase - half;
  return at('Gather', KNELT_MS + reach * (half % 2 ? 1 - part : part));
}

/** Other players running by behind the fight. A layer of its own: the battle, its camera and its actors do not know of it. */
export class PasserLayer {
  readonly group = new THREE.Group();
  /** A machine that had to lower its resolution shows one at a time. */
  reduced = false;
  private mapId: string | null = null;
  private players: readonly PasserPlayer[] = [];
  private pass: Pass | null = null;
  private lastSlot = -1;
  private region: ArenaRegionId | null = null;
  private frameAt: number | null = null;
  private frames = 0;
  private span = 0;
  private restUntil = -Infinity;
  /** Slot and list that gave nobody: not drawn again on every frame. */
  private nobody: { slot: number; players: readonly PasserPlayer[] } | null = null;
  private readonly point = new THREE.Vector3();
  private readonly matrix = new THREE.Matrix4();

  /** Somebody is on the scene right now. */
  get running(): boolean { return !!this.pass?.from; }

  constructor(private readonly createBody: (player: PasserPlayer) => PasserBody) { this.group.name = 'arena:passers'; }

  /** A newer list does not touch who is already running, even if they left the map; `gone`: who must not be seen any more (blocked). */
  setPlayers(mapId: string | null, players: readonly PasserPlayer[], gone: (characterId: string) => boolean = () => false): void {
    if (mapId !== this.mapId) { this.clear(); this.lastSlot = -1; }
    this.mapId = mapId; this.players = players;
    // Nobody at all: turned off.
    if (!mapId) this.clear();
    if (!this.pass) return;
    const out = this.pass.runners.filter((runner) => gone(runner.player.characterId));
    for (const { body } of out) { body.object3d.removeFromParent(); body.dispose(); }
    this.pass.runners = this.pass.runners.filter((runner) => !out.includes(runner));
    if (!this.pass.runners.length) this.pass = null;
  }

  /** After the camera and the scenery of this frame. `walkedM`: how far the ground slid under the scene. */
  update(nowMs: number, frameAt: number, region: ArenaRegionId, walkedM: number, camera: THREE.PerspectiveCamera): void {
    const dt = this.frameAt === null ? 0 : frameAt - this.frameAt;
    this.frameAt = frameAt;
    if (region !== this.region || dt > HIDDEN_MS) this.clear();
    this.region = region;
    this.watchSpeed(dt, frameAt);
    if (!this.pass) this.prepare(nowMs, frameAt);
    const pass = this.pass;
    if (!pass) return;
    const [from, to] = STRIPS[region] ?? STRIP, z = from + (to - from) * pass.run.depth;
    const { direction } = pass.run, view = this.view(camera, z);
    if (!pass.from) {
      if (nowMs < pass.run.startMs) return;
      if (pass.failed || nowMs > pass.run.startMs + LATE_MS) { this.clear(); return; }
      if (!pass.runners.every((runner) => runner.ready)) return;
      if (!view || view[1] - view[0] > VIEW_MAX_M) { this.clear(); return; }
      const { stop } = pass.run;
      pass.from = { atMs: nowMs, x: direction > 0 ? view[0] - MARGIN_M : view[1] + MARGIN_M, walkedM, stopM: stop && MARGIN_M + (view[1] - view[0]) * stop.at };
    }
    const { stop } = pass.run, stayMs = stop?.ms ?? 0, ranMs = nowMs - pass.from.atMs, move = passerMove(ranMs, pass.from.stopM, stayMs);
    const head = pass.from.x + direction * move.m - (walkedM - pass.from.walkedM);
    const last = head - direction * PASSER_GAP_M * pass.runners.at(-1)!.index;
    // Gone once the last of them is past the far edge of what the camera sees now, wherever it turned.
    const left = !view || (direction > 0 ? last - view[1] : view[0] - last) > MARGIN_M;
    if (ranMs < 0 || ranMs > RUN_MAX_MS + (stop ? stayMs + PASSER_WALK_MS : 0) || left) { this.clear(); return; }
    for (const { index, player, body } of pass.runners) {
      const x = head - direction * PASSER_GAP_M * index;
      body.elevation = terrainHeight(x + walkedM, z, ARENA_RELIEF[region], arenaShore(region));
      const loopOffsetMs = mulberry32Seed(player.characterId) % 667, kind = stop?.kinds[index] ?? 'gather', { stayedMs } = move;
      const state: AnimationState = move.phase === 'stay' ? stayState(kind, stayedMs, stayMs, nowMs, loopOffsetMs) : { base: move.phase === 'walk' ? 'Walk' : 'Sprint', loopOffsetMs };
      // Half turned to the picture while they are at it, and back again.
      const turned = move.phase === 'stay' ? THREE.MathUtils.smoothstep(Math.min(stayedMs, stayMs - stayedMs), 0, TURN_MS) : 0;
      body.drive(state, nowMs, x, z, direction * THREE.MathUtils.lerp(Math.PI / 2, kind === 'sit' ? 0.35 : 0.75, turned));
      body.object3d.visible = true;
    }
  }

  /** Where somebody running by stands now, if they are on the scene. */
  bodyOf(characterId: string): { x: number; y: number; z: number; head: number } | null {
    const runner = this.pass?.from ? this.pass.runners.find((one) => one.player.characterId === characterId) : null;
    if (!runner) return null;
    const { x, y, z } = runner.body.object3d.position;
    return { x, y, z, head: y + runner.player.look.heightCm / 100 };
  }

  anchors(camera: THREE.Camera, width: number, height: number): PasserAnchor[] {
    if (!this.pass?.from) return [];
    const at = (body: PasserBody, up: number) => {
      const v = this.point.copy(body.object3d.position); v.y += up; v.project(camera);
      return { x: (v.x * 0.5 + 0.5) * width, y: (-v.y * 0.5 + 0.5) * height, visible: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 };
    };
    return this.pass.runners.map(({ player, body }) => ({ player, ...at(body, player.look.heightCm / 100 + 0.35), feetY: at(body, 0).y }));
  }

  dispose(): void { this.setPlayers(null, []); this.group.removeFromParent(); }

  private prepare(nowMs: number, frameAt: number): void {
    if (!this.mapId || frameAt < this.restUntil) return;
    const slot = slotAt(nowMs + LEAD_MS);
    if (slot <= this.lastSlot) return;
    if (this.nobody?.slot === slot && this.nobody.players === this.players) return;
    const run = passingRun(this.mapId, this.players, slot, this.reduced ? 1 : MAX_PASSERS);
    // The list may still be on its way: asked again on the next frame, while there is time.
    this.nobody = run ? null : { slot, players: this.players };
    if (!run || nowMs < run.startMs - LEAD_MS) return;
    this.lastSlot = slot;
    // Opened in the middle of it: the next one.
    if (nowMs > run.startMs) return;
    const pass: Pass = { run, runners: [], failed: false, from: null };
    for (const [index, id] of run.ids.entries()) {
      const player = this.players.find((one) => one.characterId === id)!;
      const body = this.createBody(player), runner: Runner = { index, player, body, ready: false };
      body.object3d.visible = false;
      body.setShadowCast(false);
      body.ready.then(() => body.gearReady()).then(() => { runner.ready = true; }, () => { pass.failed = true; });
      this.group.add(body.object3d);
      pass.runners.push(runner);
    }
    this.pass = pass;
  }

  private clear(): void {
    for (const { body } of this.pass?.runners ?? []) { body.object3d.removeFromParent(); body.dispose(); }
    this.pass = null;
  }

  private watchSpeed(dt: number, frameAt: number): void {
    if (dt <= 0 || dt > HIDDEN_MS) { this.frames = this.span = 0; return; }
    this.frames++; this.span += dt;
    if (this.span < SLOW_WINDOW_MS) return;
    if (this.span / this.frames > SLOW_FRAME_MS) this.restUntil = frameAt + REST_MS;
    this.frames = this.span = 0;
  }

  /**
   * From where to where the camera sees the strip, or null. Exact at any angle: clip coordinates are linear along a
   * straight line, so each side of the picture cuts it at one point.
   */
  private view(camera: THREE.PerspectiveCamera, z: number): [number, number] | null {
    const m = this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    // At height 1: value(x) = a + b·x, for the across and the depth of the picture.
    const across = [m[4] + m[8] * z + m[12], m[0]], depth = [m[7] + m[11] * z + m[15], m[3]];
    let from = -Infinity, to = Infinity;
    for (const [a, b] of [[depth[0] - camera.near, depth[1]], [depth[0] - across[0], depth[1] - across[1]], [depth[0] + across[0], depth[1] + across[1]]]) {
      if (Math.abs(b) < 1e-9) { if (a < 0) return null; continue; }
      if (b > 0) from = Math.max(from, -a / b); else to = Math.min(to, -a / b);
    }
    return from < to ? [from, to] : null;
  }
}
