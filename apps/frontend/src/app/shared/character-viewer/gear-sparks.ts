/**
 * Sparks that rise from pieces at +12, and the stars that twinkle on them: every piece at +12 has its own star,
 * tier 3 and up a second one, and already a rare one at +11. A star shines each time on another tip of its piece.
 *
 * All of it is one mesh of small squares per outfit, bound to the same skeleton as the gear and moved by the
 * graphics card from a shared clock: nothing ticks, however many characters are on screen. Geometries and the
 * material are shared by the whole page: never dispose them.
 */
import * as THREE from 'three';
import { GEAR_TIME, readShimmer, type Shimmer } from './gear-glint';

/** A piece inside a geometry: its run of the index, and how it shines. */
export interface LitPiece { start: number; count: number; shimmer: Shimmer }

const SPARK_SECONDS = 2.1, STAR_SECONDS = 1.7, SPOTS = 5;
/** Stars of a piece, and how often each shines: once every `rest` times its own length. */
export function starsOf(shimmer: Shimmer): { stars: number; rest: number } {
  const shine = readShimmer(shimmer), rich = !!shine && shine.tier >= 3;
  return shine?.step === 3 ? { stars: rich ? 2 : 1, rest: 2 } : shine?.step === 2 && rich ? { stars: 1, rest: 4 } : { stars: 0, rest: 1 };
}

const rand = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** The sparks and stars of the `pieces` of a geometry; null when none of them has any. */
export function buildSparks(source: THREE.BufferGeometry, pieces: readonly LitPiece[]): THREE.BufferGeometry | null {
  const index = source.getIndex(), position = source.getAttribute('position');
  const vertex = (i: number) => (index ? index.getX(i) : i), at = (i: number, v = new THREE.Vector3()) => v.fromBufferAttribute(position as THREE.BufferAttribute, i);
  const anchors: number[] = [], tints: number[] = [], shapes: number[] = [], beats: number[] = [];
  const add = (anchor: number, tint: THREE.Color, star: boolean, size: number, offset: number, cycle: number, life: number) => {
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { anchors.push(anchor); tints.push(tint.r, tint.g, tint.b); shapes.push(x, y, star ? 1 : 0, size); beats.push(offset, cycle, life); }
  };
  pieces.forEach((piece, p) => {
    const shine = readShimmer(piece.shimmer), { stars, rest } = starsOf(piece.shimmer);
    if (!shine || !stars) return;
    const tint = new THREE.Color().setStyle(shine.light, THREE.LinearSRGBColorSpace), seed = p * 31 + 7; // as shown on screen
    if (shine.step === 3) {
      // By area, not by vertex: small detailed parts would take them all.
      const areas: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      let area = 0;
      for (let i = 0; i + 2 < piece.count; i += 3) {
        at(vertex(piece.start + i), a); at(vertex(piece.start + i + 1), b).sub(a); at(vertex(piece.start + i + 2), c).sub(a);
        areas.push((area += b.cross(c).length() / 2));
      }
      const pick = (share: number) => { const hit = areas.findIndex((sum) => sum >= share * area); return vertex(piece.start + 3 * Math.max(0, hit)); };
      const sparks = Math.round(THREE.MathUtils.clamp(area * 6, 3, 8)), spots = 3;
      for (let s = 0; s < sparks; s++) for (let k = 0; k < spots; k++) {
        const n = seed + s * 17 + k * 5;
        add(pick(rand(n)), tint, false, 0.036 + 0.042 * rand(n + 1), (k + rand(seed + s)) * SPARK_SECONDS, spots * SPARK_SECONDS, SPARK_SECONDS);
      }
    }
    // The tips: the places of the piece farthest from its middle and from each other.
    const stride = Math.max(1, Math.floor(piece.count / 900)), pool: { i: number; p: THREE.Vector3 }[] = [];
    for (let i = 0; i < piece.count; i += stride) { const v = vertex(piece.start + i); pool.push({ i: v, p: at(v) }); }
    const taken = [pool.reduce((sum, x) => sum.add(x.p), new THREE.Vector3()).divideScalar(pool.length)];
    for (let k = 0; k < SPOTS * stars; k++) {
      let best = pool[0], far = -1;
      for (const x of pool) { const d = Math.min(...taken.map((q) => q.distanceToSquared(x.p))); if (d > far) { far = d; best = x; } }
      taken.push(best.p);
      // each piece on its own beat, so that they never blink together
      const star = k % stars, spot = Math.floor(k / stars), beat = STAR_SECONDS * rest;
      add(best.i, tint, true, shine.step === 3 ? 0.2 : 0.17, (spot + rand(seed + star * 3)) * beat, SPOTS * beat, STAR_SECONDS);
    }
  });
  if (!anchors.length) return null;
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) {
    const from = source.getAttribute(name);
    if (!from) continue;
    const values = anchors.flatMap((i) => Array.from({ length: from.itemSize }, (_, k) => from.getComponent(i, k)));
    out.setAttribute(name, name === 'skinIndex' ? new THREE.Uint16BufferAttribute(values, from.itemSize) : new THREE.Float32BufferAttribute(values, from.itemSize));
  }
  out.setAttribute('sparkTint', new THREE.Float32BufferAttribute(tints, 3));
  out.setAttribute('sparkShape', new THREE.Float32BufferAttribute(shapes, 4));
  out.setAttribute('sparkBeat', new THREE.Float32BufferAttribute(beats, 3));
  out.setIndex(Array.from({ length: anchors.length / 4 }, (_, q) => [0, 1, 2, 0, 2, 3].map((k) => q * 4 + k)).flat());
  return out;
}

