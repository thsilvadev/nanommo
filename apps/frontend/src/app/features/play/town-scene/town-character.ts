/**
 * One character (player or NPC) inside the shared town scene.
 *
 * Cheap on purpose (the town renders up to 100): every instance is a
 * SkeletonUtils clone of one prepared template body per sex, sharing its
 * geometry (no per-face deformation, invisible from the town camera), with its
 * own material, a small skin texture shared per skin tone, hair, and an
 * AnimationMixer playing Idle / Walk / Dead and the emotes (Dance, SitDown → Sit).
 * Players are at ease in town: the city poses stand in for Idle and Walk, and hand items are
 * carried on the back and at the waist (back in the hand only while asleep, lying down).
 */
import * as THREE from 'three';
import { SpeechBubble } from './town-speech-bubble';
import { ShopBubble } from './town-shop-bubble';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Mulberry32, mulberry32Seed } from '@nanommo/shared';
import type { AppearanceCatalog, AppearanceOption, AppearanceTrait, CharacterAppearance, Sex, TownPose, TownRosterEntry } from '@nanommo/shared';
import { APPEARANCE_TRAITS } from '@nanommo/shared';
import { cityIdleClip, MIRRORED_CLIPS, type BodyAsset } from '../../../shared/character-viewer/body-asset';
import type { CharacterAssetCache } from '../../../shared/character-viewer/character-asset-cache';
import { hexToRgb, tintSkinPixels } from '../../../shared/character-viewer/skin-compositor';
import { dressCostume, npcOutfitAsset, type NpcAnimator, type NpcFigure, type NpcFigureBody } from './npc-visuals';
import { boneRegion, visibleBodyGeometry } from '../../../shared/character-viewer/gear-regions';
import type { Shimmer } from '../../../shared/character-viewer/gear-glint';
import { auraMesh, gearMesh, lightItem, mergedAuraGeometry, mergedGearGeometry, mergedSparkGeometry, planBands, planGear, sparkMesh } from '../../../shared/character-viewer/gear-merge';
import { BowShotState, poseBowShot, type HeldBow } from '../../../shared/character-viewer/bow-shot';
import { GreatswordState, greatswordHoldWeight, itemLength, poseGreatsword, type HeldGreatsword } from '../../../shared/character-viewer/greatsword-pose';
import { holdRune, poseRuneArm, RuneState, runeHoldWeight, type HeldRune } from '../../../shared/character-viewer/rune-hover';
import { showSouls } from '../../../shared/character-viewer/soul-skulls';
import { gripMatrix } from '../../../shared/character-viewer/grip';
import type { LoadedGear } from '../../../shared/character-viewer/gear-manifest';
import { CLIP_SECONDS } from '../../../shared/character-animation/animation-state';
import type { AnimationState } from '../../../shared/character-animation/animation-state';
import { applyAnimationState, type AnimatedBody } from '../../../shared/character-animation/apply-animation-state';

/** Characters cast shadows from the main light; first thing to switch off if the town drops frames. */
export const TOWN_CHARACTER_SHADOWS = true;
export const TOWN_SKIN_SIZE = 256;
const NATIVE_HEIGHT_CM: Record<Sex, number> = { male: 181, female: 177 };
const CLIPS = ['Idle', 'Walk', 'Dead', 'Dance', 'SitDown', 'Sit', 'Attack', 'Punch'] as const;
/** Battle-arena characters: posed by applyAnimationState (Stun holds a frame of Damage2). */
const ARENA_CLIPS = ['Idle', 'Walk', 'CombatIdle', 'Sprint', 'Attack', 'Dead', 'Gather', 'CastStart', 'CastLoop', 'Damage', 'Damage2', 'SitDown', 'Sit'] as const;
const ARENA_LOOPS: readonly string[] = ['Idle', 'Walk', 'CombatIdle', 'Sprint', 'Sit'];
type TownClip = typeof CLIPS[number];
const FADE_SECONDS = 0.25;
const LOW_LOD_STEP_MS = 100; // 10 Hz
const frac = (v: number) => v - Math.floor(v);
/** Recoloured outfit textures are painted at this size (seen from the Town camera, plenty). */
const PAINT_SIZE = 512;

/** sRGB bytes → HSL in 0..1 (plain math: these loops run over whole textures). */
function rgbToHslInto(r8: number, g8: number, b8: number, out: [number, number, number]): void {
  const r = r8 / 255, g = g8 / 255, b = b8 / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) { out[0] = 0; out[1] = 0; out[2] = l; return; }
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h /= 6;
  out[0] = h; out[1] = s; out[2] = l;
}
function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  rgbToHslInto(r, g, b, out);
  return out;
}
function hueToRgb(p: number, q: number, t: number): number {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}
/** HSL in 0..1 → sRGB bytes. */
function hslToRgb(h: number, s: number, l: number, out: [number, number, number]): void {
  if (s === 0) { out[0] = out[1] = out[2] = l * 255; return; }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  out[0] = hueToRgb(p, q, h + 1 / 3) * 255;
  out[1] = hueToRgb(p, q, h) * 255;
  out[2] = hueToRgb(p, q, h - 1 / 3) * 255;
}
/** Name plate height (m) at the usual zoom: clear of the tallest characters (2.05 m, plus hair or a helmet). */
export const PLATE_HEIGHT = 2.5;
/** Name plates come down towards this height as the close-up camera shrinks them (just over the tallest head). */
export const PLATE_CLOSE_HEIGHT = 2.2;
/** Name plate sprite height (m) at plate scale 1 (its width is 3.4 m). */
export const PLATE_SPRITE_HEIGHT = 0.64;
/** Centre height (m) of a name plate drawn at `scale` (1: the usual zoom; smaller in close-up). The chat bubble sits on top of it. */
export function townPlateY(scale: number): number { return PLATE_CLOSE_HEIGHT + (PLATE_HEIGHT - PLATE_CLOSE_HEIGHT) * scale; }

/**
 * full: animated every frame, name plate, casts a shadow. low (out of view or past
 * TOWN_LOD_DISTANCE): animated at 10 Hz, no plate, no shadow. frozen (past twice that):
 * holds its pose (the mixer stops), no plate, no shadow.
 */
export type TownLod = 'full' | 'low' | 'frozen';
/** Farther than this from the camera target, a character animates at 10 Hz and hides its name. */
export const TOWN_LOD_DISTANCE = 45;

/** A character's level of detail from its distance to the camera target and whether the camera sees it. */
export function townLod(distance: number, inView: boolean): TownLod {
  if (distance > 2 * TOWN_LOD_DISTANCE) return 'frozen';
  return distance <= TOWN_LOD_DISTANCE && inView ? 'full' : 'low';
}
export interface TownPickInfo { kind: 'npc' | 'character' | 'shop'; id: string }

let hitGeometry: THREE.BoxGeometry | null = null;
let hitMaterial: THREE.MeshBasicMaterial | null = null;
let ringGeometry: THREE.RingGeometry | null = null;
let ringMaterial: THREE.MeshBasicMaterial | null = null;
let selectionMaterial: THREE.MeshBasicMaterial | null = null;
let stoolParts: { seat: THREE.BufferGeometry; leg: THREE.BufferGeometry; material: THREE.MeshStandardMaterial } | null = null;
/**
 * The library's sitting clip sits on a chair (thighs level at ~0.56 m, pelvis
 * 0.34 m behind the feet), so `/sit` brings a small stool. Body-space metres:
 * it scales and turns with the model.
 */
const STOOL_TOP = 0.46;
const STOOL_Z = -0.25;
function buildStool(): THREE.Group {
  stoolParts ??= {
    seat: new THREE.CylinderGeometry(0.22, 0.22, 0.06, 14),
    leg: new THREE.CylinderGeometry(0.025, 0.03, STOOL_TOP - 0.06, 6),
    material: new THREE.MeshStandardMaterial({ color: '#7a5532', roughness: 0.9 }),
  };
  const stool = new THREE.Group();
  stool.name = 'stool';
  const seat = new THREE.Mesh(stoolParts.seat, stoolParts.material);
  seat.position.y = STOOL_TOP - 0.03;
  seat.castShadow = TOWN_CHARACTER_SHADOWS;
  stool.add(seat);
  for (const [x, z] of [[0.13, 0.13], [-0.13, 0.13], [0.13, -0.13], [-0.13, -0.13]]) {
    const leg = new THREE.Mesh(stoolParts.leg, stoolParts.material);
    leg.position.set(x, (STOOL_TOP - 0.06) / 2, z);
    leg.castShadow = TOWN_CHARACTER_SHADOWS;
    stool.add(leg);
  }
  stool.position.z = STOOL_Z;
  return stool;
}
/** Blue ring under the selected player / NPC (same shape as the gold "you" ring). */
export const TOWN_SELECTION_COLOR = '#4aa8ff';

