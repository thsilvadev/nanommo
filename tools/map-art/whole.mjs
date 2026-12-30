/** node whole.mjs <draft.jpg> <words.txt> <ratio> <out.jpg> [2K] [--dry]: the whole map (collage.py's draft, whole.txt, 5:4) or one region of it (regions.py's crop, regions/*.txt, 1:1), in 4K. PAID, counted in spend.json. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { HERE } from './cells.mjs';
import { MODEL, ask, costOf } from './paint.mjs';

const [, , draft, words, ratio, out, ...rest] = process.argv;
const option = rest.find((one) => one !== '2K'), size = rest.includes('2K') ? '2K' : '4K';
if (option && option !== '--dry') throw new Error(`option ${option}: unknown`);
if (existsSync(out)) throw new Error(`${out} exists`);
const picture = async (file) => ({ type: 'image', mime_type: 'image/jpeg', data: (await sharp(file).jpeg({ quality: 90 }).toBuffer()).toString('base64') });
const text = readFileSync(words, 'utf8').trim();
const body = { model: MODEL, input: [await picture(draft), { type: 'text', text }], response_format: { type: 'image', mime_type: 'image/jpeg', aspect_ratio: ratio, image_size: size }, generation_config: { thinking_level: 'high' }, store: false };
if (option) console.log(`about US$ ${costOf(null, 1, text, size).toFixed(4)}`);
else {
  const { image, cost, total } = await ask(body, { key: readFileSync(path.join(homedir(), '.gemini_api_key'), 'utf8').trim(), spendFile: path.join(HERE, 'spend.json'), label: ratio === '1:1' ? `region ${path.parse(out).name}` : 'whole map' });
  writeFileSync(out, image); console.log(`${out}: US$ ${cost.toFixed(4)}, US$ ${total.toFixed(2)} so far`);
}
