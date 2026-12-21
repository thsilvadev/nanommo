/**
 * Santa's tree (Christmas 2026; obstacle kind `christmas_tree`): snow-dusted tiers, a garland, baubles, a turning
 * gold star, presents at its foot and three strings of lights that blink in turn. Everything follows the shared
 * clock, so every client sees the same light on at the same time. One mesh per colour keeps it at ~16 draw calls.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type MatFn = (color: string, extra?: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;
type GeoFn = <T extends THREE.BufferGeometry>(g: T) => T;

const TIERS = 4;
const LIGHTS = ['#ffcf4a', '#ff5a4a', '#5ab8ff'] as const;
const BAUBLES = ['#d42a2a', '#e9b83a', '#3a6fd4'] as const;
/** One string's turn, in ms: the three strings share a cycle three times as long. */
export const CHRISTMAS_LIGHT_STEP_MS = 700;
const GOLDEN = 2.39996;

/** Brightness (0..1) of light string `index` at server time `nowMs`: a soft pulse on its turn, a faint glow otherwise. */
export function christmasLight(index: number, nowMs: number): number {
  const cycle = CHRISTMAS_LIGHT_STEP_MS * LIGHTS.length;
  const t = (((nowMs - index * CHRISTMAS_LIGHT_STEP_MS) % cycle) + cycle) % cycle / CHRISTMAS_LIGHT_STEP_MS;
  return 0.25 + 0.75 * (t < 1.6 ? Math.sin((t / 1.6) * Math.PI) : 0);
}

/** A wavy-hemmed cone: `points` tips hang lower and reach further than the notches between them. */
function tier(radius: number, height: number, points: number, y: number, turn: number): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(radius, height, points * 2, 1, true, turn);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0) continue;
    const notch = Math.round((Math.atan2(p.getX(i), p.getZ(i)) - turn) / (Math.PI / points)) % 2 !== 0;
    p.setXYZ(i, p.getX(i) * (notch ? 0.84 : 1.04), p.getY(i) + (notch ? height * 0.1 : -height * 0.06), p.getZ(i) * (notch ? 0.84 : 1.04));
  }
  g.translate(0, y + height / 2, 0);
  g.computeVertexNormals();
  return g;
}

