/**
 * node paint.mjs <block> [--dry] [--from <image>] [--ref <image>…] [--size 2K|4K] [--detail <pixels a cell keeps>] [--style <image>] [--note "…"]: asks the generator for a block and
 * keeps every try in work/<block>/. `--from`: correct an earlier try instead of the art. What it cost adds up in
 * spend.json; at the ceiling it stops. The key comes from ~/.gemini_api_key and travels in the header only.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { HERE } from './cells.mjs';
import { cut } from './cut.mjs';

export const MODEL = 'gemini-nano-banana-3';
const URL_ = 'https://generativelanguage.googleapis.com/v1beta/interactions';
/** Dollars (Google's price list, 2026-12-30): an image of each size, and a million tokens in and of thinking. */
export const PRICE = { image: { '2K': 0.0504, '4K': 0.1134 }, input: 1.5, thinking: 7.5 };
export const CEILING = 12;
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

const cents = (value) => Math.round(value * 1e5) / 1e5;

/** One request. 429 and 5xx wait and try again, up to three times. The money is set aside before asking: a lost answer stays counted. */
export async function ask(body, { key, spendFile, url = URL_, wait = (ms) => new Promise((done) => setTimeout(done, ms)), label = '' }) {
  const images = body.input.filter((part) => part.type === 'image').length, text = body.input.at(-1).text, size = body.response_format.image_size;
  if (!Object.hasOwn(PRICE.image, size)) throw new Error(`size ${size}: no price for it (${Object.keys(PRICE.image).join(', ')})`);
  if (!/^[\x21-\x7e]+$/.test(key)) throw new Error('the key file must hold the key alone, in one line');
  const read = () => {
    const spent = existsSync(spendFile) ? JSON.parse(readFileSync(spendFile, 'utf8')) : { total: 0, tries: [] };
    if (!Number.isFinite(spent.total)) throw new Error('the ledger has no total: mend spend.json before going on');
    return spent;
  };
  // One program at a time (the folder is the lock), reading again each time: other blocks may be paid for meanwhile.
  const change = (how) => {
    const lock = `${spendFile}.lock`;
    for (let i = 0; ; i++) {
      try { mkdirSync(lock); break; } catch (error) {
        if (error.code !== 'EEXIST' || i > 500) throw new Error(`the ledger is locked: remove ${lock} if nothing is being painted`);
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
      }
    }
    try { const spent = read(); how(spent); spent.total = cents(spent.total); writeFileSync(spendFile, JSON.stringify(spent, null, 1) + '\n'); return spent; } finally { rmdirSync(lock); }
  };
  const expected = cents(costOf(null, images, text, size)), at = `${new Date().toISOString()} ${process.pid} ${Math.random().toString(36).slice(2, 7)}`;
  change((spent) => {
    if (spent.total + expected > CEILING) throw new Error(`ceiling: US$ ${spent.total.toFixed(2)} of US$ ${CEILING} spent. Ask before going on.`);
    spent.total += expected; spent.tries.push({ at, label, size, cost: expected, usage: null });
  });
  const settle = (cost, usage) => change((spent) => {
    const i = spent.tries.findIndex((one) => one.at === at);
    spent.total += cost - expected;
    if (cost) spent.tries[i] = { ...spent.tries[i], cost, usage }; else spent.tries.splice(i, 1);
  });
  for (let i = 1; ; i++) {
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key, 'api-revision': '2026-05-20' }, body: JSON.stringify(body) });
    if ((response.status === 429 || response.status >= 500) && i < TRIES) { await wait(5000 * i * i); continue; }
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) { settle(0); throw new Error(`refused: ${response.status} ${String(answer.error?.message ?? '').replaceAll(key, '…')}`); }
    // Paid for, whatever came back.
    const cost = cents(costOf(answer.usage, images, text, size)), spent = settle(cost, answer.usage ?? null);
    const parts = [answer.output_image, ...(answer.steps ?? []).filter((step) => step.type === 'model_output').flatMap((step) => step.content ?? [])];
    const image = parts.filter((part) => part?.data && (!part.type || part.type === 'image')).at(-1);
    if (!image) throw new Error(`no image in the answer (status ${answer.status ?? '?'}); it was counted as paid`);
    return { image: Buffer.from(image.data, 'base64'), cost, total: spent.total };
  }
}

const VALUES = ['from', 'ref', 'size', 'detail', 'style', 'note'];
/** The options, each with its values. An unknown one stops here: a mistyped --dry must not pay for a picture. */
export function flagsOf(args) {
  const found = {};
  for (let i = 0; i < args.length; i++) {
    const name = args[i].replace(/^--/, '');
    if (args[i] === '--dry') found.dry = true;
    else if (args[i].startsWith('--') && VALUES.includes(name) && args[i + 1] !== undefined) (found[name] ??= []).push(args[++i]);
    else throw new Error(`option ${args[i]}: unknown, or without its value`);
  }
  return found;
}

export const nextTry = (files) => 1 + Math.max(0, ...files.map((one) => Number(/^try-(\d+)\./.exec(one)?.[1] ?? 0)));

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [, , name, ...rest] = process.argv, flags = flagsOf(rest), all = (flag) => flags[flag.slice(2)] ?? [];
  const { box, dir, width, height } = await cut(name, all('--detail')[0] ? Number(all('--detail')[0]) : undefined);
  const base = await (all('--from')[0] ? sharp(all('--from')[0]).resize(width, height, { fit: 'fill' }) : sharp(path.join(dir, 'base.png'))).png().toBuffer();
  const refs = await Promise.all([...all('--ref'), ...all('--style')].map((file) => sharp(file).resize({ width: 1024, withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer()));
  const text = [readFileSync(path.join(dir, 'prompt.txt'), 'utf8').trim(), all('--ref').length ? `The ${all('--ref').length > 1 ? `${all('--ref').length} images` : 'image'} after the mask show how that landscape looks up close: take its colours, rocks and plants from there, not the camera or the style.` : '',
    all('--style').length ? 'The last image is another part of this same map, already repainted: match its finish exactly (crisp hand-painted digital painting, same outlines, brushwork, light and sharpness). Do not copy its landscape.' : '', ...all('--note')].filter(Boolean).join('\n');
  const body = bodyOf({ text, base, mask: readFileSync(path.join(dir, 'mask.png')), refs, ratio: box.ratio, size: all('--size')[0] });
  if (flags.dry) {
    console.log(JSON.stringify({ ...body, input: body.input.map((part) => (part.data ? { ...part, data: `${Math.round(part.data.length / 1365)} KB` } : part)) }, null, 1));
    console.log(`about US$ ${costOf(null, 2 + refs.length, text, body.response_format.image_size).toFixed(4)}`);
  } else {
    const { image, cost, total } = await ask(body, { key: readFileSync(path.join(homedir(), '.gemini_api_key'), 'utf8').trim(), spendFile: path.join(HERE, 'spend.json'), label: name });
    const file = path.join(dir, `try-${nextTry(readdirSync(dir))}.jpg`);
    writeFileSync(file, image); appendFileSync(path.join(dir, 'tries.txt'), `${path.basename(file)}: ${all('--note').join(' ')}\n`);
    console.log(`${file}: US$ ${cost.toFixed(4)}, US$ ${total.toFixed(2)} so far`);
  }
}
