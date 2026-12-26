// MDEF is an absolute number read by one curve (100 / (100 + MDEF)); fights saved before it stay percentages.
const assert = require('node:assert/strict');
const shared = require('../../../packages/shared/dist');
const { BattleEngine, magicDamageMultiplier, magicDamageTaken, magicReductionPercent, effectiveItemDefinition } = shared;
const near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-9, `${why}: ${a} / ${b}`);

near(magicDamageMultiplier(0), 1, 'no MDEF');
near(magicDamageMultiplier(100), 0.5, '100 halves');
assert.ok(magicDamageMultiplier(100000) > 0, 'nobody is immune');
near(magicDamageMultiplier(-25), 1.2, 'below zero it hurts more');
for (let m = -200; m < 400; m++) assert.ok(magicDamageMultiplier(m) > magicDamageMultiplier(m + 1), 'every point counts');
assert.equal(magicReductionPercent(25), 20);

// A snapshot of today: own MDEF + statuses - aura. A status saved as a percentage is converted.
near(magicDamageTaken({ mdef: 50, statusEffects: [{ mdefBonus: 25 }] }), magicDamageMultiplier(75), 'bonus');
near(magicDamageTaken({ mdef: 50, statusEffects: [{ mdefPercentBonus: 15 }] }), magicDamageMultiplier(73), 'old status');
near(magicDamageTaken({ mdef: 10 }, 18), magicDamageMultiplier(-8), 'aura');
// A snapshot of before: the percentage, as it was paid.
near(magicDamageTaken({ mdefPercent: 55, statusEffects: [{ mdefPercentBonus: 15 }] }), 0.3, 'old fight');
near(magicDamageTaken({ mdefPercent: 100 }), 0, 'old immunity');

const attributes = { str: 5, agi: 5, dex: 5, vit: 5, int: 5, luk: 5 };
assert.equal(BattleEngine.calculateDerivedStats(1, attributes, { mdef: 180 }).mdef, 180, 'no cap at 100');
assert.deepEqual(['mdef', 'mdefPercent'].map((k) => BattleEngine.buildMonsterSnapshot({ mdefPercent: 55 })[k]), [undefined, 55], 'a frozen definition keeps its percentage');

// The catalogue carries no percentage any more, and says the numbers it uses.
for (const file of ['items', 'monsters', 'skill_trees', 'status_effects']) {
  const root = require(`../../../${file}.json`);
  assert.ok(!/mdefPercent/.test(JSON.stringify(root)), file);
  assert.deepEqual(require(`../../frontend/public/data/${file}.json`), root, `${file} mirror`);
}
const { equipment, consumables } = require('../../../items.json');
for (const item of equipment) {
  const quoted = /\+(\d+) Magic Defense/.exec(item.description ?? '');
  if (quoted) assert.equal(Number(quoted[1]), item.fixedStats.mdef, item.id);
}
const robe = equipment.find((item) => item.id === 'equip_body_magic_t3');
assert.equal(effectiveItemDefinition(robe, { refinementLevel: 5 }).fixedStats.mdef, robe.fixedStats.mdef + 20, 'refinement gives 4 each level');
const kombucha = consumables.find((item) => item.id === 'tonic_kombucha');
for (const text of [kombucha.description, kombucha.locales['pt-BR'].description]) assert.match(text, new RegExp(`\\b${kombucha.effect.mdefBonus}\\b`));
const wisp = require('../../../monsters.json').monsters.find((m) => m.id === 'mon_arcanewisp');
near(magicDamageMultiplier(wisp.mdef), 0.4, 'the Arcane Wisp takes what it took before');
console.log('magic-defense: ok');
