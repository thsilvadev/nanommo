/**
 * The arena's 3D ground props (rocks, bushes, logs, twigs, leaves, pebbles):
 * one InstancedMesh per kind, laid out by arena-prop-layout, sitting on the
 * terrain and scrolled with the ground. Low-poly, flat-shaded, coloured per
 * instance (and per vertex for shading such as log ends and bush bottoms).
 */
import * as THREE from 'three';
import type { ArenaRegionId } from './arena-region';
import { MODEL_PROPS, arenaPropLayout, propLocalX, type ArenaPropInstance, type ArenaPropKind } from './arena-prop-layout';
import { KNOLL_SINK_M, TREE_CROWN_R, TREE_CROWN_Y, loadSceneryModels, sceneryGeometry, sceneryReach } from '../../../shared/scenery/scenery-geometry';
import { arenaShore, terrainHeight } from './arena-terrain';

/**
 * Distance (m, from the scenery origin along the view) of the painted near layer, which turns with the
 * camera yaw. Painted layers are transparent, so three.js draws them after every opaque mesh: a prop
 * behind that plane would show the painting through it.
 */
export const ARENA_NEAR_LAYER_DISTANCE_M = 22;
/** Extra shrink room (m) at the orbit limit: a prop turned towards the layer eases out over a few degrees. */
const NEAR_LAYER_EASE_M = 4;

/**
 * Scale (0..1) of a prop standing at scenery-local (x, z) that reaches `reach` metres round its base, for a
 * camera yaw (radians): it shrinks about its base so its far edge never passes the painted near layer
 * (whole, never sliced), and is gone once its base is behind it. From the front (yaw 0) only props that
 * would cross the layer change; turned, they ease out over a few more metres.
 */
export function nearLayerScale(x: number, z: number, reach: number, yawRad: number, layerDistance = ARENA_NEAR_LAYER_DISTANCE_M): number {
  const along = -x * Math.sin(yawRad) - z * Math.cos(yawRad);
  const room = reach + NEAR_LAYER_EASE_M * Math.abs(Math.sin(yawRad));
  return Math.min(1, Math.max(0, (layerDistance - along) / Math.max(room, 1e-6)));
}

/** A tree's shadow on the ground: where it stands (`u` along the strip, `z`), its radius and how far right the sun throws it (it falls 0.6× that back). */
export interface ArenaTreeShadow { u: number; z: number; radius: number; dx: number }
/** The shadows of a region's trees, nearest the grid first (painted by the ground shader). */
export function arenaTreeShadows(region: ArenaRegionId): ArenaTreeShadow[] {
  return arenaPropLayout(region).filter((p) => p.kind === 'tree')
    .map((p) => ({ u: p.u, z: p.z, radius: TREE_CROWN_R * 1.2 * p.size, dx: 0.4 * TREE_CROWN_Y * p.size }))
    .sort((a, b) => Math.abs(a.z) - Math.abs(b.z));
}

/** A region's props: build once, then `update` every frame with the travel and the region's relief. */
export class ArenaProps {
  readonly group = new THREE.Group();
  private readonly meshes: Array<{ mesh: THREE.InstancedMesh; items: ArenaPropInstance[] }> = [];
  // Double-sided: fronds and leaves are single sheets.
  private readonly material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });
  /** Per kind: how far the unit-size model reaches round its base (horizontal, metres). */
  private readonly reach = new Map<ArenaPropKind, number>();
  private readonly shore: number;
  private lastTravelled = Number.NaN;
  private lastYaw = Number.NaN;
  private disposed = false;
  /** Settles once the modelled kinds are in (or failed to load: the region is drawn without them). */
  readonly loaded: Promise<void>;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  /** `layerDistance`: the painted layer props must stay in front of (the near layer, or the far one where there is none). */
  constructor(region: ArenaRegionId, private readonly relief: number, private readonly layerDistance = ARENA_NEAR_LAYER_DISTANCE_M) {
    this.group.name = `arena:props:${region}`;
    this.shore = arenaShore(region);
    const byKind = new Map<ArenaPropKind, ArenaPropInstance[]>();
    for (const item of arenaPropLayout(region)) byKind.set(item.kind, [...(byKind.get(item.kind) ?? []), item]);
    const modelled = [...byKind].filter(([kind]) => MODEL_PROPS.has(kind));
    for (const [kind, items] of byKind) {
      if (MODEL_PROPS.has(kind)) continue;
      const geometry = sceneryGeometry(kind);
      this.addKind(kind, geometry, items);
    }
    this.loaded = !modelled.length ? Promise.resolve() : loadSceneryModels().then((geometries) => {
      if (this.disposed) return;
      for (const [kind, items] of modelled) { const g = geometries.get(kind); if (g) this.addKind(kind, g, items); }
      // Place the new kinds where the others are.
      const travelled = this.lastTravelled, yaw = this.lastYaw;
      this.lastTravelled = Number.NaN;
      if (Number.isFinite(travelled)) this.update(travelled, yaw);
    }).catch(() => undefined);
  }

  private addKind(kind: ArenaPropKind, geometry: THREE.BufferGeometry, items: ArenaPropInstance[]): void {
    this.reach.set(kind, sceneryReach(geometry));
    const mesh = new THREE.InstancedMesh(geometry, this.material, items.length);
    mesh.name = `arena:props:${kind}`;
    mesh.frustumCulled = false;
    const color = new THREE.Color();
    items.forEach((item, i) => mesh.setColorAt(i, color.set(item.color)));
    this.group.add(mesh);
    this.meshes.push({ mesh, items });
  }

  get instanceCount(): number { return this.meshes.reduce((n, m) => n + m.items.length, 0); }

  /** How far a unit-size prop of `kind` reaches round its base (tests). */
  reachOf(kind: ArenaPropKind): number { return this.reach.get(kind) ?? 0; }

  /**
   * Place every prop for `travelled` metres (scenery-local x: the scenery group follows the camera) and
   * the camera yaw (radians): props shrink away before they cross the painted near layer, which turns with it.
   */
  update(travelled: number, yawRad = 0): void {
    if (Math.abs(travelled - this.lastTravelled) < 1e-4 && Math.abs(yawRad - this.lastYaw) < 1e-5) return;
    this.lastTravelled = travelled;
    this.lastYaw = yawRad;
    for (const { mesh, items } of this.meshes) {
      const reach = this.reach.get(items[0].kind) ?? 0;
      items.forEach((item, i) => {
        const x = propLocalX(item.u, travelled);
        // Meadow hills sink below the relief's highest mound, so their rim never stands out as a step.
        const y = terrainHeight(x + travelled, item.z, this.relief, this.shore) - (item.kind === 'knoll' ? KNOLL_SINK_M : 0);
        this.p.set(x, y, item.z);
        this.q.setFromEuler(this.e.set(item.tilt * 0.5, item.yaw, item.kind === 'log' || item.kind === 'twig' ? 0 : item.tilt));
        this.s.setScalar(item.size * nearLayerScale(x, item.z, reach * item.size, yawRad, this.layerDistance));
        mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.group.removeFromParent();
    this.material.dispose();
    for (const { mesh } of this.meshes) mesh.dispose();
  }
}
