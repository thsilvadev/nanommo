/**
 * The T3 plate armour, modelled for our bodies (original work, no third-party source): a leather and
 * mail suit that follows the body's own surface, under steel plates draped over it — breastplate,
 * hip lames, layered pauldrons, vambraces and thigh plates. Every plate is a grid whose points are
 * found by casting rays from the axis of the limb to the skin, so it fits either body.
 * Textures are painted here, texel by texel, in the blue steel and brown leather of the old T3 set.
 */
import { NodeIO } from '@gltf-transform/core';
import path from 'node:path';
import sharp from 'sharp';
import { CHARACTER_ASSETS } from './skeleton.mjs';
import { REGION_OF_BONE } from './regions.mjs';

const RAD = Math.PI / 180;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [0, 1, 2].map((k) => mix(a[k], b[k], t));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// ---- noise (deterministic) ----
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x, y, z) {
  const [i, j, k] = [x, y, z].map(Math.floor), [u, v, w] = [x - i, y - j, z - k].map((t) => t * t * (3 - 2 * t));
  const at = (a, b, c) => hash(i + a, j + b, k + c);
  return mix(mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v), mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v), w);
}
/** Brushed, painterly variation around 0. */
const brush = (x, y, z) => (noise(x, y, z) - 0.5) + 0.5 * (noise(x * 2.3 + 7, y * 2.3, z * 2.3) - 0.5);

