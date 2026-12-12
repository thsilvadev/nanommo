/**
 * Interior reveal (spec §5.3): a building's roof and camera-facing walls dissolve
 * (the S5 dither) when YOUR OWN character is within 4 m of its door or inside it.
 * Other players never trigger it. Open at <= 4 m, close at > 4.5 m (hysteresis, so
 * standing at the boundary never flickers). The reveal fade composes with the
 * occlusion fade (town-fade) per frame: roof and front walls get
 * uFade = min(reveal, occlusion); back walls get 1 while revealed (§7: the rest
 * stays opaque) and the occlusion fade otherwise (§5.2: a character behind the
 * building shows through it).
 */
import * as THREE from 'three';
import { buildingContains, buildingDoorCenter, type TownObstacle, type TownSceneDef } from '@nanommo/shared';
import { FADE_TIME_CONSTANT_MS, makeFadeable } from './town-fade';

export const INTERIOR_OPEN_M = 4;
export const INTERIOR_CLOSE_M = 4.5;
/** Fade of a revealed building's roof and front walls. */
export const INTERIOR_REVEAL_FADE = 0.15;

interface Entry {
  o: TownObstacle;
  door: { x: number; z: number };
  revealed: boolean;
  fade: number;
  /** Roof and wall-front: min(reveal, occlusion). */
  uniforms: Array<{ value: number }>;
  /** Wall-back: 1 while revealed, else the occlusion fade. */
  backUniforms: Array<{ value: number }>;
  shell: THREE.Mesh[];
}

export class TownInteriors {
  private readonly entries = new Map<string, Entry>();
  private forced: string | null = null;
  private first = true;

  constructor(def: TownSceneDef, world: THREE.Object3D, private readonly occlusionOf: (buildingId: string) => number = () => 1) {
    const byId = new Map<string, { mats: Set<THREE.Material>; back: Set<THREE.Material>; shell: THREE.Mesh[] }>();
    world.updateMatrixWorld(true);
    world.traverse((c) => {
      const id = c.userData['buildingId'] as string | undefined;
      const m = c as THREE.Mesh;
      if (!id || !m.isMesh) return;
      let b = byId.get(id);
      if (!b) byId.set(id, b = { mats: new Set(), back: new Set(), shell: [] });
      const part = m.userData['part'] as string | undefined;
      const into = part === 'roof' || part === 'wall-front' ? b.mats : part === 'wall-back' ? b.back : null;
      if (into) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) into.add(mat);
      // The shell a click ray cannot pass through while the building is closed.
      if (part !== 'floor' && part !== 'interior') b.shell.push(m);
    });
    for (const o of def.obstacles) {
      if (o.kind !== 'building' || !o.id) continue;
      const found = byId.get(o.id);
      this.entries.set(o.id, {
        o, door: buildingDoorCenter(o), revealed: false, fade: 1,
        uniforms: [...(found?.mats ?? [])].map((mat) => makeFadeable(mat).uniform),
        backUniforms: [...(found?.back ?? [])].map((mat) => makeFadeable(mat).uniform),
        shell: found?.shell ?? [],
      });
    }
  }

  /** Self pose (own character only) or null; moves the reveal state and eases/writes each building's uFade. */
  update(self: { x: number; z: number } | null, dtMs: number): void {
    // The first update that knows where you are snaps (a reload inside a building starts open); null self does not count.
    const k = this.first && self ? 1 : 1 - Math.exp(-Math.max(0, dtMs) / FADE_TIME_CONSTANT_MS);
    for (const [id, e] of this.entries) {
      e.revealed = self ? this.reveal(e, self) : false;
      const revealed = this.isRevealed(id);
      const goal = revealed ? INTERIOR_REVEAL_FADE : 1;
      e.fade = Math.abs(goal - e.fade) < 0.002 ? goal : e.fade + (goal - e.fade) * k;
      const occlusion = this.occlusionOf(id);
      const value = Math.min(e.fade, occlusion);
      for (const u of e.uniforms) u.value = value;
      const back = revealed ? 1 : occlusion;
      for (const u of e.backUniforms) u.value = back;
    }
    if (self) this.first = false;
  }

  private reveal(e: Entry, self: { x: number; z: number }): boolean {
    if (buildingContains(e.o, self.x, self.z)) return true;
    const d = Math.hypot(self.x - e.door.x, self.z - e.door.z);
    return d <= INTERIOR_OPEN_M || (e.revealed && d <= INTERIOR_CLOSE_M);
  }

  isRevealed(buildingId: string): boolean {
    return this.forced === buildingId || (this.entries.get(buildingId)?.revealed ?? false);
  }

  /** Tests/print harness: keeps one building open whatever the player does. */
  forceOpen(buildingId: string | null): void { this.forced = buildingId; }

  /** Closed and currently see-through (occlusion fade below 0.5): clicks pass through its shell. */
  isSeeThrough(buildingId: string): boolean {
    const e = this.entries.get(buildingId);
    return !!e && !this.isRevealed(buildingId) && Math.min(e.fade, this.occlusionOf(buildingId)) < 0.5;
  }

  /**
   * Whether a shell mesh hit stops a click, matching what is drawn: a closed,
   * opaque building stops it; a see-through one does not. Revealed, only the back
   * wall (drawn opaque) stops it; the dissolved roof and front walls do not.
   */
  blocksClick(mesh: THREE.Object3D): boolean {
    const id = this.buildingOfMesh(mesh) ?? '';
    const e = this.entries.get(id);
    if (!e) return false;
    const back = mesh.userData['part'] === 'wall-back';
    if (this.isRevealed(id)) return back;
    // The same value update() writes to this mesh's uFade.
    const fade = back ? this.occlusionOf(id) : Math.min(e.fade, this.occlusionOf(id));
    return fade >= 0.5;
  }

  /** Building meshes (walls, roof, door) to intersect before characters/NPCs when picking. */
  shellTargets(): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const e of this.entries.values()) out.push(...e.shell);
    return out;
  }

  /** Building id of a shell mesh hit. */
  buildingOfMesh(object: THREE.Object3D): string | undefined { return object.userData['buildingId'] as string | undefined; }
}
