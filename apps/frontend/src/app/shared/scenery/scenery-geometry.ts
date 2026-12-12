/**
 * Procedural (and props.glb-modelled) scenery geometries shared by the arena and the towns: low-poly,
 * flat-shaded, colours baked per vertex (the instance colour only tints them). Moved verbatim out of
 * arena-props; geometries are cached per kind and never disposed (shared by every user).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ARENA_ASSET_BASE } from '../../features/play/arena/arena-region';
import { ARENA_TRUNK_HEIGHT_M } from '../../features/play/arena/arena-prop-layout';

/** Procedural kinds (built here) and modelled kinds (loaded from props.glb). */
export type SceneryKind = 'rock' | 'block' | 'bush' | 'log' | 'twig' | 'leaf' | 'pebble' | 'palm' | 'post'
  | 'fern' | 'shrub' | 'tuft' | 'flowers' | 'stump' | 'deadtree' | 'mossrock' | 'trunk' | 'bigleaf' | 'sprout' | 'column' | 'slab' | 'hill' | 'blossom' | 'crag' | 'peak' | 'snow' | 'shell' | 'starfish' | 'arch' | 'wall' | 'drum' | 'frostrock' | 'shard' | 'puddle' | 'tree' | 'fence' | 'knoll'
  | 'palisade' | 'tent' | 'cart' | 'sapopema'
  | 'windmill' | 'windmill_sails' | 'wheat' | 'coop' | 'bridge' | 'bunting' | 'clothesline' | 'water'
  | 'pine' | 'shack' | 'mudpond';

/** The modelled kinds' geometries (one download, shared by every region; never disposed). */
let modelGeometries: Promise<Map<SceneryKind, THREE.BufferGeometry>> | null = null;
export function loadSceneryModels(): Promise<Map<SceneryKind, THREE.BufferGeometry>> {
  modelGeometries ??= new GLTFLoader().loadAsync(`${ARENA_ASSET_BASE}props.glb`).then((gltf) => {
    const out = new Map<SceneryKind, THREE.BufferGeometry>();
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !o.name.startsWith('prop_')) return;
      const geometry = mesh.geometry.clone();
      geometry.computeVertexNormals();
      out.set(o.name.slice('prop_'.length) as SceneryKind, geometry);
    });
    return out;
  }).catch((error) => { modelGeometries = null; throw error; });
  return modelGeometries;
}

/** Deterministic jitter from a vertex position (shared corners move together). */
const jitter = (x: number, y: number, z: number, k: number) => Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + k) * 43758.5453 % 1;

function shade(geometry: THREE.BufferGeometry, f: (p: THREE.Vector3, n: THREE.Vector3) => number): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.computeVertexNormals();
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal');
  const colors = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i); n.fromBufferAttribute(nor, i);
    const v = f(p, n);
    colors.set([v, v, v], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function lumpy(radius: number, detail: number, squash: number, k: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const pos = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const s = 1 + 0.28 * jitter(Math.round(v.x * 1e3), Math.round(v.y * 1e3), Math.round(v.z * 1e3), k);
    pos.setXYZ(i, v.x * s, v.y * s * squash, v.z * s);
  }
  return g;
}