const STEEL = { dark: [34, 40, 52], mid: [74, 86, 108], light: [122, 138, 164], edge: [172, 187, 208] };
const LEATHER = { dark: [44, 28, 20], mid: [84, 54, 37], light: [128, 86, 58] };
const png = (data, w, h) => sharp(Buffer.from(data), { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();

// ---- our body ----
async function readBody(sex) {
  const doc = await new NodeIO().read(path.join(CHARACTER_ASSETS, `body-${sex}.glb`));
  const node = doc.getRoot().listNodes().find((n) => n.getName() === 'Body');
  const prim = node.getMesh().listPrimitives()[0];
  const read = (name) => { const a = prim.getAttribute(name); return Array.from({ length: a.getCount() }, (_, i) => a.getElement(i, [])); };
  const position = read('POSITION'), normal = read('NORMAL'), uv = read('TEXCOORD_0'), joints = read('JOINTS_0'), weights = read('WEIGHTS_0');
  const regions = node.getSkin().listJoints().map((j) => REGION_OF_BONE(j.getName()));
  const region = position.map((_, i) => regions[joints[i][weights[i].indexOf(Math.max(...weights[i]))]]);
  const index = Array.from(prim.getIndices().getArray());
  const tris = [];
  for (let t = 0; t < index.length; t += 3) tris.push([index[t], index[t + 1], index[t + 2]]);
  return { position, normal, uv, joints, weights, region, tris };
}

/** Distance from `o` along `d` to the outermost skin of the given regions, or null. */
function caster(body, regions) {
  const tris = body.tris.filter((t) => t.every((i) => regions.includes(body.region[i]))).map((t) => t.map((i) => body.position[i]));
  return (o, d) => {
    let far = null;
    for (const [a, b, c] of tris) {
      const e1 = sub(b, a), e2 = sub(c, a), p = cross(d, e2), det = dot(e1, p);
      if (Math.abs(det) < 1e-12) continue;
      const s = sub(o, a), u = dot(s, p) / det; if (u < -1e-4 || u > 1.0001) continue;
      const q = cross(s, e1), v = dot(d, q) / det; if (v < -1e-4 || u + v > 1.0001) continue;
      const t = dot(e2, q) / det; if (t > 0 && (far === null || t > far)) far = t;
    }
    return far;
  };
}

// ---- plates ----
/**
 * A plate: `ray(u, v)` gives the origin and direction of each grid point, `lift(u, v)` its height over
 * the skin. The radii are smoothed, so muscles do not show through steel. `closed`: u wraps around.
 */
function plate({ cast, nu, nv, ray, lift, closed = false, passes = 3, weights, material, target }) {
  const cols = closed ? nu : nu + 1, rows = nv + 1;
  const rays = [], radius = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const r = ray(i / nu, j / nv); rays.push(r); radius.push(cast(r.o, r.d)); }
  const at = (i, j) => j * cols + (closed ? (i + cols) % cols : clamp(i, 0, cols - 1));
  const near = (i, j) => [at(i - 1, j), at(i + 1, j), at(i, Math.max(0, j - 1)), at(i, Math.min(rows - 1, j + 1))];
  // rays that found no skin (an armhole) take their neighbours' radius
  for (let k = 0; k < 40 && radius.some((r) => r === null); k++) {
    const was = [...radius];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (was[at(i, j)] === null) {
      const n = near(i, j).map((x) => was[x]).filter((x) => x !== null);
      if (n.length) radius[at(i, j)] = n.reduce((a, b) => a + b, 0) / n.length;
    }
  }
  const skin = [...radius];
  for (let k = 0; k < passes; k++) {
    const was = [...radius];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const n = near(i, j);
      // never under the skin: the plate bridges the hollows and rests on the high points
      radius[at(i, j)] = Math.max(skin[at(i, j)], was[at(i, j)] * 0.4 + 0.6 * n.reduce((a, x) => a + was[x], 0) / n.length);
    }
  }
  const points = rays.map((r, n) => { const i = n % cols, j = Math.floor(n / cols); return add(r.o, r.d, radius[n] + lift(i / nu, j / nv)); });
  const inner = rays.map((r, n) => add(points[n], r.d, -0.009));
  const out = { position: [], uv: [], joints: [], weights: [], index: [] };
  const push = (p, u, v) => {
    out.position.push(...p); out.uv.push(0.02 + 0.96 * u, 0.02 + 0.96 * v);
    const w = [...weights(u, v, p)].filter(([, x]) => x > 0).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = w.reduce((a, [, x]) => a + x, 0);
    for (let k = 0; k < 4; k++) { out.joints.push(w[k] ? target.index.get(w[k][0]) : 0); out.weights.push(w[k] ? w[k][1] / sum : 0); }
    return out.position.length / 3 - 1;
  };
  const face = Array.from({ length: rows }, (_, j) => Array.from({ length: nu + 1 }, (_, i) => push(points[at(i, j)], i / nu, j / nv)));
  // wind the faces outwards, whatever way the rays run
  const mid = [Math.floor(nv / 2), Math.floor(nu / 2)];
  const outward = (a, b, c) => { const P = (i) => out.position.slice(i * 3, i * 3 + 3); return dot(cross(sub(P(b), P(a)), sub(P(c), P(a))), rays[at(mid[1], mid[0])].d); };
  const flip = outward(face[mid[0]][mid[1]], face[mid[0]][mid[1] + 1], face[Math.min(nv, mid[0] + 1)][mid[1]]) < 0;
  const quad = (a, b, c, d, turned) => (turned ? out.index.push(a, c, b, b, c, d) : out.index.push(a, b, c, b, d, c));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) quad(face[j][i], face[j][i + 1], face[j + 1][i], face[j + 1][i + 1], flip);
  // the rim folds in towards the body: a plate has thickness and no open edge
  const rim = (path, turned) => {
    const a = path.map(([i, j]) => push(points[at(i, j)], i / nu, j / nv)), b = path.map(([i, j]) => push(inner[at(i, j)], i / nu, j / nv));
    for (let k = 0; k + 1 < path.length; k++) quad(a[k], a[k + 1], b[k], b[k + 1], turned);
  };
  const us = Array.from({ length: nu + 1 }, (_, i) => i), vs = Array.from({ length: rows }, (_, j) => j);
  rim(us.map((i) => [i, 0]), !flip); rim(us.map((i) => [i, nv]), flip);
  if (!closed) { rim(vs.map((j) => [0, j]), flip); rim(vs.map((j) => [nu, j]), !flip); }
  return finish(out, material);
}

const finish = (o, material) => ({
  position: Float32Array.from(o.position), normal: null, uv: Float32Array.from(o.uv),
  joints: Uint16Array.from(o.joints), weights: Float32Array.from(o.weights), index: o.index,
  dominant: Int32Array.from({ length: o.position.length / 3 }, (_, i) => o.joints[i * 4]), sourceDominant: null, material,
});

