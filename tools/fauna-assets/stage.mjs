#!/usr/bin/env node
// Development aid: a live test page of one town animal, in its real town, with the real TownRuntime.
//   node tools/fauna-assets/stage.mjs [mapId] [animalId] [--port=8790] [--shots=<out-dir>]
// The animal's legs come from its REAL server brain (apps/api dist), simulated here on the real
// town_scenes.json with one player standing near its home; the page plays a looping reel of the
// interesting parts (a column trip, the unicycle, following and poking the player, the flee on a click).
// --shots: instead of serving, saves a few stills of every reel part (SwiftShader) and exits.
// Needs `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`, and a Chromium for --shots.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const frontend = path.join(repo, 'apps/frontend');
const require = createRequire(import.meta.url);
const esbuild = createRequire(path.join(frontend, 'package.json'))(require.resolve('esbuild', { paths: [path.join(repo, 'node_modules/.pnpm/esbuild@0.23.0/node_modules')] }));

const flags = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? 'true']; }));
const [mapId = 'map_aramaia_city', animalId = 'aramaia_monkey'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));

// ---- The reel, from the real brain --------------------------------------------------------------
const { TownNav, Mulberry32 } = require(path.join(repo, 'packages/shared/dist'));
const { FAUNA_BRAINS } = require(path.join(repo, 'apps/api/dist/apps/api/src/modules/town-fauna/town-fauna.service'));
const { initialFaunaState } = require(path.join(repo, 'apps/api/dist/apps/api/src/modules/town-fauna/brains/brain.types'));
const def = JSON.parse(fs.readFileSync(path.join(repo, 'town_scenes.json'), 'utf8')).towns.find((t) => t.mapId === mapId);
const animal = def?.fauna?.find((a) => a.id === animalId);
if (!animal) { console.error(`No animal ${animalId} in ${mapId}`); process.exit(2); }
const brain = FAUNA_BRAINS[animal.species];
const nav = new TownNav(def);
const self = { id: 'self', ...(nav.nearestReachable(animal.home.x + 3, animal.home.z + 2, def.spawn.x, def.spawn.z) ?? [def.spawn.x, def.spawn.z]).reduce((o, v, i) => ({ ...o, [i ? 'z' : 'x']: v }), {}) };

/** Runs the brain every 500 ms for `ms`; `clickAt` (ms from start) sends one click from the player. */
function simulate(ms, clickAt = null) {
  const t0 = 1_800_000_000_000;
  let state = initialFaunaState();
  const legs = [];
  for (let t = t0; t <= t0 + ms; t += 500) {
    const clickedBy = clickAt != null && t - t0 >= clickAt && t - t0 < clickAt + 500 ? 'self' : null;
    const next = brain(state, { now: t, def, nav, animal, players: [self], holderId: null, clickedBy, rng: new Mulberry32(`${animal.id}:${state.decision}`) });
    if (next.leg && next.leg !== state.leg) legs.push({ leg: next.leg, mode: next.mode });
    state = next;
  }
  return legs;
}

