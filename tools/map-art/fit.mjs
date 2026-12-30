/**
 * node fit.mjs <block> <image>: lays a generated block over the art, in the art's own scale (out/map.png, begun by
 * start.mjs). Only what is under the mask changes: the rest stays today's art, pixel by pixel.
 */
import { existsSync, renameSync } from 'node:fs';
import sharp from 'sharp';
import { COLS, CURRENT, blockBox, boxPixels } from './cells.mjs';
import { maskSvg } from './cut.mjs';

const FEATHER = 36, SEARCH = 24, PATCHES = 30;
/** Above this the margin is not the same place any more (0 … 255, after matching the colours). */
const MAX_MARGIN_ERROR = 40;
const raw = async (image) => { const { data, info } = await image.removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true }); return { data, width: info.width, height: info.height }; };

/** Grey levels at `width` pixels across, for comparing. */
async function small(image, width, height) { return (await sharp(image.data, { raw: { width: image.width, height: image.height, channels: 3 } }).resize(width, height, { fit: 'fill' }).greyscale().raw().toBuffer()); }

/** How far the image slid (in pixels of `base`), by what both should share: everything outside the mask. */
export async function findShift(base, image, mask) {
  const scale = Math.min(1, 480 / base.width), w = Math.round(base.width * scale), h = Math.round(base.height * scale);
  const [a, b] = await Promise.all([small(base, w, h), small(image, w, h)]);
  const kept = await sharp(mask, { raw: { width: base.width, height: base.height, channels: 1 } }).resize(w, h, { fit: 'fill' }).extractChannel(0).raw().toBuffer();
  const reach = Math.ceil(SEARCH * scale);
  let best = { dx: 0, dy: 0, error: Infinity };
  for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
    let n = 0, sum = 0, square = 0;
    for (let y = reach; y < h - reach; y += 1) for (let x = reach; x < w - reach; x += 1) {
      const i = y * w + x; if (kept[i] > 8) continue;
      const d = a[i] - b[(y + dy) * w + x + dx]; n++; sum += d; square += d * d;
    }
    const error = Math.sqrt(Math.max(0, square / n - (sum / n) ** 2));
    if (error < best.error) best = { dx: dx / scale, dy: dy / scale, error };
  }
  return best;
}

/** `base`, `image`: raw RGB of the same size; `mask`: one byte a pixel, 255 where the image goes. */
export async function blend(base, image, mask) {
  const { width, height } = base, shift = await findShift(base, image, mask);
  if (shift.error > MAX_MARGIN_ERROR) throw new Error(`the margin does not match the art (error ${shift.error.toFixed(0)}, limit ${MAX_MARGIN_ERROR}): another try`);
  const dx = Math.round(shift.dx), dy = Math.round(shift.dy), at = (x, y) => (Math.min(height - 1, Math.max(0, y + dy)) * width + Math.min(width - 1, Math.max(0, x + dx))) * 3;
  // The generator may drift in colour: what both share says by how much. In patches, not pixels: a crisp picture over
  // soft art differs in every pixel, and comparing those would wash its colours out.
  const patch = Math.max(4, Math.round(width / PATCHES)), step = Math.max(1, Math.floor(patch / 8)), patches = [];
  for (let top = 0; top + patch <= height; top += patch) for (let left = 0; left + patch <= width; left += patch) {
    const sum = [0, 0, 0, 0, 0, 0]; let n = 0;
    for (let y = top; y < top + patch; y += step) for (let x = left; x < left + patch; x += step) {
      if (mask[y * width + x] > 8) continue;
      const a = (y * width + x) * 3, b = at(x, y); n++;
      for (let c = 0; c < 3; c++) { sum[c] += base.data[a + c]; sum[c + 3] += image.data[b + c]; }
    }
    if (n * step * step > patch * patch * 0.8) patches.push(sum.map((value) => value / n));
  }
  // Where the neighbour was repainted since that picture was made, the two are not the same place: those patches say nothing.
  const middle = [0, 1, 2].map((c) => patches.map((one) => one[c] - one[c + 3]).sort((a, b) => a - b)[patches.length >> 1]);
  const same = patches.filter((one) => middle.every((value, c) => Math.abs(one[c] - one[c + 3] - value) < 28));
  const gain = [0, 1, 2].map((c) => {
    if (!same.length) return { k: 1, add: 0 };
    let sa = 0, sb = 0, sbb = 0, sab = 0; const n = same.length;
    for (const one of same) { const a = one[c], b = one[c + 3]; sa += a; sb += b; sbb += b * b; sab += a * b; }
    const variance = sbb / n - (sb / n) ** 2, k = variance > 1 ? Math.max(0.85, Math.min(1.2, (sab / n - sa * sb / n / n) / variance)) : 1;
    return { k, add: sa / n - k * sb / n };
  });
  const out = Buffer.from(base.data);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const m = mask[y * width + x]; if (!m) continue;
    const from = at(x, y), to = (y * width + x) * 3, w = m / 255;
    for (let c = 0; c < 3; c++) out[to + c] = Math.max(0, Math.min(255, Math.round(base.data[to + c] * (1 - w) + (image.data[from + c] * gain[c].k + gain[c].add) * w)));
  }
  return { data: out, width, height, shift, gain };
}

/** The block's mask with a soft edge that never leaves it. */
export async function softMask(box, width, height, feather = FEATHER) {
  const hard = await sharp(Buffer.from(maskSvg(box, width, height))).extractChannel(0).raw().toBuffer();
  const inner = await sharp(Buffer.from(maskSvg(box, width, height, 0.12 - feather / (width / box.width)))).extractChannel(0).blur(feather / 2).raw().toBuffer();
  return Buffer.from(hard.map((value, i) => (value > 127 ? inner[i] : 0)));
}

export async function fit(name, file, map) {
  const box = blockBox(name), meta = await sharp(map).metadata(), area = boxPixels(box, meta.width / COLS);
  const made = await sharp(file).metadata();
  if (Math.abs(made.width / made.height - area.width / area.height) > 0.03) throw new Error(`wrong proportion: ${made.width}x${made.height}, the block is ${box.ratio}`);
  const base = await raw(sharp(map).extract(area)), image = await raw(sharp(file).resize(area.width, area.height, { fit: 'fill', kernel: 'lanczos3' }));
  const done = await blend(base, image, await softMask(box, area.width, area.height));
  return { ...done, area, png: await sharp(map).composite([{ input: done.data, raw: { width: done.width, height: done.height, channels: 3 }, left: area.left, top: area.top }]).png({ compressionLevel: 3 }).toBuffer() };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [, , name, file] = process.argv, map = CURRENT;
  if (!existsSync(map)) throw new Error('no out/map.png: run start.mjs first');
  const { png, shift } = await fit(name, file, map);
  await sharp(png).toFile(map + '.new.png');
  renameSync(map + '.new.png', map);
  console.log(`${name}: moved ${shift.dx.toFixed(0)},${shift.dy.toFixed(0)} px, margin error ${shift.error.toFixed(1)}`);
}
