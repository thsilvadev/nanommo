#!/usr/bin/env node
// Every skill, battle item, status and long-range basic attack of the catalogues must have a recipe
// in apps/frontend/src/app/features/play/arena/vfx/vfx-recipes.ts. Guide: VISUAL_EFFECTS.md.
// Every model of gear must have the light it gives off when refined (gear-lights.ts).
// Every monster essence must have its icon and its light. Runs before the frontend build: a new skill or essence without a visual does not ship.
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

const root = path.resolve(__dirname, '..');
const ts = createRequire(path.join(root, 'apps/frontend/package.json'))('typescript');
const recipesFile = path.join(root, 'apps/frontend/src/app/features/play/arena/vfx/vfx-recipes.ts');
const read = (name) => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));

function loadModule(file) {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const module = { exports: {} };
  new Function('module', 'exports', outputText)(module, module.exports);
  return module.exports;
}

const vfx = loadModule(recipesFile);
const trees = read('skill_trees.json');
const skills = [...Object.values(trees.trees).flat(), ...trees.monsterSkills, ...trees.legacySkills, ...trees.essenceSkills];
const statuses = read('status_effects.json').statusEffects;
const items = read('items.json').consumables;
const monsters = read('monsters.json').monsters;
const problems = [];
const bad = (text) => problems.push(text);
const list = (value) => Array.isArray(value) && value.length > 0;

/** Same ids on both sides: nothing missing, nothing left over from something removed. */
function sameIds(what, ids, table) {
  for (const id of ids) if (!Object.hasOwn(table, id)) bad(`${what} "${id}" has no recipe`);
  for (const id of Object.keys(table)) if (!ids.includes(id)) bad(`${what} recipe "${id}" is for something that is not in the catalogue`);
}
function checkPieces(where, pieces) {
  for (const piece of pieces ?? []) {
    if (piece.tile !== undefined && !vfx.VFX_TILES.includes(piece.tile)) bad(`${where}: unknown tile "${piece.tile}"`);
    if (piece.color !== undefined && !vfx.VFX_PALETTE[piece.color]) bad(`${where}: unknown colour "${piece.color}"`);
  }
}
function checkRecipe(where, recipe) {
  if (!recipe) return;
  if (!vfx.VFX_PALETTE[recipe.color]) bad(`${where}: unknown colour "${recipe.color}"`);
  const shows = ['cast', 'impact', 'self', 'proc', 'splash', 'ground', 'run'].some((beat) => list(recipe[beat])) || recipe.travel || recipe.flight || recipe.area;
  if (!shows && !recipe.none) bad(`${where}: shows nothing (say why in "none")`);
  for (const beat of ['cast', 'impact', 'self', 'proc', 'splash', 'ground', 'run']) checkPieces(`${where}.${beat}`, recipe[beat]);
  checkPieces(`${where}.area`, recipe.area?.pieces);
  for (const beat of ['travel', 'flight']) if (recipe[beat] && recipe[beat].tile !== 'arrow') checkPieces(`${where}.${beat}`, [recipe[beat]]);
}