function geometryOf(kind: SceneryKind): THREE.BufferGeometry {
  switch (kind) {
    case 'rock': {
      const g = lumpy(1, 1, 0.62, 1.7); g.translate(0, 0.38, 0);
      return shade(g, (p) => 0.8 + 0.25 * Math.min(1, Math.max(0, p.y / 1)));
    }
    case 'block': {
      const g = new THREE.BoxGeometry(1.3, 0.7, 0.85, 2, 1, 2);
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) * (1 + 0.06 * jitter(pos.getX(i), pos.getY(i), pos.getZ(i), 3)), pos.getY(i), pos.getZ(i) * (1 + 0.06 * jitter(pos.getZ(i), pos.getY(i), pos.getX(i), 5)));
      g.translate(0, 0.3, 0);
      return shade(g, (p, n) => (n.y > 0.7 ? 1.08 : 0.86) + 0.05 * Math.sin(p.x * 9));
    }
    case 'bush': {
      const parts = [[0, 0.45, 0, 0.62], [0.45, 0.35, 0.15, 0.48], [-0.42, 0.33, -0.1, 0.5], [0.1, 0.38, 0.42, 0.45], [-0.05, 0.75, -0.05, 0.42]]
        .map(([x, y, z, r], i) => { const g = lumpy(r, 1, 0.9, i * 2.3); g.translate(x, y, z); return g; });
      const g = mergeGeometries(parts)!;
      return shade(g, (p) => 0.62 + 0.5 * Math.min(1, Math.max(0, p.y / 1.1)));
    }
    case 'log': {
      const g = new THREE.CylinderGeometry(0.2, 0.22, 2.2, 10, 1);
      g.rotateZ(Math.PI / 2); g.translate(0, 0.16, 0);
      return shade(g, (p, n) => (Math.abs(n.x) > 0.9 ? 1.55 : 0.82 + 0.16 * Math.sin(Math.atan2(p.z, p.y - 0.16) * 7 + p.x * 3)));
    }
    case 'twig': {
      const main = new THREE.CylinderGeometry(0.022, 0.034, 1, 5, 1); main.rotateZ(Math.PI / 2);
      const branch = new THREE.CylinderGeometry(0.014, 0.02, 0.38, 4, 1); branch.rotateZ(Math.PI / 2); branch.rotateY(0.7); branch.translate(0.12, 0, 0.1);
      const g = mergeGeometries([main.toNonIndexed(), branch.toNonIndexed()])!; g.translate(0, 0.03, 0);
      return shade(g, () => 0.95);
    }
    case 'leaf': {
      const g = new THREE.CircleGeometry(0.5, 6); g.scale(1, 0.48, 1); g.rotateX(-Math.PI / 2); g.translate(0, 0.012, 0);
      return shade(g, (p) => 0.9 + 0.2 * Math.max(0, p.x));
    }
    case 'pebble': {
      const g = lumpy(0.5, 0, 0.6, 9.1); g.translate(0, 0.12, 0);
      return shade(g, (p) => 0.85 + 0.3 * Math.max(0, p.y / 0.3));
    }
    case 'post': {
      const g = new THREE.BoxGeometry(0.42, 1.12, 0.42); g.translate(0, 0.56, 0);
      return shade(g, (_p, n) => (n.y > 0.7 ? 1.1 : 0.9));
    }
    case 'palm':
      return palmGeometry();
    case 'trunk':
      return trunkGeometry();
    case 'sapopema':
      return sapopemaGeometry();
    case 'bigleaf':
      return bigleafGeometry();
    case 'sprout':
      return sproutGeometry();
    case 'column':
      return columnGeometry();
    case 'hill':
      return hillGeometry();
    case 'knoll':
      return knollGeometry();
    case 'tree':
      return treeGeometry();
    case 'fence':
      return fenceGeometry();
    case 'palisade':
      return palisadeGeometry();
    case 'tent':
      return tentGeometry();
    case 'windmill':
      return windmillGeometry();
    case 'windmill_sails':
      return windmillSailsGeometry();
    case 'wheat':
      return wheatGeometry();
    case 'coop':
      return coopGeometry();
    case 'bridge':
      return bridgeGeometry();
    case 'bunting':
    case 'clothesline':
      return spanGeometry(kind, kind === 'bunting' ? 6 : 4, kind === 'bunting' ? BUNTING_HEIGHT_M : CLOTHESLINE_HEIGHT_M, kind === 'bunting' ? BUNTING_HEIGHT_M : CLOTHESLINE_HEIGHT_M);
    case 'water':
      return waterGeometry();
    case 'cart':
      return cartGeometry();
    case 'pine':
      return pineGeometry();
    case 'shack':
      return shackGeometry();
    case 'mudpond':
      return mudpondGeometry();
    case 'blossom':
      return blossomGeometry();
    case 'arch':
      return archGeometry();
    case 'wall':
      return wallGeometry();
    case 'drum': {
      // A fallen column drum (0.7 m across, 0.9 long) lying on its side, fluted like the columns.
      const g = new THREE.CylinderGeometry(0.34, 0.34, 0.9, 12, 1);
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i), a = Math.atan2(z, x), flute = Math.round(((a + Math.PI) / (2 * Math.PI)) * 12) % 2 ? 0.93 : 1;
        if (Math.hypot(x, z) > 0.1) pos.setXYZ(i, x * flute, pos.getY(i), z * flute);
      }
      g.rotateZ(Math.PI / 2); g.translate(0, 0.3, 0);
      g.deleteAttribute('uv');
      return shadeRgb(g, (p, n) => { const l = Math.abs(n.x) > 0.9 ? 1.12 : 0.86 + 0.18 * Math.max(0, n.y); return [l * 0.92, l, l * 0.86]; });
    }
    case 'frostrock': {
      // An angular dark boulder with old snow on its top faces (unlike the rounded rocks elsewhere).
      const g = new THREE.DodecahedronGeometry(0.62, 0);
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = 1 + 0.3 * jitter(Math.round(x * 100), Math.round(y * 100), Math.round(z * 100), 8);
        pos.setXYZ(i, x * k * 1.15, Math.max(-0.2, y * k * 0.72), z * k);
      }
      g.translate(0, 0.32, 0);
      // Light instance colours: the vertex colours carry the dark rock, the snow stays white.
      return shadeRgb(g, (_p, n) => (n.y > 0.72 ? [1.02, 1.04, 1.08] : [0.3 + 0.05 * n.y, 0.32 + 0.05 * n.y, 0.37 + 0.05 * n.y]));
    }
    case 'shard': {
      // A cluster of basalt columns (about 1.6 wide, 2.8 tall): three hexagonal prisms of different heights,
      // each snapped off at a slant with snow on its cut.
      const prisms = ([[0, 0, 2.8, 0.42], [0.62, 0.3, 1.9, 0.34], [-0.5, 0.36, 1.4, 0.32]] as const).map(([x, z, h, r], k) => {
        const g = new THREE.CylinderGeometry(r, r * 1.1, h, 6, 1);
        const pos = g.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
          pos.setXYZ(i, px + 0.06 * (py / h) * (k - 1), py > 0 ? py - 0.35 * (px / r + 1) * (0.6 + 0.2 * k) : py, pz);
        }
        g.translate(x, h / 2, z); g.deleteAttribute('uv');
        return g.toNonIndexed();
      });
      return shadeRgb(mergeGeometries(prisms)!, (p, n) => { const k = 0.22 + 0.05 * Math.min(1, p.y / 2.8); return n.y > 0.5 ? [1.02, 1.04, 1.08] : [k, k * 1.04, k * 1.18]; });
    }
    case 'puddle': {
      // A black pool (about 1 x 0.85 m): a flat irregular disc just above the ground, its rim a little lighter.
      const verts: number[] = [], colors: number[] = [], n = 14;
      const ring = Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2, r = 0.5 * (0.8 + 0.2 * Math.sin(k * 2.3 + 0.7)); return [Math.cos(a) * r, 0.014, Math.sin(a) * r * 0.85]; });
      for (let k = 0; k < n; k++) { verts.push(0, 0.016, 0, ...ring[(k + 1) % n], ...ring[k]); colors.push(0.8, 0.8, 0.85, 1.6, 1.6, 1.7, 1.6, 1.6, 1.7); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      g.computeVertexNormals();
      return g;
    }
    case 'starfish': {
      // A starfish (0.3 m across): five tapering arms, a raised middle.
      const verts: number[] = [];
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2, l = a - 0.32, r = a + 0.32;
        const tip = [Math.cos(a) * 0.16, 0.012, Math.sin(a) * 0.16], left = [Math.cos(l) * 0.05, 0.022, Math.sin(l) * 0.05], right = [Math.cos(r) * 0.05, 0.022, Math.sin(r) * 0.05];
        verts.push(0, 0.035, 0, ...right, ...tip, 0, 0.035, 0, ...tip, ...left);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      return shade(g, (p) => 0.85 + 6 * p.y);
    }
    case 'shell': {
      // A little scallop shell (0.12 m): a ribbed fan lying on the sand.
      const verts: number[] = [], n = 6;
      for (let k = 0; k < n; k++) {
        const a0 = -1.1 + (2.2 * k) / n, a1 = -1.1 + (2.2 * (k + 1)) / n, am = (a0 + a1) / 2;
        verts.push(0, 0.012, 0.04, Math.sin(a1) * 0.1, 0.012, -Math.cos(a1) * 0.1 + 0.04, Math.sin(am) * 0.11, 0.035, -Math.cos(am) * 0.11 + 0.04);
        verts.push(0, 0.012, 0.04, Math.sin(am) * 0.11, 0.035, -Math.cos(am) * 0.11 + 0.04, Math.sin(a0) * 0.1, 0.012, -Math.cos(a0) * 0.1 + 0.04);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      return shade(g, (p) => 0.85 + 4 * p.y);
    }
    case 'peak': {
      // A mountain (radius 1, 1.3 high): a rough cone, rock below and snow above, its foot sunk in the ground.
      const g = new THREE.ConeGeometry(1, 1.3, 12, 6);
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = 1 + 0.12 * jitter(Math.round(x * 100), Math.round(y * 100), Math.round(z * 100), 3);
        pos.setXYZ(i, x * k, y + 0.05 * jitter(Math.round(x * 50), 4, Math.round(z * 50), 5) * (y < 0.6 ? 1 : 0), z * k);
      }
      g.translate(0, 0.6, 0);
      return shadeRgb(g, (p, n) => {
        const snow = p.y > 0.75 + 0.12 * Math.sin(Math.atan2(p.z, p.x) * 4) && n.y > 0.25;
        return snow ? [1.05, 1.07, 1.1] : [0.55, 0.56, 0.6];
      });
    }
    case 'snow': {
      // A flat patch of old snow (about 0.9 x 0.6), a low dome over an irregular ring.
      const verts: number[] = [];
      const n = 12;
      const ring = Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2, r = 0.5 * (0.85 + 0.15 * Math.sin(k * 1.9 + 1)); return [Math.cos(a) * r, 0.012, Math.sin(a) * r * 0.66]; });
      for (let k = 0; k < n; k++) verts.push(0, 0.03, 0, ...ring[(k + 1) % n], ...ring[k]);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      return shade(g, () => 1);
    }
    case 'crag': {
      // A jagged rock spire (about 1.2 wide, 2.6 tall): a tapering seven-sided cone, every vertex knocked about.
      const g = new THREE.CylinderGeometry(0.16, 0.62, 2.6, 7, 4);
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = 1 + 0.32 * jitter(Math.round(x * 100), Math.round(y * 100), Math.round(z * 100), 6);
        pos.setXYZ(i, x * k + 0.12 * Math.sin(y * 2.1), y + (y > 1.2 ? 0.35 * jitter(Math.round(x * 100), 1, Math.round(z * 100), 2) : 0), z * k);
      }
      g.translate(0, 1.2, 0);
      g.deleteAttribute('uv');
      return shade(g, (p, n) => 0.78 + 0.18 * Math.min(1, p.y / 2.6) + (n.y > 0.5 ? 0.14 : 0));
    }
    case 'slab': {
      const g = new THREE.BoxGeometry(1, 0.07, 0.68, 2, 1, 2);
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) * (1 + 0.1 * jitter(pos.getX(i), 1, pos.getZ(i), 7)), pos.getY(i) + (pos.getY(i) > 0 ? 0.02 * jitter(pos.getX(i), 2, pos.getZ(i), 8) : 0), pos.getZ(i) * (1 + 0.1 * jitter(pos.getZ(i), 3, pos.getX(i), 9)));
      g.translate(0, 0.015, 0);
      return shade(g, (p, n) => (n.y > 0.7 ? 1.02 : 0.8) + 0.06 * Math.sin(p.x * 11 + p.z * 7));
    }
    default:
      throw new Error(`arena prop ${kind} is modelled (props.glb), not built`);
  }
}

/** Paints a geometry one colour (vertex colours carry the real colour; the instance colour is near white). */
function paint(g: THREE.BufferGeometry, color: string, vary = 0): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  // Same attributes on every part (mergeGeometries refuses a mix): position, normal, color.
  out.deleteAttribute('uv');
  out.computeVertexNormals();
  const c = new THREE.Color(color), pos = out.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { const k = 1 + vary * Math.sin(pos.getY(i) * 7.1 + pos.getX(i) * 3.3); colors.set([c.r * k, c.g * k, c.b * k], i * 3); }
  out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return out;
}