/**
 * Steel, painted on a plate `width` x `height` metres: darker towards the bottom, a raised bright trim
 * with a dark groove inside it, optional ridge down the middle, rivets, dents and scratches.
 */
async function steel(name, { px, width, height, ridge = false, rivets = 0, closed = false, seed = 1, lines = [] }) {
  const w = px, h = Math.max(32, Math.round((px * height) / width / 16) * 16), data = new Uint8Array(w * h * 3);
  const scratches = Array.from({ length: 7 }, (_, i) => ({ x: hash(i, seed, 1) * width, y: hash(i, seed, 2) * height, a: hash(i, seed, 3) * 3.14, l: 0.015 + 0.04 * hash(i, seed, 4) }));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // the plate's uv keeps a 2% margin inside the image
    const u = clamp(((x + 0.5) / w - 0.02) / 0.96), v = clamp(((y + 0.5) / h - 0.02) / 0.96);
    const X = u * width, Y = v * height;
    const e = Math.min(closed ? Infinity : Math.min(X, width - X), Y, height - Y);
    let t = 0.74 - 0.5 * v + 0.55 * brush(X * 28 + seed * 9, Y * 28, seed) + 0.18 * brush(X * 120, Y * 40, seed + 3);
    if (ridge) { const d = Math.abs(X - width / 2); t += 0.45 * Math.exp(-((d / 0.006) ** 2)) - 0.2 * Math.exp(-(((d - 0.02) / 0.012) ** 2)); }
    for (const at of lines) { const d = Y - at * height; t += 0.4 * Math.exp(-(((d - 0.004) / 0.003) ** 2)) - 0.55 * Math.exp(-(((d + 0.002) / 0.003) ** 2)); }
    for (const s of scratches) {
      const dx = X - s.x, dy = Y - s.y, along = dx * Math.cos(s.a) + dy * Math.sin(s.a), off = -dx * Math.sin(s.a) + dy * Math.cos(s.a);
      if (Math.abs(along) < s.l / 2) t += 0.35 * Math.exp(-((off / 0.0012) ** 2)) - 0.25 * Math.exp(-(((off - 0.002) / 0.0015) ** 2));
    }
    let c = t < 0.5 ? mix3(STEEL.dark, STEEL.mid, clamp(t * 2)) : mix3(STEEL.mid, STEEL.light, clamp(t * 2 - 1));
    if (e < 0.011) c = mix3(mix3(STEEL.mid, STEEL.edge, 0.55 + 0.5 * brush(X * 60, Y * 60, seed + 5)), STEEL.edge, smooth(0.005, 0.0, e));
    else if (e < 0.0155) c = mix3(c, STEEL.dark, 0.85);
    if (rivets) for (const [ru, rv] of rivetSpots(rivets, width, height, closed)) {
      const d = Math.hypot(X - ru, Y - rv);
      if (d < 0.0052) c = mix3(STEEL.edge, STEEL.mid, clamp(d / 0.0052 + (Y - rv) * 90)); else if (d < 0.0068) c = STEEL.dark;
    }
    data.set(c.map((k) => clamp(Math.round(k), 0, 255)), (y * w + x) * 3);
  }
  return { name: `knight:${name}`, image: await png(data, w, h), color: [1, 1, 1] };
}
const rivetSpots = (n, w, h, closed) => (closed
  ? Array.from({ length: n }, (_, i) => [((i + 0.5) / n) * w, 0.0215])
  : Array.from({ length: n }, (_, i) => [[mix(0.022, w - 0.022, n > 1 ? i / (n - 1) : 0.5), 0.022]]).flat());

