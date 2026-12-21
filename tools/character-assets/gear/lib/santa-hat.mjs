/**
 * Santa's hat (Christmas 2026), modelled here: a floppy cone swept along a drooping spine, a fur band and a
 * pompom. Metres, relative to our Head bone (Y up, facing +Z), so it needs no fitting.
 * The town's Santa wears the same shape, built in town-scene/npc-visuals.ts ('santa-hat').
 */
import { Document } from '@gltf-transform/core';

/** [x, y, z, radius]: the cloth's rings, from the forehead to the tip, which falls over the left side. */
export const SANTA_HAT_SPINE = [
  [0, 0.135, 0.004, 0.103], [0, 0.18, 0, 0.099], [0.004, 0.225, -0.008, 0.083], [0.018, 0.268, -0.018, 0.063],
  [0.048, 0.297, -0.028, 0.046], [0.086, 0.298, -0.036, 0.034], [0.117, 0.268, -0.04, 0.025], [0.132, 0.224, -0.042, 0.017],
];
const SIDES = 18, DEPTH = 1.12;
const RED = [0.60, 0.025, 0.03], WHITE = [0.90, 0.89, 0.85];

function sweep() {
  const pos = [], idx = [];
  SANTA_HAT_SPINE.forEach(([x, y, z, r], i) => {
    const a = SANTA_HAT_SPINE[Math.max(0, i - 1)], b = SANTA_HAT_SPINE[Math.min(SANTA_HAT_SPINE.length - 1, i + 1)];
    const t = Math.atan2(b[0] - a[0], b[1] - a[1]); // lean of the spine in the x/y plane
    for (let s = 0; s < SIDES; s++) {
      const u = (s / SIDES) * Math.PI * 2, c = Math.cos(u) * r, d = Math.sin(u) * r * DEPTH;
      pos.push(x + c * Math.cos(t), y - c * Math.sin(t), z + d);
      if (i) { const p = (i - 1) * SIDES, q = i * SIDES, n = (s + 1) % SIDES; idx.push(p + s, q + s, p + n, p + n, q + s, q + n); }
    }
  });
  return { pos, idx };
}
function ball(cx, cy, cz, r, ws = 10, hs = 7) {
  const pos = [], idx = [];
  for (let j = 0; j <= hs; j++) for (let i = 0; i <= ws; i++) {
    const v = (j / hs) * Math.PI, u = (i / ws) * Math.PI * 2;
    pos.push(cx + r * Math.sin(v) * Math.cos(u), cy + r * Math.cos(v), cz + r * Math.sin(v) * Math.sin(u));
    if (j && i) { const a = (j - 1) * (ws + 1) + i - 1, b = j * (ws + 1) + i - 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  return { pos, idx };
}
/** The fur band: a lumpy torus round the brim. */
function band() {
  const [cx, cy, cz, r] = SANTA_HAT_SPINE[0], M = 22, N = 8, pos = [], idx = [];
  for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) {
    const u = (i / M) * Math.PI * 2, v = (j / N) * Math.PI * 2, t = 0.021 + (i % 2) * 0.0025, R = r + Math.cos(v) * t;
    pos.push(cx + Math.cos(u) * R, cy + Math.sin(v) * t * 1.15, cz + Math.sin(u) * R * DEPTH);
    const a = i * N + j, b = i * N + ((j + 1) % N), c = ((i + 1) % M) * N + j, d = ((i + 1) % M) * N + ((j + 1) % N);
    idx.push(a, b, c, c, b, d);
  }
  return { pos, idx };
}

export function santaHat(nodeName = 'SantaHat') {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const mesh = doc.createMesh(nodeName);
  const tip = SANTA_HAT_SPINE.at(-1);
  for (const [name, color, parts] of [['Red', RED, [sweep()]], ['Fur', WHITE, [band(), ball(tip[0] + 0.004, tip[1] - 0.028, tip[2], 0.036)]]]) {
    const pos = [], idx = [];
    for (const p of parts) { const base = pos.length / 3; pos.push(...p.pos); idx.push(...p.idx.map((i) => i + base)); }
    mesh.addPrimitive(doc.createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(idx)).setBuffer(buffer))
      .setMaterial(doc.createMaterial(name).setBaseColorFactor([...color, 1])));
  }
  doc.createScene().addChild(doc.createNode(nodeName).setMesh(mesh));
  return doc;
}
