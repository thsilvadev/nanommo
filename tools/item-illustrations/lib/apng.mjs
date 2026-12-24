/** Minimal APNG writer: RGBA frames of one size sharing a palette of up to 256 colours, looping for ever. */
import zlib from 'node:zlib';

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(zlib.crc32(body) >>> 0, body.length + 4);
  return out;
}

/** `pixels`: the frames one after the other, already reduced to at most 256 distinct RGBA colours. */
export function encodeApng(pixels, { width, height, delayMs }) {
  const colours = new Map(), count = width * height, frames = pixels.length / (count * 4);
  if (!Number.isInteger(frames) || !frames) throw new Error('pixels must hold whole frames');
  const indexed = Buffer.alloc(pixels.length / 4);
  for (let i = 0; i < indexed.length; i++) {
    // Every fully transparent pixel is one colour, whatever its RGB.
    const key = pixels[i * 4 + 3] === 0 ? 0 : pixels.readUInt32BE(i * 4);
    if (!colours.has(key)) colours.set(key, colours.size);
    indexed[i] = colours.get(key);
  }
  if (colours.size > 256) throw new Error(`${colours.size} colours: reduce them to 256 first`);
  const palette = Buffer.alloc(colours.size * 3), alpha = Buffer.alloc(colours.size);
  for (const [key, i] of colours) { palette.writeUIntBE(Math.floor(key / 256), i * 3, 3); alpha[i] = key % 256; }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4);
  header[8] = 8; header[9] = 3; // 8 bits, palette
  const animation = Buffer.alloc(8);
  animation.writeUInt32BE(frames, 0); // plays: 0 = for ever
  const chunks = [chunk('IHDR', header), chunk('acTL', animation), chunk('PLTE', palette), chunk('tRNS', alpha)];
  let sequence = 0;
  for (let f = 0; f < frames; f++) {
    const control = Buffer.alloc(26);
    control.writeUInt32BE(sequence++, 0); control.writeUInt32BE(width, 4); control.writeUInt32BE(height, 8);
    control.writeUInt16BE(delayMs, 20); control.writeUInt16BE(1000, 22); // dispose: none, blend: source
    chunks.push(chunk('fcTL', control));
    const rows = Buffer.alloc((width + 1) * height);
    for (let y = 0; y < height; y++) indexed.copy(rows, y * (width + 1) + 1, (f * height + y) * width, (f * height + y + 1) * width);
    const data = zlib.deflateSync(rows, { level: 9, memLevel: 9 });
    if (f === 0) { chunks.push(chunk('IDAT', data)); continue; }
    const number = Buffer.alloc(4);
    number.writeUInt32BE(sequence++, 0);
    chunks.push(chunk('fdAT', Buffer.concat([number, data])));
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ...chunks, chunk('IEND', Buffer.alloc(0))]);
}