/**
 * Recoloured outfit textures, kept for the whole page (not per scene): their sources
 * come from the shared CharacterAssetCache, so the keys stay valid across scenes, and
 * building them is the costliest part of opening a town (it is warmed while idle).
 */
const RECOLOURED = new Map<string, THREE.Texture>();

/** Shared per-scene building blocks: one template body per sex, skins, hair. */
export class TownCharacterFactory {
  private readonly templates = new Map<Sex, Promise<BodyAsset>>();
  private readonly hairMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly heads = new Map<string, THREE.BufferGeometry>();

  constructor(readonly cache: CharacterAssetCache, readonly catalog: AppearanceCatalog) {}

  template(sex: Sex): Promise<BodyAsset> {
    let pending = this.templates.get(sex);
    if (!pending) {
      pending = this.cache.body(sex);
      pending.catch(() => this.templates.delete(sex));
      this.templates.set(sex, pending);
    }
    return pending;
  }

  option(sex: Sex, appearance: CharacterAppearance, trait: AppearanceTrait): AppearanceOption {
    const list = this.catalog[sex][trait];
    return list[Math.max(0, Math.min(list.length - 1, Number(appearance[trait]) || 0))];
  }

  /**
   * Skin tone over the template's base skin, at town resolution, once per (sex,
   * tone, underwear). `underwear` repaints the grey underwear texels (the ones
   * the tint leaves as cloth), keeping their shading.
   */
  skin(sex: Sex, template: BodyAsset, skin: AppearanceOption, underwear?: string): Promise<THREE.Texture> {
    return this.cache.skinTexture(`town:${sex}:${skin.id}${underwear ? `:${underwear}` : ''}`, () => {
      const base = template.baseSkin;
      const tinted = new ImageData(base.width, base.height);
      tintSkinPixels(base.data, tinted.data, template.skinReference, hexToRgb(skin.color ?? '#d9a37a'));
      if (underwear) {
        const [ur, ug, ub] = hexToRgb(underwear);
        const d = base.data, o = tinted.data;
        for (let i = 0; i < d.length; i += 4) {
          const cloth = 1 - Math.max(0, Math.min(1, ((d[i] - d[i + 2]) / 255 - 0.05) / 0.12));
          if (cloth <= 0) continue;
          const shade = Math.min(1.25, 0.35 + ((d[i] + d[i + 1] + d[i + 2]) / (3 * 255)) * 1.6);
          o[i] = o[i] * (1 - cloth) + ur * shade * cloth;
          o[i + 1] = o[i + 1] * (1 - cloth) + ug * shade * cloth;
          o[i + 2] = o[i + 2] * (1 - cloth) + ub * shade * cloth;
        }
      }
      const full = document.createElement('canvas');
      full.width = base.width; full.height = base.height;
      full.getContext('2d')!.putImageData(tinted, 0, 0);
      const small = document.createElement('canvas');
      small.width = small.height = TOWN_SKIN_SIZE;
      small.getContext('2d')!.drawImage(full, 0, 0, TOWN_SKIN_SIZE, TOWN_SKIN_SIZE);
      const texture = new THREE.CanvasTexture(small);
      texture.flipY = false;
      texture.colorSpace = THREE.SRGBColorSpace;
      return texture;
    });
  }

