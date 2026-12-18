/**
 * node preview.mjs <out.png> <clip> <frac> [id...] — contact sheet of the town animals next to the
 * character (reuses tools/monster-assets/preview; Chromium). YAW=0 looks from the front (+Z).
 */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { spawnSync } from 'node:child_process';
const here = path.dirname(fileURLToPath(import.meta.url));
const monsters = path.join(here, '../../apps/frontend/public/assets/monsters');
const fauna = JSON.parse(fs.readFileSync(path.join(here, '../../apps/frontend/public/assets/fauna/manifest.json'), 'utf8'));
// The monster shooter reads /assets/monsters/manifest.json: hand it a temporary one pointing at ../fauna/.
const manifestFile = path.join(monsters, 'manifest.json');
const original = fs.readFileSync(manifestFile, 'utf8');
const temp = Object.fromEntries(Object.entries(fauna).map(([id, m]) => [id, { file: `../fauna/${m.file}`, rig: 'native' }]));
try {
  fs.writeFileSync(manifestFile, JSON.stringify(temp));
  const r = spawnSync(process.execPath, [path.join(here, '../monster-assets/preview/shoot.mjs'), ...process.argv.slice(2)], { stdio: 'inherit', env: process.env });
  process.exitCode = r.status ?? 1;
} finally {
  fs.writeFileSync(manifestFile, original);
}
