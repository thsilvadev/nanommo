/** node cut.mjs <block>: the piece of today's art, the mask (white: repaint) and the text for the generator, in work/<block>/. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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

/** Pixels a cell keeps under the mask: a house is still a red blot in its place. */
export const DETAIL = 36;

const percent = (value) => Math.round(value * 100);
/** Only the landscape: no name of the game, of a place or of a person. */
export function promptOf(box) {
  const places = box.cells.map((cell) => {
    const left = (colOf(cell.x) - box.left) / box.width, top = (rowOf(cell.y) - box.top) / box.height;
    return `- from ${percent(left)}% to ${percent(left + 1 / box.width)}% across and ${percent(top)}% to ${percent(top + 1 / box.height)}% down: ${cell.scene}.`;
  });
  return [
    'Edit the first image, a hand-painted fantasy world map seen from a high three-quarter angle. The second image is the mask: repaint only its white area and keep everything else exactly as it is.',
    'The white area is out of focus on purpose: its blots of colour only show what goes where. Paint it from scratch as a finished, crisp, detailed digital painting by a professional game artist, as sharp as the finished parts of the map. Where a description says "as it is now", keep the composition, positions and sizes, but draw each thing properly: houses with walls, doors, windows and tiled roofs; trees with separate leafy crowns; rocks with clean planes; waves and foam as soft painted strokes. No melted shapes, no scribbles, no dark holes.',
    'Same high three-quarter camera angle, same scale of trees, houses and paths, same warm daylight as the rest of the map. Paths, coasts and rivers that cross the edge of the white area must continue without a break, and the joins must not show.',
    'What to paint, by position in the picture:', ...places,
    'Resources are small details at the scale of the houses. No text, letters, icons, borders, grid lines, frames or people.',
  ].join('\n');
}

/**
 * The old picture under the mask, out of focus: `detail` pixels a cell. What is legible the generator only retouches,
 * smears included; blots of colour give it the composition and leave the drawing to it.
 */
export async function outOfFocus(base, mask, box, width, height, detail) {
  const raw = (image) => image.removeAlpha().raw().toBuffer();
  const blots = await sharp(base).resize(Math.round(box.width * detail), Math.round(box.height * detail), { fit: 'fill' }).png().toBuffer();
  // The blur after enlarging matters: without it the blots are little squares, and the generator paints the squares.
  const large = await sharp(blots).resize(width, height, { fit: 'fill', kernel: 'cubic' }).removeAlpha().blur(width / box.width / detail * 0.6).png().toBuffer();
  const [sharpOne, soft, area] = await Promise.all([raw(sharp(base)), raw(sharp(large)), sharp(mask).extractChannel(0).raw().toBuffer()]);
  for (let i = 0; i < area.length; i++) if (area[i] > 127) for (let c = 0; c < 3; c++) sharpOne[i * 3 + c] = soft[i * 3 + c];
  return sharp(sharpOne, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

/** Turns what is there to blue moonlight where the drawing is white: the generator keeps the light it finds. */
export async function night(base, where, width, height, cell) {
  const [{ data }, mask] = await Promise.all([sharp(base).removeAlpha().raw().toBuffer({ resolveWithObject: true }), sharp(where).flatten({ background: '#000' }).extractChannel(0).blur(cell / 14).raw().toBuffer()]);
  const dark = [6, 20, 52], light = [92, 170, 205];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const o = i * 3, w = mask[i] / 255, l = Math.min(1, (data[o] * 0.3 + data[o + 1] * 0.59 + data[o + 2] * 0.11) / 215) ** 1.25;
    for (let c = 0; c < 3; c++) data[o + c] = Math.round(data[o + c] * (1 - w) + (dark[c] + (light[c] - dark[c]) * l) * w);
  }
  return sharp(data, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

/** Lays pieces of the map (`from`: column, row, width, height in cells) at `to`, scaled or mirrored, with a soft round edge. */
export async function stamp(base, map, cell, pieces, box, scale) {
  const layers = await Promise.all(pieces.map(async (one) => {
    const [left, top, w, h] = one.from.map((value) => Math.round(value * cell)), width = Math.round(one.from[2] * one.scale * scale), height = Math.round(one.from[3] * one.scale * scale);
    const edge = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><radialGradient id="g"><stop offset=".72" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="100%" height="100%" rx="${width * 0.4}" fill="url(#g)"/></svg>`);
    const piece = sharp(map).extract({ left, top, width: w, height: h }).flop(!!one.flip).resize(width, height, { fit: 'fill' }).ensureAlpha();
    return { input: await sharp(await piece.png().toBuffer()).composite([{ input: edge, blend: 'dest-in' }]).png().toBuffer(), left: Math.round((one.to[0] - box.left) * scale), top: Math.round((one.to[1] - box.top) * scale) };
  }));
  return sharp(base).composite(layers).png().toBuffer();
}

export async function cut(name, detail = DETAIL) {
  const box = blockBox(name), [width, height] = RATIOS[box.ratio], dir = path.join(HERE, 'work', name);
  mkdirSync(dir, { recursive: true });
  const map = existsSync(CURRENT) ? CURRENT : SOURCE, { width: across } = await sharp(map).metadata();
  let base = await sharp(map).removeAlpha().extract(boxPixels(box, across / COLS)).resize(width, height, { kernel: 'lanczos3', fit: 'fill' }).png().toBuffer();
  await sharp(Buffer.from(maskSvg(box, width, height))).removeAlpha().threshold(128).png().toFile(path.join(dir, 'mask.png'));
  // drafts/<block>.svg: what is to be there and is not in the old art, roughly, in map cells. It goes out of focus with the rest.
  const draft = (kind) => { const file = path.join(HERE, 'drafts', `${name}${kind}.svg`); return existsSync(file) && Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${box.left} ${box.top} ${box.width} ${box.height}" preserveAspectRatio="none">${readFileSync(file, 'utf8')}</svg>`); };
  // drafts/<block>.json: pieces of the finished map to stand elsewhere. Out of focus they look like the real thing, and
  // are painted as such; flat shapes tend to be painted as flat shapes.
  const pieces = path.join(HERE, 'drafts', `${name}.json`);
  if (existsSync(pieces)) base = await stamp(base, map, across / COLS, JSON.parse(readFileSync(pieces, 'utf8')), box, width / box.width);
  if (draft('')) base = await sharp(base).composite([{ input: draft('') }]).png().toBuffer();
  if (draft('.night')) base = await night(base, draft('.night'), width, height, width / box.width);
  await sharp(detail ? await outOfFocus(base, path.join(dir, 'mask.png'), box, width, height, detail) : base).toFile(path.join(dir, 'base.png'));
  writeFileSync(path.join(dir, 'prompt.txt'), promptOf(box) + '\n');
  return { box, dir, width, height };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { box, dir, width, height } = await cut(process.argv[2]);
  console.log(`${dir}: ${box.ratio}, ${width}x${height}, ${Math.round(width / box.width)} px per cell`);
}