  /** Hair/beard model attached in Head-bone space (as the asset pipeline builds it). */
  async hair(asset: string, color: THREE.Color): Promise<THREE.Object3D> {
    const source = await this.cache.glb(asset);
    const object = source.clone(true);
    const key = `${asset}|${color.getHexString()}`;
    let material = this.hairMaterials.get(key);
    object.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (!material) {
        material = (mesh.material as THREE.MeshStandardMaterial).clone();
        material.side = THREE.DoubleSide;
        material.color.copy(color);
        this.hairMaterials.set(key, material);
      }
      mesh.material = material;
      mesh.frustumCulled = false;
      mesh.castShadow = TOWN_CHARACTER_SHADOWS;
    });
    return object;
  }

  /** Fixed look for an NPC, derived from its id (same on every client). */
  npcEntry(npcId: string, name: string): TownRosterEntry {
    const rng = new Mulberry32(mulberry32Seed(`npc:${npcId}`));
    const sex: Sex = rng.next() < 0.5 ? 'male' : 'female';
    const appearance = { v: 1 } as CharacterAppearance;
    for (const trait of APPEARANCE_TRAITS) appearance[trait] = Math.floor(rng.next() * Math.max(1, this.catalog[sex][trait].length));
    return {
      characterId: npcId, name, level: 0, appearance, sex, heightCm: 165 + Math.floor(rng.next() * 25),
      seed: 0, online: true, sleeping: null, wakeFrom: null, lastSeenAt: '',
    };
  }

  /**
   * Set by the runtime: compiles an object's shaders off the frame (`compileAsync`),
   * so a model appearing does not stall rendering while its programs link.
   */
  prepare: ((object: THREE.Object3D) => Promise<unknown>) | null = null;

  /**
   * The outfit texture painted `color` where `geometry` samples it: each texel
   * keeps its lightness relative to the part's average (folds, seams, belt stay
   * readable). Once per (texture, part, colour); done at PAINT_SIZE in plain
   * byte math (it runs on the main thread when a Town opens).
   */
  paintPart(source: THREE.Texture, color: string, geometry: THREE.BufferGeometry, part: string): THREE.Texture {
    return this.recoloured(`${source.uuid}|${part}|${color}`, source, (d, size) => {
      const lum = (i: number) => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
      // Average lightness of the part, sampled at its vertices' UVs.
      const uv = geometry.getAttribute('uv');
      let sum = 0, n = 0;
      for (let v = 0; v < uv.count; v += 3) {
        const x = Math.min(size - 1, Math.floor(frac(uv.getX(v)) * size));
        const y = Math.min(size - 1, Math.floor(frac(uv.getY(v)) * size));
        sum += lum((y * size + x) * 4); n++;
      }
      const mean = n ? sum / n : 0.5;
      const [h, sat, l0] = rgbToHsl(...hexToRgb(color));
      // A white target sits a little under 1 so highlights still show.
      const base = Math.min(l0, 0.88);
      const out: [number, number, number] = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) {
        const l = Math.max(0.02, Math.min(0.98, base + (lum(i) - mean) * 0.9));
        hslToRgb(h, sat, l, out);
        d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2];
      }
    });
  }

  /** `painted` with the hands of the sleeves' mesh in `color`, their shading taken from the untouched `source`. */
  paintHands(painted: THREE.Texture, source: THREE.Texture, color: string, geometry: THREE.BufferGeometry, bones: readonly THREE.Bone[]): THREE.Texture {
    return this.recoloured(`${painted.uuid}|hands|${color}`, painted, (d, size) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(source.image as CanvasImageSource, 0, 0, size, size);
      const plain = ctx.getImageData(0, 0, size, size).data;
      // The triangles all of whose corners follow a hand or finger bone, drawn where they sit in the texture.
      ctx.clearRect(0, 0, size, size);
      const joints = geometry.getAttribute('skinIndex'), weights = geometry.getAttribute('skinWeight'), uv = geometry.getAttribute('uv'), index = geometry.getIndex()!;
      const ofHand = (v: number) => {
        let best = 0;
        for (let k = 1; k < 4; k++) if (weights.getComponent(v, k) > weights.getComponent(v, best)) best = k;
        return boneRegion(bones[joints.getComponent(v, best)].name) === 'hands';
      };
      ctx.lineWidth = 2;
      for (let i = 0; i < index.count; i += 3) {
        const corners = [0, 1, 2].map((k) => index.getX(i + k));
        if (!corners.every(ofHand)) continue;
        ctx.beginPath();
        for (const v of corners) ctx.lineTo(frac(uv.getX(v)) * size, frac(uv.getY(v)) * size);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      const mask = ctx.getImageData(0, 0, size, size).data;
      const lum = (i: number) => (0.2126 * plain[i] + 0.7152 * plain[i + 1] + 0.0722 * plain[i + 2]) / 255;
      let sum = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) if (mask[i + 3] > 127) { sum += lum(i); n++; }
      const mean = n ? sum / n : 0.5;
      const [h, sat, base] = rgbToHsl(...hexToRgb(color));
      const out: [number, number, number] = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) {
        if (mask[i + 3] <= 127) continue;
        hslToRgb(h, sat, Math.max(0.02, Math.min(0.98, base + (lum(i) - mean) * 0.6)), out);
        d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2];
      }
    });
  }

  /**
   * The outfit texture with its green cloth re-hued to `color` (lightness and
   * saturation kept), leather, metal and skin untouched. Once per (texture, colour).
   */
  rehueGreen(source: THREE.Texture, color: string): THREE.Texture {
    return this.recoloured(`${source.uuid}|green|${color}`, source, (d) => {
      const [th, ts] = rgbToHsl(...hexToRgb(color));
      const hsl: [number, number, number] = [0, 0, 0];
      const out: [number, number, number] = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) {
        rgbToHslInto(d[i], d[i + 1], d[i + 2], hsl);
        if (hsl[0] < 70 / 360 || hsl[0] > 170 / 360 || hsl[1] < 0.15) continue; // only greens
        hslToRgb(th, Math.max(hsl[1], ts * 0.8), hsl[2], out);
        d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2];
      }
    });
  }

  private recoloured(key: string, source: THREE.Texture, paint: (pixels: Uint8ClampedArray, size: number) => void): THREE.Texture {
    let texture = RECOLOURED.get(key);
    if (!texture) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = PAINT_SIZE;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(source.image as CanvasImageSource, 0, 0, PAINT_SIZE, PAINT_SIZE);
      const pixels = ctx.getImageData(0, 0, PAINT_SIZE, PAINT_SIZE);
      paint(pixels.data, PAINT_SIZE);
      ctx.putImageData(pixels, 0, 0);
      texture = new THREE.CanvasTexture(canvas);
      texture.flipY = source.flipY;
      texture.colorSpace = source.colorSpace;
      texture.wrapS = source.wrapS; texture.wrapT = source.wrapT;
      RECOLOURED.set(key, texture);
    }
    return texture;
  }

  /**
   * The texture an outfit material wears for this NPC: green cloth re-hued to
   * `recolor`, then shirt/pants painted. Null when the material keeps its own map.
   * `painted` tells the caller to drop the material tint (the paint carries the colour).
   */
  outfitMap(figure: NpcFigureBody, meshName: string, geometry: THREE.BufferGeometry, materialName: string, map: THREE.Texture | null, bones: readonly THREE.Bone[]): { map: THREE.Texture | null; painted: boolean } {
    if (!map || materialName === 'Skin') return { map, painted: false };
    let out = figure.recolor ? this.rehueGreen(map, figure.recolor) : map;
    const part = /_(Body|Arms)/.test(meshName) ? 'shirt' : /_Legs/.test(meshName) ? 'pants' : null;
    const paint = part ? figure.paint?.[part] : undefined;
    if (paint) out = this.paintPart(out, paint, geometry, `${figure.outfit}:${meshName}`);
    if (paint && figure.paint?.hands && /_Arms/.test(meshName)) out = this.paintHands(out, map, figure.paint.hands, geometry, bones);
    return { map: out, painted: !!paint };
  }

  /** Outfit meshes a figure wears (costume flags hide some). */
  static wornMeshes(figure: NpcFigureBody, outfit: THREE.Object3D): THREE.SkinnedMesh[] {
    const meshes: THREE.SkinnedMesh[] = [];
    outfit.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
    return meshes.filter((mesh) => !(figure.costume.includes('no-hood') && /Head_Hood/.test(mesh.name))
      && !(figure.costume.includes('hide-legs') && /_(Legs|Feet)/.test(mesh.name)));
  }

  /** Builds (and caches page-wide) every recoloured texture an NPC's outfit needs, ahead of the town opening. */
  async warmOutfit(figure: NpcFigureBody): Promise<void> {
    if (!figure.outfit) return;
    const outfit = await this.cache.glb(npcOutfitAsset(figure.outfit));
    for (const mesh of TownCharacterFactory.wornMeshes(figure, outfit)) {
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials as THREE.MeshStandardMaterial[]) this.outfitMap(figure, mesh.name, mesh.geometry, material.name, material.map, mesh.skeleton.bones);
    }
  }

  /**
   * The body reduced to the triangles driven by the head and neck: a dressed NPC
   * wears an outfit over everything else (the outfit pack asks for the head only,
   * the rest of the body would poke through the cloth).
   */
  headOnly(sex: Sex, body: THREE.SkinnedMesh): THREE.BufferGeometry {
    let head = this.heads.get(sex);
    if (!head) {
      const source = body.geometry;
      const keep = new Set(body.skeleton.bones.map((b, i) => (b.name === 'Head' || b.name === 'neck_01' ? i : -1)).filter((i) => i >= 0));
      const joints = source.getAttribute('skinIndex');
      const weights = source.getAttribute('skinWeight');
      const dominant = (v: number) => {
        let best = 0;
        for (let k = 1; k < 4; k++) if (weights.getComponent(v, k) > weights.getComponent(v, best)) best = k;
        return joints.getComponent(v, best);
      };
      const index = source.getIndex();
      const count = index ? index.count : source.getAttribute('position').count;
      const vertex = (i: number) => (index ? index.getX(i) : i);
      const kept: number[] = [];
      for (let i = 0; i < count; i += 3) {
        const tri = [vertex(i), vertex(i + 1), vertex(i + 2)];
        if (tri.every((v) => keep.has(dominant(v)))) kept.push(...tri);
      }
      head = source.clone();
      head.setIndex(kept);
      this.heads.set(sex, head);
    }
    return head;
  }

  dispose(): void {
    for (const m of this.hairMaterials.values()) m.dispose();
    this.hairMaterials.clear();
    for (const g of this.heads.values()) g.dispose();
    this.heads.clear();
    // Recoloured textures are page-wide (RECOLOURED): not disposed with the scene.
  }
}

/** `clip` for a bent back: the spine leans forward by `degrees` in all, the neck and head turn back up to look ahead. */
function stooped(clip: THREE.AnimationClip, root: THREE.Object3D, degrees: number): THREE.AnimationClip {
  const bent = clip.clone(), { skeleton } = root.getObjectByName('Body') as THREE.SkinnedMesh;
  for (const [name, share] of [['spine_01', 0.3], ['spine_02', 0.35], ['spine_03', 0.35], ['neck_01', -0.3], ['Head', -0.9]] as const) {
    const track = bent.tracks.find((t) => t.name === `${name}.quaternion`);
    const parent = skeleton.bones.findIndex((b) => b.name === skeleton.bones.find((o) => o.name === name)?.parent?.name);
    if (!track || parent < 0) continue;
    // The lean is around the model's side axis, written in the parent bone's own axes.
    const rest = new THREE.Quaternion();
    skeleton.boneInverses[parent].decompose(new THREE.Vector3(), rest, new THREE.Vector3());
    const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyQuaternion(rest), THREE.MathUtils.degToRad(degrees * share));
    const key = new THREE.Quaternion();
    for (let i = 0; i < track.values.length; i += 4) key.fromArray(track.values, i).premultiply(lean).toArray(track.values, i);
  }
  return bent;
}

