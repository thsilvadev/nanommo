/**
 * The stadium's textures, painted on canvases when the scene is created (seeded, nothing to download).
 * Every painter covers a square of the given side; the geometry's UVs count those squares.
 */
import * as THREE from 'three';
import { RING_EDGE_M, RING_MARGIN_M, RING_SLABS, stadiumRandom } from './stadium-layout';

type Random = () => number;

function canvas(width: number, height: number): CanvasRenderingContext2D {
  const element = document.createElement('canvas');
  element.width = width; element.height = height;
  return element.getContext('2d')!;
}

function texture(ctx: CanvasRenderingContext2D, anisotropy: number, tiling = true): THREE.CanvasTexture {
  const map = new THREE.CanvasTexture(ctx.canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;
  if (tiling) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

/** Fine light and dark grain over the whole canvas. */
function grain(ctx: CanvasRenderingContext2D, random: Random, strength: number): void {
  const tile = canvas(256, 256);
  const image = tile.createImageData(256, 256);
  for (let i = 0; i < image.data.length; i += 4) {
    const light = random() > 0.5 ? 255 : 0;
    image.data.set([light, light, light, random() * strength * 255], i);
  }
  tile.putImageData(image, 0, 0);
  ctx.fillStyle = ctx.createPattern(tile.canvas, 'repeat')!;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

function blotch(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, rgb: string, alpha: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, `rgba(${rgb},${alpha})`); g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

/** A crack: a jagged line that thins out, dark with a lit lower lip, sometimes forking. */
function crack(ctx: CanvasRenderingContext2D, random: Random, x: number, y: number, angle: number, length: number, width: number): void {
  const steps = Math.max(3, Math.round(length / 14));
  for (let i = 0; i < steps; i++) {
    const turn = angle + (random() - 0.5) * 1.5, step = length / steps;
    const nx = x + Math.cos(turn) * step, ny = y + Math.sin(turn) * step;
    const w = width * (1 - (i / steps) * 0.8);
    for (const [color, shift, line] of [['rgba(255,252,240,.5)', w * 0.8, w], ['rgba(52,46,38,.85)', 0, w]] as const) {
      ctx.strokeStyle = color; ctx.lineWidth = line; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y + shift); ctx.lineTo(nx, ny + shift); ctx.stroke();
    }
    if (random() < 0.12 && length > 60) crack(ctx, random, nx, ny, angle + (random() > 0.5 ? 0.9 : -0.9), length * 0.4, w * 0.7);
    x = nx; y = ny;
  }
}

/** How worn the ring's floor is, whatever its size: cracks, chipped joint corners, worn patches and grime at the rim. */
export const RING_WEAR = { cracks: 46, chips: 42, worn: 70, grime: 120 } as const;

/**
 * Where the slabs lie in a ring picture `size` px wide: from `from` to `to` on both axes, the plain margin round them,
 * and the RING_SLABS + 1 joints (the first and last on the battle grid's edge).
 */
export function ringSlabArea(size: number): { from: number; to: number; slab: number; joints: number[] } {
  const from = (size * RING_MARGIN_M) / (2 * RING_EDGE_M), to = size - from, slab = (to - from) / RING_SLABS;
  return { from, to, slab, joints: Array.from({ length: RING_SLABS + 1 }, (_, i) => from + i * slab) };
}

/**
 * The ring's floor, one picture for the whole of it: pale slabs, dark joints, cracks, a worn band across the middle,
 * and past the grid's last joint a plain strip of the same stone up to the curb.
 */
export function ringTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 2048, random = stadiumRandom(0x51ab);
  const { from, to, slab, joints } = ringSlabArea(size), span = to - from;
  const ctx = canvas(size, size);
  // The margin: the slabs' stone, a touch darker, no joints.
  ctx.fillStyle = 'hsl(45 11% 77%)';
  ctx.fillRect(0, 0, size, size);
  for (let row = 0; row < RING_SLABS; row++) for (let column = 0; column < RING_SLABS; column++) {
    const x = from + column * slab, y = from + row * slab, l = 76 + random() * 8;
    ctx.fillStyle = `hsl(${42 + random() * 8} ${9 + random() * 6}% ${l}%)`;
    ctx.fillRect(x, y, slab + 1, slab + 1);
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, slab, slab); ctx.clip();
    for (let i = 0; i < 5; i++) blotch(ctx, x + random() * slab, y + random() * slab, slab * (0.2 + random() * 0.5), random() > 0.45 ? '120,112,92' : '255,252,240', 0.1 + random() * 0.16);
    ctx.restore();
  }
  // Worn slabs: pale plaster showing where fights have chipped the surface, mostly along one band.
  for (let i = 0; i < RING_WEAR.worn; i++) {
    const x = from + random() * span, y = i < 48 ? from + span * (0.3 + 0.11 * random()) : from + random() * span;
    const w = 12 + random() * 46, h = 5 + random() * 12;
    ctx.fillStyle = `rgba(250,247,236,${0.35 + random() * 0.4})`;
    ctx.beginPath();
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2, r = 0.6 + random() * 0.5;
      ctx.lineTo(x + Math.cos(a) * w * r, y + Math.sin(a) * h * r);
    }
    ctx.closePath(); ctx.fill();
  }
  // Joints: a dark groove with a lit edge, only across the slabs; corners chipped off here and there.
  for (const at of joints) {
    for (const [color, shift, line] of [['rgba(255,253,244,.55)', 4, 3], ['rgba(74,68,56,.9)', 0, 5]] as const) {
      ctx.strokeStyle = color; ctx.lineWidth = line;
      ctx.beginPath(); ctx.moveTo(at + shift, from); ctx.lineTo(at + shift, to); ctx.moveTo(from, at + shift); ctx.lineTo(to, at + shift); ctx.stroke();
    }
  }
  for (let i = 0; i < RING_WEAR.chips; i++) {
    const x = joints[Math.floor(random() * joints.length)], y = joints[Math.floor(random() * joints.length)], r = 6 + random() * 15;
    ctx.fillStyle = 'rgba(88,80,66,.85)';
    ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x, y - r * random()); ctx.lineTo(x + r, y); ctx.lineTo(x + r * 0.2, y + r); ctx.closePath(); ctx.fill();
  }
  for (let i = 0; i < RING_WEAR.cracks; i++) crack(ctx, random, from + random() * span, i < 26 ? from + span * (0.28 + 0.16 * random()) : from + random() * span, random() * Math.PI * 2, 40 + random() * 150, 2 + random() * 2.5);
  // Grime gathers at the rim.
  for (let i = 0; i < RING_WEAR.grime; i++) {
    const along = random() * size, side = Math.floor(random() * 4), in_ = random() * 34;
    const [x, y] = side === 0 ? [along, in_] : side === 1 ? [along, size - in_] : side === 2 ? [in_, along] : [size - in_, along];
    blotch(ctx, x, y, 30 + random() * 70, '96,98,66', 0.1 + random() * 0.14);
  }
  grain(ctx, random, 0.09);
  return texture(ctx, anisotropy, false);
}

