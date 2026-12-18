/**
 * node build.mjs [id ...] — builds apps/frontend/public/assets/fauna/<id>.glb (+ manifest.json).
 * Sources: tools/fauna-assets/source/<uid>/model.glb (run fetch-sources.mjs first).
 * Output contract: root node `Fauna`, feet at y=0, facing +Z, metres; lowercase clips from fauna.config.mjs.
 */
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, resample, weld, metalRough } from '@gltf-transform/functions';
import { buildNative } from '../monster-assets/lib/native.mjs';
import sharp from 'sharp';
import { FAUNA } from './fauna.config.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '../../apps/frontend/public/assets/fauna');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
fs.mkdirSync(OUT, { recursive: true });
const manifestFile = path.join(OUT, 'manifest.json');
const manifest = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : {};
const only = process.argv.slice(2);

/**
 * Texture recolours, per pixel: `map(h, s, l, u, v)` (hue in degrees, texture coords 0..1) returns a new [h, s, l]
 * or null to keep the pixel.
 * hyacinth: the scarlet macaw source turned into an arara-azul (Anodorhynchus hyacinthinus): every red, yellow,
 * green and blue feather becomes cobalt blue (its own light and shade kept); the pale bare skin becomes the yellow
 * eye ring inside the eye's patch of the atlas and the dark beak elsewhere; greys, claws and the dark beak stay.
 */
const RECOLORS = {
  hyacinth: (h, s, l, u, v) => {
    if (l > 0.66) return u > 0.43 && u < 0.56 && v > 0.66 && v < 0.76 ? [48, 0.92, 0.56] : [25, 0.08, 0.2];
    if (s < 0.18) return null;
    if (h >= 25 && h < 70 && s > 0.6) return [222, 0.62, 0.3 + l * 0.18];
    return [222, 0.58, Math.min(0.5, 0.12 + l * 0.62)];
  },
};

for (const [id, cfg] of Object.entries(FAUNA)) {
  if (only.length && !only.includes(id)) continue;
  const src = path.join(HERE, 'source', cfg.uid, 'model.glb');
  if (!fs.existsSync(src)) throw new Error(`${id}: missing ${src} — run node fetch-sources.mjs`);
  const doc = await io.read(src);
  await doc.transform(metalRough());
  if (cfg.recolor) for (const t of doc.getRoot().listTextures()) t.setImage(await recolor(t.getImage(), RECOLORS[cfg.recolor])).setMimeType('image/png');
  // buildNative measures on `Idle`; the rest keep our lowercase names.
  const { idle, ...rest } = cfg.clips;
  const info = buildNative(doc, id, { ...cfg, clips: { Idle: idle, ...rest }, onlyIdle: true });
  for (const a of doc.getRoot().listAnimations()) if (a.getName() === 'Idle') a.setName('idle');
  for (const n of doc.getRoot().listNodes()) if (n.getName() === 'Monster') n.setName('Fauna');
  await doc.transform(resample(), weld(), dedup(), prune());
  const file = `${id}.glb`;
  await io.write(path.join(OUT, file), doc);
  const clips = doc.getRoot().listAnimations().map((a) => a.getName());
  manifest[id] = { file, height: info.height, clips };
  console.log(id, file, `${(fs.statSync(path.join(OUT, file)).size / 1024).toFixed(0)} KB`, info.height, 'm', clips.join(','));
}
fs.writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);

async function recolor(bytes, map) {
  const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    const px = i / 4;
    const out = map(h, s, l, (px % info.width) / info.width, Math.floor(px / info.width) / info.height);
    if (!out) continue;
    const [r, g, b] = hslToRgb(...out);
    data[i] = r; data[i + 1] = g; data[i + 2] = b;
  }
  return new Uint8Array(await sharp(data, { raw: info }).png().toBuffer());
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