/** A coconut palm about 6 m tall: a leaning ringed trunk, nine drooping fronds, coconuts. */
function palmGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const H = 5.6, lean = 1.3, segments = 8;
  const at = (t: number) => new THREE.Vector3(lean * t * t, H * t, 0);
  for (let k = 0; k < segments; k++) {
    const a = at(k / segments), b = at((k + 1) / segments), len = a.distanceTo(b);
    const seg = new THREE.CylinderGeometry(0.15 - 0.05 * ((k + 1) / segments), 0.2 - 0.05 * (k / segments), len, 8, 1);
    seg.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    seg.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    parts.push(paint(seg, k % 2 ? '#8a6a44' : '#7a5c3a', 0.05));
  }
  const top = at(1);
  for (let k = 0; k < 9; k++) {
    // A frond: a strip along a drooping arc, widest past its middle, pointed at the tip.
    const L = 2.6 + (k % 3) * 0.3, steps = 10, verts: number[] = [];
    const point = (t: number, side: number) => {
      const w = 0.42 * Math.sin(Math.PI * Math.min(1, t * 1.15)) * side;
      return new THREE.Vector3(t * L, 0.5 * t - 1.6 * t * t, w);
    };
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      const c0 = point(t0, 0), c1 = point(t1, 0), l0 = point(t0, 1), l1 = point(t1, 1), r0 = point(t0, -1), r1 = point(t1, -1);
      // A shallow V: the leaflets hang a little below the rachis.
      for (const p of [l0, l1, r0, r1]) p.y -= 0.12 * Math.abs(p.z) / 0.42;
      verts.push(...c0.toArray(), ...l0.toArray(), ...c1.toArray(), ...c1.toArray(), ...l0.toArray(), ...l1.toArray());
      verts.push(...c0.toArray(), ...c1.toArray(), ...r0.toArray(), ...r0.toArray(), ...c1.toArray(), ...r1.toArray());
    }
    const frond = new THREE.BufferGeometry();
    frond.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    frond.rotateY((k / 9) * Math.PI * 2 + 0.3);
    frond.translate(top.x, top.y, top.z);
    parts.push(paint(frond, k % 2 ? '#2f8a38' : '#3f9a40', 0.12));
  }
  for (const [x, z] of [[0.18, 0], [-0.1, 0.15], [-0.05, -0.17]]) {
    const nut = new THREE.IcosahedronGeometry(0.16, 0);
    nut.translate(top.x + x, top.y - 0.22, top.z + z);
    parts.push(paint(nut, '#6b4a26'));
  }
  return mergeGeometries(parts)!;
}

/**
 * A big-leaved tropical plant about 1.6 m tall (banana / heliconia): a rosette of long blades on short
 * stalks, the inner ones upright, the outer ones arching out and drooping, each folded along its midrib.
 * Grey shading in the vertex colours (the instance colour is the green).
 */
function bigleafGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const leaves = 8, steps = 7;
  for (let k = 0; k < leaves; k++) {
    const outer = k / (leaves - 1);
    const rise = 1.25 - 0.75 * outer, length = 1.15 + 0.35 * Math.abs(Math.sin(k * 2.1)), width = 0.26 + 0.06 * Math.cos(k * 1.3);
    const stalk = 0.35 + 0.25 * (1 - outer);
    const base = new THREE.Vector3(Math.cos(rise) * stalk, Math.sin(rise) * stalk, 0);
    // Midrib: leaves the stalk at its angle, bends over under its weight.
    const rib = (t: number) => new THREE.Vector3(
      base.x + length * t * (0.35 + 0.65 * Math.cos(rise * (1 - 0.55 * t))),
      base.y + length * (Math.sin(rise) * t - (0.55 + 0.4 * outer) * t * t),
      0);
    const verts: number[] = [], shades: number[] = [];
    const edge = (t: number, side: number) => {
      const w = width * Math.sin(Math.PI * Math.min(1, t * 1.08)) ** 0.7 * side, c = rib(t);
      return new THREE.Vector3(c.x, c.y - 0.35 * Math.abs(w), w);
    };
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps;
      const c0 = rib(t0), c1 = rib(t1);
      for (const side of [1, -1]) {
        const e0 = edge(t0, side), e1 = edge(t1, side);
        const tri = side > 0 ? [c0, e0, c1, c1, e0, e1] : [c0, c1, e0, e0, c1, e1];
        for (const v of tri) { verts.push(...v.toArray()); const g = 0.82 + 0.3 * (v.y / 1.6) + (Math.abs(v.z) < 1e-6 ? 0.12 : 0); shades.push(g, g, g); }
      }
    }
    // The stalk: a thin flat-shaded prism from the ground to the blade.
    const stem = new THREE.CylinderGeometry(0.025, 0.04, stalk, 4, 1, true);
    stem.deleteAttribute('uv');
    stem.translate(0, stalk / 2, 0);
    stem.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), base.clone().normalize()));
    const stalkGeometry = shade(stem, () => 0.95);
    const blade = new THREE.BufferGeometry();
    blade.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    blade.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
    blade.computeVertexNormals();
    for (const g of [blade, stalkGeometry]) {
      g.rotateY(k * 2.399 + 0.2); // golden angle: no two leaves overlap
      parts.push(g);
    }
  }
  return mergeGeometries(parts)!;
}

/** Ground cover about 0.4 m across and 0.11 m high: five leaflets lying out, three standing up in the middle. */
function sproutGeometry(): THREE.BufferGeometry {
  const verts: number[] = [];
  const leaflet = (yaw: number, length: number, lift: number, width: number) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const at = (along: number, side: number, y: number) => [along * c - side * s, y, along * s + side * c];
    const base = at(0, 0, 0.01), left = at(length * 0.45, width, lift * 0.6), right = at(length * 0.45, -width, lift * 0.6), tip = at(length, 0, lift);
    verts.push(...base, ...left, ...tip, ...base, ...tip, ...right);
  };
  for (let k = 0; k < 5; k++) leaflet(k * 1.2566 + 0.3, 0.19, 0.06, 0.05);
  for (let k = 0; k < 3; k++) leaflet(k * 2.094, 0.1, 0.11, 0.035);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  return shade(g, (p) => 0.85 + 2 * p.y);
}

/** Like `shade`, with a colour (r, g, b) per vertex: the instance colour multiplies it. */
function shadeRgb(geometry: THREE.BufferGeometry, f: (p: THREE.Vector3, n: THREE.Vector3) => [number, number, number]): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal');
  const colors = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i); n.fromBufferAttribute(nor, i); colors.set(f(p, n), i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** A broken stone column about 3 m tall: a square plinth, a fluted shaft snapped off unevenly, moss at its foot. */
function columnGeometry(): THREE.BufferGeometry {
  const plinth = new THREE.BoxGeometry(0.95, 0.28, 0.95);
  plinth.translate(0, 0.14, 0);
  const H = 2.7, sides = 12;
  const shaft = new THREE.CylinderGeometry(0.31, 0.36, H, sides, 3);
  const pos = shaft.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), a = Math.atan2(z, x);
    // Flutes: every other edge a little in; the top ring broken off at an angle with a jagged edge.
    const flute = Math.round(((a + Math.PI) / (2 * Math.PI)) * sides) % 2 ? 0.93 : 1;
    const top = y > H / 2 - 1e-3 ? -0.55 * (0.5 + 0.5 * Math.sin(a)) - 0.12 * Math.abs(Math.sin(a * 5.3)) : 0;
    pos.setXYZ(i, x * flute, y + top, z * flute);
  }
  shaft.translate(0, 0.28 + H / 2, 0);
  const g = mergeGeometries([plinth.toNonIndexed(), shaft.toNonIndexed()].map((x) => { x.deleteAttribute('uv'); return x; }))!;
  return shadeRgb(g, (p, n) => {
    const moss = Math.max(0, 1 - p.y / 1.1) * (0.6 + 0.4 * Math.sin(Math.atan2(p.z, p.x) * 3 + p.y * 4));
    const light = (n.y > 0.7 ? 1.08 : 0.9) + 0.05 * Math.sin(p.y * 9);
    return [light * (1 - 0.35 * moss), light * (1 - 0.08 * moss), light * (1 - 0.45 * moss)];
  });
}