export class TownCharacter {
  readonly object3d = new THREE.Group();
  readonly ready: Promise<void>;
  private readonly model = new THREE.Group();
  private readonly hitbox: THREE.Mesh;
  private plate: THREE.Sprite | null = null;
  /** Name plate size relative to its top-down size (the close-up camera shrinks it). */
  private plateScale = 1;
  private plateKey = '';
  /** Speech bubble size relative to its top-down size: grows with the camera distance so it keeps its size on screen. */
  private bubbleScale = 1;
  private bubble: SpeechBubble | null = null;
  /** Player shop sign over the head, while the entry carries `shop` (see town-shop-bubble.ts). */
  private shopBubble: ShopBubble | null = null;
  /** The souls it holds, circling it (soul-skulls.ts); nothing without any. */
  private souls: THREE.Mesh | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  /** A one-off clip (Smashing Spree swing) that takes over until it ends, facing `face`. */
  private oneShot: { clip: TownClip; face: [number, number] } | null = null;
  private actions = new Map<TownClip, THREE.AnimationAction>();
  private current: TownClip | null = null;
  private frozen = false;
  /** Clock of the first update this character received (null until then). */
  private firstSeenAt: number | null = null;
  private lowAccumMs = 0;
  /** Whether the model's meshes cast shadows now (off below the full LOD); dirty when meshes were added since. */
  private castsShadow = TOWN_CHARACTER_SHADOWS;
  private shadowDirty = false;
  private readonly owned: Array<{ dispose(): void }> = [];
  private disposed = false;
  entry: TownRosterEntry;
  /** Height the character stands at (NPCs up on a balcony); the click box rises with it. */
  elevation = 0;

  private isDressed = false;
  private selectionRing: THREE.Mesh | null = null;
  private stool: THREE.Group | null = null;
  private costumeAnimators: NpcAnimator[] = [];
  /** Player gear: the body root it is worn on, the key of what is worn, the latest dressing. */
  private gearBody: { root: THREE.Object3D; template: BodyAsset; sex: Sex } | null = null;
  private dressedKey: string | null = null;
  /** The outline and the sparks around the gear; one without a geometry for the current outfit is hidden. */
  private glow: { aura: THREE.SkinnedMesh | null; sparks: THREE.SkinnedMesh | null } = { aura: null, sparks: null };
  private glowOnScreen = true;
  /** Town: the outfit with its hand items put away or in the hands (see carryWeapons). */
  private carry: { mesh: THREE.SkinnedMesh; stowed: boolean; geometry: (stowed: boolean) => { gear: THREE.BufferGeometry | null; aura: THREE.BufferGeometry | null } } | null = null;
  private asleep = false;
  /** Arena: a rune floating over the open hand. */
  private rune: HeldRune | null = null;
  private readonly runeState = new RuneState();
  /** The gear without its shield (Shield Throw), fused the first time it leaves the hand; null: no shield. */
  private shieldless: { mesh: THREE.SkinnedMesh; whole: THREE.BufferGeometry; bare: () => THREE.BufferGeometry | null; bareAura: () => THREE.BufferGeometry | null; wholeAura: THREE.BufferGeometry | null } | null = null;
  private dressSeq = 0;
  private gearPending: Promise<void> = Promise.resolve();

  /** Arena mode: every battle clip as a clock-positioned action (see applyAnimationState). */
  private animated: AnimatedBody | null = null;
  private skeletonBones: Map<string, THREE.Bone> | null = null;
  /** Arena: the bow in hand, its own object so the shot can draw the string (see bow-shot.ts). */
  private bow: HeldBow | null = null;
  private readonly bowShot = new BowShotState();
  /** A greatsword in hand (fused in the gear mesh): held two-handed at the waist, slashing upwards (see greatsword-pose.ts). */
  private greatsword: HeldGreatsword | null = null;
  private readonly greatswordState = new GreatswordState();
  private lastDrivenMs: number | null = null;

  constructor(private readonly factory: TownCharacterFactory, entry: TownRosterEntry, readonly opts: { npc?: boolean; self?: boolean; visual?: NpcFigure; arena?: boolean; portrait?: boolean } = {}) {
    this.entry = entry;
    this.asleep = !!entry.sleeping;
    const pick: TownPickInfo = { kind: opts.npc ? 'npc' : 'character', id: entry.characterId };
    this.object3d.name = `${pick.kind}:${pick.id}`;
    hitGeometry ??= new THREE.BoxGeometry(0.9, 1.9, 0.9);
    hitMaterial ??= new THREE.MeshBasicMaterial({ visible: false });
    this.hitbox = new THREE.Mesh(hitGeometry, hitMaterial);
    this.hitbox.position.y = 0.95;
    this.hitbox.userData['pick'] = pick;
    this.object3d.add(this.model);
    if (!opts.portrait) this.object3d.add(this.hitbox);
    if (opts.self) {
      ringGeometry ??= new THREE.RingGeometry(0.45, 0.62, 32);
      ringMaterial ??= new THREE.MeshBasicMaterial({ color: '#ffd36a', transparent: true, opacity: 0.85, depthWrite: false, fog: false });
      const ring = new THREE.Mesh(ringGeometry, ringMaterial);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      this.object3d.add(ring);
    }
    this.updatePlate();
    this.updateShop();
    this.updateSouls();
    // Meshes built while the LOD had already switched shadows off pick that up on the next update.
    this.ready = this.build().then(() => { this.shadowDirty = true; });
  }

  get hitObject(): THREE.Object3D { return this.hitbox; }

  /** Show or hide the blue selection ring. */
  setSelected(selected: boolean): void {
    if (selected && !this.selectionRing) {
      ringGeometry ??= new THREE.RingGeometry(0.45, 0.62, 32);
      selectionMaterial ??= new THREE.MeshBasicMaterial({ color: TOWN_SELECTION_COLOR, transparent: true, opacity: 0.9, depthWrite: false, fog: false });
      const ring = new THREE.Mesh(ringGeometry, selectionMaterial);
      ring.rotation.x = -Math.PI / 2;
      // Slightly larger and higher than the gold ring so both read when they overlap.
      ring.scale.setScalar(1.12);
      ring.position.y = 0.035;
      ring.name = 'selection-ring';
      this.selectionRing = ring;
    }
    if (!this.selectionRing) return;
    if (selected) this.object3d.add(this.selectionRing);
    else this.selectionRing.removeFromParent();
  }
  isSelected(): boolean { return !!this.selectionRing?.parent; }
  /** True once an NPC wears its own visual (outfit and costume, or nothing for a prop-only NPC). */
  dressed(): boolean { return this.isDressed; }

  /** Name of the clip currently playing (null until loaded). */
  animation(): TownClip | null { return this.current; }

  /** The `/sit` stool is under the character. */
  stoolShown(): boolean { return !!this.stool?.visible; }

  /** How far the fall into sleep has played (0..1); null when not asleep. */
  deadProgress(): number | null {
    const dead = this.actions.get('Dead');
    if (this.current !== 'Dead' || !dead) return null;
    const duration = dead.getClip().duration;
    return duration > 0 ? Math.min(1, dead.time / duration) : 1;
  }

  setEntry(entry: TownRosterEntry): void {
    this.entry = entry;
    this.updatePlate();
    this.updateShop();
    this.updateSouls();
    if (this.gearBody) this.gearPending = this.dress();
  }

  /** Settles once the latest equipment is worn (tests and the town warm-up). */
  async gearReady(): Promise<void> {
    let pending: Promise<void>;
    do { pending = this.gearPending; await pending; } while (pending !== this.gearPending);
  }

