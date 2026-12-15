/**
 * Paved squares and dirt paths over a town's ground (`TownSceneDef.ground.square` / `.paths`): visual only.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Mulberry32, type TownSceneDef } from '@nanommo/shared';

type Square = NonNullable<TownSceneDef['ground']['square']>;
type Paths = NonNullable<TownSceneDef['ground']['paths']>;
type Paved = NonNullable<TownSceneDef['ground']['paved']>;

/** Herringbone canvas: this many cells (a block is 2×1 cells) per side; a multiple of 4 keeps it tileable. */
const HERRINGBONE_CELLS = 32;
const HERRINGBONE_PX = 512;
/** One cell on the ground (m): a block is 0.4 m × 0.2 m. */
const HERRINGBONE_CELL_M = 0.2;
export const HERRINGBONE_TILE_M = HERRINGBONE_CELLS * HERRINGBONE_CELL_M;
const SQUARE_Y = 0.02;
const PATH_Y = 0.015;

const shade = (hex: string, k: number) => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;

/**
 * 512² tileable herringbone canvas: blocks 2:1, tones picked per block by Mulberry32(seed), 1px joints
 * darker by ~12%, subtle per-block noise. Cell (x, y) by d = (x - y) mod 4: d 0 starts a horizontal block
 * over d 0..1, d 3 a vertical one over (x, y) and (x, y + 1) (d 2): the classic staircase, period 4.
 */
