/** node start.mjs: the old art, simply enlarged, as out/map.png: what the first blocks are cut from. Starts over: --again when it exists. */
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { COLS, CURRENT, FINAL_CELL, ROWS, SOURCE } from './cells.mjs';

if (existsSync(CURRENT) && !process.argv.includes('--again')) throw new Error('out/map.png exists and may hold repainted blocks: --again starts over');
mkdirSync(path.dirname(CURRENT), { recursive: true });
// No AI enlarger: it melts small houses, and the generator then copies the melted shapes.
await sharp(SOURCE).removeAlpha().resize(COLS * FINAL_CELL, ROWS * FINAL_CELL, { kernel: 'lanczos3', fit: 'fill' }).png({ compressionLevel: 3 }).toFile(CURRENT);
