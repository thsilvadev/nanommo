// Source contract: every image the loading screen asks for exists, is cached across reloads, and monsters/NPCs are 3D only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '../../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (url) => ['apps/frontend/assets', 'apps/frontend/public/assets'].some((dir) => fs.existsSync(path.join(root, dir, url.replace('/assets/', ''))));

// Interface images: the list in the service, evaluated as written.
const source = read('apps/frontend/src/app/features/play/ui-image-preload.service.ts');
const list = new Function('return [' + source.split('STATIC_UI_IMAGES: readonly string[] = [')[1].split('\n];')[0] + ']')();
assert.ok(list.length > 20);
for (const url of list) assert.ok(exists(url), url + ' exists');

// Literal interface images used by the app are all in that list (or come from a catalogue).
const files = fs.readdirSync(path.join(root, 'apps/frontend/src'), { recursive: true }).map(String).filter((f) => /\.(ts|html|css)$/.test(f) && !f.endsWith('.spec.ts'));
for (const file of files) {
  const text = read('apps/frontend/src/' + file);
  for (const [url] of text.matchAll(/\/assets\/ui\/[\w./-]+\.(?:svg|png|webp|apng)/g)) assert.ok(list.includes(url), `${file}: ${url} is loaded on the loading screen`);
  assert.ok(!/\/assets\/(monsters|npcs)\/[^\n]{0,60}\.(svg|png)/.test(text), file + ' has no 2D monster or NPC picture');
}

// Catalogue images.
const walk = (value, out = []) => { if (Array.isArray(value)) value.forEach((v) => walk(v, out)); else if (value && typeof value === 'object') { if (typeof value.id === 'string' && value.type) out.push(value); else Object.values(value).forEach((v) => walk(v, out)); } return out; };
const illustrations = JSON.parse(read('apps/frontend/assets/ui/items/illustrations/manifest.json')).items;
for (const item of walk(JSON.parse(read('items.json')))) {
  const folder = { equipment: 'equipment', monster_part: 'monster_parts', material: 'materials', essence: 'essences' }[item.type] ?? 'consumables';
  const file = item.type === 'essence' || (item.usableFor ?? []).includes('equipment_refinement') ? item.id + '_alpha.png' : item.id + '.svg';
  assert.ok(exists(`/assets/ui/items/svg-noframe/${folder}/${file}`), item.id + ' has an icon');
  if (illustrations[item.id]) assert.ok(exists('/assets/ui/items/illustrations/' + illustrations[item.id]), item.id + ' illustration exists');
}

// Cache headers: images yes, the illustration manifest no (a new set must not be paired with an old manifest).
const rules = JSON.parse(read('vercel.json')).headers.map((h) => ({ re: new RegExp('^' + h.source.replace(/:\w+\(([^)]*)\)/g, '($1)') + '$'), cache: h.headers.find((x) => x.key === 'Cache-Control')?.value }));
const cache = (url) => rules.find((r) => r.re.test(url))?.cache;
for (const url of ['/assets/ui/coin.svg', '/assets/ui/items/illustrations/pot_hp_small.webp', '/assets/ui/items/svg-noframe/consumables/food_bread.svg']) assert.equal(cache(url), 'public, max-age=86400, stale-while-revalidate=604800', url);
assert.equal(cache('/assets/ui/items/illustrations/manifest.json'), undefined);
console.log('ok');