/** Consecutive legs whose mode is in `modes`, starting at the first leg `start` accepts. */
function cut(legs, start, modes) {
  const i = legs.findIndex(start);
  if (i < 0) return [];
  let j = i;
  while (j + 1 < legs.length && modes.has(legs[j + 1].mode)) j++;
  return legs.slice(i, j + 2).map((l) => l.leg); // + the settling leg after it
}
const COLUMN = new Set(['toPerch', 'toBase', 'climbUp', 'onTop', 'top', 'hidden', 'topRest', 'toEdge', 'climbDown', 'leaveBase']);
const long = simulate(30 * 60_000);
const parts = [];
if (animal.species === 'monkey') {
  parts.push(['column (sit on top)', cut(long, (l) => l.mode === 'toPerch' && !long.some((o) => o.mode === 'hidden' && o.leg.startAt > l.leg.startAt && o.leg.startAt - l.leg.startAt < 20_000), COLUMN)]);
  parts.push(['unicycle', cut(long, (l) => l.mode === 'unicycle', new Set(['unicycle']))]);
  parts.push(['follow + poke the player', cut(long, (l) => l.mode === 'follow', new Set(['follow']))]);
  // A click while it walks on the ground: scream, run to the nearest column, climb it.
  const walkAt = long.find((l) => l.mode === 'roam' && l.leg.gait === 'walk');
  const clicked = simulate((walkAt.leg.startAt - 1_800_000_000_000) + 40_000, walkAt.leg.startAt - 1_800_000_000_000 + 500);
  parts.push(['flee on a click', cut(clicked, (l) => l.mode === 'flee', new Set(['flee', ...COLUMN]))]);
} else {
  parts.push(['life', long.slice(0, 40).map((l) => l.leg)]);
}
// One timeline: each part shifted to follow the previous one (1.5 s apart; the animal jumps between parts).
const reel = [];
let at = 0;
for (const [name, legs] of parts) {
  if (!legs.length) { console.warn(`no "${name}" in 30 simulated minutes`); continue; }
  const shift = at - legs[0].startAt;
  const moved = legs.map((l) => ({ ...l, startAt: l.startAt + shift, endAt: l.endAt + shift, sound: l.sound ? { ...l.sound, at: l.sound.at + shift } : null }));
  const end = Math.max(...moved.map((l) => l.endAt), moved.at(-1).startAt + 3000);
  reel.push({ name, start: at, end, legs: moved });
  at = end + 1500;
}
const total = at;
console.log(`reel ${(total / 1000).toFixed(1)} s:`, reel.map((p) => `${p.name} ${(p.start / 1000).toFixed(1)}–${(p.end / 1000).toFixed(1)} s (${p.legs.length} legs: ${[...new Set(p.legs.map((l) => l.gait))].join(',')})`).join(' | '));

// ---- The page --------------------------------------------------------------------------------------
const bundle = await esbuild.build({
  entryPoints: [path.join(here, 'stage-entry.ts')], bundle: true, write: false, format: 'esm', target: 'es2022',
  nodePaths: [path.join(frontend, 'node_modules')], logLevel: 'error', tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
});
const js = bundle.outputFiles[0].text;
const setup = { mapId, animalId, self, reel, total };
const html = `<!doctype html><html><head><title>fauna stage · ${animalId}</title></head><body style="margin:0;background:#111;color:#eee;font:14px system-ui">
<div id="host" style="width:100vw;height:100vh;position:relative"></div>
<div id="hud" style="position:fixed;left:12px;top:10px;background:#000a;padding:6px 10px;border-radius:6px"></div>
<script>window.STAGE=${JSON.stringify(setup)}</script><script type="module" src="/stage.js"></script></body></html>`;
const types = { '.glb': 'model/gltf-binary', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.js': 'text/javascript', '.mp3': 'audio/mpeg' };
const ROOT_DATA = new Set(['town_scenes.json', 'maps.json']);
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(html); }
  if (url === '/stage.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(js); }
  const name = url.startsWith('/data/') ? url.slice('/data/'.length) : null;
  const base = name && ROOT_DATA.has(name) ? repo : path.join(frontend, 'public');
  const file = name && ROOT_DATA.has(name) ? path.join(repo, name) : path.join(base, url);
  if (!file.startsWith(base) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(flags.shots ? 0 : Number(flags.port ?? 8790), '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const url = `http://127.0.0.1:${server.address().port}/`;

if (!flags.shots) {
  console.log(`fauna stage: ${url}  (Ctrl+C to stop)`);
} else {
  const { chromium } = createRequire(path.join(repo, 'package.json'))('playwright');
  const out = flags.shots;
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/snap/bin/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => window.stageReady === true, null, { timeout: 120000 });
  let n = 0;
  for (const part of reel) {
    // Stills at the midpoint of every leg of the part with a new gait (the interesting moments).
    const seen = new Set();
    for (const l of part.legs) {
      const key = `${l.gait}:${l.to.y ? 'up' : 'ground'}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const t = (l.startAt + Math.min(l.endAt, l.startAt + 8000)) / 2;
      await page.evaluate((tt) => window.seek(tt), t);
      await page.waitForTimeout(400);
      const file = path.join(out, `${String(++n).padStart(2, '0')}-${part.name.replace(/\W+/g, '_')}-${l.gait}${l.to.y ? '-up' : ''}.png`);
      await page.screenshot({ path: file });
      console.log(path.basename(file));
    }
  }
  await browser.close();
  server.close();
  if (errors.length) { console.error(errors.slice(0, 5).join('\n')); process.exitCode = 1; }
}
