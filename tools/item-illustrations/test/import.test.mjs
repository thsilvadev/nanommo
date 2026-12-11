import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { keyOutMagenta, findBlobs, assignToCells } from '../lib/blobs.mjs';
import { runImport } from '../import.mjs';

const S = 2048, C = 512;
const IMPORT = fileURLToPath(new URL('../import.mjs', import.meta.url));

// Distinct colours per item, never magenta-ish.
const PALETTE = [
  [200, 40, 40], [40, 160, 60], [40, 70, 200], [220, 200, 40], [40, 200, 200], [120, 70, 20],
  [240, 140, 30], [90, 90, 90], [230, 230, 230], [20, 100, 20], [150, 200, 60], [30, 30, 110],
  [180, 120, 90], [60, 140, 140], [250, 220, 160], [100, 40, 20],
];

function canvas(bg = null) {
  const buf = Buffer.alloc(S * S * 4);
  if (bg) for (let i = 0; i < S * S; i++) buf.set([...bg, 255], i * 4);
  return buf;
}
function rect(buf, x0, y0, x1, y1, rgb, w = S) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) buf.set([...rgb, 255], (y * w + x) * 4);
}
// Disc with a 3 px anti-aliased ring blended toward the background colour (the halo source).
function disc(buf, cx, cy, r, rgb, bg) {
  for (let y = cy - r - 4; y <= cy + r + 4; y++) for (let x = cx - r - 4; x <= cx + r + 4; x++) {
    const d = Math.hypot(x - cx, y - cy);
    if (d <= r) buf.set([...rgb, 255], (y * S + x) * 4);
    else if (d <= r + 3 && bg) {
      const t = (d - r) / 3; // 0 = object, 1 = background
      buf.set([0, 1, 2].map((k) => Math.round(rgb[k] * (1 - t) + bg[k] * t)).concat(255), (y * S + x) * 4);
    }
  }
}
const png = (buf, file) => sharp(buf, { raw: { width: S, height: S, channels: 4 } }).png().toFile(file);

async function meanColour(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < info.width * info.height; i++) {
    if (data[i * 4 + 3] > 200) { r += data[i * 4]; g += data[i * 4 + 1]; b += data[i * 4 + 2]; n++; }
  }
  return { rgb: [r / n, g / n, b / n], n, info };
}
const nearest = (rgb, list) => list.reduce((best, c, k) => {
  const d = Math.hypot(rgb[0] - c[0], rgb[1] - c[1], rgb[2] - c[2]);
  return d < best.d ? { k, d } : best;
}, { k: -1, d: Infinity }).k;

let dir, report, layout;
import { after } from 'node:test';
import { copyFileSync } from 'node:fs';
after(() => { if (process.env.KEEP_CONTACT) copyFileSync(join(dir, 'contact.png'), process.env.KEEP_CONTACT); });
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'item-ill-'));
  const src = join(dir, 'source');
  mkdirSync(join(src, 'override'), { recursive: true });
  const ids1 = PALETTE.map((_, k) => `a${String(k).padStart(2, '0')}`);
  const ids2 = ['b00', 'b01', 'b02'];
  const cells = (ids) => ids.map((itemId, index) => ({ index, row: Math.floor(index / 4), col: index % 4, itemId }));
  layout = { version: 1, grid: 4, sheets: [
    { sheet: 1, cells: cells(ids1) },
    { sheet: 2, cells: cells(ids2) },
    { sheet: 3, cells: cells(['c00']) }, // no sheet-03.png on disk
  ] };
  writeFileSync(join(dir, 'sheets.json'), JSON.stringify(layout));

  // Sheet 1: transparent background.
  const s1 = canvas();
  for (let k = 0; k < 16; k++) {
    const ox = (k % 4) * C, oy = Math.floor(k / 4) * C;
    if (k === 5) continue; // empty cell
    if (k === 2) { rect(s1, ox + 100, oy + 150, ox + C + 40, oy + 350, PALETTE[k]); continue; } // crosses right border by 40 px
    if (k === 3) { rect(s1, ox + 100, oy + 150, ox + 400, oy + 350, PALETTE[k]); continue; }
    if (k === 9) { // potion + cork drawn apart: two blobs, one item
      rect(s1, ox + 150, oy + 200, ox + 350, oy + 420, PALETTE[k]);
      rect(s1, ox + 220, oy + 130, ox + 280, oy + 170, PALETTE[k]);
      continue;
    }
    rect(s1, ox + 156, oy + 156, ox + 356, oy + 356, PALETTE[k]);
  }
  await png(s1, join(src, 'sheet-01.png'));

  // Sheet 2: flat magenta key with anti-aliased edges.
  const M = [255, 0, 255];
  const s2 = canvas(M);
  disc(s2, 256, 256, 150, [40, 160, 60], M);
  disc(s2, 512 + 256, 256, 150, [40, 70, 200], M);
  disc(s2, 1024 + 256, 256, 150, [220, 200, 40], M);
  await png(s2, join(src, 'sheet-02.png'));

  // Overrides: b01 replaced by an orange square; zzz is unknown.
  const o = Buffer.alloc(300 * 300 * 4);
  for (let i = 0; i < 300 * 300; i++) o.set([240, 140, 30, 255], i * 4);
  await sharp(o, { raw: { width: 300, height: 300, channels: 4 } }).png().toFile(join(src, 'override', 'b01.png'));
  await sharp(o, { raw: { width: 300, height: 300, channels: 4 } }).png().toFile(join(src, 'override', 'zzz.png'));

  report = await runImport({
    sheetsDir: src, outDir: join(dir, 'out'), layoutPath: join(dir, 'sheets.json'),
    contactPath: join(dir, 'contact.png'), log: () => {},
  });
});

