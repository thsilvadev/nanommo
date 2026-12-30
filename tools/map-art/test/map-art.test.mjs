import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { COLS, ROOT, ROWS, SOURCE, blockBox, blockNames, boxPixels, cells } from '../cells.mjs';
import { maskSvg, night, outOfFocus, promptOf, stamp } from '../cut.mjs';
import { blend, fit, softMask } from '../fit.mjs';
import { CEILING, ask, bodyOf, flagsOf, nextTry } from '../paint.mjs';

const maps = JSON.parse(readFileSync(path.join(ROOT, 'maps.json'), 'utf8')).maps;
const at = (x, y) => cells.find((cell) => cell.x === x && cell.y === y);

test('every cell once, and every map of the game on ground one can walk', () => {
  assert.equal(cells.length, COLS * ROWS);
  assert.equal(new Set(cells.map((cell) => `${cell.x},${cell.y}`)).size, COLS * ROWS);
  for (const map of maps) {
    const cell = at(map.coordinates.x, map.coordinates.y);
    assert.equal(cell.passable, 'walk', map.id);
    assert.deepEqual(cell.gather ?? [], (map.gatheringPool ?? []).map((entry) => entry.itemId), map.id);
  }
});

test('the design says which cells change', () => {
  const list = (text) => text.split(' ').sort();
  const of = (block) => cells.filter((cell) => cell.repaint === block).map((cell) => `${cell.x},${cell.y}`).sort();
  assert.deepEqual(of('menace-hills'), list('-2,2 -3,2 -4,2 -4,3 -2,1'));
  assert.deepEqual(cells.filter((cell) => cell.terrain === 'wasteland').map((cell) => `${cell.x},${cell.y}`).sort(), list('-5,5 -5,4 -5,3'));
  assert.deepEqual(of('ipora'), list('-3,-3 -2,-4 -2,-5 -3,-6 -2,-6'));
  assert.deepEqual(of('caete'), list('-6,-5 -5,-6 -5,-5 -4,-5 -3,-5 -4,-6 -6,-6'));
  assert.deepEqual(of('west-river'), list('-7,4 -7,3 -7,2 -7,1 -7,0 -6,4 -6,3 -6,2 -6,1 -6,0'));
  assert.deepEqual(of('river'), list('-5,0 -4,0 -4,-1 -3,-2 -2,-2 -2,-3'));
  assert.deepEqual(of('ruins'), list('-6,-1 -5,-1 -6,-2 -5,-2'));
  // The whole map is repainted, except the clouds of the east.
  for (const cell of cells) assert.equal(!!cell.repaint, cell.x < 2 || !!cell.scene, `${cell.x},${cell.y}`);
  for (const cell of cells) if (!cell.repaint) assert.equal(cell.terrain, 'cloud', `${cell.x},${cell.y}`);
});

test('each block fits inside the map with margin, and its text names no place of the game', () => {
  const names = maps.flatMap((map) => String(map.name?.en ?? map.name ?? '').split(/[^\p{L}]+/u)).filter((word) => word.length > 4 && !['Green', 'Grounds', 'Forest', 'Ruins', 'Beach', 'Hills', 'Bridge', 'Village', 'Outpost'].includes(word));
  for (const name of blockNames) {
    const box = blockBox(name), area = boxPixels(box, 153);
    assert.ok(area.left >= 0 && area.top >= 0 && area.left + area.width <= COLS * 153 && area.top + area.height <= ROWS * 153, name);
    const text = promptOf(box);
    assert.ok(!/undefined|NaN|-\d+%/.test(text), name);
    for (const word of names) assert.ok(!text.toLowerCase().includes(word.toLowerCase()), `${name}: ${word}`);
  }
});

/** The Menace Hills block as raw RGB, and its masks. */
async function block() {
  const box = blockBox('menace-hills'), area = boxPixels(box, 153);
  const { data, info } = await sharp(SOURCE).removeAlpha().extract(area).raw().toBuffer({ resolveWithObject: true });
  return { box, area, base: { data, width: info.width, height: info.height }, mask: await softMask(box, info.width, info.height, 6) };
}
const difference = (a, b) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;

