#!/usr/bin/env node
/**
 * Extra hairstyles built from the committed hair GLBs (no ./source packs needed): a Quaternius cap (buzzed,
 * buzzed_female, parted) plus procedural pieces (spikes, buns, tails, braids, a curly mass), or a reshaped style
 * (the bob is the long hair cut at the jaw). Same space as the other hairs: the Head bone's local frame,
 * metres, +Y up, +Z forward; same "Hair" material and greyscale strand texture (the viewer tints it).
 *
 *   node build-hair-styles.mjs            writes apps/frontend/public/assets/character/hair/<style>.glb
 *
 * Deterministic: the same inputs give the same files.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';

const here = path.dirname(fileURLToPath(import.meta.url));
const HAIR = path.resolve(here, '../../apps/frontend/public/assets/character/hair');
const io = new NodeIO();

// ---- Small vector helpers ---------------------------------------------------------------------------------------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return mul(a, 1 / l); };
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- Procedural pieces: { pos: number[][], uv: number[][], idx: number[] } ----------------------------------------
const piece = () => ({ pos: [], uv: [], idx: [] });

/** A tube along `points` with a radius per point; `squash` scales the ring along `squashAxis` (flat blades). */
function tube(points, radii, { sides = 8, squash = 1, squashAxis = [1, 0, 0], v0 = 0 } = {}) {
  const p = piece();
  let along = 0;
  for (let i = 0; i < points.length; i++) {
    const tangent = norm(sub(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)]));
    let side = cross(tangent, squashAxis);
    if (Math.hypot(...side) < 1e-4) side = cross(tangent, [0, 0, 1]);
    side = norm(side);
    const flat = norm(cross(side, tangent));
    if (i) along += Math.hypot(...sub(points[i], points[i - 1]));
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const offset = add(mul(side, Math.cos(a) * radii[i]), mul(flat, Math.sin(a) * radii[i] * squash));
      p.pos.push(add(points[i], offset));
      p.uv.push([s / sides, v0 + along * 6]);
    }
  }
  const ring = sides + 1;
  for (let i = 0; i < points.length - 1; i++) {
    for (let s = 0; s < sides; s++) {
      const a = i * ring + s, b = a + 1, c = a + ring, d = c + 1;
      p.idx.push(a, c, b, b, c, d);
    }
  }
  return p;
}
/** A cone from `base` along `dir`. */
const cone = (base, dir, radius, length, opts) => tube([base, add(base, mul(norm(dir), length * 0.55)), add(base, mul(norm(dir), length))], [radius, radius * 0.55, 0.0015], opts);

/** A latitude/longitude ellipsoid; `bump(dir)` scales the radius, `keep(centroid)` drops triangles (face opening). */
function ellipsoid(center, radii, { lat = 18, lon = 28, bump = () => 1, keep = () => true } = {}) {
  const p = piece();
  for (let i = 0; i <= lat; i++) {
    const theta = (i / lat) * Math.PI;
    for (let j = 0; j <= lon; j++) {
      const phi = (j / lon) * Math.PI * 2;
      const dir = [Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi)];
      const k = bump(dir);
      p.pos.push([center[0] + dir[0] * radii[0] * k, center[1] + dir[1] * radii[1] * k, center[2] + dir[2] * radii[2] * k]);
      p.uv.push([j / lon * 1.4, i / lat * 1.2]);
    }
  }
  const row = lon + 1;
  for (let i = 0; i < lat; i++) {
    for (let j = 0; j < lon; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      for (const tri of [[a, c, b], [b, c, d]]) {
        const centroid = mul(add(add(p.pos[tri[0]], p.pos[tri[1]]), p.pos[tri[2]]), 1 / 3);
        if (keep(centroid)) p.idx.push(...tri);
      }
    }
  }
  return p;
}

// ---- Base caps ---------------------------------------------------------------------------------------------------
/** Reads a hair GLB: its document (kept for material/texture) and its geometry as a piece. */
async function readHair(name) {
  const doc = await io.read(path.join(HAIR, `${name}.glb`));
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const read = (accessor) => { const out = [], v = []; for (let i = 0; i < accessor.getCount(); i++) out.push([...accessor.getElement(i, v)]); return out; };
  const idx = prim.getIndices() ? Array.from(prim.getIndices().getArray()) : read(prim.getAttribute('POSITION')).map((_, i) => i);
  return { doc, base: { pos: read(prim.getAttribute('POSITION')), uv: read(prim.getAttribute('TEXCOORD_0')), idx, normals: read(prim.getAttribute('NORMAL')) } };
}

