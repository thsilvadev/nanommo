/**
 * Downloads every Sketchfab model of fauna.config.mjs into tools/fauna-assets/source/<uid>/ (gitignored),
 * with meta.json (title, author, licence). Needs ~/.sketchfab_token. Already present models are kept.
 */
import fs from 'fs'; import os from 'os'; import path from 'path'; import { fileURLToPath } from 'url';
import { FAUNA } from './fauna.config.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const token = fs.readFileSync(path.join(os.homedir(), '.sketchfab_token'), 'utf8').trim();
for (const uid of new Set(Object.values(FAUNA).map((f) => f.uid).filter(Boolean))) {
  const dir = path.join(HERE, 'source', uid);
  if (fs.existsSync(path.join(dir, 'model.glb'))) continue;
  fs.mkdirSync(dir, { recursive: true });
  const m = await (await fetch(`https://api.sketchfab.com/v3/models/${uid}`)).json();
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ uid, title: m.name, author: m.user?.displayName, username: m.user?.username, authorUrl: m.user?.profileUrl, license: m.license?.label, url: m.viewerUrl }, null, 2));
  const info = await (await fetch(`https://api.sketchfab.com/v3/models/${uid}/download`, { headers: { Authorization: `Token ${token}` } })).json();
  if (!info.glb) { fs.rmSync(dir, { recursive: true }); console.log('NO GLB', uid, JSON.stringify(info).slice(0, 200)); continue; }
  fs.writeFileSync(path.join(dir, 'model.glb'), Buffer.from(await (await fetch(info.glb.url)).arrayBuffer()));
  console.log('ok', uid, m.name, m.license?.label);
  await new Promise((r) => setTimeout(r, 8000)); // the download API rate-limits
}
