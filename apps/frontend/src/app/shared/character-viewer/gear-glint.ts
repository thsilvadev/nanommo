/**
 * The shimmer inside a refined piece (+10 to +12): it shines in the colour of the piece's tier, and
 * each step only makes it stronger. The light around a piece with an essence is gear-aura.ts.
 */
import * as THREE from 'three';
import { equipmentTierOf, refineGlint } from '@nanommo/shared';

/** The tier's hue (the item titles of styles.css), saturated enough to survive on any material. Tier 6 is ready for its items. */
export const TIER_LIGHTS: Record<number, string> = { 1: '#ffdca0', 2: '#2be052', 3: '#2f74ff', 4: '#a238ff', 5: '#ffd21c', 6: '#ff7417' };
/** How strong the shimmer is at +10, +11 and +12. */
export const GLINT_POWER = [0, 0.8, 1.1, 1.45] as const;

/** How a piece shimmers, in one number: 0 not at all, else tier x 10 + step (31 = tier 3 at +10). */
export type Shimmer = number;
export function shimmerOf(itemId: string | undefined, refinement: number | null | undefined): Shimmer {
  const step = refineGlint(refinement);
  return step ? equipmentTierOf(itemId) * 10 + step : 0;
}

/** Colour (as shown on screen) and strength. */
export function glintLight(shimmer: Shimmer): THREE.Vector4 {
  if (!shimmer) return new THREE.Vector4();
  const { r, g, b } = new THREE.Color(TIER_LIGHTS[Math.floor(shimmer / 10)] ?? TIER_LIGHTS[1]).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
  return new THREE.Vector4(r, g, b, GLINT_POWER[shimmer % 10] ?? 0);
}

/** Paints a whole part with its light, so that any number of refined pieces shares one material. */
export function paintGlint(geometry: THREE.BufferGeometry, shimmer: Shimmer): THREE.BufferGeometry {
  const light = glintLight(shimmer), values = new Float32Array(geometry.getAttribute('position').count * 4);
  for (let i = 0; i < values.length; i += 4) light.toArray(values, i);
  geometry.setAttribute('glintLight', new THREE.BufferAttribute(values, 4));
  return geometry;
}

/** Shared clock of the shimmer: read by three.js on every uniform upload, so nothing has to tick it. */
const GLINT_TIME = { get value(): number { return (performance.now() / 1000) % 3600; } };
/**
 * The atlas material plus an animated "chrome" shimmer for refined gear (MU-style): the piece is
 * tinted, a sheen follows the surface normal and curvy veins of energy flow over it. `held`: the
 * shimmer of an item drawn on its own; without it the light is read from paintGlint()'s attribute.
 */
export function glintMaterial(atlas: THREE.Texture, held: Shimmer = 0): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.45, metalness: 0.35 });
  material.name = 'GearGlint';
  material.customProgramCacheKey = () => (held ? 'gear-glint-held' : 'gear-glint-worn');
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uGlintTime'] = GLINT_TIME;
    if (held) shader.uniforms['uGlintLight'] = { value: glintLight(held) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vGlintPos;\nvarying vec4 vGlintLight;\n${held ? 'uniform vec4 uGlintLight' : 'attribute vec4 glintLight'};`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>\nvGlintPos = transformed;\nvGlintLight = ${held ? 'uGlintLight' : 'glintLight'};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlintPos;\nvarying vec4 vGlintLight;\nuniform float uGlintTime;')
      .replace('#include <dithering_fragment>', `
        {
          vec3 n = normalize(normal);
          // chrome: a slowly drifting sheen that depends on where the surface faces
          float sheen = 0.5 + 0.5 * sin(n.y * 5.0 + n.x * 3.0 + uGlintTime * 1.6);
          // energy: a slowly flowing, domain-warped field; bright curvy veins where it crosses zero
          float t = uGlintTime;
          vec3 p = vGlintPos * 7.0;
          vec3 warp = vec3(sin(p.y * 1.3 + t * 0.9) + sin(p.z * 1.7 - t * 0.6),
                           sin(p.z * 1.1 - t * 0.7) + sin(p.x * 1.9 + t * 0.8),
                           sin(p.x * 1.4 + t * 0.5) + sin(p.y * 1.6 - t * 1.1));
          vec3 r = p + warp * 0.85;
          float field = sin(r.x * 0.9 + r.y * 1.2 - t * 1.4) * sin(r.y * 0.7 - r.z * 1.1 + t * 1.0);
          float vein = 1.0 - smoothstep(0.0, 0.1, abs(field));
          float halo = (1.0 - smoothstep(0.0, 0.45, abs(field))) * 0.35;
          // veins come and go in patches, so the piece is never covered evenly
          float patches = smoothstep(-0.2, 0.8, sin(dot(p, vec3(0.45, 0.6, 0.35)) - t * 0.6) + 0.35 * sin(p.x * 0.8 - p.y * 0.5 + t * 0.9));
          float energy = (vein + halo) * patches;
          // a wide highlight that runs from feet to head every few seconds
          float sweep = smoothstep(0.3, 0.0, abs(fract(vGlintPos.y * 0.45 - t * 0.35) - 0.5));
          vec3 base = gl_FragColor.rgb;
          float luma = dot(base, vec3(0.299, 0.587, 0.114));
          // the piece's own colours, pulled towards the light: as much at +10 as at +12, only the shine grows
          vec3 tint = vGlintLight.rgb;
          float power = vGlintLight.a;
          vec3 tinted = mix(base, tint * (0.25 + luma * 1.5), 0.42);
          // the heart of a vein burns lighter than its edges, more so the stronger the piece
          vec3 core = mix(tint, vec3(1.0), 0.3 * vein * min(1.0, power * 0.7));
          gl_FragColor.rgb = tinted + tint * (sheen * 0.1 + sweep * 0.18) * power + core * energy * 0.55 * power;
        }
        #include <dithering_fragment>`);
  };
  return material;
}
