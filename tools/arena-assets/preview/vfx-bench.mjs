#!/usr/bin/env node
// Visual-effects bench: the real arena playing one effect at a time (guide: VISUAL_EFFECTS.md).
//   node tools/arena-assets/preview/vfx-bench.mjs --serve [port]        interactive page, every effect in a loop with its sound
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
// The page is for whoever approves the effects and sounds, so it speaks Portuguese.
const bar = serve ? `<style>#bar{min-height:44px;box-sizing:border-box;display:flex;flex-wrap:wrap;gap:12px;align-items:center;padding:6px 12px;color:#f3e6c8;font:14px sans-serif}#bar button,#bar select{font:inherit;padding:4px 8px}
#start{position:fixed;inset:0;z-index:9;display:grid;place-items:center;border:0;background:#1a1420e6;color:#f3e6c8;font:24px sans-serif;cursor:pointer}</style>
<button id="start">Clique para começar, com som</button>
<div id="bar"><select id="group" title="Filtro"></select><button id="prev" title="Tecla P ou seta para a esquerda">Anterior</button><select id="pick"></select><button id="next" title="Tecla N ou seta para a direita">Próximo</button><span id="count"></span>
<label><input id="sound" type="checkbox" checked> Som</label><label>Volume <input id="volume" type="range" min="0" max="1" step="0.05" value="0.5"></label>
<label>Velocidade <input id="speed" type="range" min="0.1" max="1" step="0.1" value="1"></label><label>Zoom <input id="zoom" type="range" min="0" max="1" step="0.1" value="0"></label>
<label title="Tecla T"><input id="mark" type="checkbox"> Quero trocar este</label><button id="copy">Copiar a lista de trocas</button><span id="sounds" style="opacity:.7"></span></div>
<script type="module">while(!window.benchReady)await new Promise(r=>setTimeout(r,50));
const $=id=>document.getElementById(id),pick=$('pick'),group=$('group');
const marks=new Set(JSON.parse(localStorage.getItem('benchMarks')??'[]')),info=Object.fromEntries(benchNames.map(n=>[n,benchInfo(n)]));
const labels={sword:'Sword',greatsword:'Greatsword',dagger:'Dagger',bow:'Bow',staff:'Staff',rod:'Rod',shield:'Shield',rune:'Rune',monsters:'Monstros',essences:'Essências',statuses:'Status',moments:'Momentos',items:'Itens','basic attacks':'Ataques básicos'};
const groups=[...new Set(benchNames.map(n=>info[n].group))].sort((a,b)=>{const o=Object.keys(labels),i=x=>{const k=o.indexOf(x);return k<0?99:k};return i(a)-i(b)});
group.add(new Option('Tudo','all'));group.add(new Option('Tudo que tem som novo','sounds'));for(const g of groups)group.add(new Option(labels[g]??'Outros',g));
const fits=n=>group.value==='all'||(group.value==='sounds'?info[n].sounds.length>0:info[n].group===group.value);
const go=()=>{benchZoom(+$('zoom').value);location.hash=pick.value;$('mark').checked=marks.has(pick.value);$('count').textContent=(pick.selectedIndex+1)+' de '+pick.length;$('sounds').textContent=info[pick.value].sounds.join(', ');benchPlay(pick.value,()=>+$('speed').value,()=>$('sound').checked)};
const fill=want=>{pick.length=0;for(const n of benchNames)if(fits(n))pick.add(new Option(n,n));pick.value=want;if(pick.selectedIndex<0)pick.selectedIndex=0;go()};
const step=d=>{pick.selectedIndex=(pick.selectedIndex+d+pick.length)%pick.length;go()};
const mark=on=>{on?marks.add(pick.value):marks.delete(pick.value);$('mark').checked=on;localStorage.setItem('benchMarks',JSON.stringify([...marks]))};
group.value='sounds';group.onchange=()=>fill(pick.value);pick.onchange=$('zoom').onchange=go;$('next').onclick=()=>step(1);$('prev').onclick=()=>step(-1);
$('mark').onchange=()=>mark($('mark').checked);$('volume').oninput=()=>benchVolume(+$('volume').value);$('sound').onchange=()=>benchVolume($('sound').checked?+$('volume').value:0);
$('copy').onclick=async()=>{const text=[...marks].map(n=>n+' ('+(info[n]?.sounds.join(', ')||'visual')+')').join('\\n')||'nada marcado';try{await navigator.clipboard.writeText(text);$('copy').textContent='Copiado: '+marks.size}catch{prompt('Copie daqui:',text)}};
addEventListener('keydown',e=>{if(e.target.matches('select'))return;if(e.key==='n'||e.key==='ArrowRight')step(1);if(e.key==='p'||e.key==='ArrowLeft')step(-1);if(e.key==='t')mark(!marks.has(pick.value))});
$('start').onclick=()=>{$('start').remove();benchVolume(+$('volume').value);const want=decodeURIComponent(location.hash.slice(1));if(want&&!fits(want))group.value='all';fill(want||'skill:riposte')};</script>` : '';
const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Efeitos e sons</title><body style="margin:0;background:#1a1420">${bar}<div id="host" style="${size};position:relative"></div><script type="module" src="/bench.js"></script></body></html>`;
const types = { '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.js': 'text/javascript', '.webm': 'audio/webm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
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
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/snap/bin/chromium', args: process.env.GPU ? ['--use-angle=gl-egl', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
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