/** Smooth normals for a generated piece (area-weighted face normals). */
function normalsOf(p) {
  const n = p.pos.map(() => [0, 0, 0]);
  for (let i = 0; i < p.idx.length; i += 3) {
    const [a, b, c] = [p.idx[i], p.idx[i + 1], p.idx[i + 2]];
    const f = cross(sub(p.pos[b], p.pos[a]), sub(p.pos[c], p.pos[a]));
    for (const k of [a, b, c]) n[k] = add(n[k], f);
  }
  return n.map(norm);
}

/** Writes `name.glb`: the base document with its primitive replaced by base + pieces. */
async function write(name, { doc, base }, pieces, reshape) {
  const pos = [], uv = [], nor = [], idx = [];
  const push = (p, normals) => {
    const offset = pos.length;
    pos.push(...p.pos); uv.push(...p.uv); nor.push(...normals);
    idx.push(...p.idx.map((i) => i + offset));
  };
  if (base) {
    const b = reshape ? { ...base, pos: base.pos.map(reshape) } : base;
    push(b, reshape ? normalsOf(b) : b.normals);
  }
  for (const p of pieces) push(p, normalsOf(p));
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const buffer = doc.getRoot().listBuffers()[0];
  const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  for (const semantic of ['POSITION', 'NORMAL', 'TEXCOORD_0']) prim.getAttribute(semantic)?.dispose();
  prim.getIndices()?.dispose();
  prim.setAttribute('POSITION', accessor('VEC3', new Float32Array(pos.flat())))
    .setAttribute('NORMAL', accessor('VEC3', new Float32Array(nor.flat())))
    .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(uv.flat())))
    .setIndices(accessor('SCALAR', pos.length > 65535 ? new Uint32Array(idx) : new Uint16Array(idx)));
  doc.getRoot().listMeshes()[0].setName(`Hair_${name}`);
  doc.getRoot().listNodes().find((n) => n.getMesh())?.setName(`Hair_${name}`);
  await io.write(path.join(HAIR, `${name}.glb`), doc);
  console.log(`hair/${name}.glb: ${pos.length} vertices, ${idx.length / 3} triangles`);
}

// The skull, as the buzzed caps sit on it: centre and the point on the surface in a direction.
const SKULL = { c: [0, 0.128, -0.002], r: [0.079, 0.088, 0.096] };
const onSkull = (dir, out = 0) => { const d = norm(dir); return [SKULL.c[0] + d[0] * (SKULL.r[0] + out), SKULL.c[1] + d[1] * (SKULL.r[1] + out), SKULL.c[2] + d[2] * (SKULL.r[2] + out)]; };

/** A curly mass round the head, open at the face and neck. */
function afroMass(seed, scale = 1) {
  const rand = mulberry32(seed);
  const lumps = Array.from({ length: 40 }, () => [norm([rand() * 2 - 1, rand() * 1.6 - 0.4, rand() * 2 - 1]), 0.05 + rand() * 0.05]);
  return ellipsoid([0, 0.15, -0.012], [0.14 * scale, 0.132 * scale, 0.142 * scale], {
    lat: 22, lon: 34,
    bump: (dir) => 1 + lumps.reduce((sum, [l, h]) => sum + h * Math.max(0, dot(dir, l) - 0.82) / 0.18, 0) * 0.5,
    // Open in front of the face (forehead down) and under the jaw.
    keep: ([x, y, z]) => !(z > 0.025 && y < 0.178 - Math.abs(x) * 0.15) && y > 0.01,
  });
}

