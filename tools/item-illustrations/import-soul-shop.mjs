// Soul Shop sheet (4×4, any square size) → 16 WebPs for the Soul Shop page and donate modal.
//   node import-soul-shop.mjs [sheet.png] [--out ../../apps/frontend/public/assets/ui/soul-shop]
// Keeps every sizeable drawing in a cell (and its painted glow), drops the coloured speckle the
// generator scatters around them, trims, and writes a contact sheet for review.
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { clearHaze, findBlobs, looksHazy } from './lib/blobs.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
export const NAMES = [
  'pack-brl_5', 'pack-brl_10', 'pack-brl_25', 'pack-brl_50',
  'pack-brl_100', 'pack-brl_500', 'product-inventory', 'product-warehouse',
  'product-gambit', 'product-rename', 'product-stylist', 'token-hero',
  'sigil', 'banner-hoard', 'alt-gambit-map', 'alt-stylist-case',
];
const MIN_BLOB_SHARE = 0.015, ALPHA_FLOOR = 24, PAD = 6, MAX_SIDE = 512, QUALITY = 85;

/** Fringe: weak-alpha pixels of a hue the art never uses (pure red/magenta/saturated blue speck). */
export function isFringe(r, g, b, a) {
  if (a >= 160) return false;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max < 40) return false;
  const sat = (max - min) / max;
  if (sat < 0.6) return false;
  let hue;
  if (max === r) hue = (60 * ((g - b) / (max - min)) + 360) % 360;
  else if (max === g) hue = 60 * ((b - r) / (max - min)) + 120;
  else hue = 60 * ((r - g) / (max - min)) + 240;
  return hue >= 300 || hue <= 30 || (hue >= 215 && hue <= 245 && sat > 0.85);
}

export async function cropSheet(sheet, outDir) {
  const { data, info } = await sharp(sheet).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const rgba = new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);
  if (looksHazy(rgba, w, h)) clearHaze(rgba, w, h);
  for (let i = 0; i < w * h; i++) {
    const k = i * 4;
    if (isFringe(rgba[k], rgba[k + 1], rgba[k + 2], rgba[k + 3])) rgba[k + 3] = 0;
  }
  const cw = w / 4, ch = h / 4;
  mkdirSync(outDir, { recursive: true });
  const results = [];
  for (let cell = 0; cell < 16; cell++) {
    const x0 = Math.round((cell % 4) * cw), y0 = Math.round(Math.floor(cell / 4) * ch);
    const x1 = Math.round(((cell % 4) + 1) * cw), y1 = Math.round((Math.floor(cell / 4) + 1) * ch);
    const cwI = x1 - x0, chI = y1 - y0;
    const px = new Uint8ClampedArray(cwI * chI * 4);
    for (let y = 0; y < chI; y++) px.set(rgba.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x1) * 4), y * cwI * 4);
    const alpha = new Uint8Array(cwI * chI);
    for (let i = 0; i < alpha.length; i++) alpha[i] = px[i * 4 + 3];
    const blobs = findBlobs(alpha, cwI, chI, Math.round(cwI * chI * MIN_BLOB_SHARE), ALPHA_FLOOR);
    const keep = new Set(blobs.map((b) => b.label));
    let minX = cwI, minY = chI, maxX = -1, maxY = -1;
    for (let i = 0; i < alpha.length; i++) {
      if (!keep.has(blobs.labels[i])) { px[i * 4 + 3] = 0; continue; }
      const x = i % cwI, y = (i - x) / cwI;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    if (maxX < 0) throw new Error(`cell ${cell + 1} (${NAMES[cell]}) is empty after cleaning`);
    const left = Math.max(0, minX - PAD), top = Math.max(0, minY - PAD);
    const width = Math.min(cwI, maxX + PAD + 1) - left, height = Math.min(chI, maxY + PAD + 1) - top;
    const file = join(outDir, `${NAMES[cell]}.webp`);
    await sharp(Buffer.from(px.buffer), { raw: { width: cwI, height: chI, channels: 4 } })
      .extract({ left, top, width, height })
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: QUALITY, alphaQuality: 90 })
      .toFile(file);
    results.push({ name: NAMES[cell], file, blobs: blobs.length, width, height });
  }
  return results;
}

async function contactSheet(results, file) {
  const tile = 220;
  const composites = await Promise.all(results.map(async (r, i) => ({
    input: await sharp(r.file).resize({ width: tile - 20, height: tile - 20, fit: 'inside' }).toBuffer(),
    left: (i % 4) * tile + 10, top: Math.floor(i / 4) * tile + 10,
  })));
  await sharp({ create: { width: tile * 4, height: tile * 4, channels: 4, background: '#120f1d' } })
    .composite(composites).png().toFile(file);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const outAt = args.indexOf('--out');
  const out = resolve(outAt >= 0 ? args[outAt + 1] : join(HERE, '../../apps/frontend/public/assets/ui/soul-shop'));
  const sheet = resolve(args.find((a, i) => !a.startsWith('--') && (outAt < 0 || i !== outAt + 1)) ?? join(HERE, 'source/soul-shop-sheet.png'));
  const results = await cropSheet(sheet, out);
  await contactSheet(results, join(HERE, 'contact-soul-shop.png'));
  for (const r of results) console.log(`${r.name.padEnd(18)} ${r.width}×${r.height} blobs=${r.blobs}`);
}
