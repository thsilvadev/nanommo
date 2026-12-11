// Sheets → per-item WebP + manifest + contact sheet. See README.md.
//   node import.mjs [--sheets source] [--out ../../apps/frontend/assets/ui/items/illustrations]
//                   [--layout sheets.json] [--contact contact.png]
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { assignToCells, clearHaze, findBlobs, hasOpaqueBackground, keyOutMagenta, looksHazy, looksKeyed } from './lib/blobs.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
export const OUT_PX = 256, QUALITY = 82, MARGIN = 0.08;
// A region wider or taller than this many cells is a background or two drawings touching.
export const MAX_REGION_CELLS = 1.1;

const nn = (n) => String(n).padStart(2, '0');

async function loadRgba(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const rgba = new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);
  if (looksKeyed(rgba, info.width, info.height)) keyOutMagenta(rgba, info.width, info.height);
  else if (looksHazy(rgba, info.width, info.height)) clearHaze(rgba, info.width, info.height);
  return { rgba, w: info.width, h: info.height };
}

function alphaOf(rgba, w, h) {
  const a = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) a[i] = rgba[i * 4 + 3];
  return a;
}

// Crops the bbox, keeping only the pixels of the given blob labels (so a neighbour's drawing
// that pokes into the rectangle is not copied), adds the margin and centres it in a square.
async function writeItem(rgba, w, region, labels, file) {
  const bw = region.maxX - region.minX + 1, bh = region.maxY - region.minY + 1;
  const crop = Buffer.alloc(bw * bh * 4);
  const keep = labels ? new Set(region.labels) : null;
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const i = (region.minY + y) * w + region.minX + x;
      if (keep && !keep.has(labels[i])) continue;
      crop.set(rgba.subarray(i * 4, i * 4 + 4), (y * bw + x) * 4);
    }
  }
  const side = Math.ceil(Math.max(bw, bh) * (1 + 2 * MARGIN));
  const left = Math.floor((side - bw) / 2), top = Math.floor((side - bh) / 2);
  const square = await sharp({ create: { width: side, height: side, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: crop, raw: { width: bw, height: bh, channels: 4 }, left, top }])
    .png().toBuffer();
  await sharp(square)
    .resize(OUT_PX, OUT_PX, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: QUALITY, alphaQuality: 100 })
    .toFile(file);
}

async function writeContact(outDir, ids, file) {
  if (ids.length === 0) return;
  const tile = 160, thumb = 128, cols = 8, rows = Math.ceil(ids.length / cols);
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const layers = [];
  ids.forEach((id, k) => {
    const x = (k % cols) * tile, y = Math.floor(k / cols) * (tile + 20);
    layers.push({ input: join(outDir, `${id}.webp`), left: x + 16, top: y + 8, resize: true });
    layers.push({
      input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tile}" height="24"><text x="${tile / 2}" y="16" font-family="sans-serif" font-size="11" fill="#f2e3c4" text-anchor="middle">${esc(id)}</text></svg>`),
      left: x, top: y + thumb + 14,
    });
  });
  const inputs = await Promise.all(layers.map(async (l) => (l.resize ? { input: await sharp(l.input).resize(thumb, thumb).png().toBuffer(), left: l.left, top: l.top } : l)));
  await sharp({ create: { width: cols * tile, height: rows * (tile + 20), channels: 4, background: { r: 30, g: 24, b: 18, alpha: 1 } } })
    .composite(inputs).png().toFile(file);
}

