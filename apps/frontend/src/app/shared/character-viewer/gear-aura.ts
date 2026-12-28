/**
 * The glow of a piece that holds an essence: a second shell of the same piece, pushed out along its normals and
 * drawn from behind, so only a rim of light in the tier's colour shows around it. A second, wider and
 * fainter layer in the same geometry spreads that light. The refinement shimmer stays on
 * the piece itself. Geometries and materials are shared by the whole page: never dispose them.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { EssenceGlow } from '@nanommo/shared';

/** The hues of the item names (`tier-2` to `tier-5` in styles.css), deep and saturated: light around a thing washes out easily. */
export const ESSENCE_GLOW_COLORS: Record<EssenceGlow, string> = { 2: '#0fc22e', 3: '#1f55ff', 4: '#8a1cff', 5: '#ff9d00' };

const TIME = { get value(): number { return (performance.now() / 1000) % 3600; } };

let shared: THREE.MeshBasicMaterial | null = null;
/** One material for every glow: the tier's colour is painted on the vertices, so a character's whole glow is one draw. */
export function auraMaterial(): THREE.MeshBasicMaterial {
  if (shared) return shared;
  const material = shared = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, premultipliedAlpha: true, transparent: true, depthWrite: false, fog: false, toneMapped: false });
  // Not tone mapped: the film curve of the scenes pulls every bright colour towards white.
  // Premultiplied: the light adds up, but it also covers part of what is behind it. Plain adding turned white over light ground.
  material.name = 'GearAura';
  material.customProgramCacheKey = () => 'gear-aura';
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uAuraTime'] = TIME;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float auraHalo;\nvarying float vAuraHalo;\nvarying vec3 vAuraNormal;\nvarying vec3 vAuraView;')
      .replace('#include <project_vertex>', `
        #ifdef USE_SKINNING
          vec3 auraNormal = normalize(objectNormal);
        #else
          vec3 auraNormal = normalize(normal);
        #endif
        // about as wide on screen in the portrait as from the arena's camera
        float away = length((modelViewMatrix * vec4(transformed, 1.0)).xyz);
        transformed += auraNormal * clamp(away * 0.0075, 0.017, 0.062) * (1.0 + 1.5 * auraHalo);
        vAuraHalo = auraHalo;
        #include <project_vertex>
        vAuraNormal = normalMatrix * auraNormal;
        vAuraView = -mvPosition.xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAuraHalo;\nvarying vec3 vAuraNormal;\nvarying vec3 vAuraView;\nuniform float uAuraTime;')
      .replace('#include <dithering_fragment>', `
        // 0 at the outer edge of the shell, growing towards the piece
        float rim = smoothstep(0.0, 0.7, abs(dot(normalize(vAuraNormal), normalize(vAuraView))));
        float glow = rim * (0.9 + 0.2 * sin(uAuraTime * 2.2));
        glow *= mix(1.0, 0.38, vAuraHalo);
        gl_FragColor.rgb *= glow;
        gl_FragColor.a = min(1.0, glow);
        #include <dithering_fragment>`);
  };
  return material;
}

/** Paints a whole geometry in the tier's colour. */
export function paintAura(geometry: THREE.BufferGeometry, tier: EssenceGlow): THREE.BufferGeometry {
  const colour = new THREE.Color(ESSENCE_GLOW_COLORS[tier]), values = new Float32Array(geometry.getAttribute('position').count * 3);
  for (let i = 0; i < values.length; i += 3) colour.toArray(values, i);
  geometry.setAttribute('color', new THREE.BufferAttribute(values, 3));
  return geometry;
}

/** Only the shape of a piece, in buffers of its own: the models come with interleaved ones, which mergeVertices() cannot write. */
function plain(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry().setIndex(source.getIndex()?.clone() ?? null);
  for (const name of ['position', 'normal']) {
    const from = source.getAttribute(name);
    if (from) out.setAttribute(name, new THREE.Float32BufferAttribute(Array.from({ length: from.count * 3 }, (_, i) => from.getComponent(Math.floor(i / 3), i % 3)), 3));
  }
  return out;
}

const shells = new WeakMap<THREE.BufferGeometry, Map<EssenceGlow, THREE.BufferGeometry>>();
/** The glow of a piece held as its own object. */
export function auraGeometry(source: THREE.BufferGeometry, tier: EssenceGlow): THREE.BufferGeometry {
  let byTier = shells.get(source);
  if (!byTier) shells.set(source, (byTier = new Map()));
  let shell = byTier.get(tier);
  if (!shell) byTier.set(tier, (shell = auraShell(paintAura(plain(source), tier))));
  return shell;
}

/**
 * The painted piece with one normal per place instead of per face: pushed out, a hard edge would open into gaps.
 * The corners its faces repeat are then the same, and are joined: far fewer to move on every frame.
 */
export function auraShell(shell: THREE.BufferGeometry): THREE.BufferGeometry {
  shell.deleteAttribute('uv');
  if (!shell.getAttribute('normal')) shell.computeVertexNormals();
  const position = shell.getAttribute('position'), normal = shell.getAttribute('normal');
  const at = (i: number) => `${Math.round(position.getX(i) * 1e4)},${Math.round(position.getY(i) * 1e4)},${Math.round(position.getZ(i) * 1e4)}`;
  const sums = new Map<string, THREE.Vector3>(), own = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const key = at(i), sum = sums.get(key);
    own.fromBufferAttribute(normal, i);
    if (sum) sum.add(own); else sums.set(key, own.clone());
  }
  const smooth = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const sum = sums.get(at(i))!;
    // The two faces of a thin sheet cancel out: each keeps its own.
    (sum.lengthSq() > 1e-4 ? own.copy(sum) : own.fromBufferAttribute(normal, i)).normalize().toArray(smooth, i * 3);
  }
  shell.setAttribute('normal', new THREE.Float32BufferAttribute(smooth, 3));
  const joined = mergeVertices(shell);
  const halo = joined.clone(), n = joined.getAttribute('position').count;
  joined.setAttribute('auraHalo', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
  halo.setAttribute('auraHalo', new THREE.Float32BufferAttribute(new Float32Array(n).fill(1), 1));
  // the wide layer first: the bright rim is drawn over it
  const both = mergeGeometries([halo, joined]);
  both.computeBoundingSphere();
  return both;
}