test('every non-empty cell is written as a 256×256 webp with its own colour', async () => {
  for (let k = 0; k < 16; k++) {
    const id = `a${String(k).padStart(2, '0')}`;
    const file = join(dir, 'out', `${id}.webp`);
    if (k === 5) { assert.equal(existsSync(file), false); continue; }
    const { rgb, info } = await meanColour(file);
    assert.equal(info.width, 256);
    assert.equal(info.height, 256);
    assert.equal(nearest(rgb, PALETTE), k, `${id} got colour of item ${nearest(rgb, PALETTE)}`);
  }
});

test('a shape crossing a cell border by 40 px stays in its own cell', async () => {
  const two = await meanColour(join(dir, 'out', 'a02.webp'));
  const three = await meanColour(join(dir, 'out', 'a03.webp'));
  assert.equal(nearest(two.rgb, PALETTE), 2);
  assert.equal(nearest(three.rgb, PALETTE), 3);
});

test('an empty cell is reported and does not shift the following items', async () => {
  assert.deepEqual(report.empty.map((e) => e.itemId), ['a05']);
  const six = await meanColour(join(dir, 'out', 'a06.webp'));
  assert.equal(nearest(six.rgb, PALETTE), 6);
});

test('two blobs in one cell merge into one bbox', () => {
  const alpha = new Uint8Array(1024 * 1024);
  const fill = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) alpha[y * 1024 + x] = 255; };
  fill(150, 200, 350, 420); // potion
  fill(220, 130, 280, 170); // cork
  fill(600, 600, 700, 700); // another cell
  const blobs = findBlobs(alpha, 1024, 1024);
  assert.equal(blobs.length, 3);
  const cells = assignToCells(blobs, 2, 512);
  assert.equal(cells.size, 2);
  const merged = cells.get(0);
  assert.deepEqual([merged.minX, merged.minY, merged.maxX, merged.maxY], [150, 130, 349, 419]);
  assert.ok(cells.has(3));
});

test('specks under minArea are ignored', () => {
  const alpha = new Uint8Array(512 * 512);
  for (let y = 10; y < 20; y++) for (let x = 10; x < 20; x++) alpha[y * 512 + x] = 255;
  assert.equal(findBlobs(alpha, 512, 512).length, 0);
});

