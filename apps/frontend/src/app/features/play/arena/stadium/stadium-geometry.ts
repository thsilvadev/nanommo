/**
 * Building blocks of the tournament stadium: geometries with UVs in metres and colours baked per vertex,
 * collected per material and merged, so the whole place is a handful of draw calls.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LAWN_Y, RING_EDGE_M, stadiumRandom } from './stadium-layout';

/** Which texture a part wears ('plain': its vertex colours only; 'foliage': the same on both sides, for leaves and cloth). */
export type StadiumMaterial = 'stone' | 'lawn' | 'ring' | 'brick' | 'thatch' | 'plain' | 'foliage';

/** Parts of the stadium, by material. */
export class StadiumParts {
  private readonly byMaterial = new Map<StadiumMaterial, THREE.BufferGeometry[]>();

  add(material: StadiumMaterial, ...geometries: THREE.BufferGeometry[]): void {
    this.byMaterial.set(material, [...(this.byMaterial.get(material) ?? []), ...geometries]);
  }

  /** One geometry per material; the parts are released. */
  merge(): Map<StadiumMaterial, THREE.BufferGeometry> {
    const out = new Map<StadiumMaterial, THREE.BufferGeometry>();
    for (const [material, geometries] of this.byMaterial) {
      out.set(material, mergeGeometries(geometries)!);
      for (const geometry of geometries) geometry.dispose();
    }
    this.byMaterial.clear();
    return out;
  }
}

/** Ready to merge: no index, a UV, and `color` on every vertex times `light(position, normal)`. */
export function tinted(geometry: THREE.BufferGeometry, color: string, light: (p: THREE.Vector3, n: THREE.Vector3) => number = () => 1): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const position = g.getAttribute('position'), normal = g.getAttribute('normal');
  if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(position.count * 2), 2));
  const base = new THREE.Color(color), colors = new Float32Array(position.count * 3);
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const k = light(p.fromBufferAttribute(position, i), n.fromBufferAttribute(normal, i));
    colors.set([base.r * k, base.g * k, base.b * k], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

export interface BoxOptions { color?: string; /** Metres per texture tile. */ tile?: number; yaw?: number; /** How dark the foot of the box is (1: no gradient). */ foot?: number }

/** A box standing on `y`, centred on (x, z), its texture laid in metres. */
export function box(w: number, h: number, d: number, x: number, y: number, z: number, { color = '#ffffff', tile = 1, yaw = 0, foot = 1 }: BoxOptions = {}): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv');
  const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) { const [u, v] = faces[Math.floor(i / 4)]; uv.setXY(i, (uv.getX(i) * u) / tile, (uv.getY(i) * v) / tile); }
  const out = tinted(g, color, (p) => (p.y > 0 ? 1 : foot));
  return out.rotateY(yaw).translate(x, y + h / 2, z);
}

/** The raised ring: the slab floor with its plain margin (one picture), the curb round it and the stone body under it. */
export function buildRing(parts: StadiumParts): void {
  const side = RING_EDGE_M * 2;
  const floor = new THREE.PlaneGeometry(side, side);
  parts.add('ring', tinted(floor.rotateX(-Math.PI / 2), '#fffaf0'));
  parts.add('stone',
    box(side + 0.3, 0.34, side + 0.3, 0, -0.35, 0, { color: '#eee6d2', tile: 2.4 }),
    box(side - 0.1, -LAWN_Y - 0.3, side - 0.1, 0, LAWN_Y, 0, { color: '#b8ad94', tile: 2.4, foot: 0.6 }));
}

/** The lawn, wide enough to run out of sight, mottled so its tiles never read as a pattern. */
export function buildLawn(parts: StadiumParts, tile: number): void {
  const g = new THREE.PlaneGeometry(200, 130, 70, 45).rotateX(-Math.PI / 2).translate(0, LAWN_Y, 3);
  const uv = g.getAttribute('uv'), position = g.getAttribute('position');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / tile, -position.getZ(i) / tile);
  const wave = (x: number, z: number) => 0.5 * Math.sin(0.21 * x + 0.13 * z + 1.1) + 0.3 * Math.sin(0.47 * z - 0.33 * x) + 0.2 * Math.sin(0.9 * x + 0.71 * z + 2.3);
  parts.add('lawn', tinted(g, '#ffffff', (p) => {
    // The ring and the lawn meet in a soft shade.
    const out = Math.max(Math.abs(p.x), Math.abs(p.z)) - RING_EDGE_M;
    return (0.95 + 0.09 * wave(p.x, p.z)) * (0.72 + 0.28 * Math.min(1, Math.max(0, out) / 2.2));
  }));
}

/** Chips of the ring strewn over the lawn around it. */
export function buildRubble(parts: StadiumParts): void {
  const random = stadiumRandom(0xc41b);
  for (let i = 0; i < 46; i++) {
    const around = random() * Math.PI * 2, reach = RING_EDGE_M + 0.8 + random() * 4;
    const k = reach / Math.max(Math.abs(Math.cos(around)), Math.abs(Math.sin(around)));
    const w = 0.16 + random() * 0.5, g = new THREE.BoxGeometry(w, w * 0.35, w * (0.5 + random() * 0.4));
    g.rotateY(random() * 3).rotateZ((random() - 0.5) * 0.5);
    parts.add('plain', tinted(g, random() > 0.5 ? '#ece7d8' : '#c9c1ac', (_, n) => (n.y > 0.5 ? 1 : 0.75)).translate(Math.cos(around) * k, LAWN_Y + w * 0.12, Math.sin(around) * k));
  }
}
