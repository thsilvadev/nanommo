/**
 * The Teleporter's magic stone (obstacle kind `waystone`): a tall leaning monolith on a round plinth, runes that
 * brighten from the foot up, a ring of light on the ground and shards turning round it. Everything follows the shared
 * clock, so every client sees the same moment.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type MatFn = (color: string, extra?: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;
type GeoFn = <T extends THREE.BufferGeometry>(g: T) => T;

const RUNES = 4;
const SHARDS = 6;
/** One sweep of light up the runes. */
export const WAYSTONE_PULSE_MS = 3600;

/** Brightness (0..1) of rune `index` (0 = lowest) at server time `nowMs`. */
export function waystoneRune(index: number, nowMs: number): number {
  const t = ((nowMs / WAYSTONE_PULSE_MS - index / (RUNES + 2)) % 1 + 1) % 1;
  return 0.3 + 0.7 * (t < 0.5 ? Math.sin(t * 2 * Math.PI) : 0);
}

export function buildWaystone(r: number, height: number, mat: MatFn, geo: GeoFn, animators: Array<(nowMs: number) => void>): THREE.Group {
  const g = new THREE.Group();
  const add = (parts: THREE.BufferGeometry[], material: THREE.Material, name = ''): THREE.Mesh => {
    const merged = geo(mergeGeometries(parts)!);
    for (const p of parts) p.dispose();
    const m = new THREE.Mesh(merged, material);
    m.name = name;
    g.add(m);
    return m;
  };
  const top = 0.32;
  add([
    new THREE.CylinderGeometry(r, r * 1.06, 0.18, 12).translate(0, 0.09, 0),
    new THREE.CylinderGeometry(r * 0.8, r * 0.86, 0.14, 12).translate(0, 0.25, 0),
  ], mat('#77717f', { flatShading: true }));

  // The monolith: six rough faces, wide at the hip, broken off at a slant.
  const h = height - top;
  const stone = new THREE.CylinderGeometry(r * 0.34, r * 0.5, h, 6, 5);
  const p = stone.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h + 0.5, a = Math.atan2(p.getZ(i), p.getX(i));
    const bulge = 1 + 0.22 * Math.sin(t * Math.PI) + 0.05 * Math.sin(a * 3 + t * 9);
    p.setXYZ(i, p.getX(i) * bulge, p.getY(i) + (t > 0.99 ? p.getX(i) * 0.9 : 0), p.getZ(i) * bulge * 0.72);
  }
  stone.computeVertexNormals();
  const monolith = new THREE.Group();
  monolith.position.y = top + h / 2 - 0.05;
  monolith.rotation.z = 0.05;
  monolith.add(new THREE.Mesh(geo(stone), mat('#4d4a66', { flatShading: true, roughness: 0.6 })));
  g.add(monolith);

  // Runes on the front (+z): an angular mark each, one material each so they light in turn.
  const bar = (w: number, l: number, x: number, y: number, turn: number) => new THREE.BoxGeometry(w, l, 0.05).rotateZ(turn).translate(x, y, 0);
  const marks: Array<() => THREE.BufferGeometry[]> = [
    () => [bar(0.055, 0.34, 0, 0, 0), bar(0.05, 0.2, 0.07, 0.07, -0.8), bar(0.05, 0.2, 0.07, -0.07, 0.8)],
    () => [bar(0.05, 0.3, -0.08, 0, 0.45), bar(0.05, 0.3, 0.08, 0, -0.45)],
    () => [bar(0.05, 0.22, -0.07, 0.07, -0.75), bar(0.05, 0.22, 0.07, 0.07, 0.75), bar(0.05, 0.22, -0.07, -0.07, 0.75), bar(0.05, 0.22, 0.07, -0.07, -0.75)],
    () => [bar(0.055, 0.34, 0, 0, 0), bar(0.05, 0.22, 0, 0.09, 1.57), bar(0.05, 0.16, 0, -0.07, 1.57)],
  ];
  marks.forEach((make, i) => {
    const t = 0.2 + i * 0.19, y = top + h * t;
    const radius = r * (0.5 - 0.16 * t) * (1 + 0.22 * Math.sin(t * Math.PI)) * 0.72;
    const glow = mat('#7fe9ff', { emissive: '#38c8ff', emissiveIntensity: 1, roughness: 0.4, name: `rune-${i}` });
    const rune = add(make(), glow, 'waystone-rune');
    rune.position.set(-0.05 * (y - top - h / 2), y, radius * 0.93);
    rune.userData['noShadow'] = true;
    animators.push((now) => { glow.emissiveIntensity = 2.4 * waystoneRune(i, now); });
  });

  const ringMat = mat('#9fefff', { emissive: '#38c8ff', emissiveIntensity: 1.2, name: 'waystone-ring' });
  const ring = add([new THREE.TorusGeometry(r * 0.7, 0.035, 5, 36).rotateX(Math.PI / 2).translate(0, top + 0.02, 0)], ringMat, 'waystone-ring');
  ring.userData['noShadow'] = true;
  animators.push((now) => { ringMat.emissiveIntensity = 0.7 + 0.8 * waystoneRune(0, now); });

  const shards = add(Array.from({ length: SHARDS }, (_, i) => {
    const a = (i / SHARDS) * Math.PI * 2, s = 0.09 + 0.04 * (i % 3);
    return new THREE.OctahedronGeometry(s, 0).scale(0.6, 1.5, 0.6).translate(Math.cos(a) * r * 0.86, (i % 3 - 1) * 0.42, Math.sin(a) * r * 0.86);
  }), mat('#b6a2ff', { emissive: '#7a5cff', emissiveIntensity: 0.9, flatShading: true, name: 'waystone-shards' }), 'waystone-shards');
  shards.userData['noShadow'] = true;
  animators.push((now) => {
    shards.rotation.y = (now / 14_000 % 1) * Math.PI * 2;
    shards.position.y = top + h * 0.62 + Math.sin((now / 4200 % 1) * Math.PI * 2) * 0.12;
  });
  return g;
}
