/**
 * One combatant in the arena scene: its model (a dressed character, a monster, or a
 * placeholder until/unless one loads), posed from its ArenaActorFrame, plus what the
 * frame says around it — blob shadow, cast ring, stun stars, sleep z's, the ice of Freeze and Frost Heart,
 * hit flash, exit (sink and fade).
 */
import * as THREE from 'three';
import { defaultAppearance, type TownRosterEntry } from '@nanommo/shared';
import type { AnimationState } from '../../../shared/character-animation/animation-state';
import { animationStateToMonster } from '../../../shared/monster-viewer/monster-animation-state';
import { MonsterModel, loadMonsterManifest, monsterManifestKey, type MonsterManifestEntry } from '../../../shared/monster-viewer/monster-model';
import { showSouls } from '../../../shared/character-viewer/soul-skulls';
import { TownCharacter, type TownCharacterFactory } from '../town-scene/town-character';
import type { ArenaFlash } from '../../../shared/battle-feedback-style';
import type { ArenaActorFrame, ArenaFeedback } from './arena-actions';
import { arenaHoverM, monsterScale } from './arena-camera';
import { SERVANT_SCALE, servantLook, type ServantLook } from './servant-look';
import { VFX_PALETTE, statusVfx } from './vfx/vfx-recipes';
import type { ArenaCharacterLook, ArenaTeam } from './arena.types';

/** What the runtime needs to draw an actor (from ArenaActorDef, or a walking party member). */
export interface ArenaActorVisual {
  id: string; team: ArenaTeam; kind: 'character' | 'monster' | 'pet'; name: string;
  selectedEmblem?: string | null;
  look: ArenaCharacterLook | null; monsterId: string | null;
  /** A necromancer's servant: the id of its owner. */
  servantOf?: string;
  /** For the HUD bars (absent for walkers). */
  maxHp?: number; maxSp?: number;
}

const FLASH_COLORS: Record<ArenaFlash, string> = { white: '#ffffff', red: '#ff3b3b', green: '#4dff6a', orange: '#ff9a2e', darkred: '#6b0000' };
const FLASH_MS = 180;
/** Rage: the body glows white once a second. */
export const ARENA_PULSE_MS = 1000;
const PULSE_STRENGTH = 0.75;
/** How much of the body the ice covers at 1, 2 and 3 stacks of Freeze: feet, waist, chest. */
export const ARENA_ICE_COVER = [0.22, 0.48, 0.74] as const;
/** Frost Heart: the block closes over the head (of the body's height), in this long. */
export const ARENA_BLOCK_COVER = 1.16;
const BLOCK_CLOSE_MS = 220;
/** A frozen body shows blue through the ice. */
const BLOCK_TINT = 0.55;
const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Glow of a pulsing body at `now`, 0..1 (a steady half glow when the system asks for less motion). */
export function arenaPulse(nowMs: number, still = false): number {
  return still ? PULSE_STRENGTH / 2 : PULSE_STRENGTH * Math.pow(0.5 + 0.5 * Math.cos((nowMs / ARENA_PULSE_MS) * Math.PI * 2), 2);
}
/** An invisible body, for those who still see it: this see-through, after a short fade. */
export const ARENA_VEIL_OPACITY = 0.45;
const VEIL_FADE_MS = 300;
const TEAM_RING: Record<ArenaTeam, string> = { a: '#ffcf5a', b: '#c070ff' };
/** Teleport light column: rises from the feet past the top of the view in BEAM_RISE_MS. */
export const ARENA_BEAM_HEIGHT_M = 16;
const BEAM_RISE_MS = 700;
let beamTexture: THREE.CanvasTexture | null = null;
/** Vertical glow: brightest at the feet, still visible at the top (it reaches the ceiling of the view). */
function beamGradient(): THREE.CanvasTexture {
  if (beamTexture) return beamTexture;
  const c = document.createElement('canvas'); c.width = 4; c.height = 128;
  const g = c.getContext('2d')!; const grad = g.createLinearGradient(0, 128, 0, 0);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.25, 'rgba(255,255,255,0.75)'); grad.addColorStop(1, 'rgba(255,255,255,0.45)');
  g.fillStyle = grad; g.fillRect(0, 0, 4, 128);
  return (beamTexture = new THREE.CanvasTexture(c));
}

