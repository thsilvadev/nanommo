/**
 * The light of a piece that holds an essence: a second shell of the same piece, drawn from behind and widened on
 * the screen, so only a rim of light shows around it. Its colour comes from the essence (`essence.color` in
 * items.json); two essences share the piece, one from each end. The refinement shimmer stays inside the piece
 * (gear-glint.ts). Geometries and materials are shared by the whole page: never dispose them.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** The colours of the essences in a piece, one or two, joined by a space; '' for none. */
export type EssenceLight = string;
export function essenceLight(colors: readonly string[] | null | undefined): EssenceLight {
  // an older server sends the tier here instead of the colours: no light until both are updated
  return Array.isArray(colors) ? colors.slice(0, 2).join(' ') : '';
}

const TIME = { get value(): number { return (performance.now() / 1000) % 3600; } };

let shared: THREE.MeshBasicMaterial | null = null;
/** One material for every glow: the essence's colour is painted on the vertices, so a character's whole glow is one draw. */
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
      .replace('#include <common>', '#include <common>\nattribute vec4 auraSecond;\nvarying vec4 vAuraSecond;\nvarying vec3 vAuraNormal;\nvarying vec3 vAuraView;')
      .replace('#include <project_vertex>', `
        #include <project_vertex>
        vAuraSecond = auraSecond;
        #ifdef USE_SKINNING
          vAuraNormal = normalize(normalMatrix * objectNormal);
        #else
          vAuraNormal = normalize(normalMatrix * normal);
        #endif
        // Widened across the screen only: pushed along its normal, the far side sank into whatever is right behind
        // the piece (a cape) and the light went out there. About as wide in the portrait as from the arena's camera.
        vec3 eye = normalize(-mvPosition.xyz);
        vec3 aside = vAuraNormal - eye * dot(vAuraNormal, eye);
        aside /= max(length(aside), 0.5);
        mvPosition.xyz += aside * clamp(length(mvPosition.xyz) * 0.0075, 0.017, 0.062);
        gl_Position = projectionMatrix * mvPosition;
        vAuraView = -mvPosition.xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vAuraSecond;\nvarying vec3 vAuraNormal;\nvarying vec3 vAuraView;\nuniform float uAuraTime;')
      // two essences meet halfway in a short blend: a long one is a muddy grey
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(vColor, vAuraSecond.rgb, smoothstep(0.44, 0.56, vAuraSecond.a));')
      .replace('#include <dithering_fragment>', `
        // Strong right up to the edge, whatever the shape: a flat blade barely turns within the rim, a round hilt turns all the way.
        float rim = mix(0.78, 1.0, smoothstep(0.0, 0.4, abs(dot(normalize(vAuraNormal), normalize(vAuraView)))));
        float glow = rim * (0.9 + 0.2 * sin(uAuraTime * 2.2));
        gl_FragColor.rgb *= glow;
        gl_FragColor.a = min(1.0, glow);
        #include <dithering_fragment>`);
  };
  return material;
}

/** Paints a whole geometry in its light: `color`, and in `auraSecond` the other colour and how far along the piece each vertex is. */
export function paintAura(geometry: THREE.BufferGeometry, light: EssenceLight): THREE.BufferGeometry {
  const position = geometry.getAttribute('position'), one = new Float32Array(position.count * 3), other = new Float32Array(position.count * 4);
  const [first, second = first] = light.split(' ').map((c) => new THREE.Color(c)), share = second === first ? () => 0 : along(position);
  for (let i = 0; i < position.count; i++) { first.toArray(one, i * 3); second.toArray(other, i * 4); other[i * 4 + 3] = share(i); }
  geometry.setAttribute('color', new THREE.BufferAttribute(one, 3));
  geometry.setAttribute('auraSecond', new THREE.BufferAttribute(other, 4));
  return geometry;
}

/** Where each vertex is along the piece's length, 0..1. */
function along(position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | THREE.GLBufferAttribute): (i: number) => number {
  const at = (i: number) => new THREE.Vector3().fromBufferAttribute(position as THREE.BufferAttribute, i);
  const farthest = (from: THREE.Vector3) => { let best = from; for (let i = 0; i < position.count; i++) { const v = at(i); if (v.distanceToSquared(from) > best.distanceToSquared(from)) best = v; } return best; };
  const one = farthest(at(0)), other = farthest(one);
  // the same end first however the piece is turned: the lower one
  const [start, end] = one.y <= other.y ? [one, other] : [other, one], axis = end.clone().sub(start), length = axis.lengthSq() || 1;
  return (i) => at(i).sub(start).dot(axis) / length;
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

const shells = new WeakMap<THREE.BufferGeometry, Map<EssenceLight, THREE.BufferGeometry>>();
/** The glow of a piece held as its own object. */
export function auraGeometry(source: THREE.BufferGeometry, light: EssenceLight): THREE.BufferGeometry {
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
