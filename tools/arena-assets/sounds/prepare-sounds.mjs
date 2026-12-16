#!/usr/bin/env node
// Cuts, normalises and encodes the tournament's approved sounds (crowd and skills) with Chromium's Web Audio and MediaRecorder.
//   node tools/arena-assets/sounds/prepare-sounds.mjs [source-dir] [--only <prefix>]
// source-dir: the approved candidates (default ~/Documents/Projetos/nanommo-sons-candidatos, not versioned).
// --only bomb/ re-encodes just those outputs (Opus encoding is not byte-stable: the others would change for nothing).
// Writes apps/frontend/public/assets/sounds/tournament/{crowd,skills,bomb}/*.webm (Opus). Needs a Chromium (CHROMIUM=/path, default /snap/bin/chromium).
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const args = process.argv.slice(2);
const onlyAt = args.indexOf('--only');
const only = onlyAt >= 0 ? args.splice(onlyAt, 2)[1] : '';
const source = path.resolve(args[0] ?? path.join(os.homedir(), 'Documents/Projetos/nanommo-sons-candidatos'));
const out = path.join(repo, 'apps/frontend/public/assets/sounds/tournament');
const { chromium } = createRequire(path.join(repo, 'package.json'))('playwright');

/**
 * name → [source file, how to cut]. pick: 'steady' (a loopable bed), 'loudest' (a reaction), 'whole' (a one-shot, silence
 * trimmed; fadeOut in seconds), 'flatLoop' (the first `seconds` of a decaying noise, its envelope evened out, then played
 * forwards and backwards: a short hiss made into a seamless loop twice as long).
 */
const JOBS = {
  'crowd/bed_a': ['1-plateia/01-fundo-continuo_A_quendel-ambiencia.mp3', { pick: 'steady', seconds: 24, peak: 0.6 }],
  'crowd/bed_b': ['1-plateia/01-fundo-continuo_B_quendel-conversa.mp3', { pick: 'steady', seconds: 24, peak: 0.6 }],
  'crowd/crit_a': ['1-plateia/02-critico-vibra_A_quendel-forte-curto.mp3', { pick: 'loudest', seconds: 3, peak: 0.7 }],
  'crowd/crit_b': ['1-plateia/02-critico-vibra_B_quendel-forte.mp3', { pick: 'loudest', seconds: 3, peak: 0.7 }],
  'crowd/ko_a': ['1-plateia/04-abate-urro_A_quendel-forte-ritmado.mp3', { pick: 'loudest', seconds: 5, peak: 0.7 }],
  'crowd/ko_b': ['1-plateia/04-abate-urro_B_aplausos-salao.wav', { pick: 'loudest', seconds: 5, peak: 0.7 }],
  'crowd/swell_a': ['1-plateia/05-torcida-do-time_A_quendel-ritmado.mp3', { pick: 'loudest', seconds: 7, peak: 0.7 }],
  'crowd/swell_b': ['1-plateia/05-torcida-do-time_B_quendel-forte-ritmado.mp3', { pick: 'loudest', seconds: 7, peak: 0.7 }],
  'crowd/aoe': ['1-plateia/06-magia-em-area-surpresa_A_quendel-suave.mp3', { pick: 'loudest', seconds: 3, peak: 0.7 }],
  'skills/power_strike': ['3-skills/power_strike_A_impacto-pesado.wav', { pick: 'whole' }],
  'skills/heavy_swing_whoosh': ['3-skills/heavy_swing_A1_giro-swish.wav', { pick: 'whole' }],
  'skills/heavy_swing_impact': ['3-skills/heavy_swing_B_impacto-explosivo.wav', { pick: 'whole' }],
  'skills/blinkstrike': ['3-skills/blinkstrike_A1_teleporte-vento.wav', { pick: 'whole', seconds: 2.5 }],
  'skills/violent_shot_release': ['3-skills/violent_shot_A1_disparo-swish.wav', { pick: 'whole' }],
  'skills/violent_shot_hit': ['3-skills/violent_shot_A2_acerto.ogg', { pick: 'whole' }],
  'skills/fire_blast_impact': ['3-skills/fire_blast_A1_impacto-fogo-forte.wav', { pick: 'whole', seconds: 2.5 }],
  'skills/fire_blast_explosion': ['3-skills/fire_blast_A2_explosao.wav', { pick: 'whole' }],
  'skills/light_of_heaven': ['3-skills/light_of_heaven_B_cure.wav', { pick: 'whole', seconds: 2.5 }],
  'skills/wisp_flow': ['3-skills/wisp_flow_A_fluxo-cura.wav', { pick: 'whole', seconds: 2.5 }],
  'skills/war_cry': ['3-skills/war_cry_A_urro.ogg', { pick: 'whole' }],
  'skills/magic_barrier': ['3-skills/magic_barrier_B_campo-de-forca-2.ogg', { pick: 'whole' }],
  'skills/burn': ['3-skills/fire_ball_C_feitico-fogo.ogg', { pick: 'whole' }],
  // Tournament sudden death (Task 12, approved 2026-12-15): the bomb's thud on landing (the punch, without the long tail),
  // its fuse (a steam hiss looped from landing to the blast) and the blast.
  'bomb/land': ['bomba/explosao-01-oga-nenadsimic-muffled-distant.wav', { pick: 'whole', seconds: 0.9, fadeOut: 0.3, peak: 0.8 }],
  'bomb/fuse': ['bomba/pavio-02-oga-bart-steam-hiss-1.wav', { pick: 'flatLoop', seconds: 0.75, peak: 0.6 }],
  'bomb/blast': ['bomba/explosao-02-oga-joth-chunky-explosion.mp3', { pick: 'whole', seconds: 3, fadeOut: 0.6 }],
};
const jobs = Object.fromEntries(Object.entries(JOBS).filter(([name]) => name.startsWith(only)));
if (!Object.keys(jobs).length) throw new Error(`no job starts with "${only}"`);

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<!doctype html><title>sounds</title>'); }
  const file = path.join(source, url.slice(1));
  if (!file.startsWith(source) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200); fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/snap/bin/chromium', args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`);