test('fitting the piece itself gives the art back; slid 8 pixels, it is put back in place', async () => {
  const { base, mask } = await block();
  assert.ok(difference((await blend(base, base, mask)).data, base.data) < 1);
  const slid = Buffer.alloc(base.data.length);
  for (let y = 0; y < base.height; y++) for (let x = 0; x < base.width; x++) for (let c = 0; c < 3; c++) slid[(y * base.width + x) * 3 + c] = base.data[(y * base.width + Math.max(0, x - 8)) * 3 + c];
  const done = await blend(base, { ...base, data: slid }, mask);
  assert.equal(Math.round(done.shift.dx), 8); assert.equal(Math.round(done.shift.dy), 0);
  assert.ok(difference(done.data, base.data) < 1);
});

test('outside the mask nothing changes, inside it does, and the join has no step', async () => {
  const { base, mask } = await block();
  // The same place with red ground under the mask, and scribbles where nobody asked.
  const painted = Buffer.from(base.data);
  for (let i = 0; i < mask.length; i++) if (mask[i]) { painted[i * 3] = 190; painted[i * 3 + 1] = 90; painted[i * 3 + 2] = 50; }
  for (let y = 0; y < 12; y++) for (let x = 0; x < 40; x++) painted[(y * base.width + x) * 3] = 255;
  const done = await blend(base, { ...base, data: painted }, mask);
  let inside = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) assert.deepEqual([...done.data.subarray(i * 3, i * 3 + 3)], [...base.data.subarray(i * 3, i * 3 + 3)]);
    else if (mask[i] === 255) inside = Math.max(inside, Math.abs(done.data[i * 3] - 190));
  }
  assert.ok(inside < 25, `the painted colour stays (${inside})`);
  for (let y = 0; y < base.height; y++) for (let x = 1; x < base.width; x++) assert.ok(Math.abs(mask[y * base.width + x] - mask[y * base.width + x - 1]) < 80);
});

test('a crisp picture over soft art keeps its colours; one that drifted gets them back', async () => {
  const { base: crisp } = await block(), { width, height } = crisp, of = (data) => sharp(data, { raw: { width, height, channels: 3 } });
  for (let i = 0; i < crisp.data.length; i += 3) if ((i / 3) % 7 < 3) for (let c = 0; c < 3; c++) crisp.data[i + c] = Math.min(255, crisp.data[i + c] + 60);
  const old = { width, height, data: await of(crisp.data).blur(3).raw().toBuffer() };
  const mask = await softMask(blockBox('menace-hills'), width, height, 8);
  const inside = (data) => { let n = 0, sum = 0, square = 0; mask.forEach((m, i) => { if (m < 255) return; for (let c = 0; c < 3; c++) { const v = data[i * 3 + c]; n++; sum += v; square += v * v; } }); return { mean: sum / n, contrast: Math.sqrt(square / n - (sum / n) ** 2) }; };
  const want = inside(crisp.data), kept = inside((await blend(old, crisp, mask)).data);
  assert.ok(Math.abs(kept.contrast / want.contrast - 1) < 0.03, `contrast ${kept.contrast} of ${want.contrast}`);
  // A neighbour repainted since (night where the picture still has the day) says nothing about the picture's colours.
  const night = { ...old, data: Buffer.from(old.data) };
  for (let y = 0; y < height; y++) for (let x = 0; x < width / 8; x++) for (let c = 0; c < 3; c++) night.data[(y * width + x) * 3 + c] *= 0.5;
  const beside = inside((await blend(night, crisp, mask)).data);
  assert.ok(Math.abs(beside.contrast / want.contrast - 1) < 0.05 && Math.abs(beside.mean - want.mean) < 4, `beside the night: ${JSON.stringify(beside)} of ${JSON.stringify(want)}`);
  const back = inside((await blend(old, { width, height, data: Buffer.from(crisp.data.map((v) => v * 0.9 + 10)) }, mask)).data);
  assert.ok(Math.abs(back.mean - want.mean) < 3 && Math.abs(back.contrast / want.contrast - 1) < 0.05, `drifted: ${JSON.stringify(back)} of ${JSON.stringify(want)}`);
});

