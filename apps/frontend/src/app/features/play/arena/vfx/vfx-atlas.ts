/**
 * The 32 px tiles of vfx-recipes.ts, drawn once on a canvas: white shapes (tinted by the quad's
 * colour) with hard, posterised edges, and a few pictures in their own colours (icons, bottle).
 * No image files: nothing to download, nothing to license.
 */
import { VFX_TILES, type VfxTile } from './vfx-recipes';

export const ATLAS_TILE_PX = 32;
export const ATLAS_COLUMNS = 8;
export const ATLAS_ROWS = Math.ceil(VFX_TILES.length / ATLAS_COLUMNS);
export const tileIndex: Readonly<Record<VfxTile, number>> = Object.fromEntries(VFX_TILES.map((t, i) => [t, i])) as Record<VfxTile, number>;

type Ctx = CanvasRenderingContext2D;
const W = '#ffffff', G = '#b9b9b9', D = '#6f6f6f', K = '#1c1420';
const poly = (g: Ctx, color: string, ...p: number[]) => { g.fillStyle = color; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
const disc = (g: Ctx, color: string, x: number, y: number, r: number) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const line = (g: Ctx, color: string, width: number, ...p: number[]) => { g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
const radial = (g: Ctx, stops: Array<[number, number]>, r = 16) => { const grad = g.createRadialGradient(16, 16, 0, 16, 16, r); for (const [at, a] of stops) grad.addColorStop(at, `rgba(255,255,255,${a})`); g.fillStyle = grad; g.fillRect(0, 0, 32, 32); };
const star = (g: Ctx, color: string, n: number, outer: number, inner: number, turn = -Math.PI / 2) => { const p: number[] = []; for (let i = 0; i < n * 2; i++) { const a = turn + (i / (n * 2)) * Math.PI * 2, r = i % 2 ? inner : outer; p.push(16 + Math.cos(a) * r, 16 + Math.sin(a) * r); } poly(g, color, ...p); };

/** Every picture points right (+x) when it has a direction, and stands upright otherwise. */
const DRAW: Record<VfxTile, (g: Ctx) => void> = {
  glow: (g) => radial(g, [[0, 1], [0.3, 0.75], [0.6, 0.35], [1, 0]]),
  spark: (g) => { star(g, W, 4, 15, 3.2); disc(g, W, 16, 16, 4); },
  ember: (g) => poly(g, W, 16, 5, 27, 16, 16, 27, 5, 16),
  flame: (g) => { poly(g, G, 16, 1, 21, 9, 25, 13, 26, 21, 22, 28, 16, 31, 10, 28, 6, 21, 8, 14, 12, 11); poly(g, W, 16, 11, 20, 18, 21, 24, 16, 29, 11, 24, 12, 18); },
  drop: (g) => { poly(g, W, 16, 3, 23, 16, 9, 16); disc(g, W, 16, 20, 8); disc(g, G, 18, 22, 4); },
  bubble: (g) => { disc(g, 'rgba(255,255,255,0.45)', 16, 16, 12); g.strokeStyle = W; g.lineWidth = 3; g.beginPath(); g.arc(16, 16, 12, 0, 7); g.stroke(); disc(g, W, 12, 11, 3); },
  puff: (g) => { disc(g, G, 11, 19, 8); disc(g, G, 21, 20, 8); disc(g, W, 16, 13, 9); disc(g, W, 10, 17, 5); },
  shard: (g) => { poly(g, W, 31, 16, 14, 8, 2, 14, 8, 21, 16, 24); poly(g, G, 31, 16, 8, 21, 16, 24); },
  leaf: (g) => { poly(g, W, 3, 27, 5, 14, 14, 6, 28, 4, 26, 17, 18, 26); line(g, D, 2, 4, 28, 22, 10); },
  ring: (g) => { g.strokeStyle = W; g.lineWidth = 2.6; g.beginPath(); g.arc(16, 16, 14, 0, 7); g.stroke(); },
  slash: (g) => { g.fillStyle = W; g.beginPath(); g.moveTo(0, 20); g.quadraticCurveTo(16, 1, 32, 20); g.quadraticCurveTo(16, 11, 0, 20); g.fill(); },
  beam: (g) => { const grad = g.createLinearGradient(0, 0, 0, 32); grad.addColorStop(0, 'rgba(255,255,255,0)'); grad.addColorStop(0.3, 'rgba(255,255,255,0.7)'); grad.addColorStop(0.5, 'rgba(255,255,255,1)'); grad.addColorStop(0.7, 'rgba(255,255,255,0.7)'); grad.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grad; g.fillRect(0, 0, 32, 32); },
  rock: (g) => { poly(g, G, 4, 20, 7, 8, 17, 3, 28, 9, 29, 22, 19, 29, 8, 27); poly(g, W, 7, 8, 17, 3, 28, 9, 17, 14); poly(g, D, 17, 14, 29, 22, 19, 29); },
  bolt: (g) => { poly(g, W, 0, 13, 32, 13, 32, 19, 0, 19); },
  bottle: (g) => { disc(g, K, 16, 20, 11.5); poly(g, K, 10, 0, 22, 0, 22, 12, 10, 12); poly(g, D, 12, 2, 20, 2, 20, 6, 12, 6); poly(g, G, 13, 7, 19, 7, 19, 13, 13, 13); disc(g, G, 16, 20, 9); disc(g, W, 16, 22, 7); disc(g, W, 12, 16, 2.4); },
  hand: (g) => { poly(g, W, 4, 11, 16, 9, 29, 8, 30, 11, 20, 13, 30, 14, 30, 17, 20, 18, 28, 20, 27, 23, 18, 22, 12, 24, 4, 21); line(g, W, 4, 12, 11, 18, 4); line(g, G, 1.5, 4, 12, 4, 20); },
  pouch: (g) => { disc(g, W, 16, 20, 10); poly(g, G, 10, 4, 22, 4, 19, 11, 13, 11); line(g, D, 2.5, 11, 11, 21, 11); disc(g, '#ffe27a', 16, 20, 3.5); },
  spear: (g) => { line(g, G, 3, 0, 16, 22, 16); poly(g, W, 20, 9, 32, 16, 20, 23, 23, 16); },
  dagger: (g) => { poly(g, W, 12, 12, 32, 16, 12, 20); poly(g, D, 10, 7, 13, 7, 13, 25, 10, 25); line(g, '#8a5a2b', 4, 2, 16, 9, 16); },
  stinger: (g) => { poly(g, W, 2, 12, 32, 16, 2, 20, 6, 16); },
  web: (g) => { for (const p of [[0, 8, 32, 24], [0, 24, 32, 8], [16, 0, 16, 32], [0, 16, 32, 16]]) line(g, W, 2, ...p); for (const r of [6, 12]) { const q: number[] = []; for (let i = 0; i <= 8; i++) q.push(16 + Math.cos(i * 0.785) * r, 16 + Math.sin(i * 0.785) * r); line(g, W, 1.8, ...q); } },
  plate: (g) => { poly(g, G, 16, 2, 28, 9, 28, 23, 16, 30, 4, 23, 4, 9); poly(g, W, 16, 6, 24, 11, 24, 16, 8, 16, 8, 11); },
  rune: (g) => { line(g, W, 4, 10, 29, 10, 3, 23, 11, 10, 18); line(g, W, 4, 15, 16, 24, 28); },
  fairy: (g) => { for (const x of [8, 24]) { disc(g, 'rgba(190,235,255,0.9)', x, 11, 7); disc(g, 'rgba(190,235,255,0.75)', x, 21, 5); } disc(g, '#ffe9c9', 16, 10, 4.5); poly(g, '#ffd84d', 16, 12, 21, 27, 11, 27); },
  claw: (g) => { for (const y of [4, 13, 22]) { g.fillStyle = W; g.beginPath(); g.moveTo(1, y + 7); g.quadraticCurveTo(16, y - 5, 31, y + 5); g.quadraticCurveTo(16, y + 1, 1, y + 7); g.fill(); } },
  disarm: (g) => { disc(g, 'rgba(20,14,24,0.85)', 16, 16, 15.5); line(g, '#e8eef5', 5, 8, 24, 14, 18); line(g, '#e8eef5', 5, 19, 12, 25, 6); line(g, '#a3693a', 4, 5, 20, 12, 27); line(g, '#ff4d4d', 3, 13, 9, 17, 15, 14, 19, 20, 23); },
  silence: (g) => { poly(g, '#f3ecd8', 3, 5, 29, 5, 29, 21, 17, 21, 10, 29, 10, 21, 3, 21); for (const x of [9, 16, 23]) disc(g, K, x, 13, 2); line(g, '#ff3b3b', 4, 5, 27, 27, 2); },
  shield: (g) => { poly(g, K, 16, 1, 30, 6, 28, 20, 16, 31, 4, 20, 2, 6); poly(g, '#ffd84d', 16, 4, 27, 8, 25, 19, 16, 28, 7, 19, 5, 8); poly(g, '#c8402f', 16, 8, 23, 10, 22, 18, 16, 23, 10, 18, 9, 10); },
  mud: (g) => { disc(g, G, 9, 20, 8); disc(g, W, 18, 15, 9); disc(g, G, 25, 21, 7); disc(g, W, 14, 22, 8); },
  cell: (g) => { g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(1, 1, 30, 30); g.strokeStyle = W; g.lineWidth = 2; g.strokeRect(1, 1, 30, 30); },
  star: (g) => { star(g, '#7a5200', 5, 16, 7.5); star(g, W, 5, 12.5, 5.5); },
  crack: (g) => { for (const p of [[16, 16, 8, 11, 2, 12], [16, 16, 11, 24, 12, 31], [16, 16, 22, 21, 31, 22], [16, 16, 20, 8, 27, 2], [16, 16, 14, 7, 8, 1], [22, 21, 25, 30], [8, 11, 4, 4]]) line(g, W, 3, ...p); },
  shell: (g) => { radial(g, [[0, 0.1], [0.65, 0.22], [0.86, 0.5], [0.95, 1], [1, 0]]); g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.ellipse(10, 9, 4, 2, -0.8, 0, 7); g.fill(); },
  root: (g) => { for (const p of [[3, 31, 8, 20, 5, 12], [12, 31, 13, 18, 19, 8, 16, 2], [22, 31, 21, 20, 27, 12], [29, 31, 26, 24]]) line(g, '#8a5a2b', 4, ...p); for (const [x, y] of [[5, 11], [16, 4], [27, 11], [12, 18], [24, 20]]) disc(g, W, x, y, 3.5); },
  wisp: (g) => { radial(g, [[0, 1], [0.45, 0.9], [0.7, 0.45], [1, 0]]); disc(g, W, 16, 16, 7.5); },
  bomb: (g) => { line(g, G, 2, 16, 8, 18, 3, 23, 2); disc(g, K, 16, 19, 12); disc(g, G, 16, 19, 10.5); disc(g, W, 12, 15, 3.2); poly(g, D, 12, 5, 20, 5, 20, 9, 12, 9); },
  // Two roots out of the ground that cross and curl, thinner towards the tip.
  vine: (g) => {
    const climb = (dark: string, lit: string, at: (t: number) => [number, number]) => {
      for (const [color, grow, shift] of [[dark, 0.9, 0], [lit, -0.3, -0.5]] as const)
        for (let t = 0; t <= 1; t += 0.02) { const [x, y] = at(t); disc(g, color, x + shift, y, Math.max(0.5, 1.9 * (1 - t) + 0.8 + grow)); }
    };
    climb('#3d2412', '#8a5a2b', (t) => [5 + 19 * t + 3 * Math.sin(t * 7), 32 - 25 * t + (t > 0.8 ? 14 * (t - 0.8) : 0)]);
    climb('#4a2c16', '#a87438', (t) => [27 - 19 * t - 3 * Math.sin(t * 7), 32 - 20 * t + (t > 0.8 ? 14 * (t - 0.8) : 0)]);
    poly(g, '#6fbf3f', 24, 8, 27, 3, 31, 3, 29, 8); poly(g, '#4f9a30', 7, 12, 2, 10, 1, 6, 6, 7);
  },
  // A hunter's sight, red on a dark rim so it reads over any map.
  mark: (g) => {
    for (const [color, wide] of [[K, 5.6], ['#ff3040', 2.8]] as const) {
      g.strokeStyle = color; g.lineWidth = wide; g.beginPath(); g.arc(16, 16, 10.5, 0, 7); g.stroke();
      for (const p of [[16, 3, 16, 9], [16, 23, 16, 29], [3, 16, 9, 16], [23, 16, 29, 16]]) line(g, color, wide, ...p);
    }
    disc(g, K, 16, 16, 3.6); disc(g, '#ffd9d9', 16, 16, 2.2);
  },
  // The four swollen veins of a comic's anger.
  anger: (g) => {
    for (const [color, wide] of [[K, 7.5], ['#ff4a1f', 4.2]] as const) for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      g.strokeStyle = color; g.lineWidth = wide; g.lineCap = 'round'; g.beginPath(); g.moveTo(16 + x * 4, 16 + y * 12); g.quadraticCurveTo(16 + x * 4, 16 + y * 4, 16 + x * 12, 16 + y * 4); g.stroke();
    }
  },
};

/** Alpha in a handful of steps: soft gradients become bands, edges become pixels. */
const LEVELS = 5;
export function drawAtlas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLUMNS * ATLAS_TILE_PX; canvas.height = ATLAS_ROWS * ATLAS_TILE_PX;
  const out = canvas.getContext('2d')!;
  const tile = document.createElement('canvas'); tile.width = tile.height = ATLAS_TILE_PX;
  const g = tile.getContext('2d', { willReadFrequently: true })!;
  VFX_TILES.forEach((name, i) => {
    g.clearRect(0, 0, 32, 32);
    g.save(); g.beginPath(); g.rect(0, 0, 32, 32); g.clip();
    DRAW[name](g);
    g.restore();
    const image = g.getImageData(0, 0, 32, 32);
    for (let p = 3; p < image.data.length; p += 4) image.data[p] = Math.round((Math.round((image.data[p] / 255) * LEVELS) / LEVELS) * 255);
    out.putImageData(image, (i % ATLAS_COLUMNS) * ATLAS_TILE_PX, Math.floor(i / ATLAS_COLUMNS) * ATLAS_TILE_PX);
  });
  return canvas;
}
