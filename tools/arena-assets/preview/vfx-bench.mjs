#!/usr/bin/env node
// Visual-effects bench: the real arena playing one effect at a time (guide: VISUAL_EFFECTS.md).
//   node tools/arena-assets/preview/vfx-bench.mjs --serve [port]        interactive page, every effect in a loop
//   node tools/arena-assets/preview/vfx-bench.mjs --video <out-dir> [filter…]   24 fps frames, one folder per effect (join them with ffmpeg)
//   node tools/arena-assets/preview/vfx-bench.mjs <out-dir> [filter…]   one strip of frames per effect (filter: "skill:fire", "status:")
// Needs a built @nanommo/shared; strips need a Chromium (CHROMIUM=/path, default /snap/bin/chromium).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const frontend = path.join(repo, 'apps/frontend');
const esbuild = createRequire(path.join(frontend, 'package.json'))(createRequire(import.meta.url).resolve('esbuild', { paths: [path.join(repo, 'node_modules/.pnpm/esbuild@0.23.0/node_modules')] }));
const args = process.argv.slice(2);
const serve = args[0] === '--serve';
const video = args[0] === '--video';
if (video) args.shift();
const FRAMES = 8, W = video ? 960 : 640, H = video ? 540 : 360, COLUMNS = 4;

const bundle = await esbuild.build({
  entryPoints: [path.join(here, 'vfx-entry.ts')], bundle: true, write: false, format: 'esm', target: 'es2022',
  nodePaths: [path.join(frontend, 'node_modules')], logLevel: 'error', tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
});
const js = bundle.outputFiles[0].text;
const size = serve ? 'width:100vw;height:calc(100vh - 44px)' : `width:${W}px;height:${H}px`;
const bar = serve ? `<div style="height:44px;display:flex;gap:12px;align-items:center;padding:0 12px;color:#f3e6c8;font:14px sans-serif"><select id="pick"></select>
<label>Speed <input id="speed" type="range" min="0.1" max="1" step="0.1" value="1"></label><label>Zoom <input id="zoom" type="range" min="0" max="1" step="0.1" value="0"></label></div>
<script type="module">while(!window.benchReady)await new Promise(r=>setTimeout(r,50));
const pick=document.getElementById('pick'),speed=document.getElementById('speed'),zoom=document.getElementById('zoom');
for(const n of benchNames)pick.add(new Option(n,n));const go=()=>{benchZoom(+zoom.value);location.hash=pick.value;benchPlay(pick.value,()=>+speed.value)};
pick.value=decodeURIComponent(location.hash.slice(1))||'skill:fire_ball';pick.onchange=zoom.onchange=go;go();</script>` : '';
const html = `<!doctype html><html><body style="margin:0;background:#1a1420">${bar}<div id="host" style="${size};position:relative"></div><script type="module" src="/bench.js"></script></body></html>`;
const types = { '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.js': 'text/javascript' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(html); }
  if (url === '/bench.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(js); }
  const file = path.join(frontend, 'public', url);
  if (!file.startsWith(path.join(frontend, 'public')) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(serve ? Number(args[1] ?? 4310) : 0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const url = `http://127.0.0.1:${server.address().port}/`;
if (serve) console.log(`Effects bench: ${url}`);
else {
  const [outDir, ...filters] = args;
  if (!outDir) { console.error('usage: vfx-bench.mjs --serve [port] | [--video] <out-dir> [filter…]'); process.exit(1); }
  fs.mkdirSync(outDir, { recursive: true });
  const { chromium } = createRequire(path.join(repo, 'package.json'))('playwright');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/snap/bin/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.benchReady, null, { timeout: 60000 });
  const names = (await page.evaluate(() => window.benchNames)).filter((n) => !filters.length || filters.some((f) => n.includes(f)));
  if (process.env.ZOOM) await page.evaluate((z) => window.benchZoom(z), Number(process.env.ZOOM));
  for (const name of names) {
    const { from, to } = await page.evaluate(([n, r]) => window.benchShow(n, r), [name, process.env.REGION]);
    const shots = [];
    // FROM / TO (ms from the battle's start) narrow the strip to one moment.
    const a = Number(process.env.FROM ?? from), b = Number(process.env.TO ?? to);
    if (video) {
      const dir = path.join(outDir, name.replace(':', '-'));
      fs.mkdirSync(dir, { recursive: true });
      for (let i = 0; a + (i * 1000) / 24 < b; i++) {
        await page.evaluate((ms) => window.benchAt(ms), a + (i * 1000) / 24);
        await page.screenshot({ type: 'jpeg', quality: 90, path: path.join(dir, `${String(i).padStart(4, '0')}.jpg`) });
      }
      console.log(name);
      continue;
    }
    // Every frame in between is drawn too: the camera and the crossfades need the time to pass.
    for (let i = 0, at = a; i < FRAMES; i++) {
      const next = a + ((b - a) * (i + 0.5)) / FRAMES;
      for (; at < next; at += 100) await page.evaluate((ms) => window.benchAt(ms), at);
      await page.evaluate((ms) => window.benchAt(ms), next);
      shots.push((await page.screenshot({ type: 'png' })).toString('base64'));
    }
    if (name === 'crowd') console.log('crowd', JSON.stringify(await page.evaluate(() => window.benchTime(60))));
    const sheet = await page.evaluate(async ([list, w, h, cols]) => {
      const c = document.createElement('canvas'); c.width = w * cols; c.height = h * Math.ceil(list.length / cols); const g = c.getContext('2d');
      for (const [i, data] of list.entries()) { const img = new Image(); img.src = `data:image/png;base64,${data}`; await img.decode(); g.drawImage(img, (i % cols) * w, Math.floor(i / cols) * h); }
      return c.toDataURL('image/png').split(',')[1];
    }, [shots, W, H, COLUMNS]);
    fs.writeFileSync(path.join(outDir, `${name.replace(':', '-')}.png`), Buffer.from(sheet, 'base64'));
    console.log(name);
  }
  await browser.close(); server.close();
  if (errors.length) { console.error([...new Set(errors)].slice(0, 10).join('\n')); process.exitCode = 1; }
}
