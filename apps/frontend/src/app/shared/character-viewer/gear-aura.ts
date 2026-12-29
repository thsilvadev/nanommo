/**
 * The outline of a piece refined to +11 or +12, in the piece's own light (gear-lights.ts): a second shell of the
 * same piece, drawn from behind and widened on the screen, so only a thin rim shows around it. What shines inside
 * the piece is gear-glint.ts. Geometries and materials are shared by the whole page: never dispose them.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GEAR_TIME, readShimmer, type Shimmer } from './gear-glint';

/** `colour step`, plus ` cape` for one; '' for a piece without an outline. */
export type OutlineLight = string;
/** How far the rim reaches at each refinement step, as a share of the distance to the camera: none at +10. */
export const OUTLINE_WIDTH = [0, 0, 0.0022, 0.0044] as const;
export function outlineOf(shimmer: Shimmer): OutlineLight {
  const shine = readShimmer(shimmer);
  return shine && OUTLINE_WIDTH[shine.step] ? `${shine.light} ${shine.step}${shine.finish === 'cape' ? ' cape' : ''}` : '';
}

let shared: THREE.MeshBasicMaterial | null = null;
/** One material for every outline: its colour is painted on the vertices, so a character's whole outline is one draw. */
export function auraMaterial(): THREE.MeshBasicMaterial {
  if (shared) return shared;
  const material = shared = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, premultipliedAlpha: true, transparent: true, depthWrite: false, fog: false, toneMapped: false });
  // Not tone mapped: the film curve of the scenes pulls every bright colour towards white.
  // Premultiplied: the light adds up, but it also covers part of what is behind it. Plain adding turned white over light ground.
  material.name = 'GearAura';
  material.customProgramCacheKey = () => 'gear-aura';
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uAuraTime'] = GEAR_TIME;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 auraRim;\nvarying vec3 vAuraNormal;\nvarying vec3 vAuraView;\nvarying float vAuraAlong;')
      .replace('#include <project_vertex>', `
        #include <project_vertex>
        vAuraAlong = position.y * 4.0 + position.x * 3.0;
        #ifdef USE_SKINNING
          vAuraNormal = normalize(normalMatrix * objectNormal);
        #else
          vAuraNormal = normalize(normalMatrix * normal);
        #endif
        // Widened across the screen only: pushed along its normal, the far side sank into whatever is right behind
        // the piece (a cape) and the light went out there. About as wide in the portrait as from the arena's camera.
        float away = length(mvPosition.xyz);
        vec3 eye = -mvPosition.xyz / away;
        vec3 aside = vAuraNormal - eye * dot(vAuraNormal, eye);
        aside /= max(length(aside), 0.5);
        mvPosition.xyz += aside * clamp(away, 2.0, 9.0) * auraRim.x;
        // A little behind the piece, on the same spot of the screen: around it, never through thin cloth.
        mvPosition.xyz *= 1.0 + auraRim.y / max(0.5, away);
        gl_Position = projectionMatrix * mvPosition;
        vAuraView = -mvPosition.xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAuraNormal;\nvarying vec3 vAuraView;\nvarying float vAuraAlong;\nuniform float uAuraTime;')
      .replace('#include <dithering_fragment>', `
        // Strong right up to the edge, whatever the shape: a flat blade barely turns within the rim, a round hilt turns all the way.
        float rim = mix(0.78, 1.0, smoothstep(0.0, 0.4, abs(dot(normalize(vAuraNormal), normalize(vAuraView)))));
        // Alive, not a drawn line: the light thins out and gathers along the edge.
        float glow = rim * (0.70 + 0.30 * sin(vAuraAlong * 1.7 - uAuraTime * 1.6) * sin(vAuraAlong * 0.6 + uAuraTime * 0.7));
        gl_FragColor.rgb *= glow;
        gl_FragColor.a = min(1.0, glow) * opacity;
        #include <dithering_fragment>`);
  };
  return material;
}

/** Paints a whole geometry with its outline: `color`, and in `auraRim` how wide it is and how far behind the piece. */
export function paintAura(geometry: THREE.BufferGeometry, light: OutlineLight): THREE.BufferGeometry {
  const position = geometry.getAttribute('position'), [ink, step, cape] = light.split(' ');
  const colour = new THREE.Color(ink), colours = new Float32Array(position.count * 3), rims = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) { colour.toArray(colours, i * 3); rims.set([OUTLINE_WIDTH[Number(step)], cape ? 0.35 : 0.05], i * 2); }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.setAttribute('auraRim', new THREE.BufferAttribute(rims, 2));
  if (cape) spreadSheet(geometry);
  return geometry;
}

/** A cape is a flat sheet that faces the viewer, so its normals widen nothing: point them from its middle to its hem and sides. */
function spreadSheet(geometry: THREE.BufferGeometry): void {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute, box = new THREE.Box3().setFromBufferAttribute(position);
  const middle = box.getCenter(new THREE.Vector3()), half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5).max(new THREE.Vector3(1e-4, 1e-4, 1e-4));
  const out = new Float32Array(position.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.set(((position.getX(i) - middle.x) / half.x) ** 5, Math.min(0.1, ((position.getY(i) - middle.y) / half.y) ** 5), 1e-3).normalize().toArray(out, i * 3);
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(out, 3));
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

const shells = new WeakMap<THREE.BufferGeometry, Map<OutlineLight, THREE.BufferGeometry>>();
/** The outline of a piece held as its own object. */
export function auraGeometry(source: THREE.BufferGeometry, light: OutlineLight): THREE.BufferGeometry {
  let byLight = shells.get(source);
  if (!byLight) shells.set(source, (byLight = new Map()));
  let shell = byLight.get(light);
  if (!shell) byLight.set(light, (shell = auraShell(paintAura(plain(source), light))));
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
