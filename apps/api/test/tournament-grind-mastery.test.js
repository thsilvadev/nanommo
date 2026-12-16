// Players fight with their Grind Mastery (same read rule as the grind battle snapshot); bots keep the seeded roll
// and wear a base Scholar's Tunic.
// Run: pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node apps/api/test/tournament-grind-mastery.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { grindTournamentMastery, fighterDefaultGambits, botGear, BOT_BODY_ITEM } = require('../dist/apps/api/src/modules/tournament/tournament-loadout');
const trees = require(path.join(root, 'skill_trees.json'));
const itemsJson = require(path.join(root, 'items.json'));
const items = (Array.isArray(itemsJson) ? itemsJson : Object.values(itemsJson)).flat();
const data = { getItems: () => itemsJson, getItemById: id => items.find(item => item?.id === id), getSkillsForWeapon: weapon => trees.trees[weapon] ?? [] };

// Real sword skills count (string ranks floored), unknown ids drop out, ranks below 1 are not listed.
assert.deepEqual(grindTournamentMastery(data, [{ weaponType: 'sword', level: 4, skillRanks: { power_strike: 3, ghost: 2, swordsmanship: '1.9' } }]),
  [{ category: 'sword', level: 4, ranks: { power_strike: 3, swordsmanship: 1 } }]);
assert.deepEqual(grindTournamentMastery(data, [{ weaponType: 'bow', level: 2, skillRanks: { violent_shot: -3 } }, { weaponType: 'dagger', level: 0 }]),
  [{ category: 'bow', level: 2, ranks: {} }, { category: 'dagger', level: 0, ranks: {} }]);
assert.deepEqual(grindTournamentMastery(data, []), []);

// Without Grind Mastery the default page is only potions + attack.
const sword = [{ id: 'g', slot: 'mainHand', itemId: 'equip_sword_t1' }];
assert.deepEqual(fighterDefaultGambits(data, sword, []).map(line => line.action.params?.itemId ?? line.action.id),
  ['pot_hp_large', 'pot_sp_large', 'attack']);

// Bots: their weapon plus a base Scholar's Tunic, no rolled attributes.
assert.equal(BOT_BODY_ITEM, 'equip_body_magic_t1');
assert.ok(data.getItemById(BOT_BODY_ITEM), 'tunic exists in the catalogue');
for (const index of [0, 1, 5, 7]) {
  const gear = botGear(index);
  assert.ok(gear.some(item => item.slot === 'mainHand' && item.itemId), 'bot keeps its weapon');
  assert.ok(gear.some(item => item.slot === 'body' && item.itemId === 'equip_body_magic_t1'));
  assert.ok(gear.every(item => item.instanceData === undefined));
  assert.equal(gear.length, 2);
}
assert.equal(botGear(0)[0].itemId, 'equip_knife');
assert.equal(botGear(7)[0].itemId, 'equip_sword_t1');

// Source contract: the seeded roll is only for bots; save/lock and the close re-read the Grind Mastery.
const service = fs.readFileSync(path.join(root, 'apps/api/src/modules/tournament/tournament.service.ts'), 'utf8');
const rolls = service.match(/rollTournamentMastery\(/g) ?? [];
assert.equal(rolls.length, 1, 'rollTournamentMastery is called once (the bot branch)');
const rollLine = service.split('\n').find(line => line.includes('rollTournamentMastery('));
assert.match(rollLine, /bot|character \?/i, 'the roll sits in the bot branch');
const body = (name) => {
  const start = service.indexOf(`async ${name}(`);
  assert.ok(start >= 0, name);
  return service.slice(start, service.indexOf('\n  }\n', start));
};
const draw = body('start');
assert.match(draw, /grindTournamentMastery\(/, 'draw reads the Grind Mastery for players');
assert.match(draw, /botGear\(botIndex\)/);
assert.match(draw, /showcaseGear/);
const save = body('saveSetup');
assert.match(save, /grindTournamentMastery\(/, 'save/lock re-reads the Grind Mastery');
assert.ok(save.indexOf('grindTournamentMastery(') < save.indexOf('fighterDefaultGambits('), 'mastery before default page');
assert.ok(save.indexOf('grindTournamentMastery(') < save.indexOf('this.gambitAlert('), 'mastery before alert');
const close = body('advance');
assert.match(close, /grindTournamentMastery\(/, 'the close re-reads the Grind Mastery for unlocked players');
assert.ok(close.indexOf('grindTournamentMastery(') < close.indexOf('fighterDefaultGambits('), 'mastery before default page at close');
console.log('tournament grind mastery passed');