/** A wide, gentle hill (radius 1, about 0.3 high): a smooth bump over a radial grid, its rim sunk well below (no gap over water or past the ground). */
function hillGeometry(): THREE.BufferGeometry {
  const rings = 7, spokes = 16;
  const at = (ring: number, spoke: number) => {
    const r = ring / rings, a = (spoke / spokes) * Math.PI * 2;
    const bump = Math.cos((Math.PI / 2) * r) ** 2 * (1 + 0.18 * Math.sin(a * 3 + 1.1) * r);
    return new THREE.Vector3(r * Math.cos(a), ring === rings ? -0.3 : 0.3 * bump - 0.04, r * Math.sin(a));
  };
  const verts: number[] = [];
  for (let ring = 0; ring < rings; ring++) for (let spoke = 0; spoke < spokes; spoke++) {
    const a = at(ring, spoke), b = at(ring + 1, spoke), c = at(ring + 1, spoke + 1), d = at(ring, spoke + 1);
    if (ring > 0) verts.push(...a.toArray(), ...d.toArray(), ...b.toArray());
    verts.push(...b.toArray(), ...d.toArray(), ...c.toArray());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  return shade(g, (p) => 0.88 + 0.5 * Math.max(0, p.y));
}

/**
 * A meadow hill (radius 1, about 0.32 high): the hill's shape on a finer grid (no facets at 60–100 m), a little
 * lopsided, shaded from a darker foot to a sunlit crown so the ranges read as rounded shapes, not flat cut-outs.
 */
export const KNOLL_SINK_M = 2;
function knollGeometry(): THREE.BufferGeometry {
  const rings = 14, spokes = 36;
  const at = (ring: number, spoke: number) => {
    const r = ring / rings, a = (spoke / spokes) * Math.PI * 2;
    const bump = Math.cos((Math.PI / 2) * r) ** 2 * (1 + 0.2 * Math.sin(a * 2 + 0.6) * r + 0.08 * Math.sin(a * 5 + 1.3) * r);
    return new THREE.Vector3(r * Math.cos(a), ring === rings ? -0.3 : 0.32 * bump - 0.04, r * Math.sin(a));
  };
  const verts: number[] = [];
  for (let ring = 0; ring < rings; ring++) for (let spoke = 0; spoke < spokes; spoke++) {
    const a = at(ring, spoke), b = at(ring + 1, spoke), c = at(ring + 1, spoke + 1), d = at(ring, spoke + 1);
    if (ring > 0) verts.push(...a.toArray(), ...d.toArray(), ...b.toArray());
    verts.push(...b.toArray(), ...d.toArray(), ...c.toArray());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  return shadeRgb(g, (p) => { const t = Math.max(0, Math.min(1, (p.y + 0.02) / 0.34)); const l = 0.74 + 0.36 * t; return [l * (0.96 + 0.08 * t), l, l * (1.02 - 0.06 * t)]; });
}

/** Moss at a ruin's foot: greener and darker low down (for `shadeRgb`). */
function ruinStone(p: THREE.Vector3, n: THREE.Vector3): [number, number, number] {
  const moss = Math.max(0, 1 - p.y / 1.1) * (0.6 + 0.4 * Math.sin(p.x * 3 + p.y * 4 + p.z * 2));
  const light = (n.y > 0.7 ? 1.08 : 0.9) + 0.05 * Math.sin(p.y * 9 + p.x * 3);
  return [light * (1 - 0.35 * moss), light * (1 - 0.08 * moss), light * (1 - 0.45 * moss)];
}

/** Boxes merged into one geometry (position + normal only). */
function boxes(parts: Array<[w: number, h: number, d: number, x: number, y: number, z: number, rz?: number]>): THREE.BufferGeometry {
  return mergeGeometries(parts.map(([w, h, d, x, y, z, rz = 0]) => {
    const b = new THREE.BoxGeometry(w, h, d);
    b.rotateZ(rz); b.translate(x, y, z); b.deleteAttribute('uv');
    return b.toNonIndexed();
  }))!;
}

/** A ruined arch (about 4.6 m wide, 5.6 tall): two square pillars and a round arch of voussoirs, two of them fallen. */
function archGeometry(): THREE.BufferGeometry {
  const parts: Array<[number, number, number, number, number, number, number?]> = [
    [0.9, 0.3, 0.9, -2, 0.15, 0], [0.9, 0.3, 0.9, 2, 0.15, 0],
    [0.7, 3.6, 0.7, -2, 2.1, 0], [0.7, 3.2, 0.7, 2, 1.9, 0],
  ];
  // Voussoirs round a half circle of radius 2 above the pillars; the right shoulder has lost two stones.
  for (let k = 0; k < 9; k++) {
    if (k === 1 || k === 2) continue;
    const a = Math.PI - (k + 0.5) * (Math.PI / 9);
    parts.push([0.72, 0.62, 0.7, Math.cos(a) * 2, 3.9 + Math.sin(a) * 2, 0, a - Math.PI / 2]);
  }
  return shadeRgb(boxes(parts), ruinStone);
}

/** A broken wall (about 4 m long): three courses of blocks, the top one ragged, a gap in the middle course. */
function wallGeometry(): THREE.BufferGeometry {
  const parts: Array<[number, number, number, number, number, number, number?]> = [];
  const course = [[-1.5, -0.5, 0.5, 1.5], [-1.5, -0.5, 1.5], [-1.5, -0.6]];
  course.forEach((xs, row) => xs.forEach((x, k) => parts.push([0.96, 0.58, 0.7, x + (row % 2) * 0.2, 0.3 + row * 0.6, 0.03 * Math.sin(k * 3 + row), 0.03 * Math.sin(k + row * 2)])));
  return shadeRgb(boxes(parts), ruinStone);
}

/** A little flower lying in the grass (0.25 m across): five petals round a yellow heart; the petals take the instance colour. */
function blossomGeometry(): THREE.BufferGeometry {
  const verts: number[] = [], colors: number[] = [];
  const push = (rgb: number[], ...pts: number[][]) => { for (const p of pts) { verts.push(...p); colors.push(...rgb); } };
  const h = 0.07;
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), side = 0.045;
    const at = (r: number, w: number, y: number) => [r * c - w * s, y, r * s + w * c];
    push([1.05, 1.05, 1.05], at(0.02, 0, h), at(0.07, side, h + 0.01), at(0.12, 0, h - 0.01));
    push([0.95, 0.95, 0.95], at(0.02, 0, h), at(0.12, 0, h - 0.01), at(0.07, -side, h + 0.01));
  }
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2, b = ((k + 1) / 3) * Math.PI * 2;
    push([1.25, 1.05, 0.3], [0, h + 0.025, 0], [0.035 * Math.cos(a), h + 0.012, 0.035 * Math.sin(a)], [0.035 * Math.cos(b), h + 0.012, 0.035 * Math.sin(b)]);
  }
  // A short stalk so it does not float above the relief's gentle slopes.
  push([0.45, 0.7, 0.35], [0.008, 0, 0], [-0.008, 0, 0], [0, h, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/** Horizontal reach of a model round its origin (its base), with room for the props' tilt. */
export function sceneryReach(geometry: THREE.BufferGeometry): number {
  const pos = geometry.getAttribute('position');
  let r = 0;
  for (let i = 0; i < pos.count; i++) r = Math.max(r, Math.hypot(pos.getX(i), pos.getZ(i)));
  return r * 1.1;
}

/** A giant rainforest trunk (ARENA_TRUNK_HEIGHT_M tall) flaring into buttress roots (sapopemas) at its foot. */
function trunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.7, 1.05, ARENA_TRUNK_HEIGHT_M, 10, 8);
  const pos = trunk.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const s = 1 + 0.08 * jitter(Math.round(pos.getX(i) * 100), Math.round(pos.getY(i) * 10), Math.round(pos.getZ(i) * 100), 4);
    pos.setXYZ(i, pos.getX(i) * s, pos.getY(i), pos.getZ(i) * s);
  }
  trunk.translate(0, ARENA_TRUNK_HEIGHT_M / 2, 0);
  parts.push(trunk.toNonIndexed());
  for (let k = 0; k < 6; k++) {
    // A fin: tall against the trunk, sweeping down and out to the ground.
    const reach = 2.6 + 1.4 * Math.abs(Math.sin(k * 2.3)), rise = 3.5 + 2 * Math.abs(Math.cos(k * 1.7));
    const shape = new THREE.Shape();
    shape.moveTo(0.5, 0); shape.lineTo(reach, 0);
    shape.quadraticCurveTo(1.4, 0.35, 0.8, rise); shape.lineTo(0.5, rise + 0.3); shape.lineTo(0.5, 0);
    const fin = new THREE.ExtrudeGeometry(shape, { depth: 0.32, bevelEnabled: false, curveSegments: 4 });
    fin.translate(0, 0, -0.16);
    fin.rotateY((k / 6) * Math.PI * 2 + 0.4 * Math.sin(k * 3.1));
    fin.deleteAttribute('uv');
    parts.push(fin.index ? fin.toNonIndexed() : fin);
  }
  for (const p of parts) p.deleteAttribute('uv');
  const g = mergeGeometries(parts)!;
  return shade(g, (p) => 0.78 + 0.22 * Math.min(1, p.y / 8) + 0.06 * Math.sin(Math.atan2(p.z, p.x) * 9));
}

/**
 * The giant trunk under a dark rainforest canopy (towns, whose camera looks down on the trees: a bare `trunk`
 * would show its cut top). Same 30 m frame as `trunk`; bark and leaves baked (instance tint white keeps them).
 */