// ---- the suit ----
/** Cuts triangles exactly along `keep(p) = 0` (kept where positive), so a collar has a clean edge. */
function clip(verts, tris, keep) {
  const out = [];
  const lerpV = (a, b, t) => ({ p: mix3(a.p, b.p, t), n: unit(mix3(a.n, b.n, t)), uv: [mix(a.uv[0], b.uv[0], t), mix(a.uv[1], b.uv[1], t)], src: t < 0.5 ? a.src : b.src });
  const cache = new Map();
  for (const tri of tris) {
    const f = tri.map((i) => keep(verts[i].p));
    if (f.every((x) => x <= 0)) continue;
    if (f.every((x) => x > 0)) { out.push(tri); continue; }
    const poly = [];
    for (let k = 0; k < 3; k++) {
      const a = tri[k], b = tri[(k + 1) % 3], fa = f[k], fb = f[(k + 1) % 3];
      if (fa > 0) poly.push(a);
      if (fa > 0 !== fb > 0) {
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        if (!cache.has(key)) { verts.push(lerpV(verts[a], verts[b], fa / (fa - fb))); cache.set(key, verts.length - 1); }
        poly.push(cache.get(key));
      }
    }
    for (let k = 1; k + 1 < poly.length; k++) out.push([poly[0], poly[k], poly[k + 1]]);
  }
  return out;
}

/** Height of the suit's low collar: over the edge where the hidden skin ends, a little higher at the nape. */
const collar = (m, z) => m.neck + m.collar - COLLAR_SLOPE * (z - m.neckZ);
const COLLAR_SLOPE = 0.13;

const SUIT_PX = 768;
/** Leather and mail over the body's own surface; painted in the body's UV layout. */
async function suit(body, target, m) {
  const offset = 0.0026;
  const verts = body.position.map((p, i) => ({ p: add(p, body.normal[i], offset), n: body.normal[i], uv: body.uv[i], src: i }));
  const kept = body.tris.filter((t) => t.every((i) => !['head', 'feet'].includes(body.region[i])));
  // a low collar, higher at the nape; and down to mid-shin, where the boots take over
  const tris = clip(verts, clip(verts, kept, (p) => collar(m, p[2]) - p[1]), (p) => p[1] - 0.22);
  const region = (i) => body.region[verts[i].src];

  const data = new Uint8Array(SUIT_PX * SUIT_PX * 3);
  for (let i = 0; i < data.length; i += 3) data.set(LEATHER.mid, i);
  const shade = (p, n, r) => suitColor(p, n, r, m);
  const paintTri = (tri, grow) => {
    const [a, b, c] = tri.map((i) => verts[i].uv.map((x) => x * SUIT_PX));
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-9) return;
    const r = region(tri[0]);
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) - grow)); y <= Math.min(SUIT_PX - 1, Math.max(a[1], b[1], c[1]) + grow); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) - grow)); x <= Math.min(SUIT_PX - 1, Math.max(a[0], b[0], c[0]) + grow); x++) {
        const px = x + 0.5, py = y + 0.5;
        let w1 = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / area, w2 = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / area;
        const w0 = 1 - w1 - w2, lim = grow ? -0.6 : -0.001;
        if (Math.min(w0, w1, w2) < lim) continue;
        const P = [0, 1, 2].map((k) => verts[tri[0]].p[k] * w0 + verts[tri[1]].p[k] * w1 + verts[tri[2]].p[k] * w2);
        const N = unit([0, 1, 2].map((k) => verts[tri[0]].n[k] * w0 + verts[tri[1]].n[k] * w1 + verts[tri[2]].n[k] * w2));
        data.set(shade(P, N, r).map((k) => clamp(Math.round(k), 0, 255)), (y * SUIT_PX + x) * 3);
      }
    }
  };
  for (const t of tris) paintTri(t, 2); // a margin around the islands first, so seams never show
  for (const t of tris) paintTri(t, 0);
  const material = { name: 'knight:suit', image: await png(data, SUIT_PX, SUIT_PX), color: [1, 1, 1] };
  const piece = (list) => {
    const o = { position: [], uv: [], joints: [], weights: [], index: [] }, map = new Map();
    for (const t of list) for (const i of t) {
      if (!map.has(i)) { map.set(i, map.size); const x = verts[i]; o.position.push(...x.p); o.uv.push(...x.uv); o.joints.push(...body.joints[x.src]); o.weights.push(...body.weights[x.src]); }
      o.index.push(map.get(i));
    }
    const out = finish(o, material);
    out.normal = Float32Array.from([...map.keys()].flatMap((i) => verts[i].n));
    return out;
  };
  const hands = tris.filter((t) => t.every((i) => region(i) === 'hands')), rest = tris.filter((t) => !t.every((i) => region(i) === 'hands'));
  return { hands: piece(hands), rest: piece(rest) };
}

