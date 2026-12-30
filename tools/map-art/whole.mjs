/** node whole.mjs <layout.png> <style.jpg> <out.jpg> [--dry]: the whole map in one picture, from layout.py's sketch and whole.txt. PAID, counted in spend.json. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { HERE } from './cells.mjs';
import { MODEL, ask, costOf } from './paint.mjs';

const [, , layout, style, out, option] = process.argv;
if (option && option !== '--dry') throw new Error(`option ${option}: unknown`);
if (existsSync(out)) throw new Error(`${out} exists`);
const picture = async (file) => ({ type: 'image', mime_type: 'image/jpeg', data: (await sharp(file).jpeg({ quality: 90 }).toBuffer()).toString('base64') });
const text = readFileSync(path.join(HERE, 'whole.txt'), 'utf8').trim();
const body = { model: MODEL, input: [...await Promise.all([layout, style].map(picture)), { type: 'text', text }], response_format: { type: 'image', mime_type: 'image/jpeg', aspect_ratio: '5:4', image_size: '4K' }, generation_config: { thinking_level: 'high' }, store: false };
if (option) console.log(`about US$ ${costOf(null, 2, text, '4K').toFixed(4)}`);
else {
  const { image, cost, total } = await ask(body, { key: readFileSync(path.join(homedir(), '.gemini_api_key'), 'utf8').trim(), spendFile: path.join(HERE, 'spend.json'), label: 'whole map' });
  writeFileSync(out, image); console.log(`${out}: US$ ${cost.toFixed(4)}, US$ ${total.toFixed(2)} so far`);
}
