/**
 * Occlusion fade (spec §5.2): a tall obstacle between the camera and your own
 * character dims to ~0.25 with a screen-space 4×4 Bayer dither (discard, not
 * `transparent`, so there is no sorting trouble). The test is cheap: the
 * camera → character segment against each fadeable obstacle's world box.
 * Shadows are untouched: three draws them with its own depth materials.
 */
import * as THREE from 'three';

/** Fade of an obstacle that hides your character (1 = opaque). */
export const FADE_HIT = 0.25;
/** Ease time constant (ms): ~200 ms from opaque to faded and back. */
export const FADE_TIME_CONSTANT_MS = 200;
/** Points on the character tested against the boxes: feet to head (1.8 m). */
const BODY_HEIGHTS = [0.3, 1, 1.8];

const BAYER_GLSL = /* glsl */ `
uniform float uFade;
float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
// 4×4 Bayer threshold in (0, 1): (index + 0.5) / 16.
float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a) + 0.5 / 16.0; }
`;

const FADE_KEY = 'townFade';

/** Patches a material once (onBeforeCompile) with a `uFade` uniform (1 = opaque … 0 = gone) discarded by a 4×4 Bayer threshold in screen space. Idempotent. */
export function makeFadeable(material: THREE.Material): { uniform: { value: number } } {
  const existing = material.userData[FADE_KEY] as { uniform: { value: number } } | undefined;
  if (existing) return existing;
  const handle = { uniform: { value: 1 } };
  material.userData[FADE_KEY] = handle;
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms['uFade'] = handle.uniform;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${BAYER_GLSL}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n\tif (uFade < 0.999 && bayer4(gl_FragCoord.xy) > uFade) discard;');
  };
  const previousKey = material.customProgramCacheKey;
  material.customProgramCacheKey = () => `${previousKey.call(material)}|fade`;
  material.needsUpdate = true;
  return handle;
}

const ray = new THREE.Ray();
const end = new THREE.Vector3();
const hit = new THREE.Vector3();

/** Pure: indices of boxes hit by the segment camera → (target + up to head height 1.8). */
export function occludingBoxes(camera: THREE.Vector3, target: THREE.Vector3, boxes: THREE.Box3[]): number[] {
  const out: number[] = [];
  boxes.forEach((box, i) => {
    for (const h of BODY_HEIGHTS) {
      end.set(target.x, target.y + h, target.z);
      const length = end.distanceTo(camera);
      ray.origin.copy(camera);
      ray.direction.subVectors(end, camera).normalize();
      if (ray.intersectBox(box, hit) && hit.distanceTo(camera) <= length) { out.push(i); return; }
    }
  });
  return out;
}

export class TownFader {
  private readonly boxes: THREE.Box3[];
  private readonly uniforms: Array<Array<{ value: number }>>;
  private readonly fades: number[];
  private readonly target = new THREE.Vector3();

  constructor(entries: Array<{ box: THREE.Box3; materials: THREE.Material[] }>) {
    this.boxes = entries.map(e => e.box);
    this.uniforms = entries.map(e => e.materials.map(m => makeFadeable(m).uniform));
    this.fades = entries.map(() => 1);
  }

  /**
   * Self pose or null; eases each entry's uFade toward 0.25 (hit) or 1 (clear) with a ~200 ms time constant.
   * `y`: the self character's height (Caelum's wall top): a box whose top is at or below its feet never fades.
   */
  update(camera: THREE.Vector3, self: { x: number; z: number; y?: number } | null, dtMs: number): void {
    const y = self?.y ?? 0;
    const hits = new Set(self ? occludingBoxes(camera, this.target.set(self.x, y, self.z), this.boxes) : []);
    if (y > 0) for (const i of [...hits]) if (this.boxes[i].max.y <= y + 0.1) hits.delete(i);
    const k = 1 - Math.exp(-Math.max(0, dtMs) / FADE_TIME_CONSTANT_MS);
    this.fades.forEach((fade, i) => {
      const goal = hits.has(i) ? FADE_HIT : 1;
      if (fade === goal) return;
      // Snap the last step so a cleared obstacle goes back to exactly 1 (the shader's opaque fast path).
      const next = Math.abs(goal - fade) < 0.002 ? goal : fade + (goal - fade) * k;
      this.fades[i] = next;
      for (const uniform of this.uniforms[i]) uniform.value = next;
    });
  }

  fadeOf(index: number): number {
    return this.fades[index];
  }
}
