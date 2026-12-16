/** What dresses the stadium: round bushes, palms, the painted sails, parasols, the sea and the city behind it. */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sceneryGeometry } from '../../../../shared/scenery/scenery-geometry';
import { HALL_FRONT_Z } from './stadium-buildings';
import { box, tinted, type StadiumParts } from './stadium-geometry';
import { BACK_WALL_Z, LAWN_Y, RING_EDGE_M, stadiumRandom } from './stadium-layout';

/** Clipped bushes between the low wall and the hall. */
function buildBushes(parts: StadiumParts): void {
  const random = stadiumRandom(0xb054);
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
    const x = side * (9.4 + i * 4.1), z = (BACK_WALL_Z + HALL_FRONT_Z) / 2 + 0.6, size = 2.35 + random() * 0.4;
    // A ball of leaves: lobes pushed out of a sphere, lit from above, dark in the creases.
    const ball = new THREE.IcosahedronGeometry(1, 5);
    ball.deleteAttribute('normal'); ball.deleteAttribute('uv');
    const g = mergeVertices(ball), position = g.getAttribute('position'), p = new THREE.Vector3();
    const lobe = (v: THREE.Vector3) => Math.abs(Math.sin(v.x * 6.1 + i) * Math.sin(v.y * 6.7 + 1.3) * Math.sin(v.z * 6.3 + side));
    const creases = new Map<string, number>();
    for (let k = 0; k < position.count; k++) {
      p.fromBufferAttribute(position, k).normalize();
      const bump = lobe(p);
      p.multiplyScalar(0.9 + 0.2 * bump);
      creases.set(`${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`, bump);
      position.setXYZ(k, p.x, p.y, p.z);
    }
    g.computeVertexNormals();
    parts.add('plain', tinted(g, i % 2 ? '#2f9f4a' : '#279247', (v) => 0.5 + 0.28 * (v.y + 1) / 2 + 0.75 * (creases.get(`${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`) ?? 0))
      .scale(size, size * 0.95, size).translate(x, LAWN_Y + size * 0.95, z));
  }
}

/** Tall palms over the roofs (the beach's palm, stretched by whole-size scaling). */
function buildPalms(parts: StadiumParts): void {
  const at: Array<[number, number, number, number]> = [
    [-23.5, -32, 2.15, 2.8], [-35, -44, 2.9, 0.6], [-13, -52, 2.9, 2.2], [23.5, -32, 2.2, 0.3], [35, -44, 2.8, 2.5], [13.5, -52, 2.95, 1],
    [-44, -34, 2.3, 4], [44, -34, 2.35, 5.2], [-36, 6, 2.6, 3.4], [36, -2, 2.5, 0.2], [-37, 24, 2.5, 5], [37, 20, 2.6, 4.2],
  ];
  for (const [x, z, size, yaw] of at) {
    const g = sceneryGeometry('palm').clone();
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
    parts.add('foliage', (g.index ? g.toNonIndexed() : g).scale(size, size, size).rotateY(yaw).translate(x, LAWN_Y, z));
  }
}

/** A painted sail: how long and wide it is, how steep it leaves the ground and how far it leans over (radians). */
interface Sail { color: string; length: number; width: number; rise: number; bend: number }

/** A great curved blade from the origin sweeping towards `side` (±x), ribbed along its length, notched on its outer edge. */
function sailGeometry({ color, length, width, rise, bend }: Sail, side: number): THREE.BufferGeometry {
  const steps = 48, across = 6, notches = 11, positions: number[] = [], index: number[] = [], shade: number[] = [];
  const r = length / bend;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, a = rise - bend * t;
    const x = r * (Math.sin(rise) - Math.sin(a)), y = r * (Math.cos(a) - Math.cos(rise));
    const notch = (t * notches) % 1;
    const w = width * Math.sin(Math.PI * (0.3 + 0.7 * t)) ** 0.75 * (1 - 0.2 * notch);
    for (let j = 0; j <= across; j++) {
      const u = j / across;
      positions.push(side * (x - Math.sin(a) * w * u), y + Math.cos(a) * w * u, 0.7 * Math.sin(Math.PI * u));
      shade.push(0.72 + 0.28 * Math.abs(Math.cos(u * Math.PI * 2)) - 0.16 * notch * u);
    }
  }
  for (let i = 0; i < steps; i++) for (let j = 0; j < across; j++) {
    const a = i * (across + 1) + j, b = a + across + 1;
    // Both sweeps show the spectator their front.
    if (side > 0) index.push(a, b, a + 1, a + 1, b, b + 1); else index.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const base = new THREE.Color(color), colors = new Float32Array(positions.length);
  shade.forEach((k, i) => colors.set([base.r * k, base.g * k, base.b * k], i * 3));
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g.toNonIndexed();
}

