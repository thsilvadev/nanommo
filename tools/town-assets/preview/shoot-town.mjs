#!/usr/bin/env node
// Development aid: reproducible screenshots of a town scene with the real runtime and catalogue.
//   node tools/town-assets/preview/shoot-town.mjs <out-dir> <mapId> [shot…] [--stress=N] [--aspect=16:9|21:9] [--now=<epoch ms>] [--gpu] [--perf] [--cap=N]
// Shots: default, max, max_n, max_s, max_e, max_w, close, self:<x>,<z>, close[N]@<x>,<z> (self there, close-up level N on it,
// default 1, 0 = closest), fauna:<animalId>[:<gait>] (that town animal in that gait under the closest close-up; the
// other shots show every animal idle at home)
// (default: default + max_* + close).
// --essence: the --stress crowd in whole sets, an essence in every piece; --perf then alternates windows with and without the auras.
// --souls: everyone holds two souls (Necromastery).
// --clan: the --stress crowd stands in rows around the self (a group photo).
// --perf: after each shot, ~2 s warm-up then ~5 s of the real render loop on a live clock: average fps.
// Needs a Chromium (CHROMIUM=/path, default /snap/bin/chromium) and a built @nanommo/shared.
// The catalogues come from the repo root (town_scenes.json, maps.json), not the frontend mirror.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const frontend = path.join(repo, 'apps/frontend');
const esbuild = createRequire(path.join(frontend, 'package.json'))(createRequire(import.meta.url).resolve('esbuild', { paths: [path.join(repo, 'node_modules/.pnpm/esbuild@0.23.0/node_modules')] }));
const { chromium } = createRequire(path.join(repo, 'package.json'))('playwright');

const flags = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? 'true']; }));
const [outDir, mapId, ...only] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!outDir || !mapId) { console.error('usage: shoot-town.mjs <out-dir> <mapId> [shot…] [--stress=N] [--aspect=16:9|21:9] [--now=ms] [--gpu] [--perf] [--cap=N] [--no-fauna] [--essence] [--souls]'); process.exit(2); }
const shots = only.length ? only : ['default', 'max_n', 'max_s', 'max_e', 'max_w', 'close'];
const stress = Number(flags.stress ?? 0);
const cap = flags.cap ? Number(flags.cap) : undefined;
const now = Number(flags.now ?? 1_765_000_000_000);
const aspect = flags.aspect ?? '16:9';
const sizes = { '16:9': [1600, 900], '21:9': [2100, 900] };
if (!sizes[aspect]) { console.error(`unknown --aspect ${aspect}`); process.exit(2); }
const [width, height] = sizes[aspect];
fs.mkdirSync(outDir, { recursive: true });

const bundle = await esbuild.build({
  entryPoints: [path.join(here, 'town-entry.ts')], bundle: true, write: false, format: 'esm', target: 'es2022',
  nodePaths: [path.join(frontend, 'node_modules')], logLevel: 'error', tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
});
const js = bundle.outputFiles[0].text;
const html = `<!doctype html><html><body style="margin:0;background:#f0f"><div id="host" style="width:${width}px;height:${height}px;position:relative"></div><script type="module" src="/town.js"></script></body></html>`;
const types = { '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.js': 'text/javascript', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
/** Root catalogues served in place of their mirrors (what the API validates). */
const ROOT_DATA = new Set(['town_scenes.json', 'maps.json']);
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(html); }
  if (url === '/town.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(js); }
  const name = url.startsWith('/data/') ? url.slice('/data/'.length) : null;
  const base = name && ROOT_DATA.has(name) ? repo : path.join(frontend, 'public');
  const file = name && ROOT_DATA.has(name) ? path.join(repo, name) : path.join(base, url);
  if (!file.startsWith(base) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));

// --gpu: the real GPU over ANGLE/GL (perf readings; on the dev laptop that is the Intel iGPU, Vulkan gives no
// WebGL and the NVIDIA offload is out of reach of snap Chromium); default: SwiftShader (same pixels on any machine).
const args = flags.gpu ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=gl'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/snap/bin/chromium', args });
const page = await browser.newPage({ viewport: { width, height } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`http://127.0.0.1:${server.address().port}/`);
await page.waitForFunction(() => typeof window.setup === 'function', null, { timeout: 60000 }).catch((e) => { console.error(errors.join('\n')); throw e; });
const setup = await page.evaluate((o) => window.setup(o), { mapId, now, stress, cap, noFauna: !!flags['no-fauna'], essence: !!flags.essence, clan: !!flags.clan, souls: !!flags.souls }).catch((e) => { console.error(errors.join('\n')); throw e; });
console.log('setup', JSON.stringify(setup));
if (flags.perf) console.log('gpu', await page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  const ext = gl?.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl ? gl.getParameter(gl.RENDERER) : 'no webgl2';
}));
const suffix = aspect === '16:9' ? '' : `-${aspect.replace(':', 'x')}`;
for (const name of shots) {
  const info = await page.evaluate((n) => window.shoot(n), name);
  const file = `${name.replace(/[^\w.-]+/g, '_')}${stress ? `-stress${stress}` : ''}${suffix}.png`;
  await page.screenshot({ path: path.join(outDir, file), clip: { x: 0, y: 0, width, height }, timeout: 120000 });
  console.log(file, JSON.stringify(info));
  if (flags.perf && flags.essence) {
    const fps = await page.evaluate(async () => {
      const out = { with: [], without: [] };
      for (let i = 0; i < 8; i++) { const on = i % 4 === 1 || i % 4 === 2; window.auras(on); out[on ? 'with' : 'without'].push((await window.perf(300, 1300)).fps); }
      window.auras(true);
      return out;
    });
    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    console.log(`auras ${mapId} ${name} stress=${stress}: ${mean(fps.without).toFixed(1)} fps without, ${mean(fps.with).toFixed(1)} with (${((mean(fps.with) / mean(fps.without) - 1) * 100).toFixed(1)}%)`, JSON.stringify(fps));
  } else if (flags.perf) console.log(`perf ${mapId} ${name} stress=${stress}${cap ? ` cap=${cap}` : ''}`, JSON.stringify(await page.evaluate(() => window.perf())));
}
await browser.close();
server.close();
if (errors.length) { console.error(errors.slice(0, 10).join('\n')); process.exitCode = 1; }