/** Short bright grass seen from above: 6 m a side. */
export const LAWN_TILE_M = 6;
export function lawnTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512, random = stadiumRandom(0x9a55);
  const ctx = canvas(size, size);
  ctx.fillStyle = '#58b83c'; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    const x = random() * size, y = random() * size, length = 5 + random() * 9, lean = (random() - 0.5) * 6;
    ctx.strokeStyle = `hsla(${100 + random() * 18} ${52 + random() * 16}% ${32 + random() * 26}% / .55)`;
    ctx.lineWidth = 1 + random() * 1.4;
    // Wrapped copies: no seam between tiles.
    for (const ox of [0, x > size - 12 ? -size : 0]) for (const oy of [0, y < 16 ? size : 0]) {
      ctx.beginPath(); ctx.moveTo(x + ox, y + oy); ctx.lineTo(x + ox + lean, y + oy - length); ctx.stroke();
    }
  }
  return texture(ctx, anisotropy);
}

/** Weathered cut stone (the ring's side, steps, path): 2.4 m a side. */
export const STONE_TILE_M = 2.4;
export function stoneTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256, random = stadiumRandom(0x570e);
  const ctx = canvas(size, size);
  ctx.fillStyle = '#f2efe6'; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 26; i++) blotch(ctx, random() * size, random() * size, 16 + random() * 50, random() > 0.5 ? '150,140,116' : '255,255,250', 0.14);
  for (let i = 0; i < 14; i++) {
    // Rain streaks down the faces.
    const x = random() * size, w = 2 + random() * 7;
    const g = ctx.createLinearGradient(0, 0, 0, size * (0.4 + random() * 0.6));
    g.addColorStop(0, 'rgba(120,108,80,.15)'); g.addColorStop(1, 'rgba(104,98,78,0)');
    ctx.fillStyle = g; ctx.fillRect(x, 0, w, size);
  }
  grain(ctx, random, 0.07);
  return texture(ctx, anisotropy);
}

