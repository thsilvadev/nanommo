#!/usr/bin/env node
/**
 * Skill icons: writes apps/frontend/assets/ui/skill-icons/<skillId>.svg (128 x 128).
 *
 * Look: a full-bleed background in one strong colour per skill (bright in the middle, deep at the corners), a large
 * motif filling most of the square with a thick dark outline and warm highlights. Every skill gets its own dominant
 * colour and silhouette so icons tell apart at 16-24 px (arena timers, gambit rows). Active skills wear a thin gilded
 * frame; passive skills (kind 'passive' in skill_trees.json) only a 2 px black outline.
 *
 * Run: node tools/skill-icons/build.mjs [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(fs.readFileSync(path.resolve(here, '../../skill_trees.json'), 'utf8'));
const PASSIVE = new Set();
(function walk(node) {
  if (Array.isArray(node)) return node.forEach(walk);
  if (!node || typeof node !== 'object') return;
  if (node.kind === 'passive' && typeof node.id === 'string') PASSIVE.add(node.id);
  Object.values(node).forEach(walk);
})([catalog.trees, catalog.monsterSkills, catalog.essenceSkills]);
const outArg = process.argv.indexOf('--out');
const OUT = outArg > 0 ? path.resolve(process.argv[outArg + 1]) : path.resolve(here, '../../apps/frontend/assets/ui/skill-icons');

/** Outline colour and widths: drawn under the fill (paint-order), so half of it shows outside the shape. */
const INK = '#160a06';
const O = `stroke="${INK}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke fill"`;
const O_THIN = `stroke="${INK}" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke fill"`;

let defs = [];
let uid = 0;
/** A linear gradient (top-left light to bottom-right dark by default); returns `url(#id)`. */
function lg(stops, x1 = 0, y1 = 0, x2 = 1, y2 = 1) {
  const id = `g${uid++}`;
  defs.push(`<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map((c, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>`);
  return `url(#${id})`;
}
/** A radial gradient; colours fade to transparent when the last stop is 'none'. */
function rg(stops, cx = 0.5, cy = 0.5, r = 0.5) {
  const id = `g${uid++}`;
  // 'none' fades the previous colour out (fading to transparent black would grey the halo on the way).
  defs.push(`<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops.map((c, i) => c === 'none'
    ? `<stop offset="${i / (stops.length - 1)}" stop-color="${stops[i - 1]}" stop-opacity="0"/>`
    : `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`).join('')}</radialGradient>`);
  return `url(#${id})`;
}

/** Background: bright core, the skill's colour, deep corners. */
const bg = (core, mid, edge, cx = 0.5, cy = 0.45) => `<rect width="128" height="128" fill="${rg([core, mid, edge], cx, cy, 0.78)}"/>`;
/** A soft glow behind the motif. */
const glow = (color, x = 64, y = 64, r = 48, opacity = 0.85) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${rg([color, 'none'])}" opacity="${opacity}"/>`;
/** Rays from a point. */
function rays(x, y, n, inner, outer, color, width = 5, opacity = 0.7, offset = 0) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = offset + (i / n) * Math.PI * 2;
    s += `<path d="M${(x + Math.cos(a) * inner).toFixed(1)} ${(y + Math.sin(a) * inner).toFixed(1)}L${(x + Math.cos(a) * outer).toFixed(1)} ${(y + Math.sin(a) * outer).toFixed(1)}"/>`;
  }
  return `<g stroke="${color}" stroke-width="${width}" stroke-linecap="round" opacity="${opacity}">${s}</g>`;
}
/** Sparkle: a four-pointed star. */
const spark = (x, y, r, color = '#fffbe6') => `<path d="M${x} ${y - r}Q${x + r * 0.16} ${y - r * 0.16} ${x + r} ${y}Q${x + r * 0.16} ${y + r * 0.16} ${x} ${y + r}Q${x - r * 0.16} ${y + r * 0.16} ${x - r} ${y}Q${x - r * 0.16} ${y - r * 0.16} ${x} ${y - r}Z" fill="${color}"/>`;
/** Rim over everything: filled in by render() per kind (see ACTIVE_RIM / PASSIVE_RIM). */
const rim = '<!--rim-->';
/** Active skills: a thin gilded frame. */
const ACTIVE_RIM = '<rect x="1.5" y="1.5" width="125" height="125" rx="9" fill="none" stroke="#000" stroke-opacity=".8" stroke-width="3"/>'
  + '<rect x="4.5" y="4.5" width="119" height="119" rx="7" fill="none" stroke="#f0c45a" stroke-width="3"/>'
  + '<rect x="6.5" y="6.5" width="115" height="115" rx="6" fill="none" stroke="#fff3c4" stroke-opacity=".45" stroke-width="1"/>';
/** Passive skills: no frame, only a 2 px black outline (contract: apps/api/test/passive-skill-icons.test.js). */
const PASSIVE_RIM = '<rect x="1" y="1" width="126" height="126" rx="9" fill="none" stroke="#000" stroke-width="2" vector-effect="non-scaling-stroke"/>';

// ---- Shapes (drawn upright around (64, 64); place them with transform) -------------------------------------------

/** A sword pointing up, ~104 tall. */
function sword({ blade = ['#ffffff', '#c9d6e6', '#6d7d94'], guard = ['#ffe69a', '#d48a1e'], grip = '#6b3a1c', long = 0 } = {}) {
  const b = lg(blade, 0, 0, 1, 0), g = lg(guard, 0, 0, 0, 1);
  return `<path d="M64 ${8 - long}L74 ${22 - long}L73 80H55L54 ${22 - long}Z" fill="${b}" ${O}/>`
    + `<path d="M64 ${16 - long}V76" stroke="#ffffff" stroke-opacity=".75" stroke-width="2.5"/>`
    + `<rect x="58" y="88" width="12" height="22" rx="3" fill="${grip}" ${O_THIN}/>`
    + `<path d="M36 80H92Q96 86 92 92H36Q32 86 36 80Z" fill="${g}" ${O_THIN}/>`
    + `<circle cx="64" cy="115" r="7" fill="${g}" ${O_THIN}/>`;
}
/** A dagger pointing up, ~80 tall. */
function dagger({ blade = ['#ffffff', '#bfe9ff', '#5d7fa6'], guard = ['#f6d2ff', '#9a3fd1'] } = {}) {
  const b = lg(blade, 0, 0, 1, 0), g = lg(guard, 0, 0, 0, 1);
  return `<path d="M64 18Q76 40 72 76H56Q52 40 64 18Z" fill="${b}" ${O}/>`
    + `<path d="M64 26Q68 46 66 72" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="2.5"/>`
    + `<rect x="59" y="82" width="10" height="18" rx="3" fill="#3b2140" ${O_THIN}/>`
    + `<path d="M44 76H84Q88 80 84 84H44Q40 80 44 76Z" fill="${g}" ${O_THIN}/>`
    + `<circle cx="64" cy="104" r="6" fill="${g}" ${O_THIN}/>`;
}
/** An arrow pointing up, ~110 long. */
function arrow({ head = ['#ffffff', '#b8c4d4', '#56657a'], shaft = '#a9692e', fletch = ['#ff7b6b', '#b51f2a'] } = {}) {
  const h = lg(head, 0, 0, 1, 0), f = lg(fletch, 0, 0, 0, 1);
  return `<rect x="60" y="30" width="8" height="76" rx="3" fill="${shaft}" ${O_THIN}/>`
    + `<path d="M64 6L80 36L64 30L48 36Z" fill="${h}" ${O}/>`
    + `<path d="M60 92L46 104L46 120L60 108Z M68 92L82 104L82 120L68 108Z" fill="${f}" ${O_THIN}/>`;
}
/** A heater shield. */
function shield(face, rimC = ['#ffe9a8', '#c27a1c'], emblem = '') {
  return `<path d="M64 12L106 24C106 70 92 98 64 116C36 98 22 70 22 24Z" fill="${lg(rimC)}" ${O}/>`
    + `<path d="M64 22L96 31C96 68 86 90 64 104C42 90 32 68 32 31Z" fill="${face}"/>`
    + emblem
    + `<path d="M40 34Q64 27 88 34" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3" stroke-linecap="round"/>`;
}
/** A flame, base at y≈112, ~100 tall. */
function flame(outer = ['#fff27a', '#ff8a1e', '#d9260f'], inner = ['#ffffff', '#ffe36b']) {
  return `<path d="M64 10C80 32 102 46 98 78C96 102 80 114 64 114C46 114 30 102 30 80C30 62 42 54 44 38C52 48 54 56 58 60C58 42 56 28 64 10Z" fill="${lg(outer, 0.5, 0, 0.5, 1)}" ${O}/>`
    + `<path d="M64 52C72 64 82 72 80 88C78 100 72 106 64 106C55 106 48 99 48 89C48 79 56 74 58 66C60 70 62 72 63 74C63 66 62 60 64 52Z" fill="${lg(inner, 0.5, 0, 0.5, 1)}"/>`;
}
/** A clenched fist seen from the front. */
function fist(skin = ['#ffd6a8', '#d98a52'], cuff = '') {
  const s = lg(skin);
  return (cuff ? `<path d="M40 96H88L92 124H36Z" fill="${cuff}" ${O}/>` : '')
    + `<rect x="34" y="44" width="62" height="56" rx="16" fill="${s}" ${O}/>`
    + [36, 51, 66, 81].map((x) => `<rect x="${x}" y="34" width="15" height="34" rx="7.5" fill="${s}" ${O_THIN}/>`).join('')
    + `<path d="M30 70Q30 60 42 62L74 70Q82 74 76 82L44 84Q30 84 30 70Z" fill="${s}" ${O_THIN}/>`
    + `<path d="M40 40V52M55 40V52M70 40V52M85 40V52" stroke="#fff" stroke-opacity=".55" stroke-width="2.5" stroke-linecap="round"/>`;
}
/** A crystal shard pointing up. */
function shard(fill, light = '#ffffff') {
  return `<path d="M64 8L86 42L74 116H54L42 42Z" fill="${fill}" ${O}/>`
    + `<path d="M64 8L64 116M42 42H86" stroke="${light}" stroke-opacity=".55" stroke-width="2.5"/>`
    + `<path d="M64 8L42 42L54 116L64 42Z" fill="${light}" opacity=".35"/>`;
}
/** A heart. */
const heart = (fill) => `<path d="M64 108C30 84 18 64 22 46C26 28 50 24 64 42C78 24 102 28 106 46C110 64 98 84 64 108Z" fill="${fill}" ${O}/>`;

// ---- The icons ----------------------------------------------------------------------------------------------------

