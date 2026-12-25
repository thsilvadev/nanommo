const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const load = file => JSON.parse(readFileSync(resolve(__dirname, '../../..', file), 'utf8'));
const maps = load('maps.json').maps;
const monsterData = load('monsters.json');
const monsters = monsterData.monsters ?? monsterData;

// A monster can be met as a map's main spawn or as a raider with a non-zero chance.
const met = new Set(maps.flatMap(map => (map.monsters ?? []).flatMap(entry => [
  ...(entry.presenceRate > 0 ? [entry.monsterId] : []),
  ...(entry.raid?.candidates ?? []).filter(candidate => candidate.chance > 0).map(candidate => candidate.monsterId),
])));
const obtainable = new Set(monsters.filter(monster => met.has(monster.id))
  .flatMap(monster => monster.drops.filter(drop => drop.chance > 0).map(drop => drop.itemId)));

const recipes = load('blacksmith_recipes.json').recipes.filter(recipe => /_t[23]$/.test(recipe.outputItemId));
assert.ok(recipes.length > 0);
const unobtainable = recipes.flatMap(recipe => recipe.ingredients
  .filter(({ itemId }) => itemId.startsWith('part_') && !obtainable.has(itemId))
  .map(({ itemId }) => `${recipe.id}: ${itemId}`));
assert.deepEqual(unobtainable, [], 'T2/T3 recipes must only ask for parts that drop');

const quest = load('quests.json').quests.find(entry => entry.id === 'forest_ancient_teardrop');
const items = load('items.json').equipment;
const rewards = quest.rewards.items.map(reward => items.find(item => item.id === reward.itemId));
assert.equal(rewards.length, 1);
assert.match(rewards[0].id, /^equip_shoes_[a-z]+_t3$/, 'the level 35 quest rewards a T3 shoe');

console.log('craftable-tiers: OK');