/** Orange brickwork with pale joints: 2 m a side. */
export const BRICK_TILE_M = 2;
export function brickTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512, courses = 10, bricks = 5, random = stadiumRandom(0xb21c);
  const ctx = canvas(size, size), w = size / bricks, h = size / courses;
  ctx.fillStyle = '#e2b48c'; ctx.fillRect(0, 0, size, size);
  for (let row = 0; row < courses; row++) for (let i = -1; i < bricks; i++) {
    // The brick cut by the tile's edge is drawn on both sides in one colour.
    const edge = row % 2 === 1 && (i === -1 || i === bricks - 1);
    const tone = stadiumRandom(0xb21c + row * 31 + (edge ? 99 : i));
    ctx.fillStyle = `hsl(${15 + tone() * 7} ${62 + tone() * 12}% ${49 + tone() * 11}%)`;
    const x = i * w + (row % 2) * (w / 2);
    ctx.fillRect(x + 3, row * h + 3, w - 6, h - 6);
    ctx.fillStyle = 'rgba(255,214,170,.28)'; ctx.fillRect(x + 3, row * h + 3, w - 6, 4);
    ctx.fillStyle = 'rgba(90,30,12,.28)'; ctx.fillRect(x + 3, row * h + h - 8, w - 6, 5);
  }
  grain(ctx, random, 0.08);
  return texture(ctx, anisotropy);
}

/** Golden thatch, its straws running down the slope (v): 4 m a side. */
export const THATCH_TILE_M = 4;
export function thatchTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512, random = stadiumRandom(0x7a7c);
  const ctx = canvas(size, size);
  ctx.fillStyle = '#e0a648'; ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 5200; i++) {
    const x = random() * size, y = random() * size, length = 40 + random() * 120, lean = (random() - 0.5) * 8;
    ctx.strokeStyle = `hsla(${32 + random() * 12} ${62 + random() * 20}% ${30 + random() * 46}% / .5)`;
    ctx.lineWidth = 0.8 + random() * 2;
    for (const oy of [0, y + length > size ? -size : 0]) { ctx.beginPath(); ctx.moveTo(x, y + oy); ctx.lineTo(x + lean, y + oy + length); ctx.stroke(); }
  }
  return texture(ctx, anisotropy);
}

/** The board over the hall: the game's name in heavy ink on weathered white. */
export function signTexture(anisotropy: number): THREE.CanvasTexture {
  const width = 1024, height = 208, random = stadiumRandom(0x5167);
  const ctx = canvas(width, height);
  ctx.fillStyle = '#f3efe4'; ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 40; i++) blotch(ctx, random() * width, random() * height, 20 + random() * 90, '150,132,104', 0.12);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 150px Georgia, "Times New Roman", serif';
  ctx.lineJoin = 'round'; ctx.strokeStyle = ctx.fillStyle = '#20191d'; ctx.lineWidth = 9;
  ctx.strokeText('IDLE LORDS', width / 2, height / 2 + 8, width - 90);
  ctx.fillText('IDLE LORDS', width / 2, height / 2 + 8, width - 90);
  // Dry brush: the ink breaks up in thin scratches.
  for (let i = 0; i < 60; i++) {
    ctx.strokeStyle = `rgba(243,239,228,${0.25 + random() * 0.4})`; ctx.lineWidth = 0.8 + random() * 1.6;
    const x = random() * width, y = random() * height;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 20 + random() * 60, y + (random() - 0.5) * 12); ctx.stroke();
  }
  return texture(ctx, anisotropy, false);
}

/** The gate's medallion: crossed swords on red. */
export function emblemTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256, ctx = canvas(size, size);
  ctx.fillStyle = '#f5f1e6'; ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#c62f24'; ctx.beginPath(); ctx.arc(size / 2, size / 2, 108, 0, Math.PI * 2); ctx.fill();
  for (const side of [1, -1]) {
    ctx.save();
    ctx.translate(size / 2, size / 2); ctx.rotate((side * Math.PI) / 4);
    ctx.fillStyle = '#fbf7ea';
    ctx.beginPath(); ctx.moveTo(-9, 40); ctx.lineTo(-9, -74); ctx.lineTo(0, -92); ctx.lineTo(9, -74); ctx.lineTo(9, 40); ctx.closePath(); ctx.fill();
    ctx.fillRect(-27, 40, 54, 11); ctx.fillRect(-6, 51, 12, 30);
    ctx.restore();
  }
  return texture(ctx, anisotropy, false);
}