// ---- shared, page-wide pieces -------------------------------------------------
let blobTexture: THREE.CanvasTexture | null = null;
function radialTexture(inner: string, outer: string): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!; const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, inner); grad.addColorStop(1, outer); g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function blob(): THREE.CanvasTexture { return (blobTexture ??= radialTexture('rgba(0,0,0,0.55)', 'rgba(0,0,0,0)')); }
const textures = new Map<string, THREE.CanvasTexture>();
/** A glyph (★, z, Z) drawn once into a texture. */
function glyph(text: string, color: string, stroke: string): THREE.CanvasTexture {
  const key = `${text}|${color}`;
  let t = textures.get(key);
  if (!t) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!; g.font = 'bold 48px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 6; g.strokeStyle = stroke; g.strokeText(text, 32, 34); g.fillStyle = color; g.fillText(text, 32, 34);
    t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; textures.set(key, t);
  }
  return t;
}

interface Posable { object3d: THREE.Object3D; drive(state: AnimationState, nowMs: number, yaw: number): void; height(): number; dispose(): void; ready: boolean }

export function rosterEntry(id: string, name: string, look: { sex: 'male' | 'female'; heightCm: number; appearance: any; dominantHand?: 'right' | 'left'; equipment?: any; refinement?: any; essence?: any }): TownRosterEntry {
  return {
    characterId: id, name, level: 1, appearance: look.appearance ?? defaultAppearance(), sex: look.sex, heightCm: look.heightCm, seed: 0, online: true,
    sleeping: null, wakeFrom: null, lastSeenAt: new Date(0).toISOString(), dominantHand: look.dominantHand ?? 'right',
    equipment: look.equipment ?? {}, refinement: look.refinement ?? undefined, essence: look.essence ?? undefined,
  };
}

/** A dressed character (players, and monsters drawn as characters such as the Bandit). */
class CharacterModel implements Posable {
  readonly character: TownCharacter;
  ready = false;
  /** `dressed`: ready only once its equipment is on, not as soon as the body is. */
  constructor(factory: TownCharacterFactory, entry: TownRosterEntry, dressed = false) {
    this.character = new TownCharacter(factory, entry, { arena: true });
    void this.character.ready.then(() => (dressed ? this.character.gearReady() : undefined)).then(() => { this.ready = true; }, () => undefined);
  }
  get object3d() { return this.character.object3d; }
  drive(state: AnimationState, nowMs: number, yaw: number) { this.character.drive(state, nowMs, 0, 0, yaw); }
  holdShield(held: boolean) { this.character.holdShield(held); }
  height() { return ((this.character.entry.heightCm ?? 175) / 100) * 1.02; }
  setEntry(entry: TownRosterEntry) { this.character.setEntry(entry); }
  dispose() { this.character.dispose(); }
}

class MonsterPosable implements Posable {
  readonly object3d = new THREE.Group();
  ready = true;
  private scale = 1;
  constructor(readonly model: MonsterModel) {
    const size = model.nativeSize;
    this.scale = monsterScale(size.width, size.height);
    model.object3d.scale.multiplyScalar(this.scale);
    this.object3d.add(model.object3d);
  }
  drive(state: AnimationState, nowMs: number, yaw: number) {
    this.object3d.rotation.y = yaw;
    this.model.drive(animationStateToMonster(state), state.freezeAtMs !== undefined ? Math.min(nowMs, state.freezeAtMs) : nowMs);
  }
  height() { return this.model.nativeSize.height * this.scale; }
  dispose() { this.model.dispose(); }
}

/** Nothing on screen: a model that is still loading (it appears whole once ready, never as a capsule first). */
class EmptyPosable implements Posable {
  readonly object3d = new THREE.Group();
  ready = true;
  drive(_state: AnimationState, _nowMs: number, yaw: number) { this.object3d.rotation.y = yaw; }
  height() { return 1.7; }
  dispose() { /* nothing owned */ }
}