function buildSails(parts: StadiumParts): void {
  const PURPLE = '#5540cf', ORANGE = '#ff9a1f', RED = '#d8322a';
  const raise = (side: number, x: number, y: number, z: number, sail: Sail) => {
    parts.add('foliage', sailGeometry(sail, side).translate(side * x, y, z));
  };
  for (const side of [-1, 1]) {
    raise(side, 19, 0.5, -44.5, { color: PURPLE, length: 24, width: 6.4, rise: 1.05, bend: 0.95 });
    raise(side, 17, 5, -49, { color: ORANGE, length: 22, width: 6, rise: 1.2, bend: 0.65 });
    raise(side, 37, 1, -52, { color: ORANGE, length: 20, width: 6, rise: 1.3, bend: 0.8 });
    raise(side, 40, 0, -47, { color: PURPLE, length: 20, width: 5.4, rise: 1.1, bend: 1 });
    raise(side, 8.6, HALL_TOP_Y, -41, { color: RED, length: 8.5, width: 3.8, rise: 1.25, bend: 0.8 });
  }
}
/** Where the hall's roof is nearly flat. */
const HALL_TOP_Y = 9;

/** Parasols with a bench on the lawn, by the back wall. */
function buildParasols(parts: StadiumParts): void {
  for (const x of [-12.5, 12.5]) {
    const z = -(RING_EDGE_M + 6.5), top = LAWN_Y + 2.7;
    const cover = new THREE.ConeGeometry(1.7, 0.85, 12, 1, false);
    parts.add('plain', tinted(cover, '#ffc928', (p, n) => (n.y < -0.5 ? 0.5 : Math.floor((Math.atan2(p.z, p.x) / Math.PI + 1) * 6) % 2 ? 1 : 0.86)).translate(x, top, z));
    parts.add('plain', tinted(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), '#efe7d4').translate(x, LAWN_Y + 1.3, z));
    parts.add('plain', box(2.4, 0.1, 0.7, x, LAWN_Y + 0.62, z + 0.2, { color: '#b5793f' }), box(0.12, 0.62, 0.6, x - 1, LAWN_Y, z + 0.2, { color: '#8a5a30' }), box(0.12, 0.62, 0.6, x + 1, LAWN_Y, z + 0.2, { color: '#8a5a30' }));
  }
}

/** The sea to the horizon, and pale towers with rows of windows across the bay. */
function buildHorizon(parts: StadiumParts): void {
  const sea = new THREE.PlaneGeometry(620, 220, 1, 12).rotateX(-Math.PI / 2).translate(0, LAWN_Y - 0.3, -172);
  const near = new THREE.Color('#2fa6d8'), far = new THREE.Color('#1f6fc4');
  const g = tinted(sea, '#ffffff'), position = g.getAttribute('position'), color = g.getAttribute('color'), c = new THREE.Color();
  for (let i = 0; i < position.count; i++) { c.copy(near).lerp(far, Math.min(1, (-position.getZ(i) - 62) / 120)); color.setXYZ(i, c.r, c.g, c.b); }
  parts.add('plain', g);
  const random = stadiumRandom(0xc17f);
  for (const side of [-1, 1]) for (let i = 0; i < 7; i++) {
    const w = 4.5 + random() * 3.5, h = 9 + random() * 11, x = side * (40 + i * 11 + random() * 5), z = -112 - random() * 26;
    parts.add('plain', box(w, h, w * 0.8, x, LAWN_Y, z, { color: random() > 0.5 ? '#d3e6f3' : '#c3dcee' }));
    for (let y = 2; y < h - 1; y += 2) parts.add('plain', box(w + 0.16, 0.8, w * 0.8 + 0.16, x, LAWN_Y + y, z, { color: '#9cc6e2' }));
  }
}

export function buildDecor(parts: StadiumParts): void {
  buildBushes(parts);
  buildPalms(parts);
  buildSails(parts);
  buildParasols(parts);
  buildHorizon(parts);
}
