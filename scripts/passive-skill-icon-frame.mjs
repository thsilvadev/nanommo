#!/usr/bin/env node
// Strip the decorative frame from passive skill icons and leave a 2 px black outline.
//
//   node scripts/passive-skill-icon-frame.mjs          rewrite the passive icons (idempotent)
//   node scripts/passive-skill-icon-frame.mjs --check  exit 1 if any passive icon still has the old frame
//
// Passive ids come from skill_trees.json (`trees`, `monsterSkills` and `essenceSkills`, kind === 'passive').
// Active icons are never touched. Two frame formats exist:
//   128 px player icons: outer rect x=3 (gold #d7c49a, 3 px), inner rect x=10, corner ticks "M17 19h18…"
//   36 px monster icons: outer rect x=1 (coloured, 1.4 px), inner rect x=4 (fill none, faint white)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const iconDir = join(repo, 'apps/frontend/assets/ui/skill-icons');
const check = process.argv.includes('--check');

const catalog = JSON.parse(readFileSync(join(repo, 'skill_trees.json'), 'utf8'));
const passive = new Set();
const walk = node => {
  if (Array.isArray(node)) return node.forEach(walk);
  if (!node || typeof node !== 'object') return;
  if (node.kind === 'passive' && typeof node.id === 'string') passive.add(node.id);
  Object.values(node).forEach(walk);
};
walk(catalog.trees);
walk(catalog.monsterSkills);
walk(catalog.essenceSkills);

const OUTLINE = 'stroke="#000" stroke-width="2" vector-effect="non-scaling-stroke"';
const INNER_FRAME = [
  /<rect x="10" y="10" width="108" height="108"[^>]*\/>/g,
  /<rect x="4" y="4" width="28" height="28"[^>]*fill="none"[^>]*\/>/g,
];
const CORNER_TICKS = /<path d="M17 19h18[^"]*"[^>]*\/>/g;
const OUTER_RECT = /<rect x="(?:3|1)" y="(?:3|1)"[^>]*\/>/;

export function stripFrame(svg) {
  let out = svg;
  for (const re of INNER_FRAME) out = out.replace(re, '');
  out = out.replace(CORNER_TICKS, '');
  out = out.replace(OUTER_RECT, rect => {
    const withoutStroke = rect
      .replace(/\s+stroke="[^"]*"/g, '')
      .replace(/\s+stroke-width="[^"]*"/g, '')
      .replace(/\s+vector-effect="[^"]*"/g, '');
    return withoutStroke.replace(/\s*\/>$/, ` ${OUTLINE}/>`);
  });
  return out;
}

const changed = [];
const stale = [];
const missing = [];
for (const id of [...passive].sort()) {
  const file = join(iconDir, `${id}.svg`);
  if (!existsSync(file)) { missing.push(id); continue; }
  const svg = readFileSync(file, 'utf8');
  if (!OUTER_RECT.test(svg)) { console.warn(`warning: ${id}.svg has no recognised outer rect; left as is`); continue; }
  const next = stripFrame(svg);
  if (next === svg) continue;
  if (check) stale.push(id);
  else { writeFileSync(file, next); changed.push(id); }
}

if (missing.length) console.log(`passive skills without an SVG: ${missing.join(', ')}`);
if (check) {
  if (stale.length) { console.error(`passive icons still framed: ${stale.join(', ')}`); process.exit(1); }
  console.log('all passive icons are frameless');
} else {
  console.log(changed.length ? `rewrote: ${changed.join(', ')}` : 'nothing to change');
}
