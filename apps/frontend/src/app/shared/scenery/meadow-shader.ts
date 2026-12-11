/**
 * The Green Grounds meadow: golden dry-grass patches laid over a grass texture in world space, shared by
 * the battle arena's ground (arena-scenery `terrainShader`) and the towns' `meadow` ground pattern.
 */
import * as THREE from 'three';

/**
 * A meadow floor: golden dry-grass patches laid over the grass in world space (bigger than a ground tile, so
 * they never repeat in view), the texture's blades kept in the patch's own colour. `cover` (0..1) is about how
 * much of the floor they take; `scale` their size (metres).
 */
export interface MeadowParams { dry: string; cover: number; scale: number }

/** Uniform declarations of the meadow mix (fragment shader). */
export const MEADOW_UNIFORMS_GLSL = 'uniform vec3 uMeadowDry; uniform vec3 uMeadow;';

/** Value noise used by the meadow patches (and the arena's dappled tree shadows). */
export const MEADOW_NOISE_GLSL = `// Sine-free hash (Hoskins): stays stable far from the origin, where sin() of a big argument bands.
float meadowHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float meadowNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(meadowHash(i), meadowHash(i + vec2(1.0, 0.0)), u.x), mix(meadowHash(i + vec2(0.0, 1.0)), meadowHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float meadowFbm(vec2 p) { return 0.55 * meadowNoise(p) + 0.3 * meadowNoise(p * 2.3 + 7.1) + 0.15 * meadowNoise(p * 5.1 + 3.7); }`;

/**
 * GLSL statements that lay the dry patches over `rgb` (a vec3 lvalue) at `coord` (a vec2 in world metres).
 * Needs MEADOW_UNIFORMS_GLSL and MEADOW_NOISE_GLSL in scope.
 */
export function meadowMixGlsl(coord: string, rgb: string): string {
  return `if (uMeadow.x > 0.5) {
    // Golden dry-grass patches with ragged edges, in world space (unwrapped: a wrap would draw a straight seam).
    vec2 mp = ${coord} / uMeadow.z;
    float n = meadowFbm(mp) + 0.12 * (meadowNoise(mp * 9.0) - 0.5);
    float dry = smoothstep(1.0 - uMeadow.y - 0.07, 1.0 - uMeadow.y + 0.07, n * 1.25 - 0.1);
    float lum = dot(${rgb}, vec3(0.3, 0.59, 0.11));
    ${rgb} = mix(${rgb}, (0.35 + 1.6 * lum) * uMeadowDry, dry);
  }`;
}

/** The meadow uniforms (`uMeadow.x` 0 turns the mix off). */
export function meadowUniforms(meadow?: MeadowParams): Record<'uMeadowDry' | 'uMeadow', THREE.IUniform> {
  return {
    uMeadowDry: { value: new THREE.Color(meadow?.dry ?? '#ffffff') },
    uMeadow: { value: new THREE.Vector3(meadow ? 1 : 0, meadow?.cover ?? 0, meadow?.scale ?? 1) },
  };
}

/**
 * Lays the meadow over any lit material with a map (the towns' ground and skirt), sampling world xz.
 * Chains a previous `onBeforeCompile` / `customProgramCacheKey` (it runs after them, so the mix lands
 * right after the map is read, before anything they add later in the shader).
 */
export function applyMeadow(material: THREE.Material, meadow: MeadowParams, _opts: { worldSpace: true } = { worldSpace: true }): void {
  const previous = material.onBeforeCompile.bind(material);
  const previousKey = material.customProgramCacheKey.bind(material);
  const uniforms = meadowUniforms(meadow);
  material.onBeforeCompile = (shader, renderer) => {
    previous(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMeadowXZ;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMeadowXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vMeadowXZ;\n${MEADOW_UNIFORMS_GLSL}\n${MEADOW_NOISE_GLSL}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n  ${meadowMixGlsl('vMeadowXZ', 'diffuseColor.rgb')}`);
  };
  material.customProgramCacheKey = () => `${previousKey()}|town-meadow`;
}
