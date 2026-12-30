/**
 * node enlarge.mjs: today's art, four times larger, in out/map.png. Run once, before the first fit.mjs: it starts over.
 * REALESRGAN=<folder of realesrgan-ncnn-vulkan, with models/>. Everything runs on this machine.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { COLS, CURRENT, FINAL_CELL, ROWS, SOURCE } from './cells.mjs';

/** The enlarger draws clean edges but melts small houses and irons the leaves flat: this much of the original comes back. */
const ORIGINAL = 0.55;
const folder = process.env.REALESRGAN;
if (!folder) throw new Error('REALESRGAN: where is realesrgan-ncnn-vulkan? See README.md');
if (existsSync(CURRENT) && !process.argv.includes('--again')) throw new Error('out/map.png exists and may hold repainted blocks: --again starts over');
const out = path.dirname(CURRENT), plain = path.join(out, 'source.png'), large = path.join(out, 'enlarged.png'), width = COLS * FINAL_CELL, height = ROWS * FINAL_CELL;
mkdirSync(out, { recursive: true });
await sharp(SOURCE).removeAlpha().png().toFile(plain);
execFileSync(path.join(folder, 'realesrgan-ncnn-vulkan'), ['-i', plain, '-o', large, '-n', 'realesrgan-x4plus', '-s', '4', '-m', path.join(folder, 'models')], { stdio: ['ignore', 'ignore', 'ignore'] });
const grain = await sharp(SOURCE).removeAlpha().resize(width, height, { kernel: 'lanczos3', fit: 'fill' }).ensureAlpha(ORIGINAL).png({ compressionLevel: 1 }).toBuffer();
await sharp(large, { limitInputPixels: false }).removeAlpha().resize(width, height, { fit: 'fill' }).composite([{ input: grain }]).removeAlpha().png().toFile(CURRENT);
console.log(`${CURRENT}: ${width}x${height}`);