function suitColor(p, n, region, m) {
  const [x, y, z] = p, side = x > 0 ? 1 : -1;
  const leather = (tone) => {
    const t = 0.42 + tone + 0.2 * n[1] + 0.26 * brush(x * 16, y * 16, z * 16) + 0.12 * brush(x * 90, y * 90, z * 90);
    return t < 0.5 ? mix3(LEATHER.dark, LEATHER.mid, clamp(t * 2)) : mix3(LEATHER.mid, LEATHER.light, clamp(t * 2 - 1));
  };
  const mail = (a, b) => { // interlocked rings: rows shifted by half a ring
    const row = Math.floor(b / 0.0085), fx = (a / 0.0105 + (row % 2 ? 0.5 : 0)) % 1, fy = b / 0.0085 - row;
    const d = Math.hypot((fx < 0 ? fx + 1 : fx) - 0.5, fy - 0.5), ring = Math.exp(-(((d - 0.36) / 0.13) ** 2));
    return mix3(STEEL.dark, STEEL.light, clamp(ring * (0.62 + 0.3 * n[1] + 0.5 * brush(x * 25, y * 25, z * 25))));
  };
  /** A strap `half` wide around t = 0, with lighter edges and stitches. */
  const strap = (base, t, half, along) => {
    const d = Math.abs(t);
    if (d > half + 0.002) return base;
    if (d > half) return LEATHER.dark;
    let c = mix3(LEATHER.dark, LEATHER.mid, 0.55 + 0.3 * brush(along * 30, t * 90, 3));
    if (d > half - 0.003) c = mix3(c, LEATHER.light, 0.55);
    return c;
  };
  if (region === 'upperarms' || region === 'forearms') {
    const s = Math.abs(x) - m.shoulderX, around = Math.atan2(z - m.armZ, y - m.armY) * 0.05;
    if (s < m.upperArm * 0.86) return mail(around, s);
    if (s < m.upperArm * 0.86 + 0.012) return mix3(LEATHER.mid, LEATHER.light, 0.5);
    let c = leather(0);
    c = strap(c, s - (m.upperArm + 0.045), 0.009, around);
    return c;
  }
  if (region === 'hands') {
    let c = leather(-0.12);
    const wrist = Math.abs(x) - m.handX;
    if (wrist < 0.022 && wrist > 0.016) c = mix3(c, LEATHER.light, 0.6);
    return c;
  }
  if (region === 'thighs' || region === 'calves') {
    const cx = side * m.hipX, angle = Math.atan2(x - cx, z - m.hipZ), around = angle * 0.09;
    let c = leather(region === 'calves' ? -0.06 : 0.02);
    // outer seam, stitched
    const seam = Math.abs(angle * side - 1.75) * 0.085;
    if (seam < 0.0022) c = LEATHER.dark; else if (seam < 0.0062 && ((y * 60) % 1 + 1) % 1 < 0.55) c = mix3(c, LEATHER.light, 0.8);
    c = strap(c, y - (m.knee + 0.15), 0.011, around);
    c = strap(c, y - (m.knee + 0.215), 0.011, around);
    return c;
  }
  // torso and neck
  const around = Math.atan2(x, z) * 0.15;
  if (y > m.waist - 0.085 && y < m.waist + 0.06) {
    const belt = y - (m.waist - 0.055);
    if (Math.abs(belt) < 0.019) {
      const buckle = Math.max(Math.abs(x) / 0.026, Math.abs(belt) / 0.017);
      if (z > 0 && buckle < 1) return buckle > 0.62 ? mix3(STEEL.light, STEEL.edge, 0.5 + 0.5 * n[1]) : LEATHER.dark;
      return strap(LEATHER.mid, belt, 0.018, around);
    }
    if (belt > 0) return mail(around, y);
  }
  let c = leather(y < m.waist ? 0 : -0.1);
  // the shoulder straps that hold the breastplate, and the collar's hem
  if (y > m.chest) c = strap(c, Math.abs(x) - m.strapX, 0.017, z);
  const hem = collar(m, z) - y;
  if (hem < 0.008) c = mix3(c, LEATHER.light, 0.7); else if (hem < 0.011) c = LEATHER.dark;
  return c;
}