async function main() {
  // ---- Male ----
  {
    // Mohawk: shaved sides, a crest of flat spikes from the forehead to the nape.
    const cap = await readHair('buzzed');
    const spikes = [];
    for (let i = 0; i < 11; i++) {
      const t = i / 10;
      // From above the forehead (tilted forward), over the crown, to the nape.
      const a = -0.95 + t * 2.35;
      const d = norm([0, Math.cos(a), -Math.sin(a)]);
      const length = 0.075 - Math.abs(t - 0.35) * 0.05;
      spikes.push(cone(onSkull(d, -0.012), add(d, [0, 0.25, -0.15]), 0.024, length, { sides: 7, squash: 0.35, squashAxis: [0, 0, 1] }));
    }
    await write('mohawk', cap, spikes);
  }
  {
    // Top knot: the parted cap pulled back into a bun on the crown, with a tie.
    const cap = await readHair('parted');
    const bun = ellipsoid([0, 0.262, -0.045], [0.04, 0.034, 0.04], { lat: 12, lon: 18, bump: (d) => 1 + 0.06 * Math.sin(d[0] * 9) * Math.cos(d[2] * 9) });
    const tie = tube([[0, 0.222, -0.04], [0, 0.236, -0.043]], [0.024, 0.024], { sides: 14 });
    const tail = tube([[0, 0.27, -0.06], [0, 0.262, -0.1], [0, 0.236, -0.118]], [0.018, 0.014, 0.002], { sides: 8, squash: 0.6, squashAxis: [1, 0, 0] });
    await write('topknot', cap, [bun, tie, tail]);
  }
  {
    // Spiky: short spikes all over the crown, leaning back.
    const cap = await readHair('buzzed');
    const rand = mulberry32(7);
    const spikes = [];
    for (let i = 0; i < 26; i++) {
      // Golden-angle spiral over the upper cap.
      const k = (i + 0.5) / 26, polar = Math.acos(1 - k * 0.95), az = i * 2.39996;
      const d = norm([Math.sin(polar) * Math.cos(az), Math.cos(polar), Math.sin(polar) * Math.sin(az)]);
      if (d[2] > 0.55 && d[1] < 0.55) continue; // keep the forehead clear
      const lean = add(d, [0, 0.35, -0.35]);
      spikes.push(cone(onSkull(d, -0.006), lean, 0.02 + rand() * 0.006, 0.05 + rand() * 0.03, { sides: 6 }));
    }
    await write('spiky', cap, spikes);
  }
  {
    // Afro: a round curly mass (shared by both bodies).
    const cap = await readHair('buzzed');
    await write('afro', cap, [afroMass(11)]);
  }

  // ---- Female ----
  {
    // Ponytail: the cap gathered at the back of the head, a tie, a tail falling to the shoulder blades.
    const cap = await readHair('buzzed_female');
    const root = [0, 0.18, -0.098];
    const tail = tube([root, [0, 0.17, -0.135], [0, 0.12, -0.165], [0, 0.04, -0.17], [0, -0.04, -0.155], [0, -0.1, -0.13]], [0.03, 0.038, 0.04, 0.034, 0.022, 0.003], { sides: 10, squash: 0.75, squashAxis: [0, 0, 1] });
    const tie = tube([[0, 0.18, -0.112], [0, 0.175, -0.128]], [0.026, 0.026], { sides: 14 });
    await write('ponytail', cap, [tail, tie]);
  }
  {
    // Bob: the long hair cut at the jaw (everything below it pulled up, keeping its fall).
    const cap = await readHair('long');
    const cut = 0.05;
    await write('bob', cap, [], ([x, y, z]) => (y >= cut ? [x, y, z] : [x * 0.96, cut + (y - cut) * 0.3, z * 0.97 + 0.003]));
  }
  {
    // Afro (female cap underneath, a touch smaller).
    const cap = await readHair('buzzed_female');
    await write('afro_female', cap, [afroMass(23, 0.96)]);
  }
  {
    // Braids: two plaits from behind the ears down to the chest, each a chain of swellings, with ties.
    const cap = await readHair('buzzed_female');
    const plaits = [];
    for (const sx of [-1, 1]) {
      const points = [], radii = [];
      for (let i = 0; i <= 28; i++) {
        const t = i / 28;
        points.push([sx * (0.072 + Math.sin(t * Math.PI) * 0.038), 0.13 - t * 0.27, -0.06 + t * 0.07]);
        radii.push((0.026 - t * 0.012) * (0.78 + 0.22 * Math.abs(Math.sin(t * Math.PI * 9))));
      }
      radii[radii.length - 1] = 0.004;
      plaits.push(tube(points, radii, { sides: 9 }));
      const end = points[25];
      plaits.push(tube([add(end, [0, 0.008, 0]), add(end, [0, -0.008, 0])], [0.02, 0.02], { sides: 12 }));
    }
    await write('braids', cap, plaits);
  }
}

await main();