let shared: THREE.MeshBasicMaterial | null = null;
export function sparkMaterial(): THREE.MeshBasicMaterial {
  if (shared) return shared;
  // One side: the squares always face the camera, and three.js draws a see-through two-sided material twice.
  // A stock material with a hook, like the outline: it is skinned by three.js and fades with the character (ArenaTint).
  const material = shared = new THREE.MeshBasicMaterial({ premultipliedAlpha: true, transparent: true, depthWrite: false, fog: false, toneMapped: false });
  material.name = 'GearSparks';
  material.customProgramCacheKey = () => 'gear-sparks';
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uSparkTime'] = GEAR_TIME;
    const varyings = 'varying vec3 vSparkTint;\nvarying vec3 vSparkAt;\nvarying float vSparkGlow;';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 sparkTint;\nattribute vec4 sparkShape;\nattribute vec3 sparkBeat;\nuniform float uSparkTime;\n${varyings}`)
      .replace('#include <project_vertex>', `
        #include <project_vertex>
        #ifdef USE_SKINNING
          vec3 sparkOut = normalize(normalMatrix * objectNormal);
        #else
          vec3 sparkOut = normalize(normalMatrix * normal);
        #endif
        // Its turn: each square lives one stretch of its cycle, and has no size in the rest.
        float age = mod(uSparkTime + sparkBeat.x, sparkBeat.y) / sparkBeat.z, alive = step(age, 1.0), star = sparkShape.z;
        vec3 drift = sparkOut * (0.05 + 0.05 * age) + (viewMatrix * vec4(sin(age * 5.0 + sparkBeat.x) * 0.025, 0.02 + age * 0.3, cos(age * 4.0 + sparkBeat.x) * 0.025, 0.0)).xyz;
        mvPosition.xyz += drift * (1.0 - star);
        mvPosition.xyz *= 1.0 - 0.05 / max(0.5, length(mvPosition.xyz)); // over the piece it sits on
        float wake = sin(3.14159 * clamp(age, 0.0, 1.0));
        vSparkGlow = mix(wake, wake * wake, star);
        mvPosition.xy += sparkShape.xy * sparkShape.w * 0.5 * alive;
        gl_Position = projectionMatrix * mvPosition;
        vSparkTint = sparkTint;
        vSparkAt = sparkShape.xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${varyings}`)
      .replace('#include <dithering_fragment>', `
        vec2 at = vSparkAt.xy;
        float r2 = dot(at, at), a;
        if (vSparkAt.z > 0.5) {
          float across = max(0.0, 1.0 - abs(at.x) * 22.0 * (0.25 + abs(at.y))) * max(0.0, 1.0 - abs(at.y));
          float along = max(0.0, 1.0 - abs(at.y) * 22.0 * (0.25 + abs(at.x))) * max(0.0, 1.0 - abs(at.x));
          a = (across + along) * 0.8 + exp(-r2 * 26.0);
        } else a = min(1.0, exp(-r2 * 26.0) * 1.4 + exp(-r2 * 5.0) * 0.5 - 0.004);
        a *= vSparkGlow;
        if (a <= 0.003) discard;
        gl_FragColor = vec4(mix(vSparkTint, vec3(1.0), smoothstep(0.5, 1.0, a) * 0.75) * a, min(1.0, a * 0.75)) * opacity;
        #include <dithering_fragment>`);
  };
  return material;
}
