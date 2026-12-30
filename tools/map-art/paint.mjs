/**
 * node paint.mjs <block> [--dry] [--from <image>] [--ref <image>…] [--size 2K|4K] [--detail <pixels a cell keeps>] [--style <image>] [--note "…"]: asks the generator for a block and
 * keeps every try in work/<block>/. `--from`: correct an earlier try instead of the art. What it cost adds up in
 * spend.json; at the ceiling it stops. The key comes from ~/.gemini_api_key and travels in the header only.
 */
import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { HERE } from './cells.mjs';
import { cut } from './cut.mjs';

export const MODEL = 'gemini-nano-banana-3';
const URL_ = 'https://generativelanguage.googleapis.com/v1beta/interactions';
/** Dollars (Google's price list, 2026-12-30): an image of each size, and a million tokens in and of thinking. */
export const PRICE = { image: { '2K': 0.0504, '4K': 0.1134 }, input: 1.5, thinking: 7.5 };
export const CEILING = 8;
const TOKENS_PER_IMAGE = 1120, TRIES = 3;

/** Dollars of one answer: by its own count when it says, by the price list otherwise. */
export function costOf(usage, images, text, size) {
  const input = usage?.total_input_tokens ?? images * TOKENS_PER_IMAGE + Math.ceil(text.length / 3);
  const thinking = usage?.total_thought_tokens ?? 2000;
  return PRICE.image[size] + input * PRICE.input / 1e6 + thinking * PRICE.thinking / 1e6;
}

export function bodyOf({ text, base, mask, refs, ratio, size = '4K' }) {
  const image = (data, annotation, mime = 'image/png') => ({ type: 'image', mime_type: mime, data: data.toString('base64'), ...(annotation ? { annotations: [{ type: 'image_metadata', reference_type: annotation }] } : {}) });
  // "4K and 8K upsampling are not supported for masked editing": there the text alone explains the mask, and fit.mjs drops what changed outside it.
  const hard = size === '2K';
  return {
    model: MODEL, input: [image(base, hard && 'base_image'), image(mask, hard && 'mask'), ...refs.map((ref) => image(ref, null, 'image/jpeg')), { type: 'text', text }],
    response_format: { type: 'image', mime_type: 'image/jpeg', aspect_ratio: ratio, image_size: size }, generation_config: { thinking_level: 'minimal' }, store: false,
  };
}

/** One request. 429 and 5xx wait and try again, up to three times; the ceiling is checked before any money goes. */
export async function ask(body, { key, spendFile, url = URL_, wait = (ms) => new Promise((done) => setTimeout(done, ms)), label = '' }) {
  const ledger = () => (existsSync(spendFile) ? JSON.parse(readFileSync(spendFile, 'utf8')) : { total: 0, tries: [] });
  const images = body.input.filter((part) => part.type === 'image').length, text = body.input.at(-1).text, size = body.response_format.image_size;
  if (ledger().total + costOf(null, images, text, size) > CEILING) throw new Error(`ceiling: US$ ${ledger().total.toFixed(2)} of US$ ${CEILING} spent. Ask before going on.`);
  for (let i = 1; ; i++) {
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key, 'api-revision': '2026-05-20' }, body: JSON.stringify(body) });
    if ((response.status === 429 || response.status >= 500) && i < TRIES) { await wait(5000 * i * i); continue; }
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`refused: ${response.status} ${String(answer.error?.message ?? '').replaceAll(key, '…')}`);
    // Paid for, whatever came back.
    const cost = costOf(answer.usage, images, text, size), spent = ledger(); // read now: other blocks may have been paid for meanwhile
    spent.total = Math.round((spent.total + cost) * 1e5) / 1e5; spent.tries.push({ at: new Date().toISOString(), label, size, cost: Math.round(cost * 1e5) / 1e5, usage: answer.usage ?? null });
    writeFileSync(spendFile, JSON.stringify(spent, null, 1) + '\n');
    const parts = [answer.output_image, ...(answer.steps ?? []).filter((step) => step.type === 'model_output').flatMap((step) => step.content ?? [])];
    const image = parts.filter((part) => part?.data && (!part.type || part.type === 'image')).at(-1);
    if (!image) throw new Error(`no image in the answer (status ${answer.status ?? '?'}); it was counted as paid`);
    return { image: Buffer.from(image.data, 'base64'), cost, total: spent.total };
  }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [, , name, ...rest] = process.argv, all = (flag) => rest.flatMap((value, i) => (rest[i - 1] === flag ? [value] : []));
  const { box, dir, width, height } = await cut(name, all('--detail')[0] ? Number(all('--detail')[0]) : undefined);
  const base = await (all('--from')[0] ? sharp(all('--from')[0]).resize(width, height, { fit: 'fill' }) : sharp(path.join(dir, 'base.png'))).png().toBuffer();
  const refs = await Promise.all([...all('--ref'), ...all('--style')].map((file) => sharp(file).resize({ width: 1024, withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer()));
  const text = [readFileSync(path.join(dir, 'prompt.txt'), 'utf8').trim(), all('--ref').length ? `The ${all('--ref').length > 1 ? `${all('--ref').length} images` : 'image'} after the mask show how that landscape looks up close: take its colours, rocks and plants from there, not the camera or the style.` : '',
    all('--style').length ? 'The last image is another part of this same map, already repainted: match its finish exactly (crisp hand-painted digital painting, same outlines, brushwork, light and sharpness). Do not copy its landscape.' : '', ...all('--note')].filter(Boolean).join('\n');
  const body = bodyOf({ text, base, mask: readFileSync(path.join(dir, 'mask.png')), refs, ratio: box.ratio, size: all('--size')[0] });
  if (rest.includes('--dry')) {
    console.log(JSON.stringify({ ...body, input: body.input.map((part) => (part.data ? { ...part, data: `${Math.round(part.data.length / 1365)} KB` } : part)) }, null, 1));
    console.log(`about US$ ${costOf(null, 2 + refs.length, text, body.response_format.image_size).toFixed(4)}`);
  } else {
    const { image, cost, total } = await ask(body, { key: readFileSync(path.join(homedir(), '.gemini_api_key'), 'utf8').trim(), spendFile: path.join(HERE, 'spend.json'), label: name });
    const file = path.join(dir, `try-${1 + readdirSync(dir).filter((one) => one.startsWith('try-')).length}.jpg`);
    writeFileSync(file, image); appendFileSync(path.join(dir, 'tries.txt'), `${path.basename(file)}: ${all('--note').join(' ')}\n`);
    console.log(`${file}: US$ ${cost.toFixed(4)}, US$ ${total.toFixed(2)} so far`);
  }
}