/** Grey (or team-tinted) capsule: a character without a look, or a monster without a model. */
class PlaceholderPosable implements Posable {
  readonly object3d = new THREE.Group();
  ready = true;
  private readonly owned: Array<{ dispose(): void }> = [];
  constructor(color: string) {
    const geometry = new THREE.CapsuleGeometry(0.32, 0.9, 4, 12);
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.75 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = 0.78;
    this.object3d.add(mesh);
    this.owned.push(geometry, material);
  }
  drive(state: AnimationState, nowMs: number, yaw: number) {
    this.object3d.rotation.y = yaw;
    const t = state.freezeAtMs !== undefined ? Math.min(nowMs, state.freezeAtMs) : nowMs;
    const dead = state.oneShot?.clip === 'Dead';
    this.object3d.rotation.z = dead ? Math.PI / 2 * 0.9 : 0;
    this.object3d.position.y = dead ? 0.1 : Math.abs(Math.sin(t / (state.base === 'Walk' || state.base === 'Sprint' ? 160 : 600))) * 0.06;
  }
  height() { return 1.7; }
  dispose() { for (const o of this.owned) o.dispose(); }
}

/** What changes how the model is dressed: its statuses are drawn around it (frame.effects). */
const lookKey = (look: ArenaCharacterLook | null) => JSON.stringify(look ? { ...look, statuses: undefined } : look);

export class ArenaActorView {
  /** At the actor's feet; the runtime places it on the grid. */
  readonly object3d = new THREE.Group();
  private posable: Posable;
  private pending: Posable | null = null;
  private readonly shadow: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly fx = new THREE.Group();
  private stars: THREE.Sprite[] = [];
  private zs: THREE.Sprite[] = [];
  private ice: THREE.Group | null = null;
  private block: THREE.Group | null = null;
  private beam: THREE.Group | null = null;
  private souls: THREE.Mesh | null = null;
  /** As the battle last told; between battles, as the look does once it changes. */
  private soulCount = 0;
  /** A servant's green eyes and rim, on the body now shown. */
  private servant: ServantLook | null = null;
  private readonly scale: number;
  private lookSouls = 0;
  private readonly owned: Array<{ dispose(): void }> = [];
  /** Materials this view cloned for itself (flash and fade never touch shared materials). */
  private readonly tinter = new ArenaTint();
  private lookKey: string;
  private disposed = false;
  /** Flyers: metres above the ground this frame (the shadow stays on the ground). */
  private hover = 0;
  private readonly still = reducedMotion();

