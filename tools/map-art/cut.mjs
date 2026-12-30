/** node cut.mjs <block>: the piece of today's art, the mask (white: repaint) and the text for the generator, in work/<block>/. */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { COLS, CURRENT, HERE, RATIOS, SOURCE, blockBox, boxPixels, colOf, rowOf } from './cells.mjs';

/** White over the block's cells, reaching a little into the neighbours so the join falls outside them. */
export function maskSvg(box, width, height, reach = 0.12) {
  const sx = width / box.width, sy = height / box.height;
  const rects = box.cells.map((cell) => {
    const x = (colOf(cell.x) - box.left - reach) * sx, y = (rowOf(cell.y) - box.top - reach) * sy;
    return `<rect x="${x}" y="${y}" width="${(1 + 2 * reach) * sx}" height="${(1 + 2 * reach) * sy}" rx="${0.12 * sx}" fill="#fff"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#000"/>${rects.join('')}</svg>`;
}

const percent = (value) => Math.round(value * 100);
/** Only the landscape: no name of the game, of a place or of a person. */
export function promptOf(box) {
  const places = box.cells.map((cell) => {
    const left = (colOf(cell.x) - box.left) / box.width, top = (rowOf(cell.y) - box.top) / box.height;
    return `- from ${percent(left)}% to ${percent(left + 1 / box.width)}% across and ${percent(top)}% to ${percent(top + 1 / box.height)}% down: ${cell.scene}.`;
  });
  return [
    'Edit the first image, a hand-painted fantasy world map seen from a high three-quarter angle. The second image is the mask: repaint only its white area and keep everything else exactly as it is.',
    'Match the painting: same camera angle, same scale of trees, houses and paths, same warm daylight and brushwork, sharper detail. Paths, coasts and rivers that cross the edge of the white area must continue without a break, and the joins must not show.',
    'What to paint, by position in the picture:', ...places,
    'Resources are small details at the scale of the houses. No text, letters, icons, borders, grid lines, frames or people.',
  ].join('\n');
}

export async function cut(name) {
  const box = blockBox(name), [width, height] = RATIOS[box.ratio], dir = path.join(HERE, 'work', name);
  mkdirSync(dir, { recursive: true });
  const map = existsSync(CURRENT) ? CURRENT : SOURCE, { width: across } = await sharp(map).metadata();
  await sharp(map).removeAlpha().extract(boxPixels(box, across / COLS)).resize(width, height, { kernel: 'lanczos3', fit: 'fill' }).png().toFile(path.join(dir, 'base.png'));
  await sharp(Buffer.from(maskSvg(box, width, height))).removeAlpha().threshold(128).png().toFile(path.join(dir, 'mask.png'));
  writeFileSync(path.join(dir, 'prompt.txt'), promptOf(box) + '\n');
  return { box, dir, width, height };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { box, dir, width, height } = await cut(process.argv[2]);
  console.log(`${dir}: ${box.ratio}, ${width}x${height}, ${Math.round(width / box.width)} px per cell`);
}
