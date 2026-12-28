/**
 * What shines inside a piece. Refined (+10 and up): a polish in the piece's own light, and at +12 it glows from
 * within, through its own drawing. With an essence: thin currents in the essence's colour climb through it. The
 * paint always shows: nothing here replaces it. The outline (+11) is gear-aura.ts; sparks and stars, gear-sparks.ts.
 */
import * as THREE from 'three';
import { equipmentTierOf, refineGlint } from '@nanommo/shared';
import { GEAR_LIGHTS, type GearFinish } from './gear-lights';

/** All that lights a piece, in one string so that equal pieces share geometry and material (see shimmerOf); '' for a plain one. */
export type Shimmer = string;
export interface PieceShine { /** 0 (below +10) to 3 (+12). */ step: number; light: string; finish: GearFinish; tier: number; /** Of its essences, two at most. */ essences: string[] }

export function shimmerOf(itemId: string | undefined, visual: string, refinement: number | null | undefined, essence?: readonly string[] | null): Shimmer {
  // an older server sends the tier here instead of the colours: no waves until both are updated
  const step = refineGlint(refinement), essences = Array.isArray(essence) ? essence.slice(0, 2) : [];
  if (!step && !essences.length) return '';
  const [light, finish] = GEAR_LIGHTS[visual] ?? ['#ffe9c0', 'metal'];
  return [step, light, finish, equipmentTierOf(itemId), ...essences].join(' ');
}
export function readShimmer(shimmer: Shimmer): PieceShine | null {
  if (!shimmer) return null;
  const [step, light, finish, tier, ...essences] = shimmer.split(' ');
  return { step: Number(step), light, finish: finish as GearFinish, tier: Number(tier), essences };
}

const FINISH_CODE: Record<GearFinish, number> = { metal: 0, cape: 10, cloth: 20 };
/** For the shader, 0..1: the light and `step + finish`, the first essence (alpha: has one) and the second. */
export function glintLight(shimmer: Shimmer): { light: THREE.Vector4; wave: THREE.Vector4; wave2: THREE.Vector4 } {
  const shine = readShimmer(shimmer), none = () => new THREE.Vector4(0, 0, 0, 0); // a bare Vector4 has w = 1
  const rgb = (hex: string, w: number) => { const { r, g, b } = new THREE.Color(hex).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace); return new THREE.Vector4(r, g, b, w); };
  if (!shine) return { light: none(), wave: none(), wave2: none() };
  const [one, two = one] = shine.essences;
  return {
    light: rgb(shine.light, (shine.step + FINISH_CODE[shine.finish]) / 255),
    wave: one ? rgb(one, 1) : none(), wave2: two ? rgb(two, 1) : none(),
  };
}

const PAINTED = { glintLight: 'light', glintWave: 'wave', glintWave2: 'wave2' } as const;
/** Paints a whole part with its light, so that any number of lit pieces shares one material. */
export function paintGlint(geometry: THREE.BufferGeometry, shimmer: Shimmer): THREE.BufferGeometry {
  const values = glintLight(shimmer), count = geometry.getAttribute('position').count;
  for (const [name, key] of Object.entries(PAINTED)) {
    const one = values[key].toArray().map((v) => Math.round(v * 255)), all = new Uint8Array(count * 4);
    for (let i = 0; i < all.length; i += 4) all.set(one, i);
    geometry.setAttribute(name, new THREE.BufferAttribute(all, 4, true));
  }
  return geometry;
}

/** Shared clock of every light on the gear: read by three.js on every uniform upload, so nothing has to tick it. */
export const GEAR_TIME = { get value(): number { return (performance.now() / 1000) % 3600; } };

/**
 * The atlas material plus the light inside refined and essenced gear. `held`: the shimmer of an item drawn on
 * its own; without it the light is read from paintGlint()'s attributes.
 */