  constructor(readonly visual: ArenaActorVisual, private readonly factory: TownCharacterFactory, manifest: Promise<Record<string, MonsterManifestEntry>> = loadMonsterManifest()) {
    this.object3d.name = `arena:${visual.id}`;
    this.scale = visual.servantOf ? SERVANT_SCALE : 1;
    this.object3d.scale.setScalar(this.scale);
    this.lookKey = lookKey(visual.look);
    this.soulCount = this.lookSouls = visual.look?.souls ?? 0;
    const loads = visual.kind === 'character' ? !!visual.look : !!visual.monsterId;
    this.posable = loads ? new EmptyPosable() : new PlaceholderPosable(visual.team === 'a' ? '#8fa6c8' : '#9a8f86');
    this.object3d.add(this.posable.object3d);

    const shadowGeometry = new THREE.PlaneGeometry(1.4, 1.4);
    const shadowMaterial = new THREE.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false });
    this.shadow = new THREE.Mesh(shadowGeometry, shadowMaterial);
    this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.y = 0.02; this.shadow.renderOrder = 1;
    const ringGeometry = new THREE.RingGeometry(0.55, 0.78, 40);
    const ringMaterial = new THREE.MeshBasicMaterial({ color: TEAM_RING[visual.team], transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(ringGeometry, ringMaterial);
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.04; this.ring.renderOrder = 2;
    this.object3d.add(this.shadow, this.ring, this.fx);
    this.owned.push(shadowGeometry, shadowMaterial, ringGeometry, ringMaterial);

    if (visual.kind === 'character' && visual.look) this.swap(new CharacterModel(factory, rosterEntry(visual.id, visual.name, visual.look)));
    else if (visual.kind !== 'character' && visual.monsterId) void this.loadMonster(visual.monsterId, manifest);
  }

  /** Gear changes between battles: re-dress the walking character. */
  setLook(look: ArenaCharacterLook | null): void {
    const key = lookKey(look);
    if (key === this.lookKey) return;
    this.lookKey = key;
    if (!look) return;
    if ((look.souls ?? 0) !== this.lookSouls) this.soulCount = this.lookSouls = look.souls ?? 0;
    const entry = rosterEntry(this.visual.id, this.visual.name, look);
    if (this.posable instanceof CharacterModel) this.posable.setEntry(entry);
    else this.swap(new CharacterModel(this.factory, entry));
  }

  /** Invisible to the viewer: not drawn, and nothing hangs over its head. */
  hidden = false;

  /** Head height above the ground, metres (status effects and the HUD anchor sit there); flyers included. */
  headHeight(): number { return this.scale * (this.hover + this.posable.height()); }
  /** The feet (flyers: up in the air). */
  feetHeight(): number { return this.scale * this.hover; }
  /** Where projectiles and hits land: the body, flyers included. */
  aimHeight(): number { return this.scale * (this.hover + this.posable.height() * 0.6); }

  update(frame: ArenaActorFrame, nowMs: number, feedback: ArenaFeedback[]): void {
    if (this.pending?.ready) this.commit();
    const yaw = frame.headingRad ?? frame.facing * Math.PI / 2;
    this.posable.drive(frame.anim, nowMs, yaw);
    if (this.posable instanceof CharacterModel) this.posable.holdShield(!frame.shieldAway);
    const exit = frame.exit ?? 0;
    const fading = frame.veil ? Math.min(1, Math.max(0, (nowMs - frame.veil.sinceMs) / VEIL_FADE_MS)) : 0;
    this.hidden = !!frame.veil?.hidden;
    this.object3d.visible = !this.hidden || fading < 1;
    const opacity = (1 - exit) * (1 - fading * (1 - (this.hidden ? 0 : ARENA_VEIL_OPACITY)));
    this.hover = arenaHoverM(this.visual.kind === 'character' ? null : this.visual.monsterId, frame.deadAtMs, nowMs);
    const bob = this.posable instanceof PlaceholderPosable ? this.posable.object3d.position.y : 0;
    this.posable.object3d.position.y = bob + this.hover - exit * 0.6;
    const head = this.hover + this.posable.height();
    this.servant?.eyes(frame.deadAtMs === null);

    // Cast ring: pulses while casting.
    const ringMaterial = this.ring.material as THREE.MeshBasicMaterial;
    ringMaterial.opacity = frame.cast ? 0.55 + 0.25 * Math.sin(nowMs / 120) : 0;
    this.ring.scale.setScalar(frame.cast ? 1 + 0.08 * Math.sin(nowMs / 200) : 1);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = opacity;

    this.updateStars(frame.statuses.includes('stun'), head, nowMs);
    this.updateZs(frame.statuses.includes('sleep'), head, nowMs);
    const block = frame.effects?.find((e) => statusVfx(e.id)?.body === 'block');
    this.updateIce(block ? 0 : frame.effects?.find((e) => statusVfx(e.id)?.body === 'ice')?.stacks ?? 0, this.posable.height());
    this.updateBlock(block ? nowMs - block.sinceMs : null, this.posable.height());
    this.updateBeam(frame.teleport ?? null, nowMs);
    // Walkers, and a battle that has told nothing yet, carry no statuses: the souls stay as they were.
    if (frame.effects) this.soulCount = frame.effects.find((e) => statusVfx(e.id)?.body === 'souls')?.stacks ?? 0;
    this.souls = showSouls(this.fx, this.souls, this.soulCount);

    // Hit flash: the newest flash on this actor, fading over FLASH_MS.
    const hit = feedback.filter((f) => f.targetId === this.visual.id && f.flash && nowMs - f.atMs < FLASH_MS).pop();
    const strength = hit ? 1 - (nowMs - hit.atMs) / FLASH_MS : 0;
    const pulsing = hit ? undefined : frame.effects?.find((e) => statusVfx(e.id)?.body === 'pulse');
    if (pulsing) this.tint(VFX_PALETTE[statusVfx(pulsing.id)!.color][0], arenaPulse(nowMs, this.still), opacity);
    else if (block && !hit) this.tint(VFX_PALETTE[statusVfx(block.id)!.color][1], BLOCK_TINT, opacity);
    else this.tint(hit?.flash ? FLASH_COLORS[hit.flash] : '#000000', strength, opacity);
  }

  dispose(): void {
    this.disposed = true;
    this.servant?.dispose();
    this.posable.dispose();
    this.pending?.dispose();
    this.beam?.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); });
    this.block?.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); });
    this.ice?.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); });
    for (const s of [...this.stars, ...this.zs]) s.material.dispose();
    for (const o of this.owned) o.dispose();
    this.tinter.dispose();
    this.object3d.removeFromParent();
  }

  private async loadMonster(monsterId: string, manifest: Promise<Record<string, MonsterManifestEntry>>): Promise<void> {
    const entry = (await manifest.catch(() => ({} as Record<string, MonsterManifestEntry>)))[monsterManifestKey(monsterId)];
    if (this.disposed) return;
    if (entry?.rig === 'char' && entry.character) {
      const c = entry.character;
      this.swap(new CharacterModel(this.factory, rosterEntry(this.visual.id, this.visual.name, { sex: c.sex, heightCm: c.heightCm, appearance: c.appearance, equipment: c.equipment }), !!this.visual.servantOf));
      return;
    }
    const model = await MonsterModel.loadOrPlaceholder(monsterId);
    if (this.disposed) { model.dispose(); return; }
    if (this.visual.servantOf) this.servant = servantLook(model.object3d, monsterId);
    // Shaders linked before it is first drawn (no stall on the frame it appears).
    await this.factory?.prepare?.(model.object3d)?.catch(() => undefined);
    if (this.disposed) { model.dispose(); return; }
    this.swap(new MonsterPosable(model));
  }

  /** Show `next` once it is ready (characters dress asynchronously). */
  private swap(next: Posable): void {
    this.pending?.dispose();
    this.pending = next;
    if (next.ready) this.commit();
  }

  private commit(): void {
    const next = this.pending!;
    this.pending = null;
    this.posable.object3d.removeFromParent();
    this.posable.dispose();
    this.posable = next;
    this.object3d.add(next.object3d);
    // One drawn as a character: its body and equipment are on by now.
    if (this.visual.servantOf && next instanceof CharacterModel) { this.servant?.dispose(); this.servant = servantLook(next.object3d, this.visual.monsterId!); }
  }

  /** Emissive tint (hit flash) and opacity (exit) on this view's own material copies. */
  private tint(color: string, strength: number, opacity: number): void {
    this.tinter.apply(this.posable.object3d, color, strength, opacity);
  }

  private updateStars(on: boolean, head: number, nowMs: number): void {
    if (on && !this.stars.length) {
      for (let i = 0; i < 5; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glyph('★', '#ffe14d', '#7a5200'), depthTest: false })); s.scale.setScalar(0.5); s.renderOrder = 20; this.stars.push(s); this.fx.add(s); }
    }
    this.stars.forEach((s, i) => {
      s.visible = on;
      const a = nowMs / 450 + (i / this.stars.length) * Math.PI * 2;
      s.position.set(Math.cos(a) * 0.55, head + 0.25 + Math.sin(a * 2) * 0.05, Math.sin(a) * 0.55);
    });
  }

  private updateZs(on: boolean, head: number, nowMs: number): void {
    if (on && !this.zs.length) {
      for (const [i, text] of ['z', 'Z', 'z'].entries()) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glyph(text, '#dfe9ff', '#1b2a55'), transparent: true, depthTest: false })); s.scale.setScalar(0.45 + i * 0.15); s.renderOrder = 20; this.zs.push(s); this.fx.add(s); }
    }
    this.zs.forEach((s, i) => {
      s.visible = on;
      const t = ((nowMs / 1600) + i / 3) % 1;
      s.position.set(0.2 + t * 0.5, head + 0.15 + t * 1.0, 0);
      s.material.opacity = Math.sin(t * Math.PI);
    });
  }

  /** Teleport: a half-translucent blue column of light around the kneeling body, rising to the top of the view. */
  private updateBeam(teleport: { startedAtMs: number } | null, nowMs: number): void {
    if (teleport && !this.beam) {
      this.beam = new THREE.Group();
      this.beam.name = 'teleport-beam';
      const layers: Array<[number, string, number]> = [[0.72, '#3d9bff', 0.32], [0.46, '#bfe4ff', 0.38]];
      for (const [radius, color, opacity] of layers) {
        const geometry = new THREE.CylinderGeometry(radius, radius, ARENA_BEAM_HEIGHT_M, 36, 1, true);
        geometry.translate(0, ARENA_BEAM_HEIGHT_M / 2, 0); // base at the feet, scaled upwards
        const material = new THREE.MeshBasicMaterial({ color, map: beamGradient(), transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.userData['baseOpacity'] = opacity;
        mesh.renderOrder = 14;
        this.beam.add(mesh);
      }
      this.fx.add(this.beam);
    }
    if (!this.beam) return;
    this.beam.visible = !!teleport;
    if (!teleport) return;
    const rise = Math.min(1, Math.max(0, (nowMs - teleport.startedAtMs) / BEAM_RISE_MS));
    this.beam.scale.set(1, Math.max(0.001, rise), 1);
    const pulse = 0.85 + 0.15 * Math.sin(nowMs / 140);
    this.beam.children.forEach((child, i) => {
      const mesh = child as THREE.Mesh;
      (mesh.material as THREE.MeshBasicMaterial).opacity = Number(mesh.userData['baseOpacity']) * pulse;
      mesh.rotation.y = (nowMs / 900) * (i % 2 ? -1 : 1);
    });
  }

  /** Skulls circling it (tests). */
  soulsShown(): number { return this.souls?.userData['souls'] ?? 0; }

  /** Teleport light column shown (tests). */
  beamVisible(): boolean { return !!this.beam?.visible; }

  /** Freeze only slows: the ice climbs the body with the stacks and the body keeps moving. */
  private updateIce(stacks: number, body: number): void {
    if (stacks > 0 && !this.ice) {
      const geometry = new THREE.CylinderGeometry(0.5, 0.72, 1, 7, 1);
      geometry.translate(0, 0.5, 0); // base at the feet, scaled upwards
      const block = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ color: '#9fdcff', emissive: '#2a6f9c', emissiveIntensity: 0.35, transparent: true, opacity: 0.5, roughness: 0.12, metalness: 0, clearcoat: 1, flatShading: true, depthWrite: false }));
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), new THREE.LineBasicMaterial({ color: '#f2fcff', transparent: true, opacity: 0.8 }));
      // Crystals round the base, leaning outwards.
      const spike = new THREE.ConeGeometry(0.13, 0.6, 5); spike.translate(0, 0.3, 0);
      const crystals = new THREE.Group();
      for (let i = 0; i < 6; i++) { const c = new THREE.Mesh(spike, block.material); const a = (i / 6) * Math.PI * 2 + 0.3; c.position.set(Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62); c.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); c.scale.setScalar(0.75 + (i % 3) * 0.3); crystals.add(c); }
      this.ice = new THREE.Group();
      this.ice.name = 'ice';
      const column = new THREE.Group(); column.add(block, edges);
      this.ice.add(column, crystals);
      this.ice.renderOrder = 15;
      this.fx.add(this.ice);
    }
    if (!this.ice) return;
    this.ice.visible = stacks > 0;
    if (!stacks) return;
    const width = Math.max(1, Math.min(1.6, body * 0.5));
    this.ice.position.y = this.hover;
    this.ice.scale.set(width, 1, width);
    this.ice.children[0].scale.y = body * ARENA_ICE_COVER[Math.min(stacks, ARENA_ICE_COVER.length) - 1];
  }

  /** How high the ice reaches, metres above the feet (tests). */
  iceHeight(): number { return this.ice?.visible ? this.ice.children[0].scale.y : 0; }

  /** Frost Heart: the whole body inside one thick, faceted block of ice, two lumps grown against its foot. */
  private updateBlock(sinceMs: number | null, body: number): void {
    if (sinceMs !== null && !this.block) {
      const ice = new THREE.MeshPhysicalMaterial({ color: '#5fbdf5', emissive: '#1d6fae', emissiveIntensity: 0.55, transparent: true, opacity: 0.62, roughness: 0.1, metalness: 0, clearcoat: 1, flatShading: true, depthWrite: false });
      const edge = new THREE.LineBasicMaterial({ color: '#e8faff', transparent: true, opacity: 0.8 });
      this.block = new THREE.Group();
      this.block.name = 'ice-block';
      // [across, front, how tall, how wide, turn, lean]: the block, then the lumps at its foot.
      for (const [x, z, tall, wide, turn, lean] of [[0, 0, 1, 1, 0.55, 0], [-0.62, 0.42, 0.34, 0.5, 0.2, 0.22], [0.66, 0.36, 0.46, 0.46, 0.9, -0.2]]) {
        // Four broad faces narrowing a little, and a chipped top.
        const shaft = new THREE.CylinderGeometry(0.72 * wide, 0.86 * wide, 0.88 * tall, 4, 1); shaft.translate(0, 0.44 * tall, 0);
        const top = new THREE.CylinderGeometry(0.44 * wide, 0.72 * wide, 0.12 * tall, 4, 1); top.translate(0, 0.94 * tall, 0);
        for (const geometry of [shaft, top]) {
          const part = new THREE.Group();
          part.add(new THREE.Mesh(geometry, ice), new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edge));
          part.position.set(x, 0, z); part.rotation.set(0, turn, lean);
          this.block.add(part);
        }
      }
      this.block.traverse((o) => { o.renderOrder = 15; });
      this.fx.add(this.block);
    }
    if (!this.block) return;
    this.block.visible = sinceMs !== null;
    if (sinceMs === null) return;
    const width = Math.max(1, Math.min(2, body * 0.55));
    const closed = Math.min(1, Math.max(0, sinceMs / BLOCK_CLOSE_MS));
    this.block.position.y = this.hover;
    this.block.scale.set(width, Math.max(0.05, closed) * body * ARENA_BLOCK_COVER, width);
  }

  /** How high the block of ice reaches, metres above the feet; 0 without one (tests). */
  blockHeight(): number { return this.block?.visible ? this.block.scale.y : 0; }
}

