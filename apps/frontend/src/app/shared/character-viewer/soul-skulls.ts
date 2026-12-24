/**
 * The souls a necromancer holds (Necromastery): one small skull each, circling the body with a trail of green fire.
 * One draw per character however many souls, turned by the shader alone. The geometry (one per count) and the
 * material are shared by the whole page: never dispose them.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** How far from the body and how high they circle, metres. */
const ORBIT_M = 0.78, HEIGHT_M = 1.3;
/** Pieces of the trail, from the skull back. */
const TRAIL_STEPS = 16;

const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const TIME = { get value(): number { return still ? 0 : (performance.now() / 1000) % 3600; } };

const VERTEX = `
  attribute vec3 aSoul; // which part of the circle, how far back in the trail (-1: the skull), which edge of the trail
  uniform float uTime;
  varying vec3 vLocal; varying vec3 vNormalW; varying vec2 vTrail;
  vec3 place(float angle) { return vec3(cos(angle) * ${ORBIT_M}, ${HEIGHT_M} + 0.09 * sin(angle * 2.0 + aSoul.x * 5.0), sin(angle) * ${ORBIT_M}); }
  void main() {
    // Round the body wherever it faces: its place in the world, not its turn.
    vec3 body = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float angle = aSoul.x * 6.2831853 + uTime * 1.5;
    vec3 world;
    vTrail = aSoul.yz; vLocal = position; vNormalW = normal;
    if (aSoul.y < 0.0) {
      // It looks where it goes and always some way towards who watches: from behind, a skull is a ball.
      vec3 at = body + place(angle);
      vec2 viewer = normalize(cameraPosition.xz - at.xz + vec2(1e-4, 0.0));
      vec3 ahead = normalize(vec3(-sin(angle) + 1.35 * viewer.x, 0.0, cos(angle) + 1.35 * viewer.y));
      mat3 turn = mat3(vec3(ahead.z, 0.0, -ahead.x), vec3(0.0, 1.0, 0.0), ahead);
      world = at + turn * position;
      vNormalW = turn * normal;
    } else {
      float back = angle - 0.05 - aSoul.y * 1.7;
      vec3 at = body + place(back);
      at.y += aSoul.y * 0.16 + 0.05 * aSoul.y * sin(uTime * 9.0 + aSoul.y * 11.0);
      vec3 along = vec3(-sin(back), 0.0, cos(back));
      vec3 across = normalize(cross(along, cameraPosition - at) + vec3(0.0, 1e-4, 0.0));
      world = at + across * aSoul.z * mix(0.15, 0.03, aSoul.y);
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }`;
const FRAGMENT = `
  uniform float uTime;
  varying vec3 vLocal; varying vec3 vNormalW; varying vec2 vTrail;
  void main() {
    vec4 color;
    if (vTrail.x < 0.0) {
      if (!gl_FrontFacing) discard;
      float light = 0.5 + 0.5 * clamp(dot(normalize(vNormalW), normalize(vec3(0.3, 1.0, 0.35))), -0.7, 1.0);
      color = vec4(mix(vec3(0.1, 0.32, 0.14), vec3(0.78, 0.8, 0.6), light), 1.0);
      if (vLocal.z > 0.0) {
        // Sockets with a green spark inside, the hole of the nose and the gaps of the teeth.
        float eye = length((vec2(abs(vLocal.x), vLocal.y + 0.25 * abs(vLocal.x)) - vec2(0.045, 0.0)) / vec2(0.035, 0.037));
        vec3 dark = vec3(0.02, 0.07, 0.03);
        if (eye < 1.0) color.rgb = mix(vec3(0.3, 1.0, 0.4), dark, smoothstep(0.1, 0.35, eye));
        else if (vLocal.y < -0.038 && vLocal.y > -0.068 && abs(vLocal.x) < (-0.032 - vLocal.y) * 0.5) color.rgb = dark;
        else if (vLocal.y < -0.09 && (vLocal.y > -0.097 || abs(fract(vLocal.x / 0.026) - 0.5) > 0.36)) color.rgb = dark;
      }
    } else {
      float lick = sin(vTrail.x * 17.0 + uTime * 13.0 + vTrail.y * 2.0) * 0.5 + sin(vTrail.x * 31.0 + uTime * 21.0) * 0.5;
      float heat = clamp(1.0 - abs(vTrail.y) * (1.05 + 0.3 * lick), 0.0, 1.0) * (1.0 - vTrail.x);
      color = vec4(mix(vec3(0.03, 0.5, 0.12), vec3(0.6, 1.0, 0.45), smoothstep(0.25, 0.8, heat)), smoothstep(0.0, 0.45, heat));
    }
    gl_FragColor = color;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // Premultiplied: fire adds light, and still covers part of what is behind it.
    gl_FragColor.rgb *= color.a;
    if (vTrail.x >= 0.0) gl_FragColor.a *= 0.7;
  }`;

let shared: THREE.ShaderMaterial | null = null;
function soulMaterial(): THREE.ShaderMaterial {
  return (shared ??= new THREE.ShaderMaterial({
    name: 'SoulSkulls', vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uTime: TIME },
    transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  }));
}

function withSoul(geometry: THREE.BufferGeometry, soul: (i: number) => [number, number, number]): THREE.BufferGeometry {
  const values = new Float32Array(geometry.getAttribute('position').count * 3);
  for (let i = 0; i < values.length / 3; i++) values.set(soul(i), i * 3);
  geometry.deleteAttribute('uv');
  return geometry.setAttribute('aSoul', new THREE.BufferAttribute(values, 3));
}

/** The trail first, then the bone over it: jaw, then the round of the head. */
function soulGeometry(part: number): THREE.BufferGeometry[] {
  const trail = withSoul(new THREE.PlaneGeometry(1, 1, 1, TRAIL_STEPS), (i) => [part, Math.floor(i / 2) / TRAIL_STEPS, i % 2 ? 1 : -1]);
  const jaw = new THREE.CylinderGeometry(0.062, 0.05, 0.08, 10, 1).translate(0, -0.1, 0.045);
  const head = new THREE.SphereGeometry(0.11, 14, 10).scale(0.88, 0.95, 1.05);
  return [trail, withSoul(jaw, () => [part, -1, 0]), withSoul(head, () => [part, -1, 0])];
}

const geometries = new Map<number, THREE.BufferGeometry>();
/** `count` skulls around whatever stands at the parent's origin. */
export function soulSkulls(count: number): THREE.Mesh {
  let geometry = geometries.get(count);
  if (!geometry) {
    geometry = mergeGeometries(Array.from({ length: count }, (_, i) => soulGeometry(i / count)).flat())!;
    // The shader moves them: what is written in the geometry says nothing about where they are.
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, HEIGHT_M, 0), ORBIT_M + 0.5);
    geometries.set(count, geometry);
  }
  const mesh = new THREE.Mesh(geometry, soulMaterial());
  mesh.name = 'souls';
  mesh.userData['souls'] = count;
  mesh.renderOrder = 6;
  mesh.raycast = () => undefined; // clicks go to the body
  return mesh;
}

/** Shows `count` skulls under `parent` in place of `current`; with none, nothing is there at all. */
export function showSouls(parent: THREE.Object3D, current: THREE.Mesh | null, count: number): THREE.Mesh | null {
  if ((current?.userData['souls'] ?? 0) === count) return current;
  current?.removeFromParent();
  if (!count) return null;
  const mesh = soulSkulls(count);
  parent.add(mesh);
  return mesh;
}