const ICONS = {
  /** Sword passive: bleed. Crimson, blade dripping. */
  swordsmanship: () => bg('#ff5a5a', '#b3121f', '#2a0208')
    + glow('#ffb0a0', 64, 60, 52, 0.55)
    + `<g transform="rotate(35 64 64)">${sword({ blade: ['#ffffff', '#dbe3ee', '#7a8799'] })}</g>`
    + `<path d="M84 30Q90 44 84 50Q78 44 84 30Z M94 52Q99 63 94 68Q89 63 94 52Z M78 60Q82 69 78 73Q74 69 78 60Z" fill="#c8001a" ${O_THIN}/>`
    + `<path d="M83 38Q84 43 82 45" stroke="#ff9aa0" stroke-width="2" fill="none"/>`
    + rim,
  /** Sword active: a downward strike with an impact burst. Hot orange. */
  power_strike: () => bg('#ffe066', '#ff7a00', '#4a1300', 0.5, 0.7)
    + rays(64, 96, 12, 18, 58, '#fff6b0', 6, 0.8)
    + glow('#ffffff', 64, 96, 30, 0.9)
    + `<g transform="translate(64 60) scale(.86) rotate(180) translate(-64 -64)">${sword({ blade: ['#ffffff', '#e8eef7', '#8091a8'], guard: ['#ffffff', '#ffb020'] })}</g>`
    + spark(30, 34, 10) + spark(100, 46, 8)
    + rim,
  /** Sword: Riposte. Two blades crossed, sparks where they meet. Steel blue. */
  riposte: () => bg('#d8ecff', '#3f77c9', '#08122e')
    + rays(64, 58, 12, 16, 50, '#fff7c2', 5, 0.75)
    + `<g transform="rotate(-42 64 64) translate(0 2)">${sword({ blade: ['#ffc9b0', '#c25a3a', '#5a1a12'], guard: ['#c9a27a', '#6b3a1c'], grip: '#2a1410' })}</g>`
    + `<g transform="rotate(42 64 64) translate(0 2)">${sword({ blade: ['#ffffff', '#dfeaf7', '#7c93b3'] })}</g>`
    + glow('#ffffff', 64, 56, 20, 0.95) + spark(64, 56, 20)
    + rim,
  /** Sword: Rupture. A wound torn open by three cuts, blood flying. Dark red on pale rose. */
  rupture: () => bg('#ffe3dc', '#e0596a', '#4a0614')
    + `<path d="M20 30Q58 50 104 100Q62 84 20 30Z M56 14Q80 52 78 112Q56 66 56 14Z M112 30Q84 70 26 94Q58 50 112 30Z" fill="${lg(['#ff4a4a', '#a30016', '#4d0010'], 0, 0, 0, 1)}" ${O}/>`
    + `<path d="M30 40Q60 56 90 88M62 28Q76 60 75 96M100 40Q78 66 42 84" fill="none" stroke="#ffb0a8" stroke-width="3" stroke-linecap="round"/>`
    + `<path d="M22 100Q30 112 23 119Q14 112 22 100Z M104 104Q111 115 105 121Q97 115 104 104Z M100 12Q106 22 101 27Q94 22 100 12Z" fill="#d10a20" ${O_THIN}/>`
    + rim,
  /** Sword: Sunder. A shield split in two. Bronze on teal. */
  sunder: () => bg('#b9fff0', '#1f8f86', '#04262b')
    + `<g transform="translate(-7 3) rotate(-9 64 64)"><path d="M64 12L22 24C22 70 36 98 64 116L56 92L68 74L54 54L66 36Z" fill="${lg(['#ffe9a8', '#c27a1c', '#6d3a0e'])}" ${O}/><path d="M38 38Q38 72 54 94" fill="none" stroke="#fff3cf" stroke-width="4" stroke-linecap="round" opacity=".7"/></g>`
    + `<g transform="translate(9 3) rotate(10 64 64)"><path d="M64 12L106 24C106 70 92 98 64 116L56 92L68 74L54 54L66 36Z" fill="${lg(['#ffd98a', '#a9601a', '#4f2808'])}" ${O}/></g>`
    + `<path d="M64 6L52 34L70 52L54 74L70 94L62 122" fill="none" stroke="${INK}" stroke-width="13" stroke-linejoin="round" stroke-linecap="round"/><path d="M64 6L52 34L70 52L54 74L70 94L62 122" fill="none" stroke="#f4fffb" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>`
    + rim,
  /** Sword: Execute. A blade falling on a skull in the dark. Blood red moon on black. */
  execute: () => bg('#ff5a3c', '#7a0d12', '#0a0204', 0.5, 0.3)
    + `<path d="M30 74C30 48 44 38 64 38S98 48 98 74C98 86 92 90 88 94V110H40V94C36 90 30 86 30 74Z" fill="${lg(['#fffdf2', '#d9ccb0', '#8a7a62'], 0, 0, 0, 1)}" ${O}/>`
    + `<ellipse cx="48" cy="76" rx="9" ry="10" fill="${INK}"/><ellipse cx="80" cy="76" rx="9" ry="10" fill="${INK}"/><path d="M52 98V110M64 98V110M76 98V110" stroke="${INK}" stroke-width="4"/>`
    + `<circle cx="48" cy="77" r="3.5" fill="#ff3a2a"/><circle cx="80" cy="77" r="3.5" fill="#ff3a2a"/>`
    + `<g transform="translate(64 40) scale(.78) rotate(180) translate(-64 -64)">${sword({ blade: ['#ffffff', '#e6edf6', '#7b8aa0'], guard: ['#ffd0a0', '#b3301a'], long: 10 })}</g>`
    + rim,
  /** Sword passive: Rally. A war banner raised, gold on royal purple. */
  rally: () => bg('#ffd9ff', '#7a35c9', '#1a0538')
    + rays(70, 48, 14, 34, 64, '#fff2b0', 5, 0.6)
    + `<rect x="30" y="10" width="9" height="112" rx="4" fill="${lg(['#ffe9b0', '#8a5a1e'], 0, 0, 1, 0)}" ${O_THIN}/><circle cx="34.5" cy="11" r="7" fill="#ffd34a" ${O_THIN}/>`
    + `<path d="M39 20Q62 10 80 20T114 20L104 46L114 74Q96 82 78 74T39 76Z" fill="${lg(['#fff0a0', '#ffb01e', '#d9600a'], 0, 0, 0, 1)}" ${O}/>`
    + `<g transform="translate(74 47) scale(.36) translate(-64 -64)">${sword()}</g>`
    + rim,
  /** Greatsword passive: +STR. A huge clenched fist, deep red-brown with a war-paint glow. */
  brutality: () => bg('#ff8a3d', '#a3260c', '#240600')
    + glow('#ffd07a', 64, 66, 54, 0.6)
    + fist(['#ffcc99', '#c46a35'], lg(['#6d3315', '#331405']))
    + `<path d="M48 58l6 10M70 56l-4 12" stroke="#8a1205" stroke-width="3" stroke-linecap="round" opacity=".7"/>`
    + rays(64, 64, 8, 54, 64, '#fff0b0', 4, 0.6, 0.39)
    + rim,
  /** Greatsword AoE: a wide circular swing. Steel cyan swoosh on amber. */
  heavy_swing: () => bg('#ffd166', '#d9730d', '#3a1400')
    + `<path d="M18 74A48 48 0 1 1 64 112" fill="none" stroke="${lg(['#ffffff', '#7ff3ff'], 0, 0, 1, 1)}" stroke-width="12" stroke-linecap="round" opacity=".95"/>`
    + `<path d="M18 74A48 48 0 1 1 64 112" fill="none" stroke="#0b6f8a" stroke-width="3" opacity=".6"/>`
    + `<g transform="rotate(-50 64 64) scale(.92) translate(5 6)">${sword({ blade: ['#ffffff', '#cfe0f0', '#5f7590'], guard: ['#ffe9a8', '#a9601a'], long: 6 })}</g>`
    + `<path d="M10 70l10 10M12 84l8-4" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`
    + rim,
  /** Greatsword: Whirlwind. A blade held out in a spinning wind, seen from above. White on turquoise. */
  whirlwind: () => bg('#d9fff6', '#19a7a0', '#02302f')
    + `<g fill="none" stroke-linecap="round"><path d="M64 10A54 54 0 0 1 116 78M64 118A54 54 0 0 1 12 50" stroke="${INK}" stroke-width="17"/><path d="M64 10A54 54 0 0 1 116 78M64 118A54 54 0 0 1 12 50" stroke="#ffffff" stroke-width="9"/><path d="M64 28A36 36 0 0 1 98 74M64 100A36 36 0 0 1 30 54" stroke="${INK}" stroke-width="12"/><path d="M64 28A36 36 0 0 1 98 74M64 100A36 36 0 0 1 30 54" stroke="#8ff5ea" stroke-width="6"/></g>`
    + `<path d="M126 70L112 96L100 70Z M2 58L16 32L28 58Z" fill="#ffffff" ${O_THIN}/>`
    + `<g transform="rotate(48 64 64) translate(0 2)">${sword({ blade: ['#ffffff', '#d7e6f2', '#5f7c96'], guard: ['#ffe9a8', '#a9601a'], long: 8 })}</g>`
    + rim,
  /** Greatsword: Earthbreaker. The blade driven into ground that splits. Orange cracks on brown. */
  earthbreaker: () => bg('#ffcf8a', '#8a4a18', '#1c0b03', 0.5, 0.7)
    + rays(64, 84, 12, 26, 62, '#ffd98a', 5, 0.55)
    + `<path d="M4 124L16 88L38 96L52 82L64 92L78 82L92 98L112 86L124 124Z" fill="${lg(['#c98a4a', '#6d3f1a', '#2c1507'], 0, 0, 0, 1)}" ${O}/>`
    + `<path d="M64 88L54 104L66 112L58 126M64 94L82 108L98 106L108 120M58 98L38 108L26 122" fill="none" stroke="#ffb01e" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M64 90L56 104L66 112L60 126" fill="none" stroke="#fff4b0" stroke-width="2.500" stroke-linecap="round"/>`
    + `<g transform="translate(0 -14) rotate(180 64 64)">${sword({ blade: ['#ffffff', '#dbe6f0', '#6d8098'], guard: ['#ffe9a8', '#a9601a'], long: 6 })}</g>`
    + `<path d="M14 66L28 60L30 76L18 80Z M98 58L114 64L110 78L98 74Z" fill="#a9682e" ${O_THIN}/>`
    + rim,
  /** Greatsword: Blood Rage. A heart burning in its own blood. Hot red on black. */
  blood_rage: () => bg('#ff5a4a', '#8f0a14', '#120003', 0.5, 0.55)
    + `<g transform="translate(0 -6)">${flame(['#ffb347', '#e8201a', '#6a0008'], ['#ffe9a0', '#ff6a1a'])}</g>`
    + `<g transform="translate(0 22) scale(.72) translate(25 18)">${heart(lg(['#ff8a94', '#d1001f', '#4d000c']))}</g>`
    + `<path d="M44 74L58 86L50 96L68 110" fill="none" stroke="#fff0c0" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"/>`
    + rim,
  /** Greatsword passive: Last Stand. A cracked shield that holds, planted in light. Gold on night blue. */
  last_stand: () => bg('#fff3b0', '#2f4bb8', '#050a2c', 0.5, 0.5)
    + rays(64, 62, 16, 44, 66, '#ffe66a', 6, 0.75)
    + `<path d="M64 12L104 26C104 70 92 98 64 116C36 98 24 70 24 26Z" fill="${lg(['#fff6c8', '#ffc22e', '#a85c0a'], 0, 0, 1, 1)}" ${O}/>`
    + `<path d="M64 24L94 34C93 68 84 90 64 104Z" fill="#7a3f06" opacity=".28"/>`
    + `<path d="M84 22L70 42L82 54L64 72L74 84L60 104" fill="none" stroke="${INK}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>`
    + `<path d="M40 38Q40 66 50 82" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".75"/>`
    + rim,
  /** Greatsword: Reaper. A scythe-like blade sweeping up a soul. Pale green on violet black. */
  reaper: () => bg('#b79bff', '#3d1a78', '#07020f', 0.4, 0.4)
    + glow('#9affc0', 44, 88, 34, 0.75)
    + `<path d="M104 8L112 14L50 122L41 117Z" fill="${lg(['#b98a5a', '#5a3517', '#2a1406'])}" ${O}/>`
    + `<path d="M112 14C78 2 34 14 10 58C40 34 72 34 100 38Z" fill="${lg(['#ffffff', '#cfe0ee', '#6d7f98'], 0, 0, 1, 1)}" ${O}/>`
    + `<path d="M98 30C70 24 42 30 22 48" fill="none" stroke="#fff" stroke-width="3.500" stroke-linecap="round" opacity=".8"/>`
    + `<path d="M22 116C14 96 30 92 28 74C44 84 52 98 44 116C38 124 26 124 22 116Z" fill="${lg(['#eafff0', '#6dffa8', '#0f8a4c'], 0, 0, 0, 1)}" ${O_THIN}/><circle cx="29" cy="106" r="3" fill="${INK}"/><circle cx="39" cy="106" r="3" fill="${INK}"/>`
    + rim,
  /** Dagger passive: an extra hit. Two crossed daggers, violet. */
  double_strike: () => bg('#d48bff', '#6a1fb8', '#16042e')
    + glow('#ffe0ff', 64, 62, 46, 0.7)
    + `<g transform="rotate(-32 64 64) translate(-4 0)">${dagger()}</g>`
    + `<g transform="rotate(32 64 64) translate(4 0)">${dagger({ guard: ['#fff3b0', '#d48a1e'] })}</g>`
    + `<path d="M18 28L40 50M110 28L88 50" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".85"/>`
    + rim,
  /** Dagger active: a blink with after-images. Magenta to deep purple, cyan streaks. */
  blinkstrike: () => bg('#ff6bd6', '#9b1a8a', '#1b0330', 0.65, 0.4)
    + `<g opacity=".28" transform="translate(-34 22) rotate(45 64 64)">${dagger({ blade: ['#9ff', '#9ff', '#9ff'], guard: ['#9ff', '#9ff'] })}</g>`
    + `<g opacity=".5" transform="translate(-17 11) rotate(45 64 64)">${dagger({ blade: ['#bff', '#bff', '#bff'], guard: ['#bff', '#bff'] })}</g>`
    + `<path d="M8 104L46 66M14 118L56 78M4 88L34 60" stroke="#7ff7ff" stroke-width="4" stroke-linecap="round" opacity=".85"/>`
    + `<g transform="translate(6 -4) rotate(45 64 64)">${dagger({ blade: ['#ffffff', '#c8fbff', '#3fa6c8'], guard: ['#fff', '#20c4e8'] })}</g>`
    + spark(98, 26, 12, '#ffffff')
    + rim,
  /** Bow passive: focus. An eye in a crosshair, emerald. */
  fearless_focus: () => bg('#7dffa8', '#0f9a4c', '#02260f')
    + `<circle cx="64" cy="64" r="44" fill="none" stroke="${INK}" stroke-width="9"/><circle cx="64" cy="64" r="44" fill="none" stroke="#e8fff0" stroke-width="4"/>`
    + `<path d="M64 8V30M64 98V120M8 64H30M98 64H120" stroke="${INK}" stroke-width="10" stroke-linecap="round"/><path d="M64 10V30M64 98V118M10 64H30M98 64H118" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`
    + `<path d="M28 64Q64 30 100 64Q64 98 28 64Z" fill="#fffbe8" ${O}/>`
    + `<circle cx="64" cy="64" r="15" fill="${rg(['#ffe27a', '#e07b00', '#6a2a00'])}" stroke="${INK}" stroke-width="3"/><circle cx="64" cy="64" r="6" fill="${INK}"/><circle cx="59" cy="59" r="3.5" fill="#fff"/>`
    + rim,
  /** Bow active: a blasting arrow with a shock ring. Lime on dark olive. */
  violent_shot: () => bg('#e9ff5a', '#6fae00', '#142400', 0.62, 0.38)
    + `<ellipse cx="86" cy="42" rx="30" ry="12" transform="rotate(-45 86 42)" fill="none" stroke="#fff" stroke-width="5" opacity=".85"/>`
    + `<ellipse cx="72" cy="56" rx="22" ry="8" transform="rotate(-45 72 56)" fill="none" stroke="#fffbd0" stroke-width="3.5" opacity=".7"/>`
    + `<path d="M14 98L40 72M20 114L52 82M8 84L28 66" stroke="#fffde0" stroke-width="4" stroke-linecap="round" opacity=".8"/>`
    + `<g transform="rotate(45 64 64) translate(0 -6)">${arrow({ fletch: ['#ffe14a', '#d96a00'] })}</g>`
    + rim,
  /** Bow: Concentration. A drawn bow in a halo of light, gold on teal. */
  concentration: () => bg('#8ffff0', '#0f8f94', '#02262c')
    + rays(64, 64, 14, 42, 60, '#f4ffd8', 5, 0.6)
    + `<circle cx="64" cy="64" r="38" fill="none" stroke="#fffbe0" stroke-width="4" opacity=".85"/>`
    + `<path d="M46 12Q104 64 46 116" fill="none" stroke="${INK}" stroke-width="17" stroke-linecap="round"/><path d="M46 12Q104 64 46 116" fill="none" stroke="${lg(['#fff3b0', '#f0a92a', '#8a4a10'], 0, 0, 0, 1)}" stroke-width="9" stroke-linecap="round"/>`
    + `<path d="M46 14L26 64L46 114" fill="none" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/><path d="M46 14L26 64L46 114" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>`
    + `<g transform="translate(12 0) rotate(90 64 64) scale(.86) translate(10 6)">${arrow({ fletch: ['#d8fff4', '#17a08a'] })}</g>`
    + spark(104, 28, 10) + spark(102, 102, 7)
    + rim,
  /** Bow: Arrow Rain. Three arrows coming down, steel blue. */
  arrow_rain: () => bg('#dff0ff', '#4b7fb8', '#0a1a33', 0.4, 0.3)
    + `<path d="M22 6L12 34M50 4L42 26M112 20L104 44M84 2L78 18" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".7"/>`
    + [[-28, -16, 0.72], [30, -12, 0.72], [0, 6, 0.95]].map(([x, y, size]) => `<g transform="translate(${x} ${y}) rotate(198 64 64) translate(64 64) scale(${size}) translate(-64 -64)">${arrow({ fletch: ['#fff2a8', '#e0701a'] })}</g>`).join('')
    + rim,
  /** Bow: Pinning Shot. An arrow driven into the ground, roots closing on it. Leaf green on brown. */
  pinning_shot: () => bg('#d6ff7a', '#5c8a1e', '#1a1404', 0.5, 0.35)
    + `<path d="M0 98Q32 86 64 96T128 92V128H0Z" fill="${lg(['#8a5a2b', '#3d2412'], 0, 0, 0, 1)}" ${O}/>`
    + `<g transform="translate(2 -10) rotate(205 64 64)">${arrow({ fletch: ['#fff0a0', '#d9480f'] })}</g>`
    + `<path d="M18 112C26 78 50 88 58 66M108 114C104 80 84 86 72 74M36 118C44 96 66 100 82 92" fill="none" stroke="${INK}" stroke-width="15" stroke-linecap="round"/>`
    + `<path d="M18 112C26 78 50 88 58 66M108 114C104 80 84 86 72 74M36 118C44 96 66 100 82 92" fill="none" stroke="#7fc23a" stroke-width="8" stroke-linecap="round"/>`
    + `<path d="M58 66L46 56L62 54Z M72 74L88 62L84 80Z" fill="#c9f27a" ${O_THIN}/>`
    + rim,
  /** Bow: Hunter's Mark. A red sight over a pair of eyes in the dark. */
  hunters_mark: () => bg('#ff8a6a', '#a8101c', '#1c0206')
    + `<path d="M34 60Q48 50 58 66Q44 72 34 60Z M94 60Q80 50 70 66Q84 72 94 60Z" fill="#ffe27a" ${O}/>`
    + `<circle cx="64" cy="64" r="40" fill="none" stroke="${INK}" stroke-width="15"/><circle cx="64" cy="64" r="40" fill="none" stroke="#fff1ec" stroke-width="7"/>`
    + `<path d="M64 8V38M64 90V120M8 64H34M94 64H120" stroke="${INK}" stroke-width="15" stroke-linecap="round"/><path d="M64 10V38M64 90V118M10 64H34M94 64H118" stroke="#ff4b4b" stroke-width="7" stroke-linecap="round"/>`
    + rim,
  /** Bow: Piercing Shot. An arrow of light through one ring after another, blue to violet. */
  piercing_shot: () => bg('#bfe6ff', '#3550e0', '#0a0636', 0.68, 0.32)
    + `<path d="M4 124L60 68" stroke="#e9f6ff" stroke-width="16" stroke-linecap="round" opacity=".45"/>`
    + [[38, 90, 20], [60, 68, 26], [82, 46, 20]].map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.42}" transform="rotate(45 ${x} ${y})" fill="none" stroke="${INK}" stroke-width="8"/><ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.42}" transform="rotate(45 ${x} ${y})" fill="none" stroke="#9fe0ff" stroke-width="4"/>`).join('')
    + glow('#ffffff', 92, 36, 30, 0.8)
    + `<g transform="rotate(45 64 64) translate(0 -4)">${arrow({ head: ['#ffffff', '#c8f0ff', '#5a7dff'], shaft: '#dff4ff', fletch: ['#d7b8ff', '#6a2fe0'] })}</g>`
    + spark(106, 22, 13, '#ffffff')
    + rim,
  /** Staff: fire ball. An orange comet over a deep night blue (tells apart from Fire Blast). */
  fire_ball: () => bg('#3d6bff', '#152a8c', '#040a26', 0.7, 0.3)
    + `<path d="M84 44C58 50 30 74 12 116C34 92 52 84 70 80C62 92 58 104 58 116C70 96 84 84 98 72Z" fill="${lg(['#ffe680', '#ff6a00', '#d91c00'], 1, 0, 0, 1)}" opacity=".95"/>`
    + glow('#fff1a0', 84, 48, 34, 0.9)
    + `<circle cx="84" cy="46" r="22" fill="${rg(['#ffffff', '#ffe066', '#ff7a00', '#c21800'], 0.42, 0.4, 0.6)}" ${O}/>`
    + `<path d="M74 38Q80 30 90 32" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"/>`
    + spark(30, 30, 7, '#cfe0ff') + spark(108, 104, 6, '#cfe0ff')
    + rim,
  /** Staff: fire blast (area). A big explosion, yellow core on red. */
  fire_blast: () => bg('#ffef6b', '#ff3d00', '#3d0000')
    + `<path d="M64 6L74 34L100 14L94 44L124 42L100 62L122 84L92 82L96 112L72 92L64 122L54 92L30 112L34 82L6 84L28 62L4 42L34 44L28 14L54 34Z" fill="${rg(['#ffffff', '#ffe14d', '#ff7a00', '#c81400'], 0.5, 0.5, 0.55)}" ${O}/>`
    + `<circle cx="64" cy="64" r="20" fill="#fffbe0"/>`
    + glow('#ffffff', 64, 64, 30, 0.9)
    + rim,
  /** Shadow Step: a hooded figure fading away, near black and slate blue. */
  shadow_step: () => bg('#7f93c9', '#283456', '#060912', 0.6, 0.4)
    + [[-30, 0.22], [-15, 0.45], [6, 1]].map(([dx, o]) => `<g transform="translate(${dx} 0)" opacity="${o}"><path d="M64 14C88 14 94 38 90 56L104 114H24L38 56C34 38 40 14 64 14Z" fill="${lg(['#3a466e', '#0c1020'])}" ${O}/><path d="M64 26C78 26 82 42 78 54Q64 66 50 54C46 42 50 26 64 26Z" fill="#05060c"/><path d="M54 42h8M68 42h8" stroke="#9fe8ff" stroke-width="5" stroke-linecap="round"/></g>`).join('')
    + rim,
  /** Venom Blade: a dagger running with venom, poison green. */
  venom_blade: () => bg('#d9ff6a', '#3f8f12', '#0a2201', 0.45, 0.4)
    + glow('#eaffb0', 64, 58, 46, 0.7)
    + `<g transform="rotate(45 64 64) translate(0 -2) scale(1.12) translate(-7 -7)">${dagger({ blade: ['#f4ffd0', '#8dea2e', '#2f7a0c'], guard: ['#d7c2ff', '#5b2b8a'] })}</g>`
    + `<path d="M78 66Q68 82 74 88Q84 90 82 78Z M54 88Q44 104 50 110Q60 112 58 100Z M98 40Q90 52 95 57Q103 58 102 49Z" fill="#8dff2a" ${O_THIN}/>`
    + rim,
  /** Steal: a hand snatching a gem, amber and teal. */
  steal: () => bg('#ffe58a', '#c98a12', '#3a2000', 0.45, 0.45)
    + `<g transform="rotate(180 64 64) translate(8 6) scale(.86)">${fist(['#ffd6a8', '#c07a44'], lg(['#1f6f6a', '#06302e']))}</g>`
    + `<path d="M40 80L56 68H76L90 82L65 116Z" fill="${lg(['#d8fffb', '#2fd0c4', '#06605c'])}" ${O}/>`
    + `<path d="M40 80H90M56 68L52 80L65 116L78 80L76 68" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2.5"/>`
    + spark(106, 98, 12) + spark(22, 104, 8)
    + rim,
  /** Throatchaser: a dagger across sealed lips, dark magenta. */
  throatchaser: () => bg('#ff8fc0', '#8d1450', '#24000f')
    + `<path d="M16 64Q40 34 64 50Q88 34 112 64Q90 100 64 100Q38 100 16 64Z" fill="${lg(['#ffc0d4', '#c2416e'])}" ${O}/>`
    + `<path d="M20 65Q64 80 108 65" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`
    + `<g transform="rotate(62 64 64) scale(1.05) translate(-3 -3)">${dagger()}</g>`
    + rim,
  /** Sand in the Eyes: an eye struck by a fan of sand, ochre. */
  sand_in_the_eyes: () => bg('#fff0c0', '#b8873a', '#3b2406', 0.55, 0.45)
    + `<path d="M24 66Q66 24 116 62Q70 106 24 66Z" fill="#fffbe8" ${O}/>`
    + `<circle cx="72" cy="64" r="17" fill="${rg(['#9fd0ff', '#2a5fa8', '#0a1e40'])}" stroke="${INK}" stroke-width="3"/><circle cx="72" cy="64" r="7" fill="${INK}"/>`
    + `<path d="M8 122C20 90 40 76 66 66C54 84 46 100 40 122Z" fill="${lg(['#ffe9a8', '#c8912e'], 0, 1, 1, 0)}" ${O_THIN}/>`
    + [[56, 52, 6], [74, 78, 5], [90, 56, 6], [62, 92, 4], [98, 80, 4], [46, 68, 5], [84, 38, 4]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#e8b85a" ${O_THIN}/>`).join('')
    + rim,
  /** Ice Bolt: a shard in flight with a frost trail, deep blue. */
  ice_bolt: () => bg('#6fb8ff', '#1747b8', '#040c33', 0.68, 0.32)
    + `<path d="M10 118C30 88 48 70 70 56L84 70C62 80 42 98 10 118Z" fill="${lg(['#ffffff', '#8fe4ff'], 1, 0, 0, 1)}" opacity=".8"/>`
    + `<g transform="translate(18 -16) rotate(45 64 64) scale(.82) translate(14 14)">${shard(lg(['#ffffff', '#b8f0ff', '#3f9fe0']))}</g>`
    + spark(30, 34, 9) + spark(104, 100, 8)
    + rim,
  /** Blink: a flash leaving an empty ring behind, violet and white. */
  blink: () => bg('#f0d8ff', '#6c3ad6', '#130633', 0.68, 0.34)
    + `<ellipse cx="38" cy="92" rx="24" ry="11" fill="none" stroke="#e9d4ff" stroke-width="5" stroke-dasharray="10 8"/>`
    + `<path d="M40 78Q52 36 84 36" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-dasharray="2 14"/>`
    + glow('#ffffff', 88, 40, 36, 0.95)
    + spark(88, 40, 34) + spark(88, 40, 16, '#c79bff') + spark(30, 30, 8)
    + rim,
  /** Fire Wall: three flames standing in a row on stone. */
  fire_wall: () => bg('#8a3a2a', '#3a0e08', '#0c0201', 0.5, 0.7)
    + glow('#ff9a2a', 64, 80, 62, 0.8)
    + [[-34, 0], [34, 0], [0, -10]].map(([dx, dy]) => `<g transform="translate(${dx + 32} ${dy + 26}) scale(.5 .72)">${flame()}</g>`).join('')
    + `<path d="M8 104H120V122H8Z M38 104V122M68 104V122M98 104V122" fill="#6d5a4a" ${O_THIN}/>`
    + rim,
  /** Frost Heart: a heart frozen inside a block of ice, pale cyan. */
  frost_heart: () => bg('#f2feff', '#3fc4d8', '#05363f', 0.5, 0.4)
    + `<path d="M24 34L64 14L104 34V92L64 116L24 92Z" fill="${lg(['#e8fdff', '#8fdcee', '#2f8fb0'])}" ${O}/>`
    + `<g transform="translate(64 66) scale(.64) translate(-64 -68)">${heart(lg(['#c8e8ff', '#3f7fe0', '#152f8a']))}</g>`
    + `<path d="M24 34L64 54L104 34M64 54V116" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="3"/>`
    + spark(36, 44, 9) + spark(96, 86, 7)
    + rim,
  /** Blizzard: a snow cloud driving flakes sideways, grey blue. */
  blizzard: () => bg('#dbe8f8', '#5f7aa8', '#111a30', 0.5, 0.35)
    + `<path d="M26 58C8 58 8 34 28 34C28 14 58 8 68 24C82 10 110 20 104 38C124 38 122 60 104 60Z" fill="${lg(['#ffffff', '#aab8d4'])}" ${O}/>`
    + `<path d="M22 76L8 92M52 74L34 96M84 74L66 96M114 72L98 92" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".75"/>`
    + [[44, 104, 13], [80, 112, 10], [108, 98, 11], [18, 112, 8]].map(([x, y, r]) => `<path d="M${x - r} ${y}H${x + r}M${x - r / 2} ${y - r * 0.87}L${x + r / 2} ${y + r * 0.87}M${x + r / 2} ${y - r * 0.87}L${x - r / 2} ${y + r * 0.87}" stroke="${INK}" stroke-width="8" stroke-linecap="round"/><path d="M${x - r} ${y}H${x + r}M${x - r / 2} ${y - r * 0.87}L${x + r / 2} ${y + r * 0.87}M${x + r / 2} ${y - r * 0.87}L${x - r / 2} ${y + r * 0.87}" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`).join('')
    + rim,
  /** Rod: heal. A golden beam on a glowing heart, warm cream-gold. */
  light_of_heaven: () => bg('#fff7c2', '#f0b31a', '#5a3200', 0.5, 0.2)
    + `<path d="M40 0H88L78 128H50Z" fill="${lg(['#ffffff', '#fff3a8'], 0, 0, 0, 1)}" opacity=".65"/>`
    + rays(64, 70, 14, 40, 60, '#fffbe0', 4, 0.8)
    + heart(lg(['#ffd3d9', '#ff4f78', '#b8103f']))
    + `<path d="M58 54h12v-12h12v12h12v12h-12v12h-12v-12h-12z" transform="translate(-12 6) scale(.9) translate(6 2)" fill="#fff" ${O_THIN}/>`
    + spark(26, 30, 8) + spark(102, 24, 10)
    + rim,
  /** Rod: holy damage. Swirling wisps of light, turquoise. */
  wisp_flow: () => bg('#8affef', '#0aa6a0', '#012a2e')
    + `<path d="M20 98C30 60 70 92 64 60C58 30 96 36 104 22" fill="none" stroke="${INK}" stroke-width="13" stroke-linecap="round"/>`
    + `<path d="M20 98C30 60 70 92 64 60C58 30 96 36 104 22" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round"/>`
    + `<path d="M26 112C46 92 78 112 92 84" fill="none" stroke="#dffff9" stroke-width="5" stroke-linecap="round" opacity=".8"/>`
    + glow('#ffffff', 104, 22, 22, 1) + `<circle cx="104" cy="22" r="9" fill="#fff" ${O_THIN}/>`
    + glow('#fffbd0', 64, 60, 20, 0.9) + `<circle cx="64" cy="60" r="7" fill="#fffde8" ${O_THIN}/>`
    + glow('#ffffff', 20, 98, 18, 0.9) + `<circle cx="20" cy="98" r="6" fill="#fff" ${O_THIN}/>`
    + spark(40, 34, 8) + spark(96, 96, 7)
    + rim,
  /** Rod: dispel. A chain of light snapping in two, pale violet. */
  dispel: () => bg('#fdf3ff', '#b48ae8', '#2c1450', 0.5, 0.45)
    + rays(64, 64, 12, 18, 58, '#ffffff', 5, 0.75)
    + [[34, 88], [94, 40]].map(([x, y]) => `<rect x="${x - 25}" y="${y - 13}" width="50" height="26" rx="13" transform="rotate(-38 ${x} ${y})" fill="none" stroke="${INK}" stroke-width="17"/><rect x="${x - 25}" y="${y - 13}" width="50" height="26" rx="13" transform="rotate(-38 ${x} ${y})" fill="none" stroke="${lg(['#ffffff', '#ffd97a'])}" stroke-width="10"/>`).join('')
    + glow('#ffffff', 64, 64, 26, 1) + spark(64, 64, 24)
    + spark(28, 30, 9) + spark(102, 98, 9)
    + rim,
  /** Rod: party heal. Open wings of light around a cross, rose and gold. */
  saviors_martyr: () => bg('#ffe9ee', '#e2607e', '#4a0718', 0.5, 0.35)
    + rays(64, 52, 16, 34, 62, '#fff3c8', 4, 0.75)
    + [1, -1].map((s) => `<path d="M72 74C82 44 100 28 120 24C120 40 116 50 110 56C114 60 112 72 104 76C104 86 92 94 74 92Z" transform="translate(64 0) scale(${s} 1) translate(-64 0)" fill="${lg(['#ffffff', '#ffe0a0'])}" ${O}/>`).join('')
    + `<path d="M55 20H73V42H92V60H73V108H55V60H36V42H55Z" fill="${lg(['#fffbe0', '#ffc93d', '#d9860f'], 0, 0, 0, 1)}" ${O}/>`
    + `<path d="M60 26V102" stroke="#fff" stroke-opacity=".8" stroke-width="3"/>`
    + rim,
  /** Rod: revive. A sprout of light rising out of an open hand, green gold. */
  life_blow: () => bg('#f6ffd2', '#6fbf3a', '#0f3310', 0.5, 0.35)
    + `<path d="M46 0H82L76 92H52Z" fill="${lg(['#ffffff', '#f7ffb0'], 0, 0, 0, 1)}" opacity=".6"/>`
    + `<path d="M64 92V46" stroke="${INK}" stroke-width="13" stroke-linecap="round"/><path d="M64 92V46" stroke="#d8f28a" stroke-width="6" stroke-linecap="round"/>`
    + `<path d="M64 58C40 58 28 44 26 24C48 24 62 36 64 58Z" fill="${lg(['#eaffb0', '#4fae2e'])}" ${O}/><path d="M64 48C66 28 80 16 102 16C100 36 88 48 64 48Z" fill="${lg(['#f6ffc8', '#6cc93a'])}" ${O}/>`
    + `<path d="M14 88C30 82 42 90 52 94H78C90 88 104 78 116 82C112 98 92 116 66 116C40 116 22 106 14 88Z" fill="${lg(['#ffe0b8', '#d08a50'], 0, 0, 0, 1)}" ${O}/>`
    + spark(28, 62, 8) + spark(102, 62, 9)
    + rim,
  /** Rod: magic defense aura. A staring eye in dark flames, magenta on black. */
  madness: () => bg('#d96bff', '#5c0f8a', '#0d0118')
    + rays(64, 64, 9, 34, 60, '#e08aff', 9, 0.55, 0.2)
    + `<path d="M10 64Q64 14 118 64Q64 114 10 64Z" fill="${lg(['#fff0ff', '#d6a0e8'], 0, 0, 0, 1)}" ${O}/>`
    + `<circle cx="64" cy="64" r="22" fill="${rg(['#ffe14a', '#ff3d6e', '#5a0030'])}" ${O_THIN}/><path d="M64 44Q72 64 64 84Q56 64 64 44Z" fill="${INK}"/>`
    + `<path d="M22 62L36 58M20 68L38 70M106 62L92 58M108 68L90 70" stroke="#c0123c" stroke-width="3" stroke-linecap="round"/>`
    + `<circle cx="56" cy="54" r="5" fill="#fff"/>`
    + rim,
  /** Rod: keeps souls. A wisp with a face inside a lantern, ghost green on violet. */
  necromastery: () => bg('#8f7bd8', '#35206e', '#08031a')
    + `<path d="M44 26A20 16 0 0 1 84 26" fill="none" stroke="${INK}" stroke-width="12"/><path d="M44 26A20 16 0 0 1 84 26" fill="none" stroke="#b9a27a" stroke-width="6"/>`
    + `<path d="M34 28H94V40H34ZM30 102H98V116H30Z" fill="${lg(['#e6cf9a', '#7a5a2a'], 0, 0, 0, 1)}" ${O}/>`
    + `<rect x="36" y="40" width="56" height="62" fill="#0c1f24" ${O_THIN}/>` + glow('#6dffc4', 64, 72, 36, 0.95)
    + `<path d="M64 44C70 56 84 60 82 80C80 92 74 88 70 96C66 90 62 90 58 96C54 88 48 92 46 80C44 62 58 58 64 44Z" fill="${lg(['#ffffff', '#5fe8b0'], 0, 0, 0, 1)}" ${O_THIN}/>`
    + `<circle cx="57" cy="74" r="4.5" fill="${INK}"/><circle cx="71" cy="74" r="4.5" fill="${INK}"/><path d="M60 84Q64 80 68 84" stroke="${INK}" stroke-width="3" fill="none"/>`
    + `<path d="M42 40V102M86 40V102" stroke="#cdb27c" stroke-width="4"/>`
    + rim,
  /** Rod: raises a servant. A horned skull rising from a grave of green light. */
  necromancer: () => bg('#b6ff8a', '#1f6b3a', '#03120b', 0.5, 0.75)
    + glow('#caff9a', 64, 108, 56, 0.9)
    + [1, -1].map((s) => `<path d="M88 44C104 40 112 26 108 10C122 28 118 56 94 64Z" transform="translate(64 0) scale(${s} 1) translate(-64 0)" fill="${lg(['#f4e6c0', '#8a6a3a'])}" ${O}/>`).join('')
    + `<path d="M64 20C88 20 100 36 98 58C97 70 90 74 88 80V96H40V80C38 74 31 70 30 58C28 36 40 20 64 20Z" fill="${lg(['#ffffff', '#d8d2b4', '#8f8a68'], 0, 0, 0, 1)}" ${O}/>`
    + `<path d="M40 54Q50 46 58 58Q54 72 44 70Q38 64 40 54ZM88 54Q78 46 70 58Q74 72 84 70Q90 64 88 54Z" fill="${INK}"/><circle cx="50" cy="61" r="4.5" fill="#8dff5a"/><circle cx="78" cy="61" r="4.5" fill="#8dff5a"/>`
    + `<path d="M64 68L58 80H70ZM52 84V96M64 84V96M76 84V96" stroke="${INK}" stroke-width="4" fill="${INK}"/>`
    + `<path d="M8 128C16 104 34 112 40 100C52 112 76 112 88 100C94 112 112 104 120 128Z" fill="${lg(['#3f7a3a', '#0d2a16'], 0, 0, 0, 1)}" ${O}/>`
    + rim,
  /** Shield passive: stun on block. A blue shield with impact stars. */
  shield_bash: () => bg('#6fc3ff', '#1464d1', '#03163d')
    + rays(64, 64, 10, 50, 62, '#e0f4ff', 4, 0.7)
    + shield(lg(['#4aa8ff', '#0d3f9e']), ['#f2f6ff', '#7a8aa6'], `<path d="M64 36L70 56L90 56L74 68L80 88L64 76L48 88L54 68L38 56L58 56Z" fill="#ffe14a" ${O_THIN}/>`)
    + spark(104, 22, 10, '#fff36b') + spark(22, 104, 8, '#fff36b')
    + rim,
  /** Shield active: +DEF shout. A war horn with sound waves, bronze on crimson. */
  war_cry: () => bg('#ff8f6b', '#b8240f', '#2e0500', 0.35, 0.5)
    + `<path d="M84 34A34 34 0 0 1 84 94M96 24A48 48 0 0 1 96 104M108 16A60 60 0 0 1 108 112" fill="none" stroke="#fff4d6" stroke-width="5" stroke-linecap="round" opacity=".85"/>`
    + `<path d="M14 92C20 60 44 44 74 40L82 40L82 88L74 88C54 86 34 92 24 104Q14 106 14 92Z" fill="${lg(['#ffe9b0', '#d9952e', '#7a4610'])}" ${O}/>`
    + `<ellipse cx="80" cy="64" rx="8" ry="25" fill="${lg(['#fff7d6', '#c47d1c'])}" ${O_THIN}/>`
    + `<path d="M36 56L40 84M54 46L56 86" stroke="#6b3a10" stroke-width="4" stroke-linecap="round"/>`
    + `<path d="M24 76Q40 54 70 48" stroke="#fff" stroke-opacity=".6" stroke-width="3" fill="none" stroke-linecap="round"/>`
    + rim,
  /** Shield: Provoke. An angry shield that every arrow points at. Magenta. */
  provoke: () => bg('#ff9ad8', '#b3126f', '#25001a')
    + rays(64, 62, 8, 44, 66, '#ffd1ee', 5, 0.5, 0.39)
    + ['M4 46L24 60L4 74Z', 'M124 46L104 60L124 74Z', 'M50 124L64 106L78 124Z'].map((d) => `<path d="${d}" fill="#ffe14a" ${O_THIN}/>`).join('')
    + `<g transform="translate(9 4) scale(.86)">${shield(lg(['#ff6a3a', '#a3101a']), ['#ffe9a8', '#c27a1c'], `<path d="M36 44L58 56L56 66L40 60Z M92 44L70 56L72 66L88 60Z" fill="#fff6c8" ${O_THIN}/><path d="M46 82L54 74L64 80L74 74L82 82L74 88L64 84L54 88Z" fill="#fff6c8" ${O_THIN}/>`)}</g>`
    + rim,
  /** Shield: Guardian Link. A big shield chained to a small heart it keeps. Green. */
  guardian_link: () => bg('#c9ffb8', '#1f9a4a', '#03240f')
    + `<g transform="translate(-14 -6) scale(.78)">${shield(lg(['#4fe08a', '#0c6a3a']), ['#fff6d0', '#c9922a'], `<path d="M58 36H70V54H88V66H70V88H58V66H40V54H58Z" fill="#fff6d0" ${O_THIN}/>`)}</g>`
    + `<g transform="translate(62 62) scale(.52)">${heart(lg(['#ffc0cc', '#ff3a62', '#8a0a2c']))}</g>`
    + `<g fill="none" stroke-linecap="round"><path d="M62 60L88 84" stroke="${INK}" stroke-width="16"/><ellipse cx="66" cy="63" rx="10" ry="6" transform="rotate(43 66 63)" stroke="#ffe27a" stroke-width="5"/><ellipse cx="78" cy="75" rx="10" ry="6" transform="rotate(43 78 75)" stroke="#fff6d0" stroke-width="5"/></g>`
    + rim,
  /** Shield: Bulwark. A tower shield planted among rocks. Stone on slate. */
  bulwark: () => bg('#e9dcc0', '#7b6a55', '#1b140d', 0.5, 0.35)
    + `<path d="M30 12H98V84L64 116L30 84Z" fill="${lg(['#f3f6fa', '#93a1b3', '#3f4b5e'], 0, 0, 1, 1)}" ${O}/>`
    + `<path d="M40 22H88V78L64 102L40 78Z" fill="${lg(['#d9882f', '#7a3a0c'], 0, 0, 1, 1)}"/><path d="M64 22V102M40 50H88" stroke="#f3f6fa" stroke-width="8"/><circle cx="64" cy="50" r="11" fill="#ffe27a" ${O_THIN}/>`
    + `<path d="M4 124L10 96L30 88L44 104L58 100L70 108L86 98L98 88L118 98L124 124Z" fill="${lg(['#b49a78', '#5e4830', '#291b0f'], 0, 0, 0, 1)}" ${O}/><path d="M14 104L28 98M92 104L108 102" stroke="#fff" stroke-opacity=".5" stroke-width="4" stroke-linecap="round"/>`
    + rim,
  /** Shield: Shield Charge. A shield running to the right, leaving streaks. Blue steel on orange. */
  shield_charge: () => bg('#ffe27a', '#f0780f', '#3d1400', 0.7, 0.5)
    + `<g stroke-linecap="round" fill="none"><path d="M6 34H52M4 58H44M4 82H44M10 104H56" stroke="${INK}" stroke-width="14"/><path d="M6 34H52M4 58H44M4 82H44M10 104H56" stroke="#fff6d8" stroke-width="7"/></g>`
    + `<g transform="translate(20 4) rotate(-14 64 64) scale(.9) translate(8 6)">${shield(lg(['#7fc4ff', '#1b4fae']), ['#f8fbff', '#7a8aa6'], `<path d="M44 44L76 62L44 84L52 63Z" fill="#fff" ${O_THIN}/>`)}</g>`
    + `<path d="M112 18L124 8M116 34L126 32M112 104L124 114" stroke="#fff" stroke-width="5" stroke-linecap="round"/>`
    + rim,
  /** Shield: Shield Throw. A round shield whirling away and coming back. Gold on violet. */
  shield_throw: () => bg('#d9c2ff', '#5b2bd0', '#10023a', 0.6, 0.4)
    + `<g fill="none" stroke-linecap="round"><path d="M10 100C22 52 44 28 78 22" stroke="${INK}" stroke-width="15"/><path d="M10 100C22 52 44 28 78 22" stroke="#ffffff" stroke-width="7"/><path d="M108 88C92 112 62 120 34 112" stroke="${INK}" stroke-width="15"/><path d="M108 88C92 112 62 120 34 112" stroke="#8ff5ff" stroke-width="7"/></g><path d="M42 98L18 108L40 124Z" fill="#8ff5ff" ${O_THIN}/>`
    + `<ellipse cx="76" cy="54" rx="40" ry="34" transform="rotate(-24 76 54)" fill="${lg(['#fff6c8', '#f0a81e', '#8a4a08'])}" ${O}/><ellipse cx="76" cy="54" rx="27" ry="22" transform="rotate(-24 76 54)" fill="${lg(['#ff7a5a', '#b3121f'])}" ${O_THIN}/><ellipse cx="76" cy="54" rx="11" ry="9" transform="rotate(-24 76 54)" fill="#ffe9a8" ${O_THIN}/>`
    + `<path d="M46 50Q54 32 74 27" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="4" stroke-linecap="round"/>`
    + rim,
  /** Rune passive: SP refund. A rune stone in a ring of returning arrows, indigo and cyan. */
  arcane_dynamo: () => bg('#7f8bff', '#2a2ab8', '#070630')
    + `<path d="M64 16A48 48 0 0 1 110 52" fill="none" stroke="#7ff4ff" stroke-width="7" stroke-linecap="round"/><path d="M112 40L112 58L96 52Z" fill="#7ff4ff"/>`
    + `<path d="M64 112A48 48 0 0 1 18 76" fill="none" stroke="#7ff4ff" stroke-width="7" stroke-linecap="round"/><path d="M16 88L16 70L32 76Z" fill="#7ff4ff"/>`
    + glow('#bff8ff', 64, 64, 40, 0.75)
    + `<path d="M64 26L92 44L88 92L64 104L40 92L36 44Z" fill="${lg(['#c9ccdd', '#6c708a', '#2e3146'])}" ${O}/>`
    + `<path d="M64 42V88M52 52L76 64M76 52L52 76" stroke="#7ff4ff" stroke-width="5" stroke-linecap="round"/>`
    + rim,
  /** Rune active: absorbs magic. A glowing dome bubble, violet and pink. */
  magic_barrier: () => bg('#ff8bf0', '#8a27d6', '#1a0436', 0.5, 0.75)
    + `<circle cx="64" cy="66" r="48" fill="${rg(['#ffffff', '#ffb8f6', '#b04ce8', '#4b0b8a'], 0.38, 0.32, 0.7)}" fill-opacity=".55" ${O}/>`
    + `<path d="M64 18L105 42V90L64 114L23 90V42Z" fill="none" stroke="#ffe8ff" stroke-width="3" opacity=".7"/>`
    + `<path d="M64 18V114M23 42L105 90M105 42L23 90" stroke="#ffe8ff" stroke-width="2" opacity=".4"/>`
    + `<path d="M34 46Q46 26 70 24" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".9"/>`
    + spark(98, 30, 9) + spark(36, 98, 7)
    + rim,
  /** Rune: Null Rune. A pale rune stone with everything around it struck out. White on black violet. */
  null_rune: () => bg('#6a5a94', '#1d1433', '#020106')
    + glow('#ffffff', 64, 64, 58, 0.5)
    + `<path d="M64 14L102 38L96 98L64 116L32 98L26 38Z" fill="${lg(['#ffffff', '#d3d6ea', '#7d82a6'])}" ${O}/>`
    + `<path d="M64 34V96M64 50L84 38M64 50L44 38M64 80L82 92M64 80L46 92" stroke="#1d1433" stroke-width="8" stroke-linecap="round" fill="none"/>`
    + `<path d="M14 114L114 14" stroke="${INK}" stroke-width="20" stroke-linecap="round"/><path d="M14 114L114 14" stroke="#ff5a7a" stroke-width="11" stroke-linecap="round"/>`
    + rim,
  /** Rune: Mana Burn. A blue drop on fire. Orange over deep blue. */
  mana_burn: () => bg('#5ab0ff', '#123a9e', '#020a26', 0.5, 0.8)
    + flame(['#fff27a', '#ff7a1e', '#c4200c'], ['#fff6c8', '#ffb23a'])
    + `<path d="M64 46C80 68 88 80 86 93C84 108 74 116 64 116C54 116 44 108 42 93C40 80 48 68 64 46Z" fill="${lg(['#dff4ff', '#3a98ff', '#0c2f9e'], 0.3, 0, 0.7, 1)}" ${O}/>`
    + `<path d="M54 92Q54 80 62 70" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none"/>`
    + rim,
  /** Rune: Elemental Infusion. A sword inside the four elements. */
  elemental_infusion: () => `<path d="M0 0H64V64H0Z" fill="${lg(['#ffd23a', '#e8330f'])}"/><path d="M64 0H128V64H64Z" fill="${lg(['#0f5bd0', '#7fe0ff'], 1, 0, 0, 1)}"/><path d="M0 64H64V128H0Z" fill="${lg(['#c08a3a', '#4a2a0c'], 1, 0, 0, 1)}"/><path d="M64 64H128V128H64Z" fill="${lg(['#d6ffe6', '#1f9a6a'])}"/>`
    + `<path d="M22 14C30 24 38 30 34 42C30 50 16 50 13 41C11 33 20 30 22 14Z" fill="#fff27a" ${O_THIN}/><path d="M104 12C112 24 118 30 115 40C112 49 96 49 93 40C90 30 98 24 104 12Z" fill="#e6f8ff" ${O_THIN}/>`
    + `<path d="M10 112L20 88L36 92L42 112Z" fill="#e2b468" ${O_THIN}/><path d="M86 92H108Q118 88 112 80M84 104H116" stroke="${INK}" stroke-width="12" fill="none" stroke-linecap="round"/><path d="M86 92H108Q118 88 112 80M84 104H116" stroke="#ffffff" stroke-width="6" fill="none" stroke-linecap="round"/>`
    + glow('#ffffff', 64, 60, 44, 0.8)
    + sword({ blade: ['#ffffff', '#f3f0ff', '#8d86b8'] })
    + rim,
  /** Rune: Overload. A cracked core throwing lightning. Yellow on hot magenta. */
  overload: () => bg('#ffd0f4', '#d4147a', '#2b0018')
    + rays(64, 64, 12, 40, 62, '#fff27a', 6, 0.9)
    + `<circle cx="64" cy="64" r="36" fill="${rg(['#ffffff', '#ffe23d', '#f07a10'], 0.45, 0.4)}" ${O}/>`
    + `<path d="M74 22L44 68H62L50 108L88 56H68Z" fill="#ffffff" ${O}/>`
    + rim,
  /** Rune: Time Rune. An hourglass and the arrow that turns it back. Teal on night blue. */
  time_rune: () => bg('#bdfff2', '#0f8f96', '#021c2a')
    + `<path d="M104 88A46 46 0 1 1 106 44" fill="none" stroke="${INK}" stroke-width="16" stroke-linecap="round"/><path d="M104 88A46 46 0 1 1 106 44" fill="none" stroke="#ffffff" stroke-width="8" stroke-linecap="round"/><path d="M112 20L114 56L84 44Z" fill="#ffffff" ${O_THIN}/>`
    + `<path d="M42 30H86V38C86 52 72 58 70 64C72 70 86 76 86 90V98H42V90C42 76 56 70 58 64C56 58 42 52 42 38Z" fill="${lg(['#ffffff', '#c6f4ff', '#6fb7cf'])}" ${O}/>`
    + `<path d="M50 44H78C74 54 66 56 64 62C62 56 54 54 50 44Z M48 92C50 80 62 80 64 74C66 80 78 80 80 92Z" fill="#ffc21a"/>`
    + `<path d="M36 26H92M36 102H92" stroke="${INK}" stroke-width="16" stroke-linecap="round"/><path d="M36 26H92M36 102H92" stroke="#ffc85a" stroke-width="9" stroke-linecap="round"/>`
    + rim,

  /** Legacy (no longer learnable): a stoppered vial of essence, muted amber. */
  stored_essence: () => bg('#e8c98a', '#8a6a3a', '#1e1408')
    + glow('#fff0c0', 64, 76, 40, 0.7)
    + `<path d="M52 18H76V44C96 52 102 74 94 92C86 112 42 112 34 92C26 74 32 52 52 44Z" fill="${lg(['#ffffff', '#e8f0f4', '#8aa0ac'])}" fill-opacity=".9" ${O}/>`
    + `<path d="M36 80C44 72 84 72 92 80C92 104 36 104 36 80Z" fill="${lg(['#ffe9a0', '#e0a020', '#8a5000'], 0, 0, 0, 1)}"/>`
    + `<rect x="48" y="10" width="32" height="14" rx="4" fill="#8a5a2e" ${O_THIN}/>`
    + `<path d="M44 58Q48 50 56 48" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/>`
    + spark(64, 84, 8)
    + rim,

  // ---- Monster skills ----
  /** Enraged Strike: three claw slashes, red on black. */
  monster_skill_massive_damage: () => bg('#5a0a0a', '#200304', '#050000')
    + glow('#ff2a1a', 64, 64, 56, 0.7)
    + [-22, 0, 22].map((dx) => `<path d="M${40 + dx} 14Q${70 + dx} 64 ${52 + dx} 116Q${84 + dx} 62 ${48 + dx} 14Z" fill="${lg(['#ffffff', '#ffb59e', '#ff2a00'], 0, 0, 0, 1)}" ${O}/>`).join('')
    + rim,
  /** Regenerate: a leaf with a green cross. */
  monster_skill_self_heal: () => bg('#b6ff7a', '#2f9e1a', '#062605')
    + glow('#f4ffd0', 64, 64, 50, 0.7)
    + `<path d="M24 104C18 54 56 18 108 20C110 72 76 108 24 104Z" fill="${lg(['#d6ff8a', '#4bc42a', '#16620f'])}" ${O}/>`
    + `<path d="M28 100C50 76 70 56 98 30" stroke="#0c4a08" stroke-width="4" fill="none" stroke-linecap="round"/>`
    + `<path d="M74 70h12v-12h12v12h12v12h-12v12h-12v-12h-12z" transform="translate(-36 -10)" fill="#ffffff" ${O_THIN}/>`
    + rim,
  /** Ground Slam: a fist cracking the ground, ochre earth. */
  monster_skill_stun: () => bg('#ffc46b', '#a8620f', '#2a1400', 0.5, 0.25)
    + `<path d="M0 100L34 92L48 104L70 90L96 102L128 94V128H0Z" fill="${lg(['#8a5a2b', '#3d230c'], 0, 0, 0, 1)}" ${O_THIN}/>`
    + `<path d="M64 98L50 118M64 98L82 122M64 98L30 110M64 98L102 112" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>`
    + `<g transform="translate(0 -8) scale(.86) translate(10 0)">${fist(['#e8c9a0', '#9c6a3a'])}</g>`
    + spark(22, 30, 10, '#fff36b') + spark(108, 26, 12, '#fff36b') + spark(100, 64, 7, '#fff36b')
    + rim,
  /** Ice Bolt: an ice shard, icy blue. */
  monster_skill_ice_bolt: () => bg('#dff8ff', '#3aa6e8', '#04213f', 0.5, 0.4)
    + `<path d="M14 118L44 88M28 122L54 96M8 104L36 80" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity=".85"/>`
    + `<g transform="rotate(45 64 64) translate(0 -4) scale(.95) translate(3 0)">${shard(lg(['#ffffff', '#9fe6ff', '#2a7fd1']))}</g>`
    + spark(100, 24, 10) + spark(24, 30, 6)
    + rim,
  /** Pickpocket: a coin pouch spilling coins, dark teal and gold. */
  monster_skill_pickpocket: () => bg('#3fe0c0', '#0a6b66', '#011e20', 0.5, 0.35)
    + `<path d="M38 50C26 66 24 104 64 110C104 104 102 66 90 50Z" fill="${lg(['#c98a4a', '#7a4416', '#3a1d06'])}" ${O}/>`
    + `<path d="M44 50Q64 40 84 50L90 40Q64 30 38 40Z" fill="#a86a2e" ${O_THIN}/>`
    + `<path d="M48 36L56 22L64 32L72 20L80 34" fill="none" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/><path d="M48 36L56 22L64 32L72 20L80 34" fill="none" stroke="#a86a2e" stroke-width="3.5" stroke-linejoin="round"/>`
    + [[92, 96, 12], [104, 76, 10], [80, 112, 9], [26, 98, 9]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${rg(['#fff6b0', '#ffc21a', '#b06a00'], 0.4, 0.35)}" ${O_THIN}/>`).join('')
    + `<path d="M50 70Q56 62 64 64" stroke="#e8b070" stroke-width="3" fill="none" stroke-linecap="round"/>`
    + rim,
  /** Poison Sting: a stinger dripping green venom on purple. */
  monster_skill_poison_sting: () => bg('#c06bff', '#5a128f', '#14022a')
    + `<path d="M98 14C86 30 64 60 44 88L36 82C58 56 84 28 98 14Z" fill="${lg(['#fff6c8', '#e0b04a', '#7a4a10'])}" ${O}/>`
    + `<path d="M48 84Q40 96 38 104Q34 96 40 82Z" fill="#2a1a0a" ${O_THIN}/>`
    + `<path d="M38 104Q28 116 34 124Q44 126 44 116Q44 110 38 104Z" fill="#7dff3a" ${O_THIN}/>`
    + `<path d="M70 66Q62 80 66 88Q74 88 74 78Z M86 46Q80 56 83 62Q90 62 89 54Z" fill="#7dff3a" ${O_THIN}/>`
    + glow('#b8ff5a', 38, 112, 22, 0.7)
    + rim,
  /** Scorpion Sting: the Sand Scorpion's own Poison Sting, same art. */
  monster_skill_scorpion_sting: () => ICONS.monster_skill_poison_sting(),
  /** Prowess: a golden horned helm, crimson. */
  monster_skill_prowess: () => bg('#ff6b5a', '#a8101c', '#2a0004')
    + rays(64, 60, 12, 40, 62, '#ffe0a0', 4, 0.6)
    + `<path d="M30 56C12 46 10 22 20 10C22 30 32 40 44 44Z M98 56C116 46 118 22 108 10C106 30 96 40 84 44Z" fill="${lg(['#fffbe8', '#e8d6b0', '#8a7350'])}" ${O}/>`
    + `<path d="M30 64C30 36 98 36 98 64V96L84 104V80H44V104L30 96Z" fill="${lg(['#fff0a0', '#e0a41a', '#7a4a00'])}" ${O}/>`
    + `<path d="M58 80V112L64 118L70 112V80Z" fill="#c88a14" ${O_THIN}/>`
    + `<path d="M40 56Q64 42 88 56" stroke="#fff" stroke-opacity=".7" stroke-width="3" fill="none" stroke-linecap="round"/>`
    + rim,
  /** Physical Reflection: a sword bouncing off a steel shield, grey with orange sparks. */
  monster_skill_physical_reflection: () => bg('#e6edf5', '#7a8a9e', '#161d28', 0.4, 0.4)
    + `<g transform="translate(-14 4) scale(.82) translate(8 6)">${shield(lg(['#cfd8e3', '#5a6b80']), ['#ffffff', '#6d7a8c'])}</g>`
    + `<g transform="translate(24 -18) rotate(-135 64 64) scale(.62) translate(40 30)">${sword({ blade: ['#ffffff', '#ffd9a0', '#c26a1a'] })}</g>`
    + `<path d="M96 30L112 18M100 44L120 40M86 22L90 6" stroke="#ff9a2a" stroke-width="5" stroke-linecap="round"/>`
    + spark(92, 44, 11, '#ffe36b')
    + rim,
  /** Magic Reflection: a mirror throwing back a magic bolt, magenta. */
  monster_skill_magic_reflection: () => bg('#ff7bd0', '#a0157a', '#2a0322', 0.55, 0.45)
    + `<ellipse cx="54" cy="64" rx="26" ry="38" fill="${lg(['#ffd0f4', '#b96ae0'])}" stroke="${INK}" stroke-width="15"/><ellipse cx="54" cy="64" rx="26" ry="38" fill="${lg(['#e8fbff', '#9ad6ff', '#5a7be0'])}" stroke="#e8c260" stroke-width="7"/>`
    + `<path d="M42 44Q46 36 56 34" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/>`
    + `<path d="M120 20L72 58L120 96" fill="none" stroke="${INK}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/><path d="M120 20L72 58L120 96" fill="none" stroke="#fff2a0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<path d="M108 88L120 96L108 104" fill="none" stroke="#fff2a0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`
    + spark(72, 58, 12)
    + rim,
  /** Rage: an anger mark over flames, fiery red-orange. */
  monster_skill_rage: () => bg('#ffb03a', '#e0300a', '#3d0400', 0.5, 0.7)
    + `<g transform="translate(-6 6)">${flame(['#ffe680', '#ff5a00', '#a01000'], ['#ffd0a0', '#ff8a3a'])}</g>`
    + `<g transform="translate(74 6) scale(.62)">`
    + `<path d="M4 10Q28 10 28 34M68 10Q44 10 44 34M4 66Q28 66 28 42M68 66Q44 66 44 42" fill="none" stroke="${INK}" stroke-width="19" stroke-linecap="round"/>`
    + `<path d="M4 10Q28 10 28 34M68 10Q44 10 44 34M4 66Q28 66 28 42M68 66Q44 66 44 42" fill="none" stroke="#ff1a1a" stroke-width="9" stroke-linecap="round"/></g>`
    + rim,
  /** Opening Spear: a spear thrust with a wind trail, sky blue. */
  monster_skill_opening_spear: () => bg('#bfe8ff', '#2f8fe0', '#04203f', 0.7, 0.3)
    + `<path d="M8 120L46 82M2 104L34 76M22 126L56 92" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity=".8"/>`
    + `<g transform="rotate(45 64 64)"><rect x="60" y="34" width="8" height="92" rx="3" fill="${lg(['#c48a4a', '#6b3a12'], 0, 0, 1, 0)}" ${O_THIN}/><path d="M64 0L78 30L64 42L50 30Z" fill="${lg(['#ffffff', '#c9d6e6', '#5d6d84'], 0, 0, 1, 0)}" ${O}/><path d="M54 40H74" stroke="#c8102e" stroke-width="7" stroke-linecap="round"/></g>`
    + spark(104, 22, 12)
    + rim,
  /** Arcane Surge: a radiant orb with lightning, teal-blue and gold. */
  monster_skill_arcane_surge: () => bg('#7ff0ff', '#0d6fb3', '#021733')
    + rays(64, 64, 16, 30, 62, '#fffbd0', 4, 0.8)
    + glow('#ffffff', 64, 64, 40, 0.9)
    + `<circle cx="64" cy="64" r="26" fill="${rg(['#ffffff', '#fff1a0', '#ffb020', '#c06000'], 0.4, 0.38, 0.62)}" ${O}/>`
    + `<path d="M70 44L56 66H68L58 86" fill="none" stroke="${INK}" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"/><path d="M70 44L56 66H68L58 86" fill="none" stroke="#ffffff" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>`
    + rim,
  /** Sting: a bee's black-and-yellow striped stinger on yellow. */
  monster_skill_sting: () => bg('#fff45a', '#e0a000', '#3a2400', 0.4, 0.4)
    + `<ellipse cx="44" cy="34" rx="24" ry="11" transform="rotate(-35 44 34)" fill="#f0fbff" fill-opacity=".9" ${O_THIN}/>`
    + `<ellipse cx="34" cy="50" rx="18" ry="8" transform="rotate(-70 34 50)" fill="#e0f4ff" fill-opacity=".8" ${O_THIN}/>`
    + `<g transform="rotate(-45 64 64)"><path d="M64 120L56 100H72Z" fill="#2a1a0a" ${O}/>`
    + `<ellipse cx="64" cy="62" rx="27" ry="40" fill="#ffd21a" ${O}/>`
    + `<path d="M38 50Q64 58 90 50M37 70Q64 78 91 70M42 88Q64 96 86 88" fill="none" stroke="${INK}" stroke-width="9"/>`
    + `<path d="M50 34Q56 26 66 26" stroke="#fff6c0" stroke-width="4" fill="none" stroke-linecap="round"/></g>`
    + spark(104, 104, 9, '#ffffff')
    + rim,
  /** Silk Prey: a white web with a spider on dark slate. */
  monster_skill_silk_prey: () => bg('#8a8fb3', '#2f3250', '#06070f')
    + `<g stroke="#f4f6ff" stroke-width="3" fill="none" stroke-linecap="round">`
    + [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = (i / 8) * Math.PI * 2; return `<path d="M64 64L${(64 + Math.cos(a) * 70).toFixed(1)} ${(64 + Math.sin(a) * 70).toFixed(1)}"/>`; }).join('')
    + [18, 32, 46].map((r) => `<path d="${[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => { const a = (i / 8) * Math.PI * 2; return `${i ? 'Q' + (64 + Math.cos(a - Math.PI / 8) * r * 0.82).toFixed(1) + ' ' + (64 + Math.sin(a - Math.PI / 8) * r * 0.82).toFixed(1) + ' ' : 'M'}${(64 + Math.cos(a) * r).toFixed(1)} ${(64 + Math.sin(a) * r).toFixed(1)}`; }).join('')}"/>`).join('')
    + `</g>`
    + `<path d="M64 34V54" stroke="#f4f6ff" stroke-width="2"/>`
    + `<g stroke="${INK}" stroke-width="5" stroke-linecap="round" fill="none"><path d="M56 66L40 56L34 44M56 72L36 72L28 64M58 78L44 90L40 102M72 66L88 56L94 44M72 72L92 72L100 64M70 78L84 90L88 102"/></g>`
    + `<g stroke="#c42a2a" stroke-width="2" stroke-linecap="round" fill="none"><path d="M56 66L40 56L34 44M56 72L36 72L28 64M58 78L44 90L40 102M72 66L88 56L94 44M72 72L92 72L100 64M70 78L84 90L88 102"/></g>`
    + `<ellipse cx="64" cy="76" rx="12" ry="15" fill="${rg(['#ff6b6b', '#8a0a14', '#2a0004'], 0.4, 0.3)}" ${O_THIN}/><circle cx="64" cy="58" r="8" fill="#2a0a0e" ${O_THIN}/>`
    + `<circle cx="61" cy="57" r="1.8" fill="#ffe14a"/><circle cx="67" cy="57" r="1.8" fill="#ffe14a"/>`
    + rim,
  /** Sticky Mud: a fat brown splat with drips on olive. */
  monster_skill_sticky_mud: () => bg('#d8d27a', '#6e6a22', '#1d1b05')
    + `<path d="M30 42C40 20 62 40 70 26C84 14 90 40 104 40C120 52 98 64 110 78C114 96 88 88 82 102C74 118 62 98 50 108C36 116 34 92 22 86C8 72 34 68 26 56C22 50 26 46 30 42Z" fill="${lg(['#c89058', '#7a4a20', '#3a2008'])}" ${O}/>`
    + `<path d="M46 100V114M80 96V110" stroke="#5a3414" stroke-width="10" stroke-linecap="round"/>`
    + `<path d="M46 46Q56 38 66 44M80 56Q90 58 92 68" stroke="#f0c890" stroke-width="5" fill="none" stroke-linecap="round"/>`
    + `<circle cx="112" cy="24" r="8" fill="#7a4a20" ${O_THIN}/><circle cx="18" cy="108" r="7" fill="#7a4a20" ${O_THIN}/>`
    + rim,
  /** Silk Snare: a silk line hauling a hooked knot, teal so it tells apart from Silk Prey. */
  monster_skill_silk_snare: () => bg('#8ff0e0', '#137a78', '#02211f')
    + `<g fill="none" stroke-linecap="round"><path d="M10 14L76 76M22 8L84 70M8 30L68 88" stroke="${INK}" stroke-width="9"/><path d="M10 14L76 76M22 8L84 70M8 30L68 88" stroke="#ffffff" stroke-width="4"/></g>`
    + `<ellipse cx="84" cy="84" rx="28" ry="22" transform="rotate(45 84 84)" fill="${rg(['#ffffff', '#e9e6da', '#9a968a'], 0.4, 0.35, 0.7)}" ${O}/>`
    + `<path d="M66 82Q84 68 102 86M70 96Q84 82 98 100" stroke="#8a867a" stroke-width="3.5" fill="none" stroke-linecap="round"/>`
    + `<path d="M36 96L20 112M20 112H36M20 112V96" stroke="#ffe680" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
    + rim,
  /** Greater Poison: a venom drop with a skull, acid green on deep violet. */
  monster_skill_greater_poison: () => bg('#b6ff5a', '#2f7a18', '#140326')
    + rays(64, 68, 12, 40, 62, '#e8ff9a', 4, 0.6)
    + `<path d="M64 8C78 36 100 54 100 80C100 102 84 118 64 118C44 118 28 102 28 80C28 54 50 36 64 8Z" fill="${lg(['#e6ffb0', '#7ee02e', '#2a6a10'])}" ${O}/>`
    + `<path d="M44 76C44 58 84 58 84 76C84 86 78 88 76 92V102H52V92C50 88 44 86 44 76Z" fill="#f4ffe6" ${O_THIN}/>`
    + `<circle cx="55" cy="78" r="6" fill="#2a0a3a"/><circle cx="73" cy="78" r="6" fill="#2a0a3a"/><path d="M64 84L60 92H68ZM58 102V96M64 102V96M70 102V96" fill="#2a0a3a" stroke="#2a0a3a" stroke-width="2.5"/>`
    + rim,
  /** Psychic Overload: a brain bursting with waves, purple and gold. */
  monster_skill_psychic_overload: () => bg('#b98bff', '#4a17a8', '#0e0430')
    + `<path d="M20 64A44 44 0 0 1 108 64M10 64A54 54 0 0 1 118 64" fill="none" stroke="#ffe680" stroke-width="4" stroke-linecap="round" opacity=".8"/>`
    + `<path d="M34 72C24 60 30 40 44 38C48 26 66 24 72 32C84 26 100 36 96 50C108 56 104 76 92 78C90 90 76 94 68 88C58 96 40 92 40 82C34 80 32 76 34 72Z" fill="${lg(['#ffe0f0', '#ff8ac8', '#b8287a'])}" ${O}/>`
    + `<path d="M64 34V86M46 50Q54 54 52 64M80 46Q74 52 78 62M48 74Q56 70 60 76M84 72Q76 70 72 76" fill="none" stroke="#8a1a5a" stroke-width="3" stroke-linecap="round"/>`
    + `<path d="M24 100L40 88M104 100L88 88M64 104V120" stroke="#ffe680" stroke-width="5" stroke-linecap="round"/>`
    + spark(104, 22, 10, '#fff4b0') + spark(22, 24, 7, '#fff4b0')
    + rim,
  /** Channel: a unicorn horn with spiralling energy, lavender and pink. */
  monster_skill_channel: () => bg('#ffd0ff', '#c04ad6', '#2a0836', 0.5, 0.3)
    + glow('#ffffff', 64, 30, 40, 0.8)
    + `<path d="M64 6L82 112H46Z" fill="${lg(['#ffffff', '#f2e6ff', '#b08ad6'], 0, 0, 1, 0)}" ${O}/>`
    + `<path d="M58 34L72 28M54 56L76 48M50 78L80 68M48 100L82 90" stroke="#9a6ac8" stroke-width="3.5" stroke-linecap="round"/>`
    + `<path d="M30 110C10 84 30 60 64 66C96 72 116 50 98 22" fill="none" stroke="${INK}" stroke-width="11" stroke-linecap="round"/><path d="M30 110C10 84 30 60 64 66C96 72 116 50 98 22" fill="none" stroke="#7ff4ff" stroke-width="4.5" stroke-linecap="round"/>`
    + spark(100, 20, 10) + spark(28, 30, 7)
    + rim,
  /** Reveal: a wide golden eye whose light finds a pale outline, amber on earth brown. */
  monster_skill_reveal: () => bg('#ffd98a', '#9a5a14', '#1f0d02')
    + rays(64, 60, 14, 44, 66, '#fff0b8', 5, 0.75)
    + `<path d="M8 60Q64 8 120 60Q64 112 8 60Z" fill="${lg(['#fffdf0', '#f3dca4'])}" ${O}/>`
    + `<circle cx="64" cy="60" r="25" fill="${rg(['#fff6a0', '#f0a010', '#7a3a04'], 0.45, 0.4, 0.6)}" ${O_THIN}/><path d="M64 38Q73 60 64 82Q55 60 64 38Z" fill="#1c0a02"/><circle cx="56" cy="51" r="5" fill="#ffffff"/>`
    + `<path d="M30 106Q64 124 98 106" stroke="#ffe9a8" stroke-width="5" fill="none" stroke-linecap="round" stroke-dasharray="2 12"/>`
    + rim,
  /** Moonhush: a pale crescent over sealed lips, on midnight blue. */
  monster_skill_moonhush: () => bg('#c9d4ff', '#3a4bb0', '#070b2a', 0.5, 0.35)
    + glow('#ffffff', 58, 46, 46, 0.7)
    + `<path d="M76 8C46 12 24 34 24 62C24 90 48 110 78 106C60 96 52 80 52 60C52 38 60 20 76 8Z" fill="${lg(['#ffffff', '#dfe6ff', '#8f9ee8'])}" ${O}/>`
    + `<path d="M58 92Q76 78 90 88Q104 78 122 92Q106 112 90 112Q74 112 58 92Z" fill="${lg(['#ffb0c8', '#b8407a'])}" ${O_THIN}/>`
    + `<path d="M62 93Q90 100 118 93" stroke="${INK}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`
    + `<path d="M76 84V110M90 86V114M104 84V110" stroke="${INK}" stroke-width="8" stroke-linecap="round"/><path d="M76 84V110M90 86V114M104 84V110" stroke="#ffffff" stroke-width="3.5" stroke-linecap="round"/>`
    + spark(102, 28, 13) + spark(112, 58, 7) + spark(16, 108, 8)
    + rim,
  /** Flaming Pound: a burning fist on charcoal (tells apart from the fire spells). */
  monster_skill_flaming_pound: () => bg('#6b4a3a', '#2a1a14', '#080403', 0.5, 0.6)
    + `<g transform="translate(0 -4)">${flame(['#ffe680', '#ff6a00', '#c41a00'], ['#fff6c0', '#ffb030'])}</g>`
    + `<g transform="translate(0 18) scale(.78) translate(18 6)">${fist(['#ffcf9a', '#b05a2a'])}</g>`
    + rim,
  /** Lifesteal: two fangs closing on a heart, blood red on wine. */
  monster_skill_lifesteal: () => bg('#ff8a9a', '#a00a2a', '#24000a', 0.5, 0.6)
    + glow('#ffd0d0', 64, 74, 46, 0.7)
    + `<g transform="translate(0 14) scale(.86) translate(10 14)">${heart(lg(['#ff9aa8', '#e0142e', '#6a0014']))}</g>`
    + `<path d="M12 8H58C58 34 50 56 38 74C26 56 16 34 12 8Z M70 8H116C112 34 102 56 90 74C78 56 70 34 70 8Z" fill="${lg(['#ffffff', '#f6ead2', '#c8a878'], 0, 0, 0, 1)}" ${O}/>`
    + `<path d="M24 16Q28 38 36 54M82 16Q84 38 90 54" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".9"/>`
    + `<path d="M38 78C44 88 48 92 48 98A10 10 0 0 1 28 98C28 92 32 88 38 78Z" fill="#ff2a3e" ${O_THIN}/>`
    + rim,
  /** Spines: a fan of pale quills around a dark hide, on moss and sand. */
  monster_skill_spines: () => bg('#f2e2a0', '#8a7a2a', '#1e1a06', 0.5, 0.75)
    + [-72, -48, -24, 0, 24, 48, 72].map((a) => `<path transform="rotate(${a} 64 104)" d="M64 ${Math.abs(a) > 60 ? 26 : 8}L71 92H57Z" fill="${lg(['#ffffff', '#f0d8a8', '#8a5a2a'], 0, 0, 0, 1)}" ${O_THIN}/>`).join('')
    + `<path d="M18 122C20 90 40 78 64 78C88 78 108 90 110 122Z" fill="${lg(['#a8743a', '#5a3414', '#2a1606'])}" ${O}/>`
    + `<path d="M34 104Q46 90 62 89" stroke="#e8c080" stroke-width="5" fill="none" stroke-linecap="round"/>`
    + spark(64, 12, 9) + spark(106, 38, 7)
    + rim,
};
// The skill an essence grants wears the monster's icon.
const TWIN = { enraged_strike: 'massive_damage', ground_slam: 'stun', regenerate: 'self_heal' };
for (const { id } of catalog.essenceSkills) { const name = id.replace('essence_', ''); ICONS[id] = ICONS[`monster_skill_${TWIN[name] ?? name}`]; }

function render(id, build) {
  defs = []; uid = 0;
  const body = build().replace(rim, PASSIVE.has(id) ? PASSIVE_RIM : ACTIVE_RIM);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><defs>${defs.join('')}<clipPath id="clip"><rect width="128" height="128" rx="10"/></clipPath></defs><g clip-path="url(#clip)">${body}</g></svg>\n`;
}

fs.mkdirSync(OUT, { recursive: true });
const existing = fs.readdirSync(OUT).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4));
const missing = existing.filter((id) => !ICONS[id]);
if (missing.length) { console.error('No icon defined for: ' + missing.join(', ')); process.exitCode = 1; }
for (const [id, build] of Object.entries(ICONS)) fs.writeFileSync(path.join(OUT, `${id}.svg`), render(id, build));
console.log(`wrote ${Object.keys(ICONS).length} icons to ${path.relative(process.cwd(), OUT)}`);