const results = await page.evaluate(async (jobs) => {
  const RATE = 48000;
  const ctx = new AudioContext({ sampleRate: RATE });
  await ctx.resume();
  const mono = (buffer) => {
    const data = new Float32Array(buffer.length);
    for (let c = 0; c < buffer.numberOfChannels; c++) { const ch = buffer.getChannelData(c); for (let i = 0; i < data.length; i++) data[i] += ch[i] / buffer.numberOfChannels; }
    return data;
  };
  const rms = (data, frame) => {
    const out = [];
    for (let i = 0; i + frame <= data.length; i += frame) { let s = 0; for (let j = i; j < i + frame; j++) s += data[j] * data[j]; out.push(Math.sqrt(s / frame)); }
    return out;
  };
  function cut(data, { pick, seconds, peak = 0.89, fadeOut: fadeOutSeconds }) {
    const frame = RATE / 20; // 50 ms
    const env = rms(data, frame);
    let from = 0, to = data.length;
    if (pick === 'flatLoop') {
      // Even out the decay (gain = 1 / the 50 ms RMS, interpolated sample by sample), then forwards + backwards: both seams
      // (the turn and the loop's restart) join a sample to itself, so there is no click and no crossfade.
      const clip = data.slice(0, Math.min(data.length, Math.round(seconds * RATE)));
      const level = rms(clip, frame), target = Math.max(...level);
      for (let i = 0; i < clip.length; i++) {
        const at = i / frame - 0.5, k = Math.max(0, Math.min(level.length - 1, Math.floor(at))), k2 = Math.min(level.length - 1, k + 1), f = Math.max(0, Math.min(1, at - k));
        clip[i] *= target / Math.max(1e-4, level[k] * (1 - f) + level[k2] * f);
      }
      const body = new Float32Array(clip.length * 2);
      body.set(clip); body.set(clip.slice().reverse(), clip.length);
      let max = 0; for (const v of body) max = Math.max(max, Math.abs(v));
      for (let i = 0; i < body.length; i++) body[i] *= max > 0 ? peak / max : 1;
      return body;
    }
    if (pick === 'whole') {
      const top = Math.max(...env), floor = top * 0.03;
      const first = env.findIndex((v) => v > floor), last = env.length - 1 - [...env].reverse().findIndex((v) => v > floor);
      from = Math.max(0, first * frame - frame); to = Math.min(data.length, (last + 2) * frame);
      if (seconds) to = Math.min(to, from + seconds * RATE);
    } else {
      const win = Math.round((seconds * RATE) / frame);
      const mean = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += env[i]; return s / (b - a); };
      const sorted = [...env].sort((a, b) => a - b), median = sorted[sorted.length >> 1];
      let best = 0, score = -Infinity;
      for (let i = 0; i + win <= env.length; i += 2) {
        const m = mean(i, i + win);
        let s;
        if (pick === 'loudest') s = m;
        else { if (m < median) continue; let v = 0; for (let j = i; j < i + win; j++) v += (env[j] - m) ** 2; s = -Math.sqrt(v / win) / m; }
        if (s > score) { score = s; best = i; }
      }
      from = best * frame; to = Math.min(data.length, from + seconds * RATE);
    }
    let clip = data.slice(from, to);
    if (pick === 'steady') {
      // Seamless loop: the last second fades into the first.
      const x = RATE;
      const head = clip.slice(0, x), body = clip.slice(x);
      for (let i = 0; i < x; i++) { const t = i / x; body[body.length - x + i] = body[body.length - x + i] * Math.cos(t * Math.PI / 2) + head[i] * Math.sin(t * Math.PI / 2); }
      clip = body;
    } else {
      const fadeIn = Math.round(RATE * (pick === 'whole' ? 0.005 : 0.12)), fadeOut = Math.round(RATE * (fadeOutSeconds ?? (pick === 'whole' ? 0.06 : 0.12)));
      for (let i = 0; i < fadeIn && i < clip.length; i++) clip[i] *= i / fadeIn;
      for (let i = 0; i < fadeOut && i < clip.length; i++) clip[clip.length - 1 - i] *= i / fadeOut;
    }
    let max = 0; for (const v of clip) max = Math.max(max, Math.abs(v));
    const gain = max > 0 ? peak / max : 1;
    for (let i = 0; i < clip.length; i++) clip[i] *= gain;
    return clip;
  }
  async function encode(clip) {
    const buffer = ctx.createBuffer(1, clip.length, RATE);
    buffer.copyToChannel(clip, 0);
    const src = ctx.createBufferSource(); src.buffer = buffer;
    const dest = ctx.createMediaStreamDestination(); dest.channelCount = 1;
    src.connect(dest);
    const rec = new MediaRecorder(dest.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 96000 });
    const chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    const done = new Promise((resolve) => { rec.onstop = resolve; });
    rec.start();
    src.start();
    await new Promise((resolve) => { src.onended = resolve; });
    await new Promise((resolve) => setTimeout(resolve, 150));
    rec.stop(); await done;
    const bytes = new Uint8Array(await new Blob(chunks, { type: 'audio/webm' }).arrayBuffer());
    let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  return Promise.all(Object.entries(jobs).map(async ([name, [file, how]]) => {
    const decoded = await ctx.decodeAudioData(await (await fetch('/' + encodeURIComponent(file).replace(/%2F/g, '/'))).arrayBuffer());
    const clip = cut(mono(decoded), how);
    let peak = 0; for (const v of clip) peak = Math.max(peak, Math.abs(v));
    return { name, seconds: clip.length / RATE, peak, data: await encode(clip) };
  }));
}, jobs);

await browser.close();
server.close();
let total = 0;
for (const { name, seconds, peak, data } of results) {
  const file = path.join(out, name + '.webm');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const bytes = Buffer.from(data, 'base64');
  fs.writeFileSync(file, bytes);
  total += bytes.length;
  console.log(`${name.padEnd(28)} ${seconds.toFixed(2).padStart(6)} s  peak ${peak.toFixed(2)}  ${(bytes.length / 1024).toFixed(0).padStart(4)} KB`);
}
console.log(`total ${(total / 1024).toFixed(0)} KB`);