test('no margin to compare colours with: the picture keeps its own', async () => {
  const width = 80, height = 80, base = { width, height, data: Buffer.alloc(width * height * 3, 100) }, image = { width, height, data: Buffer.alloc(width * height * 3, 140) };
  const mask = Buffer.alloc(width * height, 255); for (let x = 20; x < 60; x++) mask[30 * width + x] = 0;
  assert.equal((await blend(base, image, mask)).data[0], 140);
});

test('another place or another proportion is refused, with the reason', async () => {
  const { base, mask } = await block(), noise = Buffer.alloc(base.data.length);
  for (let i = 0; i < noise.length; i++) noise[i] = (i * 7919) % 251;
  await assert.rejects(blend(base, { ...base, data: noise }, mask), /margin does not match/);
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'map-art-')), 'wide.png');
  await sharp({ create: { width: 640, height: 360, channels: 3, background: '#888' } }).png().toFile(file);
  await assert.rejects(fit('menace-hills', file, SOURCE), /wrong proportion/);
});

test('the mask the generator gets is the size of the picture, white only over the block', async () => {
  const { box } = await block(), { data, info } = await sharp(Buffer.from(maskSvg(box, 400, 400))).extractChannel(0).raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height], [400, 400]); assert.equal(data[0], 0); assert.equal(data[200 * 400 + 100], 255);
});

test('a draft: night only where it is drawn, a piece of the map only where it is laid', async () => {
  const day = await sharp({ create: { width: 200, height: 100, channels: 3, background: '#80a040' } }).png().toBuffer();
  const left = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="80" height="100" fill="#fff"/></svg>');
  const at = async (image, x, y) => { const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true }); const i = (y * info.width + x) * 3; return [...data.subarray(i, i + 3)]; };
  const dark = await night(day, left, 200, 100, 40), [r, g, b] = await at(dark, 20, 50);
  assert.ok(b > g && g > r, `blue on the left: ${[r, g, b]}`);
  assert.deepEqual(await at(dark, 190, 50), [128, 160, 64], 'day on the right');
  const map = path.join(mkdtempSync(path.join(tmpdir(), 'map-art-')), 'map.png');
  await sharp({ create: { width: 100, height: 100, channels: 3, background: '#ff0000' } }).png().toFile(map);
  const laid = await stamp(day, map, 100, [{ from: [0, 0, 0.5, 0.5], to: [1.25, 0.25], scale: 1 }], { left: 0, top: 0 }, 100);
  assert.ok((await at(laid, 150, 50))[0] > 240, 'the piece in its place');
  assert.deepEqual(await at(laid, 60, 50), [128, 160, 64], 'nothing elsewhere');
});

test('only what is to be painted goes out of focus: the margin stays sharp', async () => {
  const { box, base } = await block(), { width, height } = base, png = await sharp(base.data, { raw: { width, height, channels: 3 } }).png().toBuffer();
  const mask = await sharp(Buffer.from(maskSvg(box, width, height))).removeAlpha().threshold(128).png().toBuffer(), area = await sharp(mask).extractChannel(0).raw().toBuffer();
  const out = await sharp(await outOfFocus(png, mask, box, width, height, 20)).removeAlpha().raw().toBuffer();
  let inside = 0;
  for (let i = 0; i < area.length; i++) { const d = Math.abs(out[i * 3] - base.data[i * 3]); if (area[i] > 127) inside += d; else assert.equal(d, 0); }
  assert.ok(inside / area.length > 2);
});