export function glintMaterial(atlas: THREE.Texture, held: Shimmer = ''): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.75, metalness: 0.05 });
  material.name = 'GearGlint';
  material.customProgramCacheKey = () => (held ? 'gear-glint-held' : 'gear-glint-worn');
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uGlintTime'] = GEAR_TIME;
    if (held) { const { light, wave, wave2 } = glintLight(held); Object.assign(shader.uniforms, { uGlintLight: { value: light }, uGlintWave: { value: wave }, uGlintWave2: { value: wave2 } }); }
    const names = held ? ['uGlintLight', 'uGlintWave', 'uGlintWave2'] : Object.keys(PAINTED);
    const varyings = 'varying vec3 vGlintPos;\nvarying vec4 vGlintLight;\nvarying vec4 vGlintWave;\nvarying vec4 vGlintWave2;';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${varyings}\n${names.map((n) => `${held ? 'uniform' : 'attribute'} vec4 ${n};`).join('\n')}`)
      // The bind pose: the light belongs to the piece and moves with it.
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>\nvGlintPos = position;\nvGlintLight = ${names[0]};\nvGlintWave = ${names[1]};\nvGlintWave2 = ${names[2]};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${varyings}\nuniform float uGlintTime;`)
      .replace('#include <dithering_fragment>', `
        {
          float t = uGlintTime, code = vGlintLight.a * 255.0;
          float cape = step(9.5, code) * step(code, 19.5), cloth = step(9.5, code), level = code - cape * 10.0 - step(19.5, code) * 20.0;
          float on = step(0.5, level), top = step(2.5, level), hard = 1.0 - cloth;
          vec3 n = normalize(normal), eye = normalize(vViewPosition), base = gl_FragColor.rgb;
          float luma = dot(base, vec3(0.299, 0.587, 0.114));
          // refined: a touch richer, and the light it returns has the hue of its own paint
          vec3 rich = max(vec3(0.0), mix(vec3(luma), base, 1.0 + on * mix(0.12, 0.24, hard)));
          vec3 own = pow(rich / max(0.22, max(rich.r, max(rich.g, rich.b))), vec3(1.7));
          // the reflection: a still polish that follows the surface, and a gleam that crosses the piece
          vec3 r = reflect(-eye, n);
          float mirror = smoothstep(0.25, 0.8, sin(r.y * 4.2 + r.x * 1.6 + 0.6));
          float band = fract((vGlintPos.y * 0.55 + vGlintPos.x * 0.35) - t * 0.25);
          float gleam = smoothstep(0.055, 0.0, abs(band - 0.5)) + 0.35 * smoothstep(0.02, 0.0, abs(band - 0.6));
          vec3 add = on * (hard * (own * mirror * 0.28 + (own + 0.3) * gleam * 0.42) + cloth * (own * mirror * 0.07 + (own * 0.7 + vGlintLight.rgb * 0.5) * gleam * 0.3));
          // +12: it glows from within, through its own drawing; dark cloth stays dark
          float flow = 0.5 + 0.5 * sin(vGlintPos.y * 6.0 + sin(vGlintPos.x * 7.0 + t * 0.7) * 1.3 + sin(vGlintPos.z * 6.0 - t * 0.5) - t * 1.3);
          float ember = top * (0.3 + 0.7 * flow) * mix(1.0, 0.25, cape);
          add += own * ember * mix(smoothstep(0.02, 0.4, luma), 0.12 + luma * 1.1, cloth) * 0.62;
          add += vGlintLight.rgb * pow(1.0 - abs(dot(n, eye)), 2.5) * top * mix(0.42, 0.26, cloth);
          // screened, not added: a bright paint keeps its hue instead of burning white
          vec3 col = 1.0 - (1.0 - min(rich, 1.0)) * (1.0 - min(add, 0.95));
          if (vGlintWave.a > 0.5) {
            // essence: thin curved currents of one family (they never cross) that climb, come and go
            vec3 p = vGlintPos * 6.2; p.y -= t * 0.55;
            vec3 warp = vec3(sin(p.y * 1.3 + t * 0.35) + sin(p.z * 1.7 - t * 0.25), sin(p.z * 1.1 - t * 0.3) + sin(p.x * 1.9 + t * 0.35), sin(p.x * 1.4 + t * 0.2) + sin(p.y * 1.6 - t * 0.4));
            vec3 q = p + warp * 0.8;
            float field = sin((q.y * 1.15 + q.x * 0.55 + q.z * 0.45) * 1.15);
            float g = max(fwidth(field), 1e-4), d = abs(field);
            float core = 1.0 - smoothstep(0.03, 0.10 + g, d), glow = exp(-d * 5.0);
            float patches = smoothstep(-0.75, 0.55, sin(dot(p, vec3(0.45, 0.75, 0.35))) + 0.35 * sin(p.x * 0.8 - p.y * 0.5));
            vec3 ink = mix(vGlintWave.rgb, vGlintWave2.rgb, smoothstep(0.35, 0.65, 0.5 + 0.5 * sin(p.y * 0.9 + p.x * 0.4)));
            // lit through the paint: the drawing under a current still shows, and between two currents nothing changes
            float l = dot(col, vec3(0.299, 0.587, 0.114));
            col = mix(col, ink * (0.25 + l), glow * patches * 0.46);
            col = 1.0 - (1.0 - min(col, 1.0)) * (1.0 - min(vec3(1.0), (ink * glow * 0.46 + mix(ink, vec3(1.0), 0.18) * core * 0.84) * patches * (0.62 + 0.38 * smoothstep(0.0, 0.45, l))));
          }
          gl_FragColor.rgb = col;
        }
        #include <dithering_fragment>`);
  };
  return material;
}
