/**
 * The glow of a piece that holds an essence: a second shell of the same piece, pushed out along its normals and
 * drawn from behind, so only a rim of light in the tier's colour shows around it. The refinement shimmer stays on
 * the piece itself. Geometries and materials are shared by the whole page: never dispose them.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { EssenceGlow } from '@nanommo/shared';

/** The colours of the item names (`tier-2` to `tier-5` in styles.css). */
export const ESSENCE_GLOW_COLORS: Record<EssenceGlow, string> = { 2: '#5fc46b', 3: '#6ea9ff', 4: '#b978ff', 5: '#e0ad45' };

const TIME = { get value(): number { return (performance.now() / 1000) % 3600; } };

let shared: THREE.MeshBasicMaterial | null = null;
/** One material for every glow: the tier's colour is painted on the vertices, so a character's whole glow is one draw. */
export function auraMaterial(): THREE.MeshBasicMaterial {
  if (shared) return shared;
  const material = shared = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, premultipliedAlpha: true, transparent: true, depthWrite: false, fog: false });
  // Premultiplied: the light adds up, but it also covers part of what is behind it. Plain adding turned white over light ground.
  material.name = 'GearAura';
  material.customProgramCacheKey = () => 'gear-aura';
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uAuraTime'] = TIME;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAuraNormal;\nvarying vec3 vAuraView;')
      .replace('#include <project_vertex>', `
        #ifdef USE_SKINNING
          vec3 auraNormal = normalize(objectNormal);
        #else
          vec3 auraNormal = normalize(normal);
        #endif
        // about as wide on screen in the portrait as from the arena's camera
        float away = length((modelViewMatrix * vec4(transformed, 1.0)).xyz);
        transformed += auraNormal * clamp(away * 0.006, 0.014, 0.05);
        #include <project_vertex>
        vAuraNormal = normalMatrix * auraNormal;
        vAuraView = -mvPosition.xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAuraNormal;\nvarying vec3 vAuraView;\nuniform float uAuraTime;')
      .replace('#include <dithering_fragment>', `
        // 0 at the outer edge of the shell, growing towards the piece
        float rim = smoothstep(0.0, 0.7, abs(dot(normalize(vAuraNormal), normalize(vAuraView))));
        float glow = rim * (0.75 + 0.25 * sin(uAuraTime * 2.2));
        gl_FragColor.rgb *= glow;
        gl_FragColor.a *= glow * 0.8;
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

const shells = new WeakMap<THREE.BufferGeometry, Map<EssenceGlow, THREE.BufferGeometry>>();
/** The glow of a piece held as its own object. */
export function auraGeometry(source: THREE.BufferGeometry, tier: EssenceGlow): THREE.BufferGeometry {
  let byTier = shells.get(source);
  if (!byTier) shells.set(source, (byTier = new Map()));
  let shell = byTier.get(tier);
  if (!shell) byTier.set(tier, (shell = auraShell(paintAura(source.clone(), tier))));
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
  joined.computeBoundingSphere();
  return joined;
}
