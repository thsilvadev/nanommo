/**
 * node sounds.mjs — downloads the town animal sound sources into source/sounds/ (gitignored) and cuts,
 * normalises and encodes them to apps/frontend/public/assets/sounds/fauna_*.mp3.
 * Needs an ffmpeg with libmp3lame: FFMPEG=/path/to/ffmpeg (default: ffmpeg on PATH).
 */
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'; import { execFileSync } from 'child_process';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, 'source/sounds');
const OUT = path.join(HERE, '../../apps/frontend/public/assets/sounds');
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const COMMONS = (file) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}`;

/** Sources (licence in the credits file) and the cuts made from them: [out, source, start s, length s]. */
export const SOURCES = {
  'Hen_announcing_shes_lain_an_egg.ogg': COMMONS('Hen announcing shes lain an egg.ogg'), // alys, public domain
  'dog_barking_mono.wav': 'https://opengameart.org/sites/default/files/dog_barking_mono.wav', // OpenGameArt "Dog barking (mono)", CC0
};
export const CUTS = [
  ['fauna_cluck.mp3', 'Hen_announcing_shes_lain_an_egg.ogg', 0, 1.4],
  ['fauna_squawk.mp3', 'Hen_announcing_shes_lain_an_egg.ogg', 4.3, 1.25],
  ['fauna_bark.mp3', 'dog_barking_mono.wav', 0, 0.8],
];

fs.mkdirSync(SRC, { recursive: true });
for (const [file, url] of Object.entries(SOURCES)) {
  const dest = path.join(SRC, file);
  if (fs.existsSync(dest)) continue;
  const res = await fetch(url, { headers: { 'user-agent': 'fauna-sfx/1.0' } });
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  console.log('fetched', file);
}
for (const [out, src, start, len] of CUTS) {
  const fadeOut = Math.max(0, len - 0.08).toFixed(2);
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(start), '-t', String(len), '-i', path.join(SRC, src),
    '-ac', '1', '-ar', '44100', '-af', `afade=t=in:d=0.02,afade=t=out:st=${fadeOut}:d=0.08,loudnorm=I=-18:TP=-2:LRA=7`,
    '-c:a', 'libmp3lame', '-b:a', '64k', path.join(OUT, out)]);
  console.log(out, `${(fs.statSync(path.join(OUT, out)).size / 1024).toFixed(1)} KB`);
}