// ---- the set ----
/** The pieces of the armour for one body, in its bind space. */
export async function knightArmour(target) {
  const body = await readBody(target.sex);
  const pos = (n) => target.pos(n);
  const m = {
    neck: pos('neck_01')[1], neckZ: pos('neck_01')[2], chest: pos('spine_03')[1], waist: pos('spine_01')[1],
    shoulderX: Math.abs(pos('upperarm_l')[0]), armY: pos('upperarm_l')[1], armZ: pos('upperarm_l')[2],
    upperArm: Math.abs(pos('lowerarm_l')[0] - pos('upperarm_l')[0]), foreArm: Math.abs(pos('hand_l')[0] - pos('lowerarm_l')[0]), elbowX: Math.abs(pos('lowerarm_l')[0]), elbowZ: pos('lowerarm_l')[2], handX: Math.abs(pos('hand_l')[0]),
    hip: pos('thigh_l')[1], hipX: Math.abs(pos('thigh_l')[0]), hipZ: pos('thigh_l')[2], knee: pos('calf_l')[1],
  };
  m.strapX = m.shoulderX * 0.52;
  // the skin hidden under the torso ends in a ragged line of triangles: the collar clears its highest point
  const hidden = body.tris.filter((t) => t.every((i) => body.region[i] === 'torso')).flat().map((i) => body.position[i]);
  m.collar = Math.max(...hidden.map((p) => p[1] - m.neck + COLLAR_SLOPE * (p[2] - m.neckZ))) + 0.006;
  const { hands, rest } = await suit(body, target, m);

  const plates = [];
  const torso = caster(body, ['torso', 'neck']);
  const spine = (p) => { // stiff: only the spine, by height
    const s1 = pos('spine_01')[1], s2 = pos('spine_02')[1], s3 = pos('spine_03')[1];
    const a = smooth(s1, s2, p[1]), b = smooth(s2, s3, p[1]);
    return [['spine_01', (1 - a) * 0.7], ['pelvis', (1 - a) * 0.3], ['spine_02', a * (1 - b)], ['spine_03', b]];
  };
  const axisZ = pos('spine_02')[2] - 0.005;
  const round = (u) => { const a = (u - 0.5) * 2 * Math.PI; return [Math.sin(a), 0, Math.cos(a)]; };

  // Breastplate and backplate: one shell, low under the arms, waisted, with a point at the front.
  const top = (u) => { const a = Math.abs(u - 0.5) * 360; return m.armY + 0.008 - 0.15 * (smooth(38, 70, a) - smooth(110, 138, a)) - 0.012 * Math.exp(-((a / 20) ** 2)); };
  const bottom = (u) => { const a = Math.abs(u - 0.5) * 360; return m.waist + 0.022 - 0.045 * Math.exp(-((a / 30) ** 2)); };
  plates.push(plate({
    cast: torso, target, nu: 30, nv: 9, closed: true, passes: 5,
    ray: (u, v) => ({ o: [0, mix(top(u), bottom(u), v), axisZ], d: round(u) }),
    lift: (u, v) => { const a = (u - 0.5) * 360; return 0.013 + 0.009 * smooth(110, 60, Math.abs(a)) * smooth(0.75, 0.45, v) + 0.012 * Math.exp(-((a / 9) ** 2)) * smooth(1, 0.55, v) + 0.012 * smooth(0.88, 1, v) + 0.005 * smooth(0.1, 0, v); },
    weights: (u, v, p) => spine(p), material: await steel('breastplate', { px: 512, width: 0.95, height: 0.36, ridge: true, closed: true, rivets: 24, seed: 1, lines: [0.62, 0.78] }),
  }));
  const hips = caster(body, ['torso', 'thighs']);
  // Hip lames: two rings that open towards the thighs.
  const lame = await steel('lame', { px: 512, width: 0.95, height: 0.07, closed: true, rivets: 20, seed: 2 });
  for (const [k, y] of [[0, m.waist - 0.072], [1, m.waist - 0.112]]) {
    plates.push(plate({
      cast: hips, target, nu: 26, nv: 2, closed: true, passes: 6,
      ray: (u, v) => ({ o: [0, y - v * 0.058 - 0.012 * Math.exp(-((((u - 0.5) * 360) / 26) ** 2)) * v, axisZ - 0.01], d: round(u) }),
      lift: (u, v) => 0.016 + 0.010 * v + (1 - k) * 0.005, weights: () => [['pelvis', 1]], material: lame,
    }));
  }
  const trunk = caster(body, ['torso', 'neck', 'upperarms', 'forearms']), legs = caster(body, ['torso', 'thighs', 'calves']);
  const cap = await steel('pauldron', { px: 256, width: 0.26, height: 0.12, rivets: 3, seed: 3 });
  const band = await steel('pauldron-lame', { px: 256, width: 0.26, height: 0.07, rivets: 2, seed: 4 });
  const cuff = await steel('vambrace', { px: 256, width: 0.24, height: 0.19, ridge: true, rivets: 2, seed: 5, lines: [0.3, 0.75] });
  const tasset = await steel('tasset', { px: 256, width: 0.18, height: 0.27, ridge: true, rivets: 2, seed: 6, lines: [0.36, 0.68] });
  for (const [s, side] of [['l', 1], ['r', -1]]) {
    // Pauldrons: around the arm's axis from front to back over the top, lapping down the arm.
    const over = (u, span) => { const a = (u - 0.5) * span * RAD; return [0, Math.cos(a), Math.sin(a)]; };
    for (const [from, to, span, lift, upper, material] of [
      [0.082, 0.150, 200, 0.013, 1, band], [0.034, 0.104, 215, 0.020, 0.82, band], [-0.058, 0.058, 220, 0.028, 0.55, cap],
    ]) {
      plates.push(plate({
        cast: trunk, target, nu: 12, nv: 4, passes: 6,
        ray: (u, v) => ({ o: [side * (m.shoulderX + mix(from, to, v) * (m.upperArm / 0.25)), m.armY - 0.012, m.armZ + 0.004], d: over(u, span) }),
        lift: (u, v) => lift + 0.009 * smooth(0.6, 1, v) - 0.004 * smooth(0.35, 0, v) - 0.006 * smooth(0.34, 0.5, Math.abs(u - 0.5)),
        weights: () => [[`upperarm_${s}`, upper], [`clavicle_${s}`, 1 - upper]], material,
      }));
    }
    // Vambraces: the outside of the forearm, flaring towards the elbow.
    plates.push(plate({
      cast: trunk, target, nu: 12, nv: 5, passes: 4,
      ray: (u, v) => ({ o: [side * (m.elbowX + mix(0.05, m.foreArm - 0.022, v)), m.armY, mix(m.elbowZ, pos(`hand_${s}`)[2], v)], d: over(u, 250) }),
      lift: (u, v) => 0.008 + 0.014 * smooth(0.3, 0, v) + 0.006 * smooth(0.85, 1, v),
      weights: () => [[`lowerarm_${s}`, 1]], material: cuff,
    }));
    // Thigh plates: hang from the lames, on the front and outside of the thigh.
    const facing = (u, v) => { const a = (30 + (u - 0.5) * mix(116, 92, v))  * RAD; return [side * Math.sin(a), 0, Math.cos(a)]; };
    plates.push(plate({
      cast: legs, target, nu: 9, nv: 6, passes: 6,
      ray: (u, v) => ({ o: [side * m.hipX, mix(m.hip - 0.004, m.knee + 0.19, v) - 0.03 * (1 - 4 * (u - 0.5) ** 2) * v, m.hipZ], d: facing(u, v) }),
      lift: (u, v) => 0.004 + 0.012 * smooth(0.12, 0.4, v) + 0.006 * smooth(0.8, 1, v), // tucked under the hip lames
      weights: (u, v) => [[`thigh_${s}`, mix(0.6, 1, smooth(0, 0.5, v))], ['pelvis', 1 - mix(0.6, 1, smooth(0, 0.5, v))]], material: tasset,
    }));
  }
  return { hands, suit: rest, plates, legBand: { minY: 0.22, maxY: m.knee + 0.06 } };
}
