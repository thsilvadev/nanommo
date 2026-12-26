/**
 * The buffs and debuffs of whoever is in town, drawn as in the arena (vfx/): one draw call for everybody.
 * The roster says what is on each one and until when; nothing is asked of the server when one ends.
 */
import * as THREE from 'three';
import type { TownPose, TownRosterEntry } from '@nanommo/shared';
import type { ArenaEffect } from '../arena/arena-positions';
import { VfxLayer } from '../arena/vfx/vfx-layer';
import { emitVfx, type VfxActor, type VfxBody } from '../arena/vfx/vfx-quads';
import type { TownDeviceTier } from './town-draw-cap';

/** Most characters with auras at once: the viewer's, then the nearest to the middle of the screen. */
export const TOWN_AURA_CAP: Record<TownDeviceTier, number> = { desktop: 40, mobile: 12 };
const QUADS_EACH = 24;
/** Under the name plates (10) and the speech bubbles (11). */
const RENDER_ORDER = 6;
/** How high someone lying down reaches, metres. */
const LYING_M = 0.7;

export interface TownAuraBearer { entry: TownRosterEntry; pose: TownPose; self: boolean }

/** What is on it now, as the arena's effects. */
export function townEffects(entry: TownRosterEntry, nowMs: number): ArenaEffect[] {
  return (entry.statuses ?? []).filter((s) => s.until === null || s.until > nowMs)
    .map((s) => ({ id: s.id, stacks: s.stacks, sinceMs: 0, expiresAtMs: s.until, ...(s.element ? { element: s.element } : {}) }));
}

export function townAuraBody({ entry, pose }: TownAuraBearer): VfxBody {
  const feet = pose.y ?? 0, tall = pose.state === 'sleep' ? LYING_M : ((entry.heightCm ?? 175) / 100) * 1.02;
  return { hands: true, x: pose.x, z: pose.z, facing: Math.sin(pose.facing) < 0 ? -1 : 1, headingRad: pose.facing, feet, head: feet + tall, aim: feet + tall * 0.6 };
}

export class TownStatusAuras {
  private layer: VfxLayer | null = null;
  private readonly cap: number;

  constructor(private readonly scene: THREE.Scene, tier: TownDeviceTier) { this.cap = TOWN_AURA_CAP[tier]; }

  /** `bearers`: whoever is on screen with a status. */
  update(bearers: TownAuraBearer[], nowMs: number, camera: THREE.Camera, target: { x: number; z: number }): void {
    if (!bearers.length && !this.layer) return;
    if (!this.layer) { this.layer = new VfxLayer(this.cap * QUADS_EACH, RENDER_ORDER); this.scene.add(this.layer.group); }
    const far = (b: TownAuraBearer) => (b.self ? -1 : Math.hypot(b.pose.x - target.x, b.pose.z - target.z));
    const near = bearers.length > this.cap ? [...bearers].sort((a, b) => far(a) - far(b)).slice(0, this.cap) : bearers;
    const bodies = new Map(near.map((b) => [b.entry.characterId, b]));
    const actors = near.map((b): VfxActor => ({ id: b.entry.characterId, effects: townEffects(b.entry, nowMs), deadAtMs: null, moving: b.pose.state === 'walk' ? 'walk' : null }));
    const world = { body: (id: string) => { const b = bodies.get(id); return b ? townAuraBody(b) : null; }, cell: () => ({ x: 0, z: 0 }) };
    this.layer.update(emitVfx({ cues: [], actors, world, nowMs, maxQuads: this.cap * QUADS_EACH }), camera);
  }

  /** Quads on screen (tests). */
  count(): number { return this.layer?.count() ?? 0; }
  dispose(): void { this.layer?.dispose(); this.layer = null; }
}