interface Authored { emissive: THREE.Color | null; transparent: boolean; opacity: number }
const FLASH_GAIN = 0.55;

/**
 * Hit flash and exit fade on per-view material copies: gear and monster materials are
 * shared between instances, so a view never tints those. A copy remembers the authored
 * emissive, transparency and opacity, the flash adds to that glow and the fade scales
 * that opacity; when neither shows, the authored values come back. Nothing is copied
 * until there is something to show.
 */
export class ArenaTint {
  private readonly authored = new WeakMap<THREE.Material, Authored>();
  private readonly owned: THREE.Material[] = [];
  private readonly color = new THREE.Color();
  private active = false;

  apply(root: THREE.Object3D, color: string, strength: number, opacity: number): void {
    const showing = strength > 0 || opacity < 1;
    if (!showing && !this.active) return;
    this.active = showing;
    this.color.set(color).multiplyScalar(strength * FLASH_GAIN);
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const own = list.map((m) => (this.authored.has(m) ? m : this.copy(m)));
      if (own.some((m, i) => m !== list[i])) mesh.material = Array.isArray(mesh.material) ? own : own[0];
      for (const m of own) {
        const a = this.authored.get(m)!;
        const std = m as THREE.MeshStandardMaterial;
        if (std.emissive && a.emissive) std.emissive.copy(a.emissive).add(this.color);
        const transparent = a.transparent || opacity < 1;
        if (m.transparent !== transparent) { m.transparent = transparent; m.needsUpdate = true; }
        m.opacity = a.opacity * opacity;
      }
    });
  }

  dispose(): void { for (const m of this.owned) m.dispose(); this.owned.length = 0; }

  private copy(m: THREE.Material): THREE.Material {
    const copy = m.clone();
    // Three's clone copies material values, but not shader hooks. Refinement is
    // injected here, so a hit/fade must preserve both the shader and its cache key.
    copy.onBeforeCompile = m.onBeforeCompile;
    copy.customProgramCacheKey = m.customProgramCacheKey;
    const std = copy as THREE.MeshStandardMaterial;
    this.authored.set(copy, { emissive: std.emissive ? std.emissive.clone() : null, transparent: copy.transparent, opacity: copy.opacity });
    this.owned.push(copy);
    return copy;
  }
}