test('magenta background leaves no magenta-ish pixel and no pink rim', async () => {
  for (const id of ['b00', 'b02']) {
    const { data, info } = await sharp(join(dir, 'out', `${id}.webp`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < info.width * info.height; i++) {
      const [r, g, b, a] = data.subarray(i * 4, i * 4 + 4);
      if (a === 0) continue;
      assert.ok(Math.hypot(255 - r, g, 255 - b) > 60, `${id} pixel ${i} near magenta: ${r},${g},${b},${a}`);
      if (a > 32) assert.ok(Math.min(r, b) - g < 60, `${id} pixel ${i} pink fringe: ${r},${g},${b},${a}`);
    }
  }
});

test('keyOutMagenta clears the key and de-fringes the 1px edge', () => {
  const w = 5, h = 1;
  const rgba = new Uint8ClampedArray([
    255, 0, 255, 255, // key
    250, 10, 245, 255, // within tolerance
    150, 80, 160, 255, // blended edge (pinkish)
    40, 160, 60, 255, // object
    40, 160, 60, 255,
  ]);
  keyOutMagenta(rgba, w, h);
  assert.equal(rgba[3], 0);
  assert.equal(rgba[7], 0);
  const [r, g, b, a] = rgba.subarray(8, 12);
  assert.ok(a === 0 || Math.min(r, b) - g < 20, `edge still pink: ${r},${g},${b},${a}`);
  assert.deepEqual([...rgba.subarray(12, 20)], [40, 160, 60, 255, 40, 160, 60, 255]);
});

test('an override wins over the sheet cell', async () => {
  const { rgb } = await meanColour(join(dir, 'out', 'b01.webp'));
  assert.ok(Math.hypot(rgb[0] - 240, rgb[1] - 140, rgb[2] - 30) < 30, `override not applied: ${rgb}`);
  assert.deepEqual(report.overridesUsed, ['b01']);
});

test('unknown override is reported, missing sheet is reported, manifest lists written ids', () => {
  assert.deepEqual(report.unknownOverrides, ['zzz']);
  assert.deepEqual(report.missingSheets, [3]);
  const manifest = JSON.parse(readFileSync(join(dir, 'out', 'manifest.json'), 'utf8'));
  assert.equal(manifest.version, 1);
  const expected = [...layout.sheets[0].cells.map((c) => c.itemId).filter((id) => id !== 'a05'), 'b00', 'b01', 'b02'].sort();
  assert.deepEqual(Object.keys(manifest.items).sort(), expected);
  assert.equal(manifest.items.a00, 'a00.webp');
  assert.ok(existsSync(join(dir, 'contact.png')));
});

test('CLI exits 0 with an unknown override', () => {
  const res = spawnSync(process.execPath, [IMPORT, '--sheets', join(dir, 'source'), '--out', join(dir, 'out2'),
    '--layout', join(dir, 'sheets.json'), '--contact', join(dir, 'contact2.png')], { encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout + res.stderr, /zzz/);
});

// ---- Final review fixes -------------------------------------------------------------------
async function singleSheetRun(name, buf, w, h, ids) {
  const d = mkdtempSync(join(tmpdir(), `item-ill-${name}-`));
  mkdirSync(join(d, 'source'), { recursive: true });
  const cells = ids.map((itemId, index) => ({ index, row: Math.floor(index / 4), col: index % 4, itemId }));
  writeFileSync(join(d, 'sheets.json'), JSON.stringify({ version: 1, grid: 4, sheets: [{ sheet: 1, cells }] }));
  await sharp(buf, { raw: { width: w, height: h, channels: 4 } }).png().toFile(join(d, 'source', 'sheet-01.png'));
  const rep = await runImport({ sheetsDir: join(d, 'source'), outDir: join(d, 'out'), layoutPath: join(d, 'sheets.json'), contactPath: join(d, 'contact.png'), log: () => {} });
  return { d, rep };
}
const ids16 = PALETTE.map((_, k) => `x${String(k).padStart(2, '0')}`);
function fill(buf, w, x0, y0, x1, y1, rgba) { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) buf.set(rgba, (y * w + x) * 4); }

test('an opaque non-key background is reported and no giant region is written', async () => {
  const buf = Buffer.alloc(S * S * 4);
  fill(buf, S, 0, 0, S, S, [245, 244, 240, 255]);
  for (let k = 0; k < 16; k++) fill(buf, S, (k % 4) * C + 156, Math.floor(k / 4) * C + 156, (k % 4) * C + 356, Math.floor(k / 4) * C + 356, [...PALETTE[k], 255]);
  const { d, rep } = await singleSheetRun('opaque', buf, S, S, ids16);
  assert.deepEqual(rep.opaqueBackground, [1]);
  assert.ok(rep.oversized.length >= 1);
  assert.equal(rep.written, 0);
  const manifest = JSON.parse(readFileSync(join(d, 'out', 'manifest.json'), 'utf8'));
  assert.deepEqual(manifest.items, {});
});

test('two drawings touching across a border are reported as oversized, not written as one item', async () => {
  const buf = Buffer.alloc(S * S * 4);
  fill(buf, S, 100, 156, 512 + 412, 356, [...PALETTE[0], 255]); // spans cells 0 and 1
  const { rep } = await singleSheetRun('touch', buf, S, S, ids16);
  assert.ok(rep.oversized.some((o) => o.itemId === 'x00' || o.itemId === 'x01'), JSON.stringify(rep.oversized));
  assert.equal(rep.written, 0);
});

test('a magenta sheet with a drawing on a corner is still keyed', async () => {
  const buf = Buffer.alloc(S * S * 4);
  fill(buf, S, 0, 0, S, S, [255, 0, 255, 255]);
  fill(buf, S, 0, 0, 300, 300, [...PALETTE[0], 255]); // touches the top-left corner
  fill(buf, S, 512 + 156, 156, 512 + 356, 356, [...PALETTE[1], 255]);
  const { rep } = await singleSheetRun('corner', buf, S, S, ['x00', 'x01']);
  assert.deepEqual(rep.opaqueBackground, []);
  assert.equal(rep.written, 2);
});

test('a non-square sheet maps columns and rows with their own cell size', async () => {
  const W = 1536, H = 1024, cw = W / 4, ch = H / 4;
  const buf = Buffer.alloc(W * H * 4);
  for (let k = 0; k < 16; k++) {
    const ox = (k % 4) * cw, oy = Math.floor(k / 4) * ch;
    fill(buf, W, ox + 120, oy + 70, ox + 264, oy + 186, [...PALETTE[k], 255]);
  }
  const { d, rep } = await singleSheetRun('wide', buf, W, H, ids16);
  assert.deepEqual(rep.empty, []);
  assert.equal(rep.written, 16);
  for (let k = 0; k < 16; k++) {
    const { rgb } = await meanColour(join(d, 'out', `${ids16[k]}.webp`));
    assert.equal(nearest(rgb, PALETTE), k, `x${k}`);
  }
});

test('a darkened-magenta drop shadow touching the key is removed', () => {
  const w = 30, h = 1;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let x = 0; x < w; x++) rgba.set(x < 5 ? [255, 0, 255, 255] : x < 24 ? [170, 0, 170, 255] : [40, 160, 60, 255], x * 4);
  keyOutMagenta(rgba, w, h);
  for (let x = 5; x < 24; x++) assert.equal(rgba[x * 4 + 3], 0, `shadow pixel ${x} kept`);
  assert.deepEqual([...rgba.subarray(25 * 4, 26 * 4)], [40, 160, 60, 255]);
});