/** A generator that answers what it is told, and remembers what it was asked. */
async function generator(answers, run) {
  const seen = [], server = http.createServer((request, response) => {
    let body = ''; request.on('data', (part) => { body += part; }).on('end', () => {
      seen.push({ url: request.url, headers: request.headers, body }); const [status, json] = answers[Math.min(seen.length, answers.length) - 1];
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(json));
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  try { return await run(`http://127.0.0.1:${server.address().port}/v1beta/interactions`, seen); } finally { server.close(); }
}
const body = bodyOf({ text: 'hills', base: Buffer.from('a'), mask: Buffer.from('b'), refs: [], ratio: '1:1' });
const good = [200, { status: 'completed', output_image: { type: 'image', data: Buffer.from('picture').toString('base64') }, usage: { total_input_tokens: 2400, total_thought_tokens: 100 } }];
const spendFile = (total) => { const file = path.join(mkdtempSync(path.join(tmpdir(), 'map-art-')), 'spend.json'); if (total !== undefined) writeFileSync(file, JSON.stringify({ total, tries: [] })); return file; };

test('the key goes in the header only, and what it cost adds up', () => generator([good], async (url, seen) => {
  const file = spendFile(1), done = await ask(body, { key: 'SECRET-KEY', spendFile: file, url });
  assert.equal(done.image.toString(), 'picture'); assert.equal(seen[0].headers['x-goog-api-key'], 'SECRET-KEY');
  assert.ok(!seen[0].url.includes('SECRET') && !seen[0].body.includes('SECRET')); assert.ok(!readFileSync(file, 'utf8').includes('SECRET'));
  assert.ok(Math.abs(JSON.parse(readFileSync(file, 'utf8')).total - (1 + 0.1134 + 0.0036 + 0.00075)) < 1e-4);
}));

test('a 2K image costs less, and says so', () => generator([good], async (url, seen) => {
  const done = await ask(bodyOf({ text: 'hills', base: Buffer.from('a'), mask: Buffer.from('b'), refs: [], ratio: '1:1', size: '2K' }), { key: 'k', spendFile: spendFile(), url });
  assert.equal(JSON.parse(seen[0].body).response_format.image_size, '2K'); assert.ok(done.cost < 0.06);
  assert.equal(JSON.parse(seen[0].body).input[1].annotations[0].reference_type, 'mask');
  assert.ok(body.input.every((part) => !part.annotations), 'in 4K the generator refuses a mask of its own');
}));

test('at the ceiling nothing is asked', () => generator([good], async (url, seen) => {
  await assert.rejects(ask(body, { key: 'k', spendFile: spendFile(CEILING - 0.02), url }), /ceiling/); assert.equal(seen.length, 0);
}));

test('busy: waits and tries again, three times at most; refused: says why, without the key', async () => {
  const busy = [429, { error: { message: 'slow down' } }], waits = [], wait = async (ms) => { waits.push(ms); };
  await generator([busy, busy, good], async (url, seen) => { await ask(body, { key: 'k', spendFile: spendFile(), url, wait }); assert.equal(seen.length, 3); assert.ok(waits[1] > waits[0]); });
  await generator([busy], async (url, seen) => { await assert.rejects(ask(body, { key: 'k', spendFile: spendFile(), url, wait }), /429/); assert.equal(seen.length, 3); });
  await generator([[400, { error: { message: 'bad key SECRET-KEY' } }]], async (url, seen) => { await assert.rejects(ask(body, { key: 'SECRET-KEY', spendFile: spendFile(), url }), (error) => /400/.test(error.message) && !error.message.includes('SECRET')); assert.equal(seen.length, 1); });
});

test('an answer without a picture counts as paid', () => generator([[200, { status: 'completed', steps: [] }]], async (url) => {
  const file = spendFile(0); await assert.rejects(ask(body, { key: 'k', spendFile: file, url }), /no image/); assert.ok(JSON.parse(readFileSync(file, 'utf8')).total > 0.05);
}));

test('a size without a price, or a ledger that does not add up, sends nothing and leaves the ledger alone', () => generator([good], async (url, seen) => {
  for (const size of ['8K', '4k']) {
    const file = spendFile(CEILING - 0.01), before = readFileSync(file, 'utf8');
    await assert.rejects(ask({ ...body, response_format: { ...body.response_format, image_size: size } }, { key: 'k', spendFile: file, url }), /size/);
    assert.equal(readFileSync(file, 'utf8'), before);
  }
  await assert.rejects(ask(body, { key: 'k', spendFile: spendFile(null), url }), /ledger/);
  assert.equal(seen.length, 0);
}));

test('a key file with more than the key in it is refused without showing it', () => generator([good], async (url, seen) => {
  await assert.rejects(ask(body, { key: 'SECRET-KEY\nanother line', spendFile: spendFile(), url }), (error) => /key/.test(error.message) && !error.message.includes('SECRET'));
  assert.equal(seen.length, 0);
}));

test('the money is set aside before asking: two at once do not pass the ceiling, a lost answer stays counted, a refusal does not', async () => {
  await generator([good, good], async (url, seen) => {
    const file = spendFile(CEILING - 0.2), both = await Promise.allSettled([1, 2].map(() => ask(body, { key: 'k', spendFile: file, url })));
    assert.deepEqual(both.map((one) => one.status).sort(), ['fulfilled', 'rejected']); assert.equal(seen.length, 1);
  });
  const lost = spendFile(0); await assert.rejects(ask(body, { key: 'k', spendFile: lost, url: 'http://127.0.0.1:1/' })); assert.ok(JSON.parse(readFileSync(lost, 'utf8')).total > 0.1);
  await generator([[400, { error: { message: 'no' } }]], async (url) => { const file = spendFile(0); await assert.rejects(ask(body, { key: 'k', spendFile: file, url })); const after = JSON.parse(readFileSync(file, 'utf8')); assert.equal(after.total, 0); assert.equal(after.tries.length, 0); });
});

test('a mistyped option is refused; a new try never takes the place of another', () => {
  assert.throws(() => flagsOf(['--dry-run']), /--dry-run/); assert.throws(() => flagsOf(['--note']), /--note/);
  assert.deepEqual(flagsOf(['--dry', '--ref', 'a', '--ref', 'b']), { dry: true, ref: ['a', 'b'] });
  assert.equal(nextTry(['base.png', 'try-2.jpg', 'try-10.jpg']), 11); assert.equal(nextTry([]), 1);
});

test('two programs paying at the same moment both stay in the ledger', async () => {
  const { spawn } = await import('node:child_process'), file = spendFile(0), slow = http.createServer((request, response) => { request.resume(); request.on('end', () => setTimeout(() => { response.writeHead(200, { 'content-type': 'application/json' }); response.end(JSON.stringify(good[1])); }, 30)); });
  await new Promise((done) => slow.listen(0, '127.0.0.1', done));
  const code = `import { ask, bodyOf } from ${JSON.stringify(new URL('../paint.mjs', import.meta.url).href)};
    const body = bodyOf({ text: 'x', base: Buffer.from('a'), mask: Buffer.from('b'), refs: [], ratio: '1:1' });
    while (Date.now() < ${Date.now() + 1500}); for (let i = 0; i < 3; i++) await ask(body, { key: 'k', spendFile: ${JSON.stringify(file)}, url: 'http://127.0.0.1:${slow.address().port}/' });`;
  const codes = await Promise.all([1, 2, 3, 4].map(() => new Promise((done) => spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: 'ignore' }).on('exit', done))));
  slow.close(); const spent = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(codes, [0, 0, 0, 0]); assert.equal(spent.tries.length, 12); assert.ok(Math.abs(spent.total - spent.tries.reduce((sum, one) => sum + one.cost, 0)) < 1e-3);
});
