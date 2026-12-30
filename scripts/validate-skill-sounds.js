#!/usr/bin/env node
// Every active skill, visible status and game moment must have a sound in apps/frontend/src/app/shared/skill-sounds.ts
// (or, a status only, a reason to be silent). Runs before the frontend build: a new skill without a sound does not ship.
//   node scripts/validate-skill-sounds.js [--no-placeholders]
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

const root = path.resolve(__dirname, '..');
const ts = createRequire(path.join(root, 'apps/frontend/package.json'))('typescript');
const dataFile = path.join(root, 'apps/frontend/src/app/shared/skill-sounds.ts');
const soundsDir = path.join(root, 'apps/frontend/public/assets/sounds');
const read = (name) => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));

/** A sound borrowed from another thing (`placeholder: true`) is accepted while the real ones are not made. */
const ALLOW_PLACEHOLDERS = false;
/** What happens in the game and is neither a skill nor a status. */
const MOMENTS = ['essence_found', 'essence_socketed', 'essence_split', 'zefa_greeting', 'super_tonic', 'mastery_point_spent', 'soul_captured', 'servant_fell',
  'silk_pull', 'monster_greater_poison', 'bandit_flee', 'critical_hit', 'attack_missed', 'riposte_parry', 'execute_fail',
  'arcane_dynamo', 'barrier_absorb', 'barrier_break', 'infusion_fire', 'infusion_water', 'infusion_earth', 'infusion_wind'];
/** Folders that hold only skill sounds: a file there that nothing names is left over. */
const SKILL_SOUND_DIRS = ['skills', 'tournament/skills'];
/** Older than the credit files. Every other sound named here needs a line in a CREDITS.md above it. */
const UNCREDITED = ['poisonApply.mp3'];
const PHASES = ['cast', 'release', 'impact', 'loop', 'end'];

