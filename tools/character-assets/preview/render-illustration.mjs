#!/usr/bin/env node
/**
 * Tooltip illustration of one gear item straight from its 3D model (no painted sheet), in its icon pose:
 *   node preview/render-illustration.mjs <itemId>
 * Writes illustrations/<itemId>.webp, png/{64,128,256}/<itemId>.png (from the svg-noframe icon) and both manifests.
 * Run make-icons.mjs <itemId> first.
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
const icons = path.join(frontend, 'assets/ui/items');
const require = createRequire(path.join(frontend, 'package.json'));
const esbuild = require(require.resolve('esbuild', { paths: [path.join(repo, 'node_modules/.pnpm/esbuild@0.23.0/node_modules')] }));
const { chromium } = createRequire(path.join(repo, 'package.json'))('playwright');

const itemId = process.argv[2];
const item = JSON.parse(fs.readFileSync(path.join(repo, 'items.json'), 'utf8')).equipment.find((i) => i.id === itemId);
const visual = JSON.parse(fs.readFileSync(path.join(frontend, 'public/assets/character/gear/manifest.json'), 'utf8')).items[itemId];
if (!item || !visual) throw new Error(`${itemId} is not an equipment item with a 3D visual`);

const js = (await esbuild.build({ entryPoints: [path.join(here, 'gear-entry.js')], bundle: true, write: false, format: 'esm', nodePaths: [path.join(frontend, 'node_modules')], logLevel: 'error' })).outputFiles[0].text;
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/') return res.end('<!doctype html><body style="margin:0"><div id="host"></div><script type="module" src="/e.js"></script>');
  if (url === '/e.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(js); }
  const file = path.join(frontend, 'public', url.startsWith('/gear/') ? `assets/character${url}` : url);
  if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  fs.createReadStream(file).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/snap/bin/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForFunction(() => typeof window.applyConfig === 'function');
const url = await page.evaluate((c) => window.applyConfig(c), { icon: visual, yaw: 20, tilt: 6, fill: 0.86 });
await browser.close();
server.close();
await sharp(Buffer.from(url.split(',')[1], 'base64')).resize(256, 256).webp({ quality: 88 }).toFile(path.join(icons, 'illustrations', `${itemId}.webp`));
for (const size of [64, 128, 256]) await sharp(path.join(icons, 'svg/equipment', `${itemId}.svg`), { density: 72 * (size / 128) }).resize(size, size).png().toFile(path.join(icons, `png/${size}/${itemId}.png`));

const update = (file, edit) => { const json = JSON.parse(fs.readFileSync(file, 'utf8')); edit(json); fs.writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`); };
update(path.join(icons, 'illustrations/manifest.json'), (m) => { (m.items ?? m.files ?? Object.values(m).find((v) => v && typeof v === 'object'))[itemId] = `${itemId}.webp`; });
update(path.join(icons, 'manifest.json'), (m) => {
  m[itemId] = { name: item.name, category: 'equipment', rarity: ['common', 'rare', 'epic', 'epic'][Number(item.tier) - 1], svg: `svg/equipment/${itemId}.svg`, svg_noframe: `svg-noframe/equipment/${itemId}.svg`, png64: `png/64/${itemId}.png`, png128: `png/128/${itemId}.png`, png256: `png/256/${itemId}.png` };
});
console.log(`${itemId}: illustration + png`);
