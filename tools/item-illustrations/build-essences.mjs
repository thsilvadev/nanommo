/**
 * Icons of the monster essences: the monster's face (its own 3D model) inside a coloured drop.
 *   npm run essences [-- <monster> ...]
 * Writes, per essence, the looping `svg-noframe/essences/<id>_alpha.png` (APNG), the still `<id>.svg` shown
 * until that one has downloaded, and the still framed `svg/essences/<id>.svg`, plus `contact-essences.png` for review (gitignored). Framing and colours: essences/config.mjs.
 */
import fs from 'node:fs'; import path from 'node:path';
import sharp from 'sharp';
import { ESSENCES } from './essences/config.mjs';
import { openPage, repo } from './essences/browser.mjs';
import { encodeApng } from './lib/apng.mjs';

const SIZE = 112, FRAMES = 14, DELAY_MS = 130, MAX_BYTES = 80 * 1024;
const items = path.join(repo, 'apps/frontend/assets/ui/items');
const outAnimated = path.join(items, 'svg-noframe/essences'), outStill = path.join(items, 'svg/essences');
const names = Object.fromEntries((JSON.parse(fs.readFileSync(path.join(repo, 'items.json'), 'utf8')).essences ?? []).map((item) => [item.id, item.name]));
const manifest = JSON.parse(fs.readFileSync(path.join(repo, 'apps/frontend/public/assets/monsters/manifest.json'), 'utf8'));
const only = process.argv.slice(2), ids = Object.keys(ESSENCES).filter((id) => !only.length || only.includes(id));

/** The same slot frame as the other framed icons, in the epic rim, around the still drop. */
const framed = (id, name, webp) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="${name}"><title>${name}</title><defs><radialGradient id="${id}_bg" cx=".5" cy=".38" r=".8"><stop offset="0" stop-color="#2e2440"/><stop offset="1" stop-color="#0b0910"/></radialGradient><linearGradient id="${id}_rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e2b8ff"/><stop offset=".5" stop-color="#a45fe0"/><stop offset="1" stop-color="#4f2380"/></linearGradient></defs><rect x="3" y="3" width="122" height="122" rx="16" fill="url(#${id}_bg)"/><image x="12" y="12" width="104" height="104" href="data:image/webp;base64,${webp.toString('base64')}"/><rect x="8.5" y="8.5" width="111" height="111" rx="12" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="1.5"/><rect x="3" y="3" width="122" height="122" rx="16" fill="none" stroke="url(#${id}_rim)" stroke-width="4"/></svg>\n`;

/** The finest colours that fit the size limit. One palette for the whole loop, or the colours would flicker between frames. */
async function fitLoop(id, strip) {
  for (const quality of [80, 70, 60, 50, 40, 30]) {
    const reduced = await sharp(strip, { raw: { width: SIZE, height: SIZE * FRAMES, channels: 4 } }).png({ palette: true, colours: 256, dither: 0, quality }).toBuffer();
    const pixels = await sharp(reduced).ensureAlpha().raw().toBuffer();
    const apng = encodeApng(pixels, { width: SIZE, height: SIZE, delayMs: DELAY_MS });
    if (apng.length <= MAX_BYTES) return apng;
  }
  throw new Error(`${id} does not fit in ${MAX_BYTES} bytes`);
}

/** The first moment of the loop, same size and place, so that the switch to the loop does not show. */
const plain = (name, webp) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}" role="img" aria-label="${name}"><title>${name}</title><image width="${SIZE}" height="${SIZE}" href="data:image/webp;base64,${webp.toString('base64')}"/></svg>\n`;

fs.mkdirSync(outAnimated, { recursive: true });
fs.mkdirSync(outStill, { recursive: true });
const { page, close } = await openPage();
const cells = [];
let total = 0;
try {
  for (const monster of ids) {
    const id = `essence_${monster}`, { drop, view, bright } = ESSENCES[monster];
    const face = await page.evaluate((input) => window.renderFace(input), { ...manifest[monster], view });
    const art = await page.evaluate((input) => window.paintEssence(input), { face, bright, drop, frames: FRAMES, size: SIZE });
    const strip = Buffer.concat(art.frames.map((frame) => Buffer.from(frame, 'base64')));
    const apng = await fitLoop(id, strip);
    fs.writeFileSync(path.join(outAnimated, `${id}_alpha.png`), apng);
    const still = sharp(Buffer.from(art.still, 'base64'), { raw: { width: SIZE, height: SIZE, channels: 4 } });
    const webp = await still.clone().webp({ quality: 88 }).toBuffer(), name = names[id] ?? id;
    fs.writeFileSync(path.join(outAnimated, `${id}.svg`), plain(name, webp));
    fs.writeFileSync(path.join(outStill, `${id}.svg`), framed(id, name, webp));
    cells.push(await still.png().toBuffer());
    total += apng.length;
    console.log(id, `${(apng.length / 1024).toFixed(1)} KB`);
  }
} finally { await close(); }
console.log(`${ids.length} essences, ${(total / 1024).toFixed(0)} KB of animated icons`);

// Review sheet: every still at the bag's size (44 px) and at twice that, on the bag's own background.
const COLUMNS = 10, CELL = 150;
const layers = [];
for (const [i, cell] of cells.entries()) {
  const left = (i % COLUMNS) * CELL, top = Math.floor(i / COLUMNS) * 110;
  layers.push({ input: await sharp(cell).resize(44).toBuffer(), left: left + 4, top: top + 50 }, { input: await sharp(cell).resize(88).toBuffer(), left: left + 56, top: top + 8 });
  layers.push({ input: Buffer.from(`<svg width="${CELL}" height="14"><text x="4" y="11" font-size="11" fill="#cbb58c" font-family="sans-serif">${ids[i]}</text></svg>`), left, top: top + 96 });
}
await sharp({ create: { width: COLUMNS * CELL, height: Math.ceil(cells.length / COLUMNS) * 110, channels: 3, background: '#100c09' } }).composite(layers).png().toFile(path.join(import.meta.dirname, 'contact-essences.png'));