function sapopemaGeometry(): THREE.BufferGeometry {
  const H = ARENA_TRUNK_HEIGHT_M;
  // The trunk stops well inside the canopy (its top would otherwise show through the lumps' jitter).
  const bark = trunkGeometry().clone();
  bark.scale(1, 0.9, 1);
  const grey = bark.getAttribute('color');
  for (let i = 0; i < grey.count; i++) { const l = grey.getX(i); grey.setXYZ(i, 0.42 * l, 0.33 * l, 0.25 * l); }
  // Dark, slightly yellow greens: under the moon's blue light the canopy tops still read as leaves, not teal.
  const greens: Array<[number, number, number]> = [[0.07, 0.13, 0.06], [0.08, 0.15, 0.065], [0.095, 0.165, 0.07], [0.1, 0.16, 0.08]];
  const clumps: Array<[number, number, number, number, number]> = [[0, H - 3, 0, 7, 0.5]];
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 + 0.4; clumps.push([Math.cos(a) * 5.4, H - 5.4 + 0.7 * Math.sin(k * 2.1), Math.sin(a) * 5.4, 4 + 0.8 * Math.abs(Math.sin(k * 1.7)), 0.5]); }
  for (let k = 0; k < 2; k++) { const a = k * Math.PI + 0.9; clumps.push([Math.cos(a) * 2.4, H - 1.4, Math.sin(a) * 2.4, 3.4, 0.55]); }
  const leaves = clumps.map(([x, y, z, r, squash], k) => {
    const g = lumpy(r, 1, squash, k * 1.3 + 0.7); g.translate(x, y, z); g.deleteAttribute('uv');
    const [cr, cg, cb] = greens[k % greens.length];
    return shadeRgb(g, (p) => { const l = 0.62 + 0.55 * Math.max(0, Math.min(1, (p.y - (y - r * squash)) / (2 * r * squash))); return [cr * l, cg * l, cb * l]; });
  });
  const parts = [bark, ...leaves].map((p) => { if (p.getAttribute('normal')) p.deleteAttribute('normal'); return p; });
  const g = mergeGeometries(parts)!;
  g.computeVertexNormals();
  return g;
}

/** Unit tree: height of the crown's middle above the ground, and its radius (metres, before the instance size). */
export const TREE_CROWN_Y = 3.7, TREE_CROWN_R = 2.6;

/**
 * A broadleaf meadow tree about 6.5 m tall: a stout trunk forking into two limbs under a full, round crown of
 * leafy clumps, lit warm on top and darker beneath (colours baked; the instance colour only tints it).
 */
function treeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bark = (g: THREE.BufferGeometry) => { g.deleteAttribute('uv'); return shadeRgb(g, (p, n) => { const k = 0.82 + 0.2 * Math.max(0, n.x) + 0.05 * Math.sin(p.y * 6); return [0.42 * k, 0.29 * k, 0.18 * k]; }); };
  const trunk = new THREE.CylinderGeometry(0.22, 0.34, 3, 8, 3);
  const pos = trunk.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), flare = y < -1.1 ? 1 + 0.6 * ((-1.1 - y) / 0.4) : 1;
    pos.setXYZ(i, pos.getX(i) * flare, y, pos.getZ(i) * flare);
  }
  trunk.translate(0, 1.5, 0);
  parts.push(bark(trunk));
  for (const [ax, az, len] of [[0.7, 0.2, 1.8], [-0.6, -0.3, 1.6], [0.1, -0.7, 1.4]] as const) {
    const limb = new THREE.CylinderGeometry(0.09, 0.16, len, 6, 1);
    limb.translate(0, len / 2, 0);
    limb.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(ax, 1, az).normalize()));
    limb.translate(0, 2.2, 0);
    parts.push(bark(limb));
  }
  // The crown: a big middle clump, a ring of clumps round it, a few on top.
  const greens: Array<[number, number, number]> = [[0.2, 0.4, 0.07], [0.25, 0.45, 0.08], [0.17, 0.35, 0.06], [0.3, 0.5, 0.1]];
  const clumps: Array<[number, number, number, number]> = [[0, TREE_CROWN_Y + 0.3, 0, 1.9]];
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + 0.3; clumps.push([Math.cos(a) * 1.6, TREE_CROWN_Y - 0.3 + 0.35 * Math.sin(k * 2.1), Math.sin(a) * 1.6, 1.05 + 0.25 * Math.abs(Math.sin(k * 1.7))]); }
  for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + 1.1; clumps.push([Math.cos(a) * 0.8, TREE_CROWN_Y + 1.35, Math.sin(a) * 0.8, 1.0 + 0.15 * (k % 2)]); }
  clumps.forEach(([x, y, z, r], k) => {
    const g = lumpy(r, 1, 0.86, k * 1.9 + 0.4); g.translate(x, y, z); g.deleteAttribute('uv');
    const [cr, cg, cb] = greens[k % greens.length];
    parts.push(shadeRgb(g, (p, n) => {
      // Sunlit on top and towards the sun, shaded underneath; a warm yellow cast on the brightest leaves.
      const up = Math.max(0, Math.min(1, (p.y - (TREE_CROWN_Y - 1.7)) / 3.6));
      const l = 0.5 + 0.62 * up + 0.14 * Math.max(0, n.y) + 0.07 * jitter(Math.round(p.x * 50), Math.round(p.y * 50), Math.round(p.z * 50), 2);
      return [cr * l * (1 + 0.35 * up), cg * l * (1 + 0.08 * up), cb * l];
    }));
  });
  return mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!;
}

/**
 * A short stretch of rustic fence (4.5 m long, about 1 m tall), Sierra's design: two wooden rails on four posts,
 * a little crooked, centred on its middle; colours baked (the instance colour only tints it).
 */
function fenceGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const wood = (g: THREE.BufferGeometry, k: number) => {
    g.deleteAttribute('uv');
    // Weathered wood: darker grain streaks along the plank, lighter tops.
    return shadeRgb(g, (p, n) => { const l = (n.y > 0.7 ? 1.1 : 0.8 + 0.14 * Math.max(0, n.z)) * k * (0.88 + 0.12 * Math.sin(p.x * 23 + p.y * 41)); return [0.34 * l, 0.23 * l, 0.14 * l]; });
  };
  [-2.25, -0.75, 0.75, 2.25].forEach((x, i) => {
    const h = 1.0 + 0.08 * Math.sin(i * 2.7);
    const post = new THREE.BoxGeometry(0.12, h, 0.12, 1, 4, 1);
    post.translate(0, h / 2, 0); post.rotateZ(0.04 * Math.sin(i * 1.9)); post.translate(x, 0, 0);
    parts.push(wood(post, 0.92 + 0.08 * Math.cos(i * 3.1)));
  });
  for (const [y, tilt] of [[0.35, 0.012], [0.75, -0.01]] as const) {
    const rail = new THREE.BoxGeometry(4.6, 0.1, 0.06, 12, 1, 1);
    rail.rotateZ(tilt); rail.translate(0, y, 0.09);
    parts.push(wood(rail, 1.05));
  }
  return mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!;
}

/** Weathered wood (rgb), darker on the sides, grain streaks along x; `k` varies one piece from the next. */
function campWood(g: THREE.BufferGeometry, k: number): THREE.BufferGeometry {
  return shadeRgb(g, (p, n) => {
    const l = (n.y > 0.7 ? 1.1 : 0.78 + 0.16 * Math.max(0, n.z)) * k * (0.9 + 0.1 * Math.sin(p.x * 19 + p.y * 37 + p.z * 11));
    return [0.36 * l, 0.25 * l, 0.15 * l];
  });
}

const mergedParts = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!;

/**
 * A stretch of camp palisade (4.5 m long, about 2.6 m tall), centred on its middle: nine sharpened stakes of
 * slightly uneven heights, lashed to two cross rails on the back (-z) side; colours baked.
 */
function palisadeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const x = -2 + i * 0.5;
    const h = 2.2 + 0.25 * Math.sin(i * 2.3 + 0.4);
    const stake = new THREE.CylinderGeometry(0.18, 0.2, h, 6, 1);
    stake.translate(0, h / 2, 0);
    const tip = new THREE.ConeGeometry(0.18, 0.45, 6, 1);
    tip.translate(0, h + 0.225, 0);
    const lean = 0.03 * Math.sin(i * 1.7);
    for (const g of [stake, tip]) { g.rotateZ(lean); g.translate(x, 0, 0); g.deleteAttribute('uv'); parts.push(campWood(g, 0.9 + 0.1 * Math.cos(i * 2.9))); }
  }
  for (const y of [0.7, 1.7]) {
    const rail = new THREE.BoxGeometry(4.7, 0.14, 0.12);
    rail.translate(0, y, -0.26);
    rail.deleteAttribute('uv');
    parts.push(campWood(rail, 0.85));
  }
  return mergedParts(parts);
}