export function herringboneTexture(tones: [string, string, string], seed: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = HERRINGBONE_PX;
  const ctx = canvas.getContext('2d')!;
  const n = HERRINGBONE_CELLS;
  const px = HERRINGBONE_PX / n;
  const rng = new Mulberry32(`herringbone:${seed}`);
  const joint = shade(tones[1], 0.88);
  ctx.fillStyle = joint;
  ctx.fillRect(0, 0, HERRINGBONE_PX, HERRINGBONE_PX);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = (((x - y) % 4) + 4) % 4;
    if (d !== 0 && d !== 3) continue;
    const w = d === 0 ? 2 : 1, h = d === 0 ? 1 : 2;
    const tone = tones[Math.floor(rng.next() * tones.length)];
    const lift = 0.96 + rng.next() * 0.08;
    const specks = Array.from({ length: 6 }, () => [rng.next(), rng.next(), rng.next()] as const);
    // A block crossing the canvas edge is drawn on both sides, so the texture tiles.
    for (const ox of x + w > n ? [0, -n] : [0]) for (const oy of y + h > n ? [0, -n] : [0]) {
      const bx = (x + ox) * px, by = (y + oy) * px;
      ctx.fillStyle = shade(tone, lift);
      ctx.fillRect(bx + 1, by + 1, w * px - 1, h * px - 1);
      for (const [u, v, a] of specks) {
        ctx.fillStyle = a < 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(90,70,40,0.10)';
        ctx.fillRect(bx + 2 + u * (w * px - 5), by + 2 + v * (h * px - 5), 2, 2);
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

/** Cobble canvas: 16 rows of stones (running bond), 512 px for COBBLE_TILE_M on the ground (a stone ≈ 0.25 m tall). */
const COBBLE_PX = 512;
const COBBLE_ROWS = 16;
export const COBBLE_TILE_M = 4;

/**
 * 512² tileable cobblestone canvas: rows of rounded stones of uneven widths, each row ending exactly on
 * the canvas edge (so it tiles), tones picked by Mulberry32(seed), darker joints, a highlight on each stone.
 */
export function cobbleTexture(tones: [string, string, string], seed: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = COBBLE_PX;
  const ctx = canvas.getContext('2d')!;
  const rng = new Mulberry32(`cobble:${seed}`);
  ctx.fillStyle = shade(tones[2], 0.78);
  ctx.fillRect(0, 0, COBBLE_PX, COBBLE_PX);
  const rowH = COBBLE_PX / COBBLE_ROWS;
  for (let row = 0; row < COBBLE_ROWS; row++) {
    // Stone widths 26..50 px; the last one takes what is left (never under 20 px: merged into its neighbour).
    const widths: number[] = [];
    let left = COBBLE_PX;
    while (left > 0) {
      let w = 26 + Math.floor(rng.next() * 25);
      if (left - w < 20) w = left;
      widths.push(w);
      left -= w;
    }
    // Running bond: every row starts at its own offset, drawn twice across the edge so it wraps.
    let x = Math.floor(rng.next() * COBBLE_PX);
    for (const w of widths) {
      const tone = tones[Math.floor(rng.next() * tones.length)];
      const lift = 0.93 + rng.next() * 0.12;
      const inset = 1.5 + rng.next() * 1.5;
      for (const ox of [0, -COBBLE_PX]) {
        const bx = x + ox + inset, by = row * rowH + inset, bw = w - 2 * inset, bh = rowH - 2 * inset;
        if (bx + bw < 0 || bx > COBBLE_PX) continue;
        ctx.fillStyle = shade(tone, lift);
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 6);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.beginPath();
        ctx.roundRect(bx + 2, by + 2, bw * 0.6, bh * 0.35, 4);
        ctx.fill();
        ctx.fillStyle = 'rgba(60,45,30,0.10)';
        ctx.fillRect(bx + 2, by + bh * 0.72, bw - 4, bh * 0.22);
      }
      x = (x + w) % COBBLE_PX;
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

const PAVED_Y = 0.02;

/**
 * Paved polygons over the ground: one mesh per pattern + tones (every polygon of that look merged), each
 * polygon triangulated (THREE.ShapeUtils), facing up, with world-space UVs (overlapping polygons of one look
 * draw the same pixels, so avenue, street and plaza overlap without seams). Its textures take the renderer's
 * anisotropy (the caller collects `textures`).
 */
export function buildPaved(paved: Paved): { group: THREE.Group; textures: THREE.Texture[]; dispose(): void } {
  const group = new THREE.Group();
  group.name = 'town-paved';
  const byLook = new Map<string, Paved>();
  for (const p of paved) {
    const key = `${p.pattern}|${p.tones.join(',')}`;
    const list = byLook.get(key);
    if (list) list.push(p); else byLook.set(key, [p]);
  }
  const textures: THREE.Texture[] = [];
  const owned: Array<{ dispose(): void }> = [];
  let layer = 0;
  for (const [key, list] of byLook) {
    const first = list[0];
    const herring = first.pattern === 'herringbone';
    const tile = herring ? HERRINGBONE_TILE_M : COBBLE_TILE_M;
    const positions: number[] = [], uvs: number[] = [], normals: number[] = [];
    for (const { poly } of list) {
      const contour = poly.map(([x, z]) => new THREE.Vector2(x, z));
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, [])) {
        // Wind each triangle to face +y: (b - a) × (c - a) must point up.
        const [pa, pb, pc] = [poly[a], poly[b], poly[c]];
        const up = (pb[1] - pa[1]) * (pc[0] - pa[0]) - (pb[0] - pa[0]) * (pc[1] - pa[1]) > 0;
        for (const [x, z] of up ? [pa, pb, pc] : [pa, pc, pb]) {
          positions.push(x, PAVED_Y, z);
          uvs.push(x / tile, z / tile);
          normals.push(0, 1, 0);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    const map = herring ? herringboneTexture(first.tones, key) : cobbleTexture(first.tones, key);
    const material = new THREE.MeshStandardMaterial({
      map, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4 - layer, polygonOffsetUnits: -4 - layer,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.userData['noShadow'] = true;
    mesh.name = `town-paved:${first.pattern}`;
    group.add(mesh);
    textures.push(map);
    owned.push(geometry, material, map);
    layer++;
  }
  return { group, textures, dispose: () => { for (const item of owned) item.dispose(); } };
}

/** Plane at y=0.02, polygonOffset, rotated by `rot`, UV repeat so one block ≈ 0.4 m × 0.2 m, receives shadow. */
export function buildSquare(square: Square): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(square.side, square.side);
  geometry.rotateX(-Math.PI / 2);
  const map = herringboneTexture(square.tones, `${square.cx},${square.cz}`);
  map.repeat.set(square.side / HERRINGBONE_TILE_M, square.side / HERRINGBONE_TILE_M);
  const material = new THREE.MeshStandardMaterial({
    map, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(square.cx, SQUARE_Y, square.cz);
  // Same convention as obstacles: three's rotation.y = +rot.
  mesh.rotation.y = (square.rot * Math.PI) / 180;
  mesh.receiveShadow = true;
  mesh.userData['noShadow'] = true;
  mesh.name = 'town-square';
  return mesh;
}

/**
 * The square's stone curb (meio-fio): low blocks round its border, the outer face flush with the paving's edge,
 * open for `gap` metres at each edge's midpoint where the paths come in. One merged mesh with flat shading;
 * null when the square has no curb. Visual only: characters step over it (TownNav never sees it).
 */
export function buildSquareCurb(square: Square): THREE.Mesh | null {
  const curb = square.curb;
  if (!curb) return null;
  const half = square.side / 2;
  const run = (half - curb.gap / 2);
  const parts: THREE.BufferGeometry[] = [];
  // Per side: two runs from the corners towards the gap; corners are owned by the x-running sides.
  for (const side of [0, 1, 2, 3]) {
    const along = side % 2 === 0;
    const sign = side < 2 ? 1 : -1;
    for (const dir of [-1, 1]) {
      const length = along ? run : run - curb.width;
      if (length <= 0.05) continue;
      const g = new THREE.BoxGeometry(along ? length : curb.width, curb.height, along ? curb.width : length);
      const mid = (along ? half : half - curb.width) - length / 2;
      const inset = half - curb.width / 2;
      g.translate(along ? dir * mid : sign * inset, curb.height / 2, along ? sign * inset : dir * mid);
      parts.push(g);
    }
  }
  const merged = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  const material = new THREE.MeshStandardMaterial({ color: curb.color, roughness: 0.9, metalness: 0, flatShading: true });
  const mesh = new THREE.Mesh(merged, material);
  mesh.position.set(square.cx, 0, square.cz);
  mesh.rotation.y = (square.rot * Math.PI) / 180;
  mesh.receiveShadow = true;
  mesh.userData['noShadow'] = true;
  mesh.name = 'town-square-curb';
  return mesh;
}

/** Alpha across a path (u 0..1): soft edges, ragged by a little noise along it (v). */
function pathAlphaTexture(): THREE.CanvasTexture {
  const w = 64, h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(w, h);
  const rng = new Mulberry32('town:path-alpha');
  const ragged = Array.from({ length: h }, () => rng.next());
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const edge = 1 - Math.abs((i + 0.5) / w * 2 - 1);
    const soft = Math.max(0, Math.min(1, (edge - 0.05 - 0.12 * ragged[j]) / 0.35));
    const speck = rng.next() < 0.08 ? 0.75 : 1;
    const a = Math.round(soft * speck * 235);
    const k = (j * w + i) * 4;
    image.data[k] = image.data[k + 1] = image.data[k + 2] = a;
    image.data[k + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** Ribbon strips at y=0.015, soft edges via alpha gradient texture (one mesh for every path, vertex colours). */
export function buildPaths(paths: Paths): THREE.Mesh {
  const positions: number[] = [], uvs: number[] = [], colors: number[] = [], normals: number[] = [], index: number[] = [];
  const color = new THREE.Color();
  for (const path of paths) {
    const pts = path.points;
    if (pts.length < 2) continue;
    color.set(path.color);
    const base = positions.length / 3;
    let along = 0;
    for (let i = 0; i < pts.length; i++) {
      // Mitred joint: the average of the neighbouring segments' directions.
      const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
      let dx = next[0] - prev[0], dz = next[1] - prev[1];
      const len = Math.hypot(dx, dz) || 1;
      dx /= len; dz /= len;
      const half = path.width / 2;
      if (i > 0) along += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      // Left (u 0) and right (u 1) of the direction of travel.
      positions.push(pts[i][0] - dz * half, PATH_Y, pts[i][1] + dx * half, pts[i][0] + dz * half, PATH_Y, pts[i][1] - dx * half);
      uvs.push(0, along / path.width, 1, along / path.width);
      colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
      normals.push(0, 1, 0, 0, 1, 0);
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = base + i * 2;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  const alphaMap = pathAlphaTexture();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true, alphaMap, transparent: true, depthWrite: false, roughness: 1, metalness: 0,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const dispose = material.dispose.bind(material);
  material.dispose = () => { alphaMap.dispose(); dispose(); };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.userData['noShadow'] = true;
  mesh.name = 'town-paths';
  return mesh;
}