export function buildChristmasTree(r: number, height: number, mat: MatFn, geo: GeoFn, animators: Array<(nowMs: number) => void>): THREE.Group {
  const g = new THREE.Group();
  const add = (parts: THREE.BufferGeometry[], material: THREE.Material, name = ''): THREE.Mesh => {
    const merged = geo(mergeGeometries(parts)!);
    for (const part of parts) part.dispose();
    const m = new THREE.Mesh(merged, material);
    m.name = name;
    g.add(m);
    return m;
  };
  const base = height * 0.14; // where the greenery starts
  const top = height * 0.93;
  /** Radius of the greenery's outline at height `y`. */
  const outline = (y: number) => r * 1.32 * (1 - (y - base) / (top - base)) + 0.05;

  add([new THREE.CylinderGeometry(r * 0.16, r * 0.2, base * 1.6, 8).translate(0, base * 0.8, 0)], mat('#6b4528'));
  const greens: THREE.BufferGeometry[][] = [[], []];
  const snow: THREE.BufferGeometry[] = [];
  for (let i = 0; i < TIERS; i++) {
    const y = base + ((top - base) * i * 0.8) / TIERS;
    const h = ((top - base) / TIERS) * (i === TIERS - 1 ? 1.6 : 1.7);
    const radius = outline(y) * (i === TIERS - 1 ? 0.95 : 1);
    greens[i % 2].push(tier(radius, h, 9, y, i * 0.35));
    // Snow on the tips: a slightly larger white tier just below, seen only past the green hem.
    snow.push(tier(radius * 1.02, h, 9, y - 0.07, i * 0.35));
  }
  add(greens[0], mat('#1f6b3a', { side: THREE.DoubleSide }));
  add(greens[1], mat('#2a7d45', { side: THREE.DoubleSide }));
  add(snow, mat('#f2f7fb'));

  // A garland winds up the tree; baubles and lights sit on spirals of their own.
  const garland = new THREE.CatmullRomCurve3(Array.from({ length: 60 }, (_, i) => {
    const t = i / 59, y = base + 0.12 + (top - base) * 0.86 * t, a = t * Math.PI * 9;
    return new THREE.Vector3(Math.cos(a) * outline(y) * 0.98, y, Math.sin(a) * outline(y) * 0.98);
  }));
  add([new THREE.TubeGeometry(garland, 150, 0.028, 4)], mat('#e9b83a', { metalness: 0.4, roughness: 0.4 }));

  const spots = (count: number, offset: number, reach: number) => Array.from({ length: count }, (_, i) => {
    const t = Math.pow((i + 0.5) / count, 0.85), y = base + 0.1 + (top - base) * 0.84 * (1 - t), a = i * GOLDEN + offset;
    return new THREE.Vector3(Math.cos(a) * outline(y) * reach, y, Math.sin(a) * outline(y) * reach);
  });
  const baubles = spots(27, 0.9, 1.0);
  BAUBLES.forEach((color, k) => add(baubles.filter((_, i) => i % 3 === k).map((p) => new THREE.SphereGeometry(0.09, 8, 6).translate(p.x, p.y, p.z)), mat(color, { roughness: 0.25, metalness: 0.2 })));
  const bulbs = spots(54, 0, 1.03);
  LIGHTS.forEach((color, k) => {
    const material = mat(color, { emissive: color, emissiveIntensity: 1, roughness: 0.4 });
    const string = add(bulbs.filter((_, i) => i % 3 === k).map((p) => new THREE.OctahedronGeometry(0.06, 0).translate(p.x, p.y, p.z)), material, 'christmas-lights');
    string.userData['noShadow'] = true;
    animators.push((now) => { material.emissiveIntensity = 2.6 * christmasLight(k, now); });
  });

  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5, s = i % 2 ? 0.13 : 0.31;
    if (i) shape.lineTo(Math.cos(a) * s, Math.sin(a) * s); else shape.moveTo(Math.cos(a) * s, Math.sin(a) * s);
  }
  const star = add([new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: false }).translate(0, 0, -0.045)], mat('#ffd84a', { emissive: '#ffb81a', emissiveIntensity: 1.1 }), 'christmas-star');
  star.position.y = height;
  animators.push((now) => { star.rotation.y = (now / 6000 % 1) * Math.PI * 2; });

  // Presents, inside the blocked footprint's edge.
  const presents: Array<[number, number, number, string, string]> = [ // angle, size, turn, paper, ribbon
    [0.5, 0.42, 0.3, '#c92f2f', '#f6d56a'], [1.25, 0.32, 0.9, '#2f63c9', '#f4f4f0'], [2.0, 0.38, 0.1, '#f4f4f0', '#c92f2f'], [-0.35, 0.3, 0.6, '#2f9a57', '#f6d56a'],
  ];
  const byColor = new Map<string, THREE.BufferGeometry[]>();
  const place = (color: string, box: THREE.BufferGeometry, a: number, turn: number) => {
    box.rotateY(turn).translate(Math.cos(a) * r * 0.92, 0, Math.sin(a) * r * 0.92);
    byColor.set(color, [...(byColor.get(color) ?? []), box]);
  };
  for (const [a, s, turn, paper, ribbon] of presents) {
    const h = s * 0.8;
    place(paper, new THREE.BoxGeometry(s, h, s).translate(0, h / 2, 0), a, turn);
    place(ribbon, new THREE.BoxGeometry(s * 1.03, h * 1.03, s * 0.18).translate(0, h * 0.515, 0), a, turn);
    place(ribbon, new THREE.BoxGeometry(s * 0.18, h * 1.03, s * 1.03).translate(0, h * 0.515, 0), a, turn);
    place(ribbon, new THREE.TorusGeometry(s * 0.13, s * 0.045, 5, 8).translate(0, h * 1.03 + s * 0.12, 0), a, turn);
  }
  for (const [color, boxes] of byColor) add(boxes, mat(color));
  return g;
}
