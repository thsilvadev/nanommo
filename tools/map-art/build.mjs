/** node build.mjs: out/map.png again from the old art and the tries of chosen.json, in that order. Costs nothing. */
import { existsSync, readFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { COLS, CURRENT, FINAL_CELL, HERE, ROWS, SOURCE, blockBox, boxPixels } from './cells.mjs';
import { blend, softMask } from './fit.mjs';

const width = COLS * FINAL_CELL, height = ROWS * FINAL_CELL, whole = { raw: { width, height, channels: 3 }, limitInputPixels: false };
const chosen = JSON.parse(readFileSync(path.join(HERE, 'chosen.json'), 'utf8')).map(([name, number]) => ({ name, file: path.join(HERE, 'work', name, `try-${number}.jpg`) }));
const lost = chosen.filter((one) => !existsSync(one.file));
if (lost.length) throw new Error(`missing: ${lost.map((one) => one.file).join(', ')}`);
const map = await sharp(SOURCE).removeAlpha().resize(width, height, { kernel: 'lanczos3', fit: 'fill' }).raw().toBuffer();
for (const { name, file } of chosen) {
  const box = blockBox(name), area = boxPixels(box, FINAL_CELL), row = area.width * 3, start = (y) => ((area.top + y) * width + area.left) * 3;
  const made = await sharp(file).metadata();
  if (Math.abs(made.width / made.height - area.width / area.height) > 0.03) throw new Error(`${name}: wrong proportion, the block changed since that try`);
  const base = { width: area.width, height: area.height, data: Buffer.alloc(row * area.height) };
  for (let y = 0; y < area.height; y++) map.copy(base.data, y * row, start(y), start(y) + row);
  const image = { ...base, data: await sharp(file).removeAlpha().resize(area.width, area.height, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer() };
  const done = await blend(base, image, await softMask(box, area.width, area.height));
  for (let y = 0; y < area.height; y++) done.data.copy(map, start(y), y * row, (y + 1) * row);
  console.log(`${name}: moved ${done.shift.dx.toFixed(0)},${done.shift.dy.toFixed(0)} px, margin error ${done.shift.error.toFixed(1)}, colour ${done.gain.map((one) => `x${one.k.toFixed(2)}${one.add < 0 ? '' : '+'}${one.add.toFixed(0)}`).join(' ')}`);
}
await sharp(map, whole).png({ compressionLevel: 3 }).toFile(CURRENT + '.new.png');
renameSync(CURRENT + '.new.png', CURRENT);