  /**
   * Wears the entry's equipment: covered body hidden, everything worn (weapons included) as one
   * Gear mesh with the shared atlas material, hair/beard hidden under helmets and hoods. The
   * fused geometry and the material are shared page-wide: never disposed here. Only the latest
   * call applies (equipment can change while the gear is still loading).
   */
  private async dress(): Promise<void> {
    const target = this.gearBody;
    if (!target || this.opts.npc) return;
    const equipment = this.entry.equipment ?? {};
    const hand = this.entry.dominantHand === 'left' ? 'left' : 'right';
    const refinement = this.entry.refinement ?? {}, essence = this.entry.essence ?? {};
    const key = `${hand}|${JSON.stringify(Object.entries(equipment).sort())}|${JSON.stringify(Object.entries(refinement).sort())}|${JSON.stringify(Object.entries(essence).sort())}`;
    const seq = ++this.dressSeq;
    if (key === this.dressedKey) return;
    const gear = Object.keys(equipment).length ? await this.factory.cache.gear().catch(() => null) : null;
    if (this.disposed || seq !== this.dressSeq) return;
    // Leave the previous outfit intact and retry on the next roster snapshot after a network failure.
    if (Object.keys(equipment).length && !gear) return;
    const { root, template, sex } = target;
    const body = root.getObjectByName('Body') as THREE.SkinnedMesh;
    const plan = gear ? planGear(gear, equipment, () => undefined, hand, refinement, essence) : null;
    body.geometry = plan && gear
      ? visibleBodyGeometry(sex, body, plan.covered, planBands(gear, plan, sex))
      : visibleBodyGeometry(sex, body, new Set(), []);
    // The skeleton's own pair, not the glow a held item carries inside it.
    for (const name of ['Gear', 'GearAura', 'GearSparks']) body.parent!.children.find((child) => child.name === name)?.removeFromParent();
    // Arena: a bow stays out of the fused mesh and is held as its own object (the shot bends its string).
    const bow = this.opts.arena && plan && gear ? plan.weapons.find((w) => w.type === 'bow' && gear.rigid.has(w.visual)) ?? null : null;
    // So does a rune: it floats over the open hand.
    const rune = this.opts.arena && plan && gear ? plan.weapons.find((w) => w.type === 'rune' && gear.rigid.has(w.visual)) ?? null : null;
    const fused = (bow || rune) && plan ? { ...plan, weapons: plan.weapons.filter((w) => w !== bow && w !== rune) } : plan;
    const carried = (stowed: boolean) => (fused && gear ? {
      gear: mergedGearGeometry(gear, sex, template, fused, { includeWeapons: true, stowed }),
      aura: mergedAuraGeometry(gear, sex, template, fused, { includeWeapons: true, stowed }),
    } : { gear: null, aura: null });
    const stowed = !this.opts.arena && !this.asleep;
    const { gear: geometry, aura } = carried(stowed);
    this.shieldless = null;
    this.carry = null;
    const sparks = mergedSparkGeometry(geometry);
    this.glow = { aura: aura && auraMesh(aura, body.skeleton, body.bindMatrix), sparks: sparks && sparkMesh(sparks, body.skeleton, body.bindMatrix) };
    for (const light of [this.glow.aura, this.glow.sparks]) if (light) { light.visible = this.glowOnScreen; body.parent!.add(light); }
    this.holdBow(root, template, bow && gear ? { gear, ...bow } : null);
    this.runeState.restore();
    this.rune?.item.removeFromParent();
    const floating = rune && gear ? this.handItem(root, gear, rune) : null;
    this.rune = floating && holdRune(template, rune!.side, floating);
    this.greatswordState.restore();
    // Only a fight takes a greatsword in both hands: in town it is on the back.
    const greatsword = this.opts.arena && plan && gear ? plan.weapons.find((w) => w.type === 'greatsword' && gear.rigid.has(w.visual)) ?? null : null;
    this.greatsword = greatsword && gear ? {
      side: greatsword.side,
      grip: gripMatrix(template.fists[greatsword.side], 'greatsword'),
      offGrip: gripMatrix(template.fists[greatsword.side === 'right' ? 'left' : 'right'], 'greatsword'),
      length: itemLength(gear.rigid.get(greatsword.visual)!),
      offHandFree: !plan!.weapons.some((w) => w.side !== greatsword.side),
    } : null;
    if (geometry && gear) {
      const mesh = gearMesh(geometry, gear, body.skeleton, body.bindMatrix);
      mesh.castShadow = TOWN_CHARACTER_SHADOWS;
      body.parent!.add(mesh);
      if (!this.opts.arena && plan!.weapons.length) this.carry = { mesh, stowed, geometry: carried };
      const bare = this.opts.arena && fused!.weapons.some((w) => w.type === 'shield') ? { ...fused!, weapons: fused!.weapons.filter((w) => w.type !== 'shield') } : null;
      if (bare) this.shieldless = {
        mesh, whole: geometry, bare: () => mergedGearGeometry(gear, sex, template, bare, { includeWeapons: true }),
        wholeAura: aura, bareAura: () => mergedAuraGeometry(gear, sex, template, bare, { includeWeapons: true }),
      };
    }
    root.traverse((o) => {
      if (o.name === 'town:hair') o.visible = !plan?.hidesHair;
      if (o.name === 'town:beard') o.visible = !plan?.hidesBeard;
    });
    this.dressedKey = key;
    this.shadowDirty = true;
  }

  /** Town: hand items on the back and at the waist, or in the hands of someone lying asleep. */
  private carryWeapons(stowed: boolean): void {
    if (!this.carry || this.carry.stowed === stowed) return;
    const next = this.carry.geometry(stowed);
    if (!next.gear) return;
    this.carry.stowed = stowed;
    this.carry.mesh.geometry = next.gear;
    this.relight(next.aura, next.gear);
  }
  /** Whether the hand items are put away (null: nothing in the hands, or not in town). */
  weaponsStowed(): boolean | null { return this.carry?.stowed ?? null; }

  /**
   * Plays a bare-handed punch once, facing (x, z), then returns to whatever the pose says
   * (the weapon stays on the back; an older animation file has only the melee Attack).
   */
  punch(face: [number, number]): void {
    const clip = this.actions.has('Punch') ? 'Punch' : 'Attack';
    const action = this.actions.get(clip);
    if (!action || !this.mixer) return;
    this.oneShot = { clip, face };
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    this.play(clip);
  }

  hasClip(name: string): boolean { return this.animated ? this.animated.actions.has(name) : this.actions.has(name as TownClip); }
  clipWeight(name: string): number { return (this.animated?.actions.get(name) ?? this.actions.get(name as TownClip))?.getEffectiveWeight() ?? 0; }
  /** Skeleton bones by name (arena: bow pose, HUD anchors); null until built. */
  bones(): Map<string, THREE.Bone> | null { return this.skeletonBones; }

  /** Arena: the shield in the hand, or out of it while it flies. */
  holdShield(held: boolean): void {
    const swap = this.shieldless;
    if (!swap || held === (swap.mesh.geometry === swap.whole)) return;
    const bare = held ? null : swap.bare();
    if (!held && !bare) return;
    swap.mesh.geometry = bare ?? swap.whole;
    this.relight(held ? swap.wholeAura : swap.bareAura(), bare ?? swap.whole);
  }
  /** The outline and sparks of the geometry now worn. */
  private relight(aura: THREE.BufferGeometry | null, gear: THREE.BufferGeometry): void {
    for (const [light, geometry] of [[this.glow.aura, aura], [this.glow.sparks, mergedSparkGeometry(gear)]] as const) {
      if (!light) continue;
      if (geometry) light.geometry = geometry;
      light.userData['unlit'] = !geometry;
      light.visible = this.glowOnScreen && !!geometry;
    }
  }

  /** Arena: stand at (x, z) turned `yaw`, posed by `state` at `nowMs`. */
  drive(state: AnimationState, nowMs: number, x: number, z: number, yaw: number): void {
    this.object3d.position.set(x, this.elevation, z);
    this.model.rotation.y = yaw;
    for (const animate of this.costumeAnimators) animate(nowMs);
    if (!this.animated) return;
    this.setStool(state.base === 'Sit' || state.oneShot?.clip === 'SitDown');
    this.bowShot.restore();
    this.runeState.restore();
    this.greatswordState.restore();
    // With a bow or a greatsword, Attack keeps the combat guard underneath and the arms are posed procedurally (as in the portrait).
    const shot = (this.bow || this.greatsword) && state.oneShot?.clip === 'Attack' ? state.oneShot : null;
    applyAnimationState(this.animated, shot ? { ...state, oneShot: undefined, cast: undefined, offHandStrike: undefined } : state, nowMs);
    if (!this.skeletonBones || !this.gearBody) return;
    const raw = shot ? (((nowMs - shot.startedAtMs) / 1000) * shot.speed) / CLIP_SECONDS.Attack : null;
    const progress = raw !== null && raw >= 0 && raw < 1 ? raw : null;
    if (this.bow) poseBowShot(this.bowShot, this.skeletonBones, this.gearBody.root, this.bow, progress);
    const dt = this.lastDrivenMs === null ? 0 : nowMs - this.lastDrivenMs;
    poseRuneArm(this.runeState, this.skeletonBones, this.gearBody.root, this.rune, runeHoldWeight(state), Math.min(nowMs, state.freezeAtMs ?? nowMs), dt);
    if (this.greatsword) {
      poseGreatsword(this.greatswordState, this.skeletonBones, this.gearBody.root, this.greatsword, progress, greatswordHoldWeight(state), dt);
    }
    this.lastDrivenMs = nowMs;
  }