/**
 * A military ridge tent (2.6 m wide, 3.4 long along z, 2.1 tall): a canvas prism with its front (+z) flaps
 * pinned open on a dark inside, a ridge pole and two uprights; colours baked (khaki canvas).
 */
function tentGeometry(): THREE.BufferGeometry {
  const halfW = 1.3, halfL = 1.7, h = 2.1;
  const canvas = new THREE.BufferGeometry();
  // Two roof slopes (each a quad, two triangles), the back gable, and the front's two open flaps.
  const v = [
    // left slope
    -halfW, 0, -halfL, 0, h, -halfL, -halfW, 0, halfL, -halfW, 0, halfL, 0, h, -halfL, 0, h, halfL,
    // right slope
    halfW, 0, halfL, 0, h, halfL, halfW, 0, -halfL, halfW, 0, -halfL, 0, h, halfL, 0, h, -halfL,
    // back gable
    halfW, 0, -halfL, 0, h, -halfL, -halfW, 0, -halfL,
    // front flaps, folded back to the sides
    -halfW, 0, halfL, 0, h, halfL, -halfW * 0.55, 0, halfL + 0.5,
    halfW * 0.55, 0, halfL + 0.5, 0, h, halfL, halfW, 0, halfL,
  ];
  // Written inward; swap two corners of each triangle so the baked normals face out.
  for (let t = 0; t < v.length; t += 9) for (let k = 0; k < 3; k++) [v[t + 3 + k], v[t + 6 + k]] = [v[t + 6 + k], v[t + 3 + k]];
  canvas.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  const tinted = shadeRgb(canvas, (p, n) => {
    const l = 0.78 + 0.22 * Math.max(0, n.y) + 0.12 * Math.max(0, n.x) + 0.04 * Math.sin(p.z * 5);
    return [0.56 * l, 0.52 * l, 0.36 * l];
  });
  // Dark inside, seen through the open front: a gable set just behind the opening.
  const inside = new THREE.BufferGeometry();
  inside.setAttribute('position', new THREE.Float32BufferAttribute([-halfW * 0.95, 0.01, halfL - 0.1, halfW * 0.95, 0.01, halfL - 0.1, 0, h * 0.95, halfL - 0.1], 3));
  const shadow = shadeRgb(inside, () => [0.16, 0.13, 0.1]);
  const ridge = new THREE.CylinderGeometry(0.05, 0.05, 2 * halfL + 0.3, 5, 1);
  ridge.rotateX(Math.PI / 2); ridge.translate(0, h + 0.02, 0); ridge.deleteAttribute('uv');
  const poles = [-1, 1].map((side) => { const pole = new THREE.CylinderGeometry(0.05, 0.05, h, 5, 1); pole.translate(0, h / 2, side * (halfL + 0.1)); pole.deleteAttribute('uv'); return campWood(pole, 0.8); });
  return mergedParts([tinted, shadow, campWood(ridge, 0.9), ...poles]);
}

/**
 * A two-wheeled supply cart (about 3.6 m long with its shafts, 1.6 wide, 1.3 tall): a plank bed with low
 * sides, two spoked wheels, shafts resting on the ground ahead (+z), a covered load; colours baked.
 */
function cartGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) => {
    const g = new THREE.BoxGeometry(w, h, d); g.rotateX(rx); g.translate(x, y, z); g.deleteAttribute('uv'); return g;
  };
  // Bed and sides.
  parts.push(campWood(box(1.3, 0.12, 2.2, 0, 0.75, 0), 1));
  for (const side of [-1, 1]) parts.push(campWood(box(0.08, 0.4, 2.2, side * 0.62, 1.0, 0), 0.92));
  parts.push(campWood(box(1.3, 0.4, 0.08, 0, 1.0, -1.08), 0.92));
  // Shafts: from the bed down to the ground ahead.
  for (const side of [-1, 1]) parts.push(campWood(box(0.08, 0.08, 1.9, side * 0.42, 0.42, 1.8, -0.38), 0.88));
  // Wheels: a rim (low-poly torus), hub and four spokes, on an axle under the bed.
  for (const side of [-1, 1]) {
    const rim = new THREE.TorusGeometry(0.55, 0.06, 4, 12);
    rim.rotateY(Math.PI / 2); rim.translate(side * 0.78, 0.58, -0.1); rim.deleteAttribute('uv');
    parts.push(campWood(rim, 0.7));
    const hub = new THREE.CylinderGeometry(0.1, 0.1, 0.16, 6);
    hub.rotateZ(Math.PI / 2); hub.translate(side * 0.78, 0.58, -0.1); hub.deleteAttribute('uv');
    parts.push(campWood(hub, 0.7));
    for (let k = 0; k < 2; k++) {
      const spoke = new THREE.BoxGeometry(0.05, 1.05, 0.06);
      spoke.rotateX((k * Math.PI) / 2 + 0.3); spoke.translate(side * 0.78, 0.58, -0.1); spoke.deleteAttribute('uv');
      parts.push(campWood(spoke, 0.8));
    }
  }
  const axle = new THREE.CylinderGeometry(0.05, 0.05, 1.6, 5);
  axle.rotateZ(Math.PI / 2); axle.translate(0, 0.58, -0.1); axle.deleteAttribute('uv');
  parts.push(campWood(axle, 0.6));
  // Load: sacks under a canvas, a lumpy mound on the bed.
  const load = lumpy(0.75, 1, 0.55, 4.2);
  load.scale(0.8, 1, 1.25); load.translate(0, 0.95, -0.05); load.deleteAttribute('uv');
  parts.push(shadeRgb(load, (p) => { const l = 0.8 + 0.25 * Math.min(1, Math.max(0, (p.y - 0.8) / 0.5)); return [0.56 * l, 0.5 * l, 0.38 * l]; }));
  return mergedParts(parts);
}

/** Painted wood (rgb), grain streaks; `k` varies one piece from the next. */
function woodRgb(g: THREE.BufferGeometry, rgb: [number, number, number], k = 1): THREE.BufferGeometry {
  return shadeRgb(g, (p, n) => {
    const l = (n.y > 0.7 ? 1.08 : 0.8 + 0.15 * Math.max(0, n.z) + 0.05 * Math.max(0, n.x)) * k * (0.92 + 0.08 * Math.sin(p.x * 17 + p.y * 29 + p.z * 13));
    return [rgb[0] * l, rgb[1] * l, rgb[2] * l];
  });
}
const flatRgb = (g: THREE.BufferGeometry, rgb: [number, number, number]) => shadeRgb(g, (_p, n) => { const l = n.y > 0.7 ? 1.05 : 0.82 + 0.15 * Math.max(0, n.z); return [rgb[0] * l, rgb[1] * l, rgb[2] * l]; });
const placed = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
  g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); g.deleteAttribute('uv'); return g;
};
const hexRgb = (hex: string): [number, number, number] => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

/** The windmill's sails hub, in the windmill's own frame (the sails turn about local +z there). */
export const WINDMILL_HUB: [number, number, number] = [0, 6.1, 1.45];
/** Sail angle (radians) at a shared-clock time: every client turns them alike. */
export function windmillSailAngle(nowMs: number): number {
  return ((nowMs % 12000) / 12000) * Math.PI * 2;
}

/** A farm windmill (about 7 m tall): a tapered white tower on a stone foot, a dark door, a conical cap facing +z. */
function windmillGeometry(): THREE.BufferGeometry {
  const foot = placed(new THREE.CylinderGeometry(1.75, 1.85, 0.6, 8), 0, 0.3, 0);
  const tower = placed(new THREE.CylinderGeometry(1.15, 1.6, 5.2, 8), 0, 3.2, 0);
  const cap = placed(new THREE.ConeGeometry(1.45, 1.6, 8), 0, 6.6, 0);
  const door = placed(new THREE.BoxGeometry(0.8, 1.4, 0.1), 0, 1.3, 1.62, -0.06);
  const window = placed(new THREE.BoxGeometry(0.5, 0.5, 0.1), 0, 3.9, 1.38, -0.08);
  const axle = placed(new THREE.CylinderGeometry(0.12, 0.12, 0.6, 6), WINDMILL_HUB[0], WINDMILL_HUB[1], WINDMILL_HUB[2] - 0.3, Math.PI / 2);
  return mergedParts([
    flatRgb(foot, [0.56, 0.52, 0.46]), flatRgb(tower, [0.93, 0.89, 0.8]), flatRgb(cap, [0.72, 0.36, 0.26]),
    flatRgb(door, [0.32, 0.22, 0.14]), flatRgb(window, [0.25, 0.2, 0.16]), woodRgb(axle, [0.36, 0.25, 0.15]),
  ]);
}