export async function runImport({
  sheetsDir = join(HERE, 'source'),
  outDir = resolve(HERE, '../../apps/frontend/assets/ui/items/illustrations'),
  layoutPath = join(HERE, 'sheets.json'),
  contactPath = join(HERE, 'contact.png'),
  log = console.log,
} = {}) {
  const layout = JSON.parse(readFileSync(layoutPath, 'utf8'));
  const grid = layout.grid || 4;
  const knownIds = new Set(layout.sheets.flatMap((s) => s.cells.map((c) => c.itemId)));
  const report = { missingSheets: [], opaqueBackground: [], empty: [], oversized: [], merged: [], replaced: [], extra: [], overridesUsed: [], unknownOverrides: [], written: 0 };
  mkdirSync(outDir, { recursive: true });

  const overrideDir = join(sheetsDir, 'override');
  const overrides = new Map();
  if (existsSync(overrideDir)) {
    for (const f of readdirSync(overrideDir).filter((f) => f.toLowerCase().endsWith('.png')).sort()) {
      const id = basename(f, '.png');
      if (!knownIds.has(id)) {
        report.unknownOverrides.push(id);
        log(`warning: override ${f} does not match any item id in sheets.json; skipped`);
      } else overrides.set(id, join(overrideDir, f));
    }
  }

  for (const sheet of layout.sheets) {
    const file = join(sheetsDir, `sheet-${nn(sheet.sheet)}.png`);
    if (!existsSync(file)) {
      report.missingSheets.push(sheet.sheet);
      continue;
    }
    const { rgba, w, h } = await loadRgba(file);
    if (hasOpaqueBackground(rgba, w, h)) {
      report.opaqueBackground.push(sheet.sheet);
      log(`warning: sheet-${nn(sheet.sheet)}.png has an opaque background that is not #ff00ff; regenerate it transparent or on flat magenta`);
    }
    // Tolerate 1024/1536 px and non-square outputs: each axis has its own cell size.
    const cellW = w / grid, cellH = h / grid;
    const minArea = Math.max(40, Math.round(400 * (cellW * cellH) / (512 * 512)));
    const blobs = findBlobs(alphaOf(rgba, w, h), w, h, minArea);
    const cells = assignToCells(blobs, grid, { w: cellW, h: cellH });
    for (const cell of sheet.cells) {
      if (overrides.has(cell.itemId)) continue;
      if (cell.replacedBy && existsSync(join(sheetsDir, `sheet-${nn(cell.replacedBy)}.png`))) {
        report.replaced.push({ sheet: sheet.sheet, index: cell.index, itemId: cell.itemId, by: cell.replacedBy });
        continue;
      }
      const region = cells.get(cell.index);
      if (!region) {
        report.empty.push({ sheet: sheet.sheet, index: cell.index, itemId: cell.itemId });
        continue;
      }
      const rw = region.maxX - region.minX + 1, rh = region.maxY - region.minY + 1;
      if (rw > cellW * MAX_REGION_CELLS || rh > cellH * MAX_REGION_CELLS) {
        report.oversized.push({ sheet: sheet.sheet, index: cell.index, itemId: cell.itemId, width: rw, height: rh });
        log(`warning: sheet-${nn(sheet.sheet)} cell ${cell.index + 1} (${cell.itemId}) is ${rw}×${rh} px, larger than a cell: background left or drawings touching; not written`);
        continue;
      }
      if (region.blobs > 1) report.merged.push({ sheet: sheet.sheet, index: cell.index, itemId: cell.itemId, blobs: region.blobs });
      await writeItem(rgba, w, region, blobs.labels, join(outDir, `${cell.itemId}.webp`));
      report.written++;
    }
    for (const index of cells.keys()) {
      if (index >= sheet.cells.length) report.extra.push({ sheet: sheet.sheet, index });
    }
  }

  for (const [id, file] of overrides) {
    const { rgba, w, h } = await loadRgba(file);
    const blobs = findBlobs(alphaOf(rgba, w, h), w, h, 1);
    if (blobs.length === 0) {
      report.empty.push({ override: true, itemId: id });
      continue;
    }
    const region = { minX: w, minY: h, maxX: -1, maxY: -1, labels: [] };
    for (const b of blobs) {
      region.minX = Math.min(region.minX, b.minX); region.minY = Math.min(region.minY, b.minY);
      region.maxX = Math.max(region.maxX, b.maxX); region.maxY = Math.max(region.maxY, b.maxY);
      region.labels.push(b.label);
    }
    await writeItem(rgba, w, region, blobs.labels, join(outDir, `${id}.webp`));
    report.overridesUsed.push(id);
    report.written++;
  }

  // Manifest = every known id that has a WebP on disk (earlier runs included).
  const ids = [...knownIds].filter((id) => existsSync(join(outDir, `${id}.webp`))).sort();
  const items = Object.fromEntries(ids.map((id) => [id, `${id}.webp`]));
  writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify({ version: 1, items }, null, 2)}\n`);
  await writeContact(outDir, ids, contactPath);
  return report;
}

function parseArgs(argv) {
  const opts = {};
  const keys = { '--sheets': 'sheetsDir', '--out': 'outDir', '--layout': 'layoutPath', '--contact': 'contactPath' };
  for (let i = 0; i < argv.length; i++) {
    if (keys[argv[i]] && argv[i + 1]) opts[keys[argv[i]]] = resolve(argv[++i]);
  }
  return opts;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await runImport(parseArgs(process.argv.slice(2)));
  console.log(JSON.stringify(report, null, 2));
}
