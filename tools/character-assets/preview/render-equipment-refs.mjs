#!/usr/bin/env node
/**
 * Reference sheets for the item illustrations: every equipment item with a 3D model, rendered in its
 * icon pose (same poses as make-icons.mjs) and laid out on the 4×4 redo sheets of
 * tools/item-illustrations/sheets.json (kind "equipment-3d"), so an image model can repaint each one
 * in its own cell. Writes tools/item-illustrations/reference/sheet-NN-3d.jpg.
 *   node preview/render-equipment-refs.mjs
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const frontend = path.join(repo, 'apps/frontend');
const gearDir = path.join(frontend, 'public/assets/character/gear');
const illustrations = path.join(repo, 'tools/item-illustrations');
const require = createRequire(path.join(frontend, 'package.json'));
const esbuild = require(require.resolve('esbuild', { paths: [path.join(repo, 'node_modules/.pnpm/esbuild@0.23.0/node_modules')] }));
const { chromium } = createRequire(path.join(repo, 'package.json'))('playwright');

const manifest = JSON.parse(fs.readFileSync(path.join(gearDir, 'manifest.json'), 'utf8'));
const layout = JSON.parse(fs.readFileSync(path.join(illustrations, 'sheets.json'), 'utf8'));
const sheets = layout.sheets.filter((s) => s.kind === 'equipment-3d');
const SHEET = 2048, CELL = SHEET / layout.grid, ART = Math.round(CELL * 0.86);
const BACKGROUND = { r: 226, g: 226, b: 226 };

/** Same icon pose per slot as make-icons.mjs (degrees). */
function pose(visual) {
  const v = manifest.visuals[visual];
  if (v.slot === 'body') return { yaw: 0, tilt: 0, fill: 0.86 };
  if (v.slot === 'head') return { yaw: 20, tilt: 6, fill: 0.82 };
  if (v.slot === 'cape') return { yaw: 180, tilt: 0, fill: 0.84 };
  if (v.slot === 'shoes') return { yaw: 70, tilt: 10, fill: 0.86 };
  const t = v.weaponType;
  if (t === 'shield') return { yaw: 0, tilt: 0, fill: 0.8 };
  if (t === 'rune') return { yaw: 0, tilt: 0, fill: 0.62 };
  if (t === 'bow') return { yaw: 0, tilt: 0, roll: -45, fill: 0.9 };
  return { yaw: 0, tilt: 0, roll: -45, fill: 0.92 };
}

const js = (await esbuild.build({ entryPoints: [path.join(here, 'gear-entry.js')], bundle: true, write: false, format: 'esm', nodePaths: [path.join(frontend, 'node_modules')], logLevel: 'error' })).outputFiles[0].text;
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/') return res.end('<!doctype html><body style="margin:0"><div id="host"></div><script type="module" src="/e.js"></script>');
  if (url === '/e.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(js); }
  const file = url.startsWith('/gear/') ? path.join(gearDir, url.slice(6)) : path.join(frontend, 'public', url);
  if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  fs.createReadStream(file).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/snap/bin/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForFunction(() => typeof window.applyConfig === 'function');

fs.mkdirSync(path.join(illustrations, 'reference'), { recursive: true });
const missing = [];
for (const sheet of sheets) {
  const tiles = [];
  for (const cell of sheet.cells) {
    const visual = manifest.items[cell.itemId];
    if (!visual) { missing.push(cell.itemId); continue; }
    const png = Buffer.from((await page.evaluate((c) => window.applyConfig(c), { icon: visual, ...pose(visual) })).split(',')[1], 'base64');
    const art = await sharp(png).resize(ART, ART, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    tiles.push({ input: art, left: cell.col * CELL + (CELL - ART) / 2, top: cell.row * CELL + (CELL - ART) / 2 });
  }
  const out = path.join(illustrations, sheet.reference);
  await sharp({ create: { width: SHEET, height: SHEET, channels: 3, background: BACKGROUND } }).composite(tiles).jpeg({ quality: 88 }).toFile(out);
  console.log(`${sheet.cells.length - sheet.cells.filter((c) => missing.includes(c.itemId)).length} renders -> ${path.relative(repo, out)}`);
}
await browser.close();
server.close();
if (missing.length) { console.error(`no 3D visual for: ${missing.join(', ')}`); process.exitCode = 1; }
