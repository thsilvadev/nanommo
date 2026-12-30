/**
 * node tiles.mjs: cuts out/map.png into one picture per cell (apps/frontend/public/assets/maps/tiles/<col>-<row>.webp),
 * and makes the whole map from it. Then bump MAP_ART_VERSION in features/play/map-art.ts.
 */
import { existsSync, mkdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { CELL, COLS, CURRENT, FINAL_CELL, ROOT, ROWS } from './cells.mjs';

export const TILES = path.join(ROOT, 'apps/frontend/public/assets/maps/tiles');
export const TILE_BYTES = 90_000, WHOLE_BYTES = 1_200_000;

/** The best quality under the limit. */
export async function webpUnder(image, limit, from = 84) {
  for (let quality = from; ; quality -= 6) {
    const data = await image.clone().webp({ quality, effort: 5, smartSubsample: true }).toBuffer();
    if (data.length <= limit || quality <= 30) return data;
  }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  if (!existsSync(CURRENT)) throw new Error('no out/map.png: run enlarge.mjs first');
  mkdirSync(TILES, { recursive: true });
  const { data, info } = await sharp(CURRENT).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const map = () => sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } });
  let total = 0, worst = 0;
  const all = Array.from({ length: COLS * ROWS }, (_, i) => [i % COLS, Math.floor(i / COLS)]);
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let one = all.pop(); one; one = all.pop()) {
      const [col, row] = one, tile = await webpUnder(map().extract({ left: col * FINAL_CELL, top: row * FINAL_CELL, width: FINAL_CELL, height: FINAL_CELL }), TILE_BYTES);
      await writeFile(path.join(TILES, `${col}-${row}.webp`), tile); total += tile.length; worst = Math.max(worst, tile.length);
    }
  }));
  const whole = await webpUnder(map().resize(COLS * CELL, ROWS * CELL, { kernel: 'lanczos3' }), WHOLE_BYTES, 90);
  await writeFile(path.join(ROOT, 'apps/frontend/assets/maps/map-background.webp'), whole);
  console.log(`${COLS * ROWS} tiles, ${(total / 1e6).toFixed(1)} MB, the largest ${Math.round(worst / 1000)} KB; whole map ${(whole.length / 1e6).toFixed(2)} MB`);
}