/** Four lattice sails round a hub, centred on the hub, in the xy plane (they turn about +z). */
function windmillSailsGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [placed(new THREE.CylinderGeometry(0.22, 0.22, 0.25, 8), 0, 0, 0.1, Math.PI / 2)].map((g) => woodRgb(g, [0.3, 0.2, 0.12]));
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const arm = placed(new THREE.BoxGeometry(0.12, 3.4, 0.08), 0, 1.8, 0.15);
    const sail = placed(new THREE.BoxGeometry(0.75, 2.6, 0.03), 0.45, 2.1, 0.12);
    for (const g of [arm, sail]) g.rotateZ(a);
    parts.push(woodRgb(arm, [0.4, 0.28, 0.17]), flatRgb(sail, [0.95, 0.92, 0.84]));
  }
  return mergedParts(parts);
}

/** A clump of ripe wheat (about 0.9 m tall, 0.9 m across): thirteen leaning stalks, each one triangle under a two-triangle ear (39 triangles). */
function wheatGeometry(): THREE.BufferGeometry {
  const v: number[] = [], c: number[] = [];
  const stalk: [number, number, number] = [0.8, 0.62, 0.26], ear: [number, number, number] = [0.95, 0.72, 0.28];
  for (let k = 0; k < 13; k++) {
    const a = k * 2.399 + 0.4, r = 0.05 + 0.3 * Math.sqrt((k + 0.5) / 13);
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r;
    const h = 0.72 + 0.16 * Math.sin(k * 1.9);
    const tx = bx * 1.5, tz = bz * 1.5;
    // Stalk: a thin blade from the ground to the ear.
    const sx = -Math.sin(a) * 0.05, sz = Math.cos(a) * 0.05;
    v.push(bx - sx, 0, bz - sz, bx + sx, 0, bz + sz, tx, h, tz);
    for (let i = 0; i < 3; i++) c.push(...stalk.map((x) => x * (i < 2 ? 0.75 : 1)));
    // Ear: a narrow diamond above the stalk.
    const ex = -Math.sin(a) * 0.08, ez = Math.cos(a) * 0.08;
    const mid = h + 0.12, top = h + 0.28;
    v.push(tx - ex, mid, tz - ez, tx + ex, mid, tz + ez, tx * 1.04, top, tz * 1.04);
    v.push(tx + ex, mid, tz + ez, tx - ex, mid, tz - ez, tx, h, tz);
    for (let i = 0; i < 6; i++) c.push(...ear.map((x) => x * (i % 3 === 2 ? 1.08 : 0.92)));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.computeVertexNormals();
  return g;
}

/** A small hen house (1.6 × 1.2 m, 1.6 tall) on stilts with a ramp, inside a ring of low fence (radius 2.6 m). */
function coopGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const red: [number, number, number] = [0.66, 0.28, 0.22], wood: [number, number, number] = [0.42, 0.3, 0.18];
  parts.push(woodRgb(placed(new THREE.BoxGeometry(1.6, 1.0, 1.2), 0, 0.85, 0), red));
  const roof = new THREE.CylinderGeometry(0.01, 1.2, 0.6, 4, 1);
  roof.rotateY(Math.PI / 4); roof.scale(1.25, 1, 0.95);
  parts.push(flatRgb(placed(roof, 0, 1.65, 0), [0.36, 0.3, 0.26]));
  for (const [x, z] of [[-0.7, -0.5], [0.7, -0.5], [-0.7, 0.5], [0.7, 0.5]]) parts.push(woodRgb(placed(new THREE.BoxGeometry(0.1, 0.4, 0.1), x, 0.2, z), wood));
  parts.push(flatRgb(placed(new THREE.BoxGeometry(0.4, 0.45, 0.06), 0.35, 0.8, 0.62), [0.18, 0.13, 0.1]));
  parts.push(woodRgb(placed(new THREE.BoxGeometry(0.36, 0.04, 0.9), 0.35, 0.22, 1.0, 0.5), wood));
  const n = 14, R = 2.6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    parts.push(woodRgb(placed(new THREE.BoxGeometry(0.08, 0.8, 0.08), Math.cos(a) * R, 0.4, Math.sin(a) * R), wood, 0.9));
    if (i === 3) continue; // a gate gap
    const a2 = ((i + 0.5) / n) * Math.PI * 2, len = 2 * R * Math.sin(Math.PI / n);
    for (const y of [0.3, 0.65]) parts.push(woodRgb(placed(new THREE.BoxGeometry(len, 0.06, 0.04), Math.cos(a2) * R, y, Math.sin(a2) * R, 0, -a2 + Math.PI / 2), wood));
  }
  return mergedParts(parts);
}

/** An arched wooden footbridge along z (5 m long, 2.2 m wide): a curved plank deck, two rails on posts. */
function bridgeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const L = 5, W = 3.2, rise = 0.1, planks = 12; // flat and as wide as the nav gap: walkers (at y 0) stay on it
  const y = (z: number) => 0.05 + rise * (1 - (2 * z / L) ** 2);
  for (let i = 0; i < planks; i++) {
    const z = -L / 2 + (i + 0.5) * (L / planks);
    const slope = Math.atan((-8 * rise * z) / (L * L));
    parts.push(woodRgb(placed(new THREE.BoxGeometry(W, 0.08, L / planks - 0.03), 0, y(z), z, -slope), [0.5, 0.36, 0.22], 0.9 + 0.1 * Math.sin(i * 2.1)));
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 4; i++) {
      const z = -L / 2 + 0.2 + (i * (L - 0.4)) / 4;
      parts.push(woodRgb(placed(new THREE.BoxGeometry(0.1, 0.8, 0.1), side * (W / 2 - 0.05), y(z) + 0.4, z), [0.4, 0.28, 0.17]));
    }
    for (let i = 0; i < 4; i++) {
      const z0 = -L / 2 + 0.2 + (i * (L - 0.4)) / 4, z1 = z0 + (L - 0.4) / 4, zm = (z0 + z1) / 2;
      const tilt = Math.atan2(y(z1) - y(z0), z1 - z0);
      parts.push(woodRgb(placed(new THREE.BoxGeometry(0.08, 0.08, (z1 - z0) / Math.cos(tilt)), side * (W / 2 - 0.05), y(zm) + 0.8, zm, -tilt), [0.46, 0.33, 0.2]));
    }
  }
  return mergedParts(parts);
}

/** Bunting: a sagging rope with pastel triangle flags; clothesline: two posts, a rope and a few cloths. */
export const BUNTING_HEIGHT_M = 3.2;
export const CLOTHESLINE_HEIGHT_M = 2;
const BUNTING_TONES = ['#e8cf7a', '#d98c7f', '#9cc79a', '#8fb3d9', '#b59ad1', '#e8a96b', '#7fc4bf', '#d9a3bd'].map(hexRgb);
const CLOTH_TONES = ['#f2eee4', '#c9d9ec', '#e9c9c0', '#d8e4c8', '#efe0b0'].map(hexRgb);

/**
 * A span along +x from (0, h0, 0) to (length, h1, 0): the rope sags by about 6% of the length. Bunting hangs a
 * flag every 0.6 m; a clothesline stands on two posts with 4–6 cloths. Both double-sided sheets, colours baked.
 */
export function spanGeometry(kind: 'bunting' | 'clothesline', length: number, h0: number, h1: number): THREE.BufferGeometry {
  const sag = (kind === 'bunting' ? 0.06 : 0.04) * length;
  const ropeY = (x: number) => h0 + (h1 - h0) * (x / length) - sag * 4 * (x / length) * (1 - x / length);
  const parts: THREE.BufferGeometry[] = [];
  const segments = Math.max(4, Math.ceil(length / 1.5));
  for (let i = 0; i < segments; i++) {
    const x0 = (i * length) / segments, x1 = ((i + 1) * length) / segments;
    const dx = x1 - x0, dy = ropeY(x1) - ropeY(x0), len = Math.hypot(dx, dy);
    parts.push(flatRgb(placed(new THREE.BoxGeometry(len, 0.025, 0.025), (x0 + x1) / 2, (ropeY(x0) + ropeY(x1)) / 2, 0, 0, 0, Math.atan2(dy, dx)), [0.55, 0.48, 0.38]));
  }
  const v: number[] = [], c: number[] = [];
  const tri = (a: number[], b: number[], d: number[], rgb: [number, number, number]) => { v.push(...a, ...b, ...d, ...a, ...d, ...b); for (let i = 0; i < 6; i++) c.push(...rgb); };
  if (kind === 'bunting') {
    const n = Math.max(2, Math.floor(length / 0.6));
    for (let i = 1; i < n; i++) {
      const x = (i * length) / n, y = ropeY(x);
      tri([x - 0.2, y, 0], [x + 0.2, y, 0], [x, y - 0.42, 0], BUNTING_TONES[i % BUNTING_TONES.length]);
    }
  } else {
    for (const x of [0, length]) parts.push(woodRgb(placed(new THREE.BoxGeometry(0.1, (x ? h1 : h0) + 0.15, 0.1), x, ((x ? h1 : h0) + 0.15) / 2, 0), [0.42, 0.3, 0.18]));
    const n = Math.max(4, Math.min(6, Math.round(length / 0.8)));
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.6) * length) / (n + 0.2), y = ropeY(x), w = 0.35 + 0.15 * ((i * 3) % 4) / 3, h = 0.45 + 0.2 * ((i * 5) % 3) / 2;
      const rgb = CLOTH_TONES[i % CLOTH_TONES.length];
      tri([x - w / 2, y, 0], [x + w / 2, y, 0], [x + w / 2, y - h, 0], rgb);
      tri([x - w / 2, y, 0], [x + w / 2, y - h, 0], [x - w / 2, y - h, 0], rgb);
    }
  }
  const sheets = new THREE.BufferGeometry();
  sheets.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  sheets.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  sheets.computeVertexNormals();
  return mergedParts([...parts, sheets]);
}