test('a purple object touching the key keeps its body', () => {
  const w = 30, h = 1;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let x = 0; x < w; x++) rgba.set(x < 5 ? [255, 0, 255, 255] : [150, 50, 200, 255], x * 4);
  keyOutMagenta(rgba, w, h);
  let kept = 0;
  for (let x = 5; x < w; x++) if (rgba[x * 4 + 3] > 0) kept++;
  assert.ok(kept >= w - 5 - 3, `purple object eaten: ${kept}`);
});

test('a hazy sheet (faint veil linking drawings) is cleared before finding drawings', async () => {
  const { looksHazy, clearHaze } = await import('../lib/blobs.mjs');
  const w = 64, h = 32;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { rgba[i * 4] = 255; rgba[i * 4 + 3] = 60; } // veil everywhere
  const square = (x0) => { for (let y = 8; y < 24; y++) for (let x = x0; x < x0 + 16; x++) rgba[(y * w + x) * 4 + 3] = 250; };
  square(4); square(44);
  const alpha = () => Uint8Array.from({ length: w * h }, (_, i) => rgba[i * 4 + 3]);
  assert.equal(findBlobs(alpha(), w, h, 10).length, 1, 'the veil links both squares before clearing');
  assert.ok(looksHazy(rgba, w, h));
  clearHaze(rgba, w, h);
  assert.equal(findBlobs(alpha(), w, h, 10).length, 2);
  assert.equal(rgba[3], 0, 'veil pixel cleared');
  assert.equal(rgba[(10 * w + 6) * 4 + 3], 255, 'drawing pixel kept opaque');
});

test('a clean transparent sheet is not hazy', async () => {
  const { looksHazy } = await import('../lib/blobs.mjs');
  const w = 32, h = 32;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < 100; i++) rgba[i * 4 + 3] = 255;
  for (let i = 100; i < 120; i++) rgba[i * 4 + 3] = 90; // a thin anti-aliased rim
  assert.equal(looksHazy(rgba, w, h), false);
});