// A model of gear ships with its light (SPEC 10.3.1).
const { GEAR_LIGHTS } = loadModule(path.join(root, 'apps/frontend/src/app/shared/character-viewer/gear-lights.ts'));
for (const visual of new Set(Object.values(read('apps/frontend/public/assets/character/gear/manifest.json').items))) {
  if (!/^#[0-9a-f]{6}$/.test(GEAR_LIGHTS[visual]?.[0] ?? '')) bad(`gear model "${visual}": needs its light in gear-lights.ts, the colour it gives off when refined`);
}
// An essence ships with its icon and the colour it lights a piece in (SPEC 10.3.1).
for (const { id, essence } of read('items.json').essences) {
  if (!/^#[0-9a-f]{6}$/.test(essence?.color ?? '')) bad(`essence "${id}": needs "essence.color" (#rrggbb), the light it gives the piece that holds it`);
  for (const file of [`svg/essences/${id}.svg`, `svg-noframe/essences/${id}.svg`, `svg-noframe/essences/${id}_alpha.png`]) if (!fs.existsSync(path.join(root, 'apps/frontend/assets/ui/items', file))) bad(`essence "${id}": icon ${file} is missing (tools/item-illustrations/build-essences.mjs)`);
}

sameIds('skill', skills.map((s) => s.id), vfx.SKILL_VFX);
sameIds('status', statuses.map((s) => s.id), vfx.STATUS_VFX);
sameIds('consumable', items.map((i) => i.id), vfx.ITEM_VFX);

for (const skill of skills) {
  const recipe = vfx.SKILL_VFX[skill.id];
  if (!recipe) continue;
  const where = `skill "${skill.id}"`;
  checkRecipe(where, recipe);
  const effect = skill.effect ?? {};
  const radius = Number(effect.areaRadius ?? 0), center = effect.areaCenter ?? 'caster';
  if (radius > 0 && !recipe.area && !recipe.splash && !recipe.impact) bad(`${where}: hits an area but the extra foes show nothing ("area", "splash" or "impact")`);
  if (recipe.area && (recipe.area.radius !== radius || recipe.area.center !== center)) bad(`${where}: the recipe shows ${recipe.area.center}/${recipe.area.radius}, the catalogue hits ${center}/${radius}`);
  if ((effect.type === 'projectile') !== !!recipe.flight) bad(`${where}: "flight" is for what the engine flies cell by cell (effect type "projectile"), and only for that`);
  if ((effect.type === 'charge') !== list(recipe.run)) bad(`${where}: "run" is for a skill that runs its caster to the target (effect type "charge"), and only for that`);
  if ((effect.durationTicksByRank || effect.groundStatus) && !list(recipe.ground)) bad(`${where}: stays on the ground with nothing lying there (add "ground")`);
  for (const ms of [recipe.spinMs, ...(recipe.cast ?? []).filter((p) => p.kind === 'whirl').map((p) => p.everyMs)]) if (ms !== undefined && ms !== Number(effect.intervalTicks) * 500) bad(`${where}: turns every ${ms} ms, the catalogue strikes every ${effect.intervalTicks} ticks`);
  if (skill.ranged === true && skill.target !== 'self' && !recipe.travel && !recipe.flight && !recipe.noTravel && !recipe.none) bad(`${where}: reaches ${skill.maxRange} cells with nothing flying (add "travel", or say why in "noTravel")`);
}
for (const [id, recipe] of Object.entries(vfx.ITEM_VFX)) checkRecipe(`consumable "${id}"`, recipe);
for (const [id, recipe] of Object.entries(vfx.BASIC_ATTACK_VFX)) {
  checkRecipe(`basic attack "${id}"`, recipe);
  if (!['melee', 'bow'].includes(id) && !monsters.some((m) => m.id === id)) bad(`basic attack "${id}" is for a monster that does not exist`);
}
// The engine's own events, in no catalogue: the tournament's bombs from the stands (tournament_bomb_land / _explode).
if (!vfx.TOURNAMENT_BOMB_THROW || !vfx.TOURNAMENT_BOMB_FUSE || !list(vfx.TOURNAMENT_BOMB_LAND) || !vfx.TOURNAMENT_BOMB_BLAST) bad('tournament bombs: TOURNAMENT_BOMB_THROW, _LAND, _FUSE and _BLAST are all needed');
else {
  checkRecipe('tournament bomb blast', vfx.TOURNAMENT_BOMB_BLAST);
  checkPieces('tournament bomb', [vfx.TOURNAMENT_BOMB_THROW, vfx.TOURNAMENT_BOMB_FUSE, ...vfx.TOURNAMENT_BOMB_LAND]);
}
for (const monster of monsters) if (Number(monster.basicAttackRange ?? 1) > 1 && !vfx.BASIC_ATTACK_VFX[monster.id]?.travel) bad(`monster "${monster.id}" attacks from ${monster.basicAttackRange} cells with nothing flying`);
for (const [id, status] of Object.entries(vfx.STATUS_VFX)) {
  if (!vfx.VFX_PALETTE[status.color]) bad(`status "${id}": unknown colour "${status.color}"`);
  if (!list(status.aura) && !status.body) bad(`status "${id}": nothing shows while it lasts ("aura" or "body")`);
  for (const beat of ['aura', 'tick', 'end']) checkPieces(`status "${id}".${beat}`, status[beat]);
}

if (problems.length) {
  console.error(`Visual effects: ${problems.length} problem(s). Guide: VISUAL_EFFECTS.md\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`Visual effects OK: ${skills.length} skills, ${items.length} consumables, ${statuses.length} statuses, ${Object.keys(vfx.BASIC_ATTACK_VFX).length} basic attacks, tournament bombs`);
