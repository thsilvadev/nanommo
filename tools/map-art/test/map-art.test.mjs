import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { COLS, ROOT, ROWS, SOURCE, blockBox, blockNames, boxPixels, cells } from '../cells.mjs';
import { maskSvg, promptOf } from '../cut.mjs';
import { blend, fit, softMask } from '../fit.mjs';
import { CEILING, ask, bodyOf } from '../paint.mjs';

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
  assert.deepEqual(of('wastelands'), list('-5,5 -5,4 -5,3'));
  assert.deepEqual(of('ipora'), list('-3,-3 -2,-4 -2,-5 -3,-6 -2,-6'));
  assert.deepEqual(of('caete'), list('-6,-5 -5,-6 -5,-5 -4,-5 -3,-5 -4,-6'));
  assert.deepEqual(of('west-river'), list('-7,4 -7,3 -7,2 -7,1 -7,0 -6,4 -6,3 -6,2 -6,1 -6,0'));
  assert.deepEqual(of('river-and-ruins'), list('-5,0 -4,0 -4,-1 -3,-2 -6,-1 -5,-1 -6,-2 -5,-2'));
  for (const [x, y] of [[-6, 5], [0, 0], [-2, -2], [-5, -4], [-6, -6], [4, 0], [-2, 5]]) assert.equal(at(x, y).repaint, null, `${x},${y} stays`);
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