  private holdBow(root: THREE.Object3D, template: BodyAsset, bow: { gear: LoadedGear; side: 'right' | 'left'; visual: string; glint: Shimmer } | null): void {
    this.bowShot.restore();
    this.bow?.item.removeFromParent();
    this.bow = null;
    this.bowShot.parts = null;
    if (!bow) return;
    const item = this.handItem(root, bow.gear, bow);
    if (!item) return;
    gripMatrix(template.fists[bow.side], 'bow').decompose(item.position, item.quaternion, item.scale);
    this.bow = { side: bow.side, item };
  }

  /** A hand item as its own object on the hand bone, still to be placed on it. */
  private handItem(root: THREE.Object3D, gear: LoadedGear, held: { side: 'right' | 'left'; visual: string; glint: Shimmer }): THREE.Object3D | null {
    const hand = root.getObjectByName(held.side === 'right' ? 'hand_r' : 'hand_l'), source = gear.rigid.get(held.visual);
    if (!hand || !source) return null;
    const item = source.clone(true);
    item.name = `weapon:${held.visual}`;
    item.position.set(0, 0, 0); item.quaternion.identity(); item.scale.set(1, 1, 1);
    item.traverse((child) => { child.frustumCulled = false; });
    lightItem(item, gear, held.glint);
    hand.add(item);
    return item;
  }