/** A flat stretch of stream (4 m along z, 2.6 m wide) for beyond the square: blue water with light streaks, muddy banks. */
function waterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const water = new THREE.PlaneGeometry(2.6, 4.2, 4, 6);
  water.rotateX(-Math.PI / 2); water.translate(0, 0.03, 0);
  parts.push(shadeRgb(water, (p) => { const streak = 0.5 + 0.5 * Math.sin(p.z * 3.1 + p.x * 1.3); return [0.2 + 0.08 * streak, 0.42 + 0.08 * streak, 0.66 + 0.06 * streak]; }));
  for (const side of [-1, 1]) {
    const bank = new THREE.PlaneGeometry(0.5, 4.2, 1, 6);
    bank.rotateX(-Math.PI / 2); bank.translate(side * 1.5, 0.025, 0);
    parts.push(shadeRgb(bank, () => [0.45, 0.38, 0.26]));
  }
  return mergedParts(parts);
}

/** Colours a non-indexed geometry per triangle (flat), from the triangle's centroid and face normal. */
function faceRgb(geometry: THREE.BufferGeometry, f: (c: THREE.Vector3, n: THREE.Vector3) => [number, number, number]): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  const pos = g.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), centre = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    centre.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    n.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
    const rgb = f(centre, n);
    for (let k = 0; k < 3; k++) colors.set(rgb, (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/**
 * A snow-capped pine about 6 m tall: a short trunk and three stacked dark cones, each white on its upper
 * half and on its tip (the Caelum outskirts, south-west).
 */
function pineGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [woodRgb(placed(new THREE.CylinderGeometry(0.14, 0.2, 1.4, 6, 1), 0, 0.7, 0), [0.36, 0.26, 0.18])];
  const tiers: Array<[r: number, h: number, y: number]> = [[1.6, 2.6, 2.1], [1.2, 2.2, 3.4], [0.8, 1.9, 4.6]];
  const snow: [number, number, number] = [0.95, 0.97, 1.0];
  for (const [i, [r, h, y]] of tiers.entries()) {
    const cone = placed(new THREE.ConeGeometry(r, h, 8, 2), 0, y, 0, 0, i * 0.4);
    parts.push(faceRgb(cone, (c, n) => {
      const t = (c.y - (y - h / 2)) / h;
      if (n.y < -0.5) return [0.1, 0.16, 0.12];
      if (t > 0.55 || (n.y > 0.55 && t > 0.3)) return snow;
      const k = 0.85 + 0.15 * Math.max(0, n.z);
      return [0.035 * k, 0.11 * k, 0.06 * k];
    }));
  }
  return mergedParts(parts);
}

/**
 * A ruined barrack (about 5 × 3.4 m, 2.6 m tall): plank walls with gaps and a broken corner, a roof whose
 * one half sags into the room, and fallen planks at its foot (the Caelum wasteland, south-east).
 */
function shackGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const grey: [number, number, number] = [0.15, 0.12, 0.09], dark: [number, number, number] = [0.08, 0.065, 0.05];
  const W = 5, D = 3.4, H = 2.4;
  // Corner and middle posts.
  for (const [x, z, h] of [[-W / 2, -D / 2, H], [W / 2, -D / 2, H], [-W / 2, D / 2, H], [W / 2, D / 2, 1.3], [0, -D / 2, H], [0, D / 2, H]]) {
    parts.push(woodRgb(placed(new THREE.BoxGeometry(0.16, h, 0.16), x, h / 2, z), dark));
  }
  // Horizontal planks on the long walls (some missing), vertical on the short ones.
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
    if ((side > 0 && (i === 2 || i === 4)) || (side < 0 && i === 5)) continue;
    const y = 0.25 + i * 0.36, len = side > 0 && i > 2 ? W * 0.55 : W;
    parts.push(woodRgb(placed(new THREE.BoxGeometry(len, 0.3, 0.05), side > 0 && i > 2 ? -W / 2 + len / 2 : 0, y, side * D / 2, 0, 0, (i % 3 - 1) * 0.02), grey, 0.9 + 0.05 * (i % 3)));
  }
  for (const side of [-1, 1]) for (let i = 0; i < 8; i++) {
    if (side > 0 && i > 4) continue;
    const h = side > 0 ? 1.3 - 0.1 * i : H - 0.1 * (i % 3);
    parts.push(woodRgb(placed(new THREE.BoxGeometry(0.05, h, 0.38), side * W / 2, h / 2, -D / 2 + 0.22 + i * 0.42), grey, 0.85 + 0.06 * (i % 2)));
  }
  // Roof: the back half whole, the front half sagging in, both of rough boards.
  const back = placed(new THREE.BoxGeometry(W + 0.4, 0.08, D / 2 + 0.4), 0, H + 0.35, -D / 4 - 0.1, 0.38);
  const front = placed(new THREE.BoxGeometry(W * 0.7, 0.08, D / 2 + 0.3), -W * 0.12, H - 0.2, D / 4 + 0.1, -0.75, 0, 0.18);
  parts.push(woodRgb(back, [0.055, 0.048, 0.04]), woodRgb(front, [0.05, 0.043, 0.036]));
  // Fallen planks.
  for (const [x, z, ry] of [[W / 2 + 0.6, 0.6, 0.4], [W / 2 + 0.3, 1.4, -0.9], [-0.8, D / 2 + 0.7, 1.4]]) {
    parts.push(woodRgb(placed(new THREE.BoxGeometry(1.8, 0.05, 0.3), x, 0.03, z, 0, ry), grey, 0.8));
  }
  return mergedParts(parts);
}

/** A black mud pond (about 3 × 2.2 m): a flat, irregular disc just above the ground, a glossy streak, a dull rim. */
function mudpondGeometry(): THREE.BufferGeometry {
  const verts: number[] = [], colors: number[] = [], n = 18;
  // A smooth, lopsided outline (low harmonics only: no star points).
  const ring = (k: number, s: number, y: number) => { const a = (k / n) * Math.PI * 2, r = 1.5 * s * (0.86 + 0.1 * Math.sin(2 * a + 0.4) + 0.06 * Math.sin(3 * a + 1.7)); return [Math.cos(a) * r, y, Math.sin(a) * r * 0.74]; };
  const rim: [number, number, number] = [0.07, 0.055, 0.04], mud: [number, number, number] = [0.02, 0.02, 0.025], shine: [number, number, number] = [0.07, 0.075, 0.09];
  for (let k = 0; k < n; k++) {
    const k1 = (k + 1) % n;
    const glossy = k >= 3 && k <= 5;
    const centre = [0.2, 0.03, -0.1];
    verts.push(...centre, ...ring(k1, 0.8, 0.028), ...ring(k, 0.8, 0.028));
    colors.push(...mud, ...(glossy ? shine : mud), ...(glossy ? shine : mud));
    // Rim band (two triangles) between the pond and a slightly wider outline.
    const a = ring(k, 0.8, 0.028), b = ring(k1, 0.8, 0.028), c = ring(k, 1, 0.012), d = ring(k1, 1, 0.012);
    verts.push(...a, ...b, ...c, ...b, ...d, ...c);
    colors.push(...mud, ...mud, ...rim, ...mud, ...rim, ...rim);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

const cache = new Map<SceneryKind, THREE.BufferGeometry>();
/** The procedural geometry of `kind` (built once, cached, never disposed). */
export function sceneryGeometry(kind: SceneryKind): THREE.BufferGeometry {
  let g = cache.get(kind);
  if (!g) { g = geometryOf(kind); cache.set(kind, g); }
  return g;
}