function loadData() {
  const { outputText } = ts.transpileModule(fs.readFileSync(dataFile, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const module = { exports: {} };
  new Function('module', 'exports', outputText)(module, module.exports);
  return module.exports;
}

const { SOUND_FILES, SKILL_SOUNDS, STATUS_SOUNDS, MOMENT_SOUNDS, SILENT } = loadData();
const trees = read('skill_trees.json');
const groups = { ...trees.trees, monsters: trees.monsterSkills, essences: trees.essenceSkills, legacy: trees.legacySkills };
const skills = Object.entries(groups).flatMap(([group, list]) => list.filter((s) => s.kind !== 'passive').map((s) => ({ group, id: s.id })));
const statuses = read('status_effects.json').statusEffects.map((s) => s.id);
const problems = [];
const placeholders = [];
const bad = (text) => problems.push(text);
const has = (table, id) => Object.hasOwn(table, id);
const named = new Set();

for (const { group, id } of skills) if (!has(SKILL_SOUNDS, id)) bad(`${group}: skill "${id}" has no sound`);
for (const id of Object.keys(SKILL_SOUNDS)) if (!skills.some((s) => s.id === id)) bad(`skill sound "${id}" is for no active skill of the catalogue`);
for (const id of statuses) {
  if (has(STATUS_SOUNDS, id) === has(SILENT, id)) bad(has(SILENT, id) ? `status "${id}" is both SILENT and in STATUS_SOUNDS` : `statuses: status "${id}" has no sound (give it one, or a reason in SILENT)`);
}
for (const id of Object.keys(STATUS_SOUNDS)) if (!statuses.includes(id)) bad(`status sound "${id}" is for no status of the catalogue`);
for (const [id, reason] of Object.entries(SILENT)) {
  if (!statuses.includes(id)) bad(`SILENT "${id}" is for no status of the catalogue`);
  if (!String(reason).trim()) bad(`SILENT "${id}" needs a reason`);
}
for (const id of MOMENTS) if (!has(MOMENT_SOUNDS, id)) bad(`moments: moment "${id}" has no sound`);
for (const id of Object.keys(MOMENT_SOUNDS)) if (!MOMENTS.includes(id)) bad(`moment sound "${id}" is not one of the validator's MOMENTS`);

function credited(file) {
  const name = path.basename(file, path.extname(file));
  const names = [name, `${path.basename(path.dirname(file))}/${name}`, path.basename(file)];
  for (let dir = path.dirname(path.join(soundsDir, file)); dir.startsWith(soundsDir); dir = path.dirname(dir)) {
    const credits = path.join(dir, 'CREDITS.md');
    if (!fs.existsSync(credits)) continue;
    const text = fs.readFileSync(credits, 'utf8');
    if (names.some((n) => text.includes(`\`${n}\``))) return true;
  }
  return false;
}

const tables = [
  ['skill', SKILL_SOUNDS, (id) => skills.find((s) => s.id === id)?.group],
  ['status', STATUS_SOUNDS, () => 'statuses'],
  ['moment', MOMENT_SOUNDS, () => 'moments'],
];
const real = new Set();
for (const [what, table, groupOf] of tables) {
  for (const [id, layers] of Object.entries(table)) {
    if (!Array.isArray(layers) || !layers.length) { bad(`${what} "${id}": no layers`); continue; }
    for (const layer of layers) {
      const where = `${what} "${id}"`;
      if (!has(SOUND_FILES, layer.sound)) { bad(`${where}: unknown sound "${layer.sound}"`); continue; }
      if (!PHASES.includes(layer.on)) bad(`${where}: unknown moment to play "${layer.on}"`);
      if (!(Number.isFinite(layer.delayMs) && layer.delayMs >= 0)) bad(`${where}: delayMs must be 0 or more`);
      named.add(layer.sound);
      if (!layer.placeholder) real.add(layer.sound);
    }
    if (layers.some((l) => l.placeholder)) placeholders.push({ group: groupOf(id) ?? what, id, sounds: layers.map((l) => `${l.on}:${l.sound}`).join(' ') });
  }
}

for (const [sound, file] of Object.entries(SOUND_FILES)) {
  if (!named.has(sound)) bad(`sound "${sound}" (${file}) is used by nothing`);
  if (!fs.existsSync(path.join(soundsDir, file))) bad(`sound "${sound}": there is no file ${file}`);
  else if (real.has(sound) && !UNCREDITED.includes(file) && !credited(file)) bad(`sound "${sound}": ${file} is not in a CREDITS.md`);
}
const files = Object.values(SOUND_FILES);
for (const dir of SKILL_SOUND_DIRS) {
  const full = path.join(soundsDir, dir);
  if (!fs.existsSync(full)) continue;
  for (const entry of fs.readdirSync(full, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || entry.name.endsWith('.md')) continue;
    const file = path.relative(soundsDir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/');
    if (!files.includes(file)) bad(`file ${file} is used by no sound`);
  }
}

if (!ALLOW_PLACEHOLDERS) for (const { group, id } of placeholders) bad(`${group}: "${id}" still has a placeholder sound`);
else if (placeholders.length) {
  const byGroup = new Map();
  for (const p of placeholders) byGroup.set(p.group, [...(byGroup.get(p.group) ?? []), p]);
  console.log(`Sounds still to make (placeholders): ${placeholders.length}`);
  for (const [group, list] of byGroup) console.log(`\n${group} (${list.length})\n${list.map((p) => `- ${p.id}  [now ${p.sounds}]`).join('\n')}`);
  console.log('');
}

if (problems.length) {
  console.error(`Skill sounds: ${problems.length} problem(s). Data: apps/frontend/src/app/shared/skill-sounds.ts\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`Skill sounds OK: ${skills.length} skills, ${statuses.length} statuses (${Object.keys(SILENT).length} silent), ${MOMENTS.length} moments, ${placeholders.length} placeholders`);
