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
import { FAUNA } from './fauna.config.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '../../apps/frontend/public/assets/fauna');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
fs.mkdirSync(OUT, { recursive: true });
const manifestFile = path.join(OUT, 'manifest.json');
const manifest = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : {};
const only = process.argv.slice(2);

for (const [id, cfg] of Object.entries(FAUNA)) {
  if (only.length && !only.includes(id)) continue;
  const src = path.join(HERE, 'source', cfg.uid, 'model.glb');
  if (!fs.existsSync(src)) throw new Error(`${id}: missing ${src} — run node fetch-sources.mjs`);
  const doc = await io.read(src);
  await doc.transform(metalRough());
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
