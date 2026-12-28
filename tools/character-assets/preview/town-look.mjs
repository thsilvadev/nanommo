#!/usr/bin/env node
/**
 * Contact sheet of whole outfits worn by the game's own TownCharacter (rows: outfit × sex).
 *   node preview/town-look.mjs <out.png> <rows.json> <shots.json>
 * rows: [{ label, equipment: { slot: itemId }, hand?, sexes?: ['male'], entry?: more roster fields }]
 * shots: [{ state: 'idle' | 'walk' | 'sit' | 'dance' | 'sleep', t: seconds, yaw: degrees, camera?, background?, arena?: AnimationState }]
 * $SCALE (default 1.5) is the pixel ratio. Needs packages/shared built and a Chromium (CHROMIUM=/path).
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, '../../..'), frontend = path.join(repo, 'apps/frontend');
const esbuild = createRequire(path.join(frontend, 'package.json'))(path.join(repo, 'node_modules/.pnpm/esbuild@0.23.0/node_modules/esbuild'));
const { chromium } = createRequire(path.join(repo, 'package.json'))('playwright');
const [out, rowsFile, shotsFile] = process.argv.slice(2);
const rows = JSON.parse(fs.readFileSync(rowsFile, 'utf8')).flatMap((r) => (r.sexes ?? ['male', 'female']).map((sex) => ({ ...r, sex })));
const shots = JSON.parse(fs.readFileSync(shotsFile, 'utf8')), S = Number(process.env.SCALE ?? 1.5), W = Math.round(220 * S), H = Math.round(330 * S), LEFT = 130;
const js = (await esbuild.build({ entryPoints: [path.join(here, 'town-look-entry.ts')], bundle: true, write: false, format: 'esm', nodePaths: [path.join(frontend, 'node_modules')], logLevel: 'error' })).outputFiles[0].text;
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/') return res.end('<!doctype html><body style="margin:0"><div id="host"></div><script type="module" src="/e.js"></script>');
  if (url === '/e.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(js); }
  const file = path.join(frontend, 'public', url);
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  fs.createReadStream(file).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/snap/bin/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 220, height: 330 }, deviceScaleFactor: S });
page.on('pageerror', (e) => console.error(String(e)));
page.on('console', (m) => { if (m.type() === 'error') console.error(m.text()); });
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForFunction(() => typeof window.shoot === 'function');
const tiles = [];
for (const [r, row] of rows.entries()) {
  for (const [c, shot] of shots.entries()) {
    const url = await page.evaluate(([a, b]) => window.shoot(a, b), [{ sex: row.sex, hand: row.hand, equipment: row.equipment, entry: row.entry }, shot]);
    tiles.push({ input: await sharp(Buffer.from(url.split(',')[1], 'base64')).resize(W, H).toBuffer(), left: LEFT + c * W, top: r * H });
  }
  tiles.push({ input: Buffer.from(`<svg width="${LEFT}" height="60"><text x="6" y="22" font-size="13" font-family="sans-serif" fill="#fff">${row.label}</text><text x="6" y="42" font-size="12" font-family="sans-serif" fill="#bbb">${row.sex}${row.hand === 'left' ? ' (left)' : ''}</text></svg>`), left: 0, top: r * H + 20 });
}
await sharp({ create: { width: LEFT + shots.length * W, height: rows.length * H, channels: 3, background: '#1e1a17' } }).composite(tiles).png().toFile(out);
await browser.close(); server.close();
console.log(out);