  private buildArenaActions(root: THREE.Object3D, template: BodyAsset): void {
    const actions = new Map<string, THREE.AnimationAction>();
    // Left-handers play the mirrored swing, guard and cast, as in the portrait (CharacterRig.useHandedness).
    const leftHanded = this.entry.dominantHand === 'left';
    const mirrored = template.mirrored ? template.actions : template.mirrorActions;
    for (const name of ARENA_CLIPS) {
      const clip = (leftHanded && MIRRORED_CLIPS.includes(name) ? mirrored.get(name)?.getClip() : undefined) ?? template.clips.find((c) => c.name === name);
      if (!clip) continue;
      const action = this.mixer!.clipAction(clip);
      if (!ARENA_LOOPS.includes(name)) { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
      action.timeScale = 0;
      action.setEffectiveWeight(name === 'Idle' ? 1 : 0);
      action.play();
      actions.set(name, action);
    }
    // Double Attack: the other hand's strike, additive over the swing (a left-hander's is the authored Attack).
    const offHand = template.offHandActions && (leftHanded ? template.offHandActions.mirrored : template.offHandActions.normal).getClip();
    if (offHand) {
      const action = this.mixer!.clipAction(offHand);
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.timeScale = 0;
      action.setEffectiveWeight(0);
      action.play();
      actions.set('AttackOff', action);
    }
    this.animated = { actions, weights: new Map(), mixer: this.mixer!, animatedAtMs: null };
    this.skeletonBones = this.collectBones(root);
  }

  private collectBones(root: THREE.Object3D): Map<string, THREE.Bone> {
    const bones = new Map<string, THREE.Bone>();
    root.traverse((o) => { if ((o as THREE.Bone).isBone) bones.set(o.name, o as THREE.Bone); });
    return bones;
  }

  /** `walkingByHand`: the owner clicked to walk and the character has not gone back to wandering (no shop sign). */
  update(pose: TownPose, dtMs: number, lod: TownLod, nowMs: number, walkingByHand = false): void {
    // On a deck (Caelum's wall top) the pose carries its height; inside a deck's stair nobody is drawn.
    this.object3d.position.set(pose.x, pose.y ?? this.elevation, pose.z);
    this.object3d.visible = pose.state !== 'stairs';
    this.model.rotation.y = this.oneShot ? Math.atan2(this.oneShot.face[0] - pose.x, this.oneShot.face[1] - pose.z) : pose.facing;
    if (this.plate) this.plate.visible = lod === 'full';
    this.setShadowCast(lod === 'full');
    if (this.bubble && !this.bubble.step(performance.now(), this.bubbleScale, this.plateY() + 0.32 * this.plateScale)) {
      this.bubble.dispose();
      this.bubble = null;
    }
    // The shop sign steps aside while a chat bubble is up or the owner walks by hand, and hides by itself once `until` passes.
    if (this.shopBubble?.visible(nowMs, this.entry.shop, !!this.bubble || walkingByHand)) {
      this.shopBubble.step(this.bubbleScale, this.plateY() + 0.32 * this.plateScale);
    }
    this.firstSeenAt ??= nowMs;
    for (const animate of this.costumeAnimators) animate(nowMs);
    this.asleep = pose.state === 'sleep';
    if (!this.mixer) return;
    this.setStool(pose.state === 'sit' && this.actions.has('Sit'));
    this.carryWeapons(!this.asleep);
    if (this.oneShot) {
      const shot = this.actions.get(this.oneShot.clip);
      if (!shot || shot.time >= shot.getClip().duration - 1e-3) this.oneShot = null;
    }
    const clip: TownClip = this.oneShot ? this.oneShot.clip : pose.state === 'sleep' ? 'Dead' : pose.state === 'walk' ? 'Walk'
      : pose.state === 'dance' ? 'Dance' : pose.state === 'sit' ? 'Sit' : 'Idle';
    // Sitting down plays SitDown first; it counts as already sitting.
    const playing = this.current === 'SitDown' ? 'Sit' : this.current;
    if (clip !== playing) {
      if (clip === 'Dead') this.fallAsleep(nowMs);
      else if (clip === 'Sit') this.sitDown(nowMs);
      else this.play(clip);
    }
    const sitDown = this.actions.get('SitDown');
    if (this.current === 'SitDown' && sitDown && sitDown.time >= sitDown.getClip().duration - 1e-3) this.play('Sit');
    if (this.frozen || lod === 'frozen') return;
    let step = dtMs;
    if (lod === 'low') {
      this.lowAccumMs += dtMs;
      if (this.lowAccumMs < LOW_LOD_STEP_MS) return;
      step = this.lowAccumMs;
    }
    this.lowAccumMs = 0;
    this.mixer.update(step / 1000);
    // Asleep: once the fall has played, hold the last frame with the mixer stopped.
    const dead = this.actions.get('Dead');
    if (this.current === 'Dead' && dead && dead.time >= dead.getClip().duration - 1e-3 && dead.getEffectiveWeight() >= 0.999) this.frozen = true;
  }

  /** Whether any worn piece has an outline, sparks or stars around it. */
  hasGearGlow(): boolean { return !!this.glow.aura || !!this.glow.sparks; }
  showGearGlow(on: boolean): void {
    this.glowOnScreen = on;
    for (const light of [this.glow.aura, this.glow.sparks]) if (light) light.visible = on && !light.userData['unlit'];
  }

  /** Turns the model's shadow on or off (a no-op when unchanged and no mesh was added since). */
  setShadowCast(on: boolean): void {
    const cast = on && TOWN_CHARACTER_SHADOWS;
    if (cast === this.castsShadow && !this.shadowDirty) return;
    this.castsShadow = cast;
    this.shadowDirty = false;
    // Only meshes built casting a shadow are switched: the first time a mesh is seen, its own
    // flag is kept (the pipe smoke and any other non-caster never start casting).
    this.model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.userData['townCastsShadow'] ??= mesh.castShadow;
      mesh.castShadow = cast && mesh.userData['townCastsShadow'] === true;
    });
  }

  /** Whether the model casts shadows now (tests). */
  castsShadowNow(): boolean { return this.castsShadow; }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mixer?.stopAllAction();
    this.bubble?.dispose();
    this.bubble = null;
    this.shopBubble?.dispose();
    this.shopBubble = null;
    this.object3d.removeFromParent();
    for (const item of this.owned) item.dispose();
  }

  /**
   * The Dead pose follows the age of the sleep, so every client agrees: someone
   * asleep for minutes is already lying on the first frame, someone who just
   * fell asleep is caught mid-fall. Only a fall that starts while this
   * character is already on screen crossfades in.
   */
  private fallAsleep(nowMs: number): void {
    const dead = this.actions.get('Dead');
    if (!dead || !this.mixer) return;
    const at = this.entry.sleeping?.at ?? nowMs;
    const duration = dead.getClip().duration;
    const time = Math.max(0, Math.min((nowMs - at) / 1000, duration));
    const snap = this.current === null || this.firstSeenAt === null || at < this.firstSeenAt;
    if (!snap) {
      this.play('Dead');
      dead.time = time;
      return;
    }
    for (const action of this.actions.values()) if (action !== dead) action.stop();
    this.frozen = false;
    dead.reset().setEffectiveWeight(1).play();
    dead.time = time;
    this.current = 'Dead';
    this.mixer.update(0); // pose the skeleton now, even on a 10 Hz (low LOD) frame
    if (time >= duration - 1e-3) this.frozen = true;
  }

  /**
   * Like falling asleep, sitting down follows the age of the emote: a character
   * seated long ago is already seated, one that just sat is caught mid-motion.
   */
  private sitDown(nowMs: number): void {
    const down = this.actions.get('SitDown');
    if (!down) { this.play('Sit'); return; }
    const age = (nowMs - (this.entry.emote?.at ?? nowMs)) / 1000;
    if (age >= down.getClip().duration || this.firstSeenAt === null || (this.entry.emote?.at ?? nowMs) < this.firstSeenAt) {
      this.play('Sit');
      return;
    }
    this.play('SitDown');
    down.time = Math.max(0, age);
  }

  private setStool(visible: boolean): void {
    if (visible && !this.stool) { this.stool = buildStool(); this.model.add(this.stool); this.shadowDirty = true; }
    if (this.stool) this.stool.visible = visible;
  }

  private play(clip: TownClip): void {
    const next = this.actions.get(clip);
    if (!next) return;
    const prev = this.current ? this.actions.get(this.current) : null;
    this.frozen = false;
    next.reset().setEffectiveWeight(1).play();
    if (prev && prev !== next) next.crossFadeFrom(prev, FADE_SECONDS, false);
    this.current = clip;
  }

  /** A ready-made animated figure (NPC 'model' visual): its own rig and its own Idle clip. */
  private async buildModel(asset: string): Promise<void> {
    const gltf = await this.factory.cache.gltf(asset);
    if (this.disposed) return;
    const root = cloneSkinned(gltf.scene);
    root.traverse((child) => { const mesh = child as THREE.Mesh; if (mesh.isMesh) { mesh.frustumCulled = false; mesh.castShadow = TOWN_CHARACTER_SHADOWS; } });
    if (this.factory.prepare) await this.factory.prepare(root);
    if (this.disposed) return;
    this.model.add(root);
    this.mixer = new THREE.AnimationMixer(root);
    const clip = gltf.animations.find((c) => c.name === 'Idle');
    if (clip) {
      const idle = this.mixer.clipAction(clip);
      idle.setEffectiveWeight(0);
      this.actions.set('Idle', idle);
      idle.time = (Math.abs(mulberry32Seed(this.entry.characterId)) % 1000) / 1000 * clip.duration;
    }
    this.isDressed = true;
  }

  private async build(): Promise<void> {
    if (this.opts.visual?.kind === 'none') { this.isDressed = true; return; }
    if (this.opts.visual?.kind === 'model') { await this.buildModel(this.opts.visual.asset); return; }
    const entry = this.entry;
    const sex: Sex = entry.sex ?? 'male';
    const appearance = entry.appearance ?? ({ v: 1 } as CharacterAppearance);
    const f = this.factory;
    const template = await f.template(sex);
    const skinOption = f.option(sex, appearance, 'skin');
    const hairOption = f.option(sex, appearance, 'hair');
    const facialOption = f.option(sex, appearance, 'facialHair');
    const hairColor = new THREE.Color().setStyle(f.option(sex, appearance, 'hairColor').color ?? '#3a2a20').multiplyScalar(1.6);
    const figure = this.opts.visual?.kind === 'body' ? this.opts.visual : null;
    const [skin, hair, beard, outfit] = await Promise.all([
      f.skin(sex, template, skinOption, figure && !figure.outfit ? figure.underwear : undefined),
      hairOption.asset ? f.hair(hairOption.asset, hairColor) : Promise.resolve(null),
      facialOption.asset?.endsWith('.glb') ? f.hair(facialOption.asset, hairColor) : Promise.resolve(null),
      figure?.outfit ? f.cache.glb(npcOutfitAsset(figure.outfit)) : Promise.resolve(null),
    ]);
    if (this.disposed) return;

    const root = cloneSkinned(template.root);
    root.traverse((child) => {
      const mesh = child as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      mesh.frustumCulled = false;
      mesh.castShadow = TOWN_CHARACTER_SHADOWS;
      if (mesh.name === 'Body') {
        const material = (mesh.material as THREE.MeshStandardMaterial).clone();
        material.map = skin;
        mesh.material = material;
        this.owned.push(material);
      } else if (mesh.name === 'Brows') {
        const material = (mesh.material as THREE.MeshStandardMaterial).clone();
        material.color.copy(hairColor).multiplyScalar(0.8);
        mesh.material = material;
        this.owned.push(material);
      }
    });
    if (figure && outfit) this.wear(root, outfit, figure, skinOption.color ?? '#d9a37a');
    if (figure?.costume.includes('chubby')) this.widenBelly(root, figure.belly ?? 1);
    const head = root.getObjectByName('Head');
    if (hair) hair.name = 'town:hair';
    if (beard) beard.name = 'town:beard';
    if (head) for (const item of [hair, beard]) if (item) head.add(item);
    if (!this.opts.npc) {
      this.gearBody = { root, template, sex };
      this.gearPending = this.dress();
    }
    const scale = (entry.heightCm ?? NATIVE_HEIGHT_CM[sex]) / NATIVE_HEIGHT_CM[sex];
    this.model.scale.setScalar(scale);
    // Link its shaders before it is drawn (no stall on the frame it appears).
    if (f.prepare) await f.prepare(root);
    if (this.disposed) return;
    this.model.add(root);

    this.mixer = new THREE.AnimationMixer(root);
    if (this.opts.arena) { this.buildArenaActions(root, template); return; }
    for (const name of CLIPS) {
      // Players stand and walk at ease; without the city clips (an older animation file) as before.
      const city = this.opts.npc ? null : name === 'Idle' ? cityIdleClip(sex) : name === 'Walk' ? 'CityWalk' : null;
      const clip = template.clips.find((c) => c.name === city) ?? template.clips.find((c) => c.name === name);
      if (!clip) continue;
      const action = this.mixer.clipAction(figure?.stoop ? stooped(clip, root, figure.stoop) : clip);
      if (name === 'Dead' || name === 'SitDown' || name === 'Attack' || name === 'Punch') { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
      action.setEffectiveWeight(0);
      this.actions.set(name, action);
    }
    // Idle loops start at a per-character phase so a crowd does not breathe in sync.
    const idle = this.actions.get('Idle');
    if (figure) {
      // Costume pieces are fitted on the Idle pose, then follow their bones.
      if (idle) { idle.reset().setEffectiveWeight(1).play(); this.mixer.update(0); }
      this.object3d.updateMatrixWorld(true);
      const body = root.getObjectByName('Body') as THREE.SkinnedMesh;
      this.costumeAnimators = dressCostume(this.model, figure, skinOption.color ?? '#d9a37a', { skeleton: body.skeleton, face: this.faceCentre(root) });
      idle?.stop();
      this.isDressed = true;
    }
    if (idle) idle.time = (Math.abs(mulberry32Seed(entry.characterId)) % 1000) / 1000 * idle.getClip().duration;
  }

  /**
   * A belly without a new body: the lower spine bones widen across (not along
   * the spine) and the chest bone undoes it, so the chest, arms and head keep
   * their size. Bone axes differ per bone, so "along" is found from the bind pose.
   */
  private widenBelly(root: THREE.Object3D, amount: number): void {
    const body = root.getObjectByName('Body') as THREE.SkinnedMesh | undefined;
    if (!body) return;
    const across = (name: string, factor: number) => {
      const index = body.skeleton.bones.findIndex((b) => b.name === name);
      if (index < 0) return;
      const rotation = new THREE.Quaternion();
      body.skeleton.boneInverses[index].clone().invert().decompose(new THREE.Vector3(), rotation, new THREE.Vector3());
      const up = new THREE.Vector3(0, 1, 0);
      const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
      const along = axes.map((a) => Math.abs(a.applyQuaternion(rotation).dot(up)));
      const alongIndex = along.indexOf(Math.max(...along));
      const scale = [factor, factor, factor];
      scale[alongIndex] = 1;
      body.skeleton.bones[index].scale.multiply(new THREE.Vector3(...scale));
    };
    // Cumulative widths for amount 1: hips 1.2, belly 1.56 → 1.72, chest and arms 1.12, head 1, legs 1.12;
    // `amount` scales how far each goes past 1 (2 = twice as fat).
    const k = (base: number) => 1 + (base - 1) * amount;
    const hips = k(1.2), lowerBelly = k(1.56), belly = k(1.72), chest = k(1.12), legs = k(1.12);
    across('pelvis', hips);
    across('spine_01', lowerBelly / hips);
    across('spine_02', belly / lowerBelly);
    across('spine_03', chest / belly);
    across('neck_01', 1 / chest);
    across('thigh_l', legs / hips);
    across('thigh_r', legs / hips);
  }

  /** Centre of the eyes in the body's bind pose (armature space). */
  private faceCentre(root: THREE.Object3D): THREE.Vector3 {
    const eyes = root.getObjectByName('Eyes') as THREE.Mesh | undefined;
    if (!eyes) return new THREE.Vector3(0, 1.68, 0.09);
    eyes.geometry.computeBoundingBox();
    return eyes.geometry.boundingBox!.getCenter(new THREE.Vector3());
  }

  /**
   * Puts the outfit on: its skinned meshes are bound to this body's bones by
   * name (same 65-bone rig), the body keeps only its head, bare skin takes the
   * NPC's skin tone and the cloth the figure's tint.
   */
  private wear(root: THREE.Object3D, outfitSource: THREE.Object3D, figure: NpcFigureBody, skinColor: string): void {
    const bones = new Map<string, THREE.Bone>();
    root.traverse((o) => { if ((o as THREE.Bone).isBone) bones.set(o.name, o as THREE.Bone); });
    const body = root.getObjectByName('Body') as THREE.SkinnedMesh | undefined;
    if (!body) return;
    body.geometry = this.factory.headOnly(this.entry.sex ?? 'male', body);
    const outfit = cloneSkinned(outfitSource);
    const tint = new THREE.Color(figure.tint ?? '#ffffff');
    for (const mesh of TownCharacterFactory.wornMeshes(figure, outfit)) {
      const skeleton = new THREE.Skeleton(mesh.skeleton.bones.map((b) => bones.get(b.name) ?? b), mesh.skeleton.boneInverses);
      const bindMatrix = mesh.bindMatrix.clone();
      body.parent!.add(mesh);
      mesh.bind(skeleton, bindMatrix);
      const recolor = (m: THREE.Material) => {
        const material = (m as THREE.MeshStandardMaterial).clone();
        material.color.set(material.name === 'Skin' ? skinColor : tint);
        const dressed = this.factory.outfitMap(figure, mesh.name, mesh.geometry, material.name, material.map, mesh.skeleton.bones);
        material.map = dressed.map;
        if (dressed.painted) material.color.set('#ffffff');
        this.owned.push(material);
        return material;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(recolor) : recolor(mesh.material);
      mesh.frustumCulled = false;
      mesh.castShadow = TOWN_CHARACTER_SHADOWS;
    }
  }

  /** Shows a chat line in a speech bubble over the head (replaces the one still up). */
  say(text: string): void {
    if (this.disposed || !text.trim()) return;
    this.bubble?.dispose();
    this.bubble = new SpeechBubble(text.trim());
    this.bubble.step(performance.now(), this.bubbleScale, this.plateY() + 0.32 * this.plateScale);
    this.object3d.add(this.bubble.sprite);
  }

  /** The shop sign when it shows (the runtime's pick tests it before the characters), else null. */
  shopPickObject(): THREE.Object3D | null {
    return this.shopBubble?.sprite.visible && this.shopBubble.sprite.parent ? this.shopBubble.sprite : null;
  }

  /** Text of the speech bubble still up, or null (tests). */
  speech(): string | null { return this.bubble?.text ?? null; }

  /** Shrinks the name plate (1 = top-down size); the close-up camera keeps it from covering the faces. */
  setPlateScale(scale: number): void {
    if (Math.abs(scale - this.plateScale) < 1e-3) return;
    this.plateScale = scale;
    this.plate?.scale.set(3.4 * scale, PLATE_SPRITE_HEIGHT * scale, 1);
    this.plate?.position.setY(this.plateY());
  }

  /** Speech bubble size (1 = top-down size at the closest zoom); the runtime keeps it constant on screen. */
  setBubbleScale(scale: number): void { this.bubbleScale = scale; }

  private plateY(): number { return townPlateY(this.plateScale); }

  /** Creates, replaces or removes the shop sign to follow the entry's shop title (players only). */
  private updateShop(): void {
    if (this.opts.npc || this.opts.arena || this.opts.portrait || this.disposed) return;
    const title = this.entry.shop?.title?.trim() || null;
    if (this.shopBubble?.title === title) return;
    this.shopBubble?.dispose();
    this.shopBubble = null;
    if (!title) return;
    this.shopBubble = new ShopBubble(title, this.entry.characterId);
    this.shopBubble.sprite.visible = false; // the next update decides
    this.object3d.add(this.shopBubble.sprite);
  }

  /** Players in town; the arena draws them itself, from the battle (ArenaActorView). */
  private updateSouls(): void {
    if (this.opts.npc || this.opts.arena || this.opts.portrait) return;
    this.souls = showSouls(this.object3d, this.souls, this.entry.souls ?? 0);
  }

  private updatePlate(): void {
    if (this.opts.arena || this.opts.portrait) return; // names are drawn in HTML
    const text = this.opts.npc ? this.entry.name : `${this.entry.name}  Lv ${this.entry.level}`;
    const key = `${text}|${this.entry.online}|${this.opts.self}|${this.entry.selectedEmblem ?? ""}`;
    if (key === this.plateKey) return;
    this.plateKey = key;
    if (this.plate) {
      this.object3d.remove(this.plate);
      (this.plate.material as THREE.SpriteMaterial).map?.dispose();
      this.plate.material.dispose();
    }
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    ctx.font = '600 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(text, 256, 48);
    ctx.fillStyle = this.opts.npc ? '#ffe08a' : this.opts.self ? '#ffd36a' : this.entry.online ? '#ffffff' : '#b8b8c8';
    ctx.fillText(text, 256, 48);
    if (!this.opts.npc && this.entry.selectedEmblem === 'pre_alpha') {
      const x = Math.max(23, 256 - ctx.measureText(text).width / 2 - 27);
      ctx.beginPath(); ctx.arc(x, 48, 20, 0, Math.PI * 2);
      ctx.fillStyle = '#302344'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#e6c476'; ctx.stroke();
      ctx.font = 'bold 19px Georgia, serif'; ctx.fillStyle = '#ffe6a2'; ctx.fillText('<α', x, 49);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false });
    this.plate = new THREE.Sprite(material);
    this.plate.scale.set(3.4 * this.plateScale, PLATE_SPRITE_HEIGHT * this.plateScale, 1);
    this.plate.position.y = this.plateY();
    this.plate.renderOrder = 10;
    this.object3d.add(this.plate);
    this.owned.push({ dispose: () => { texture.dispose(); material.dispose(); } });
  }
}
