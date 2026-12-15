// Tournament clones (character against character): Fire Blast and Heavy Swing hit in area, and a clone only gets the
// skills of the weapons it holds, however much Mastery it has in others. Courtesy Diet foods are active at ★★★.
// Run: pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node apps/api/test/tournament-area-skills.test.js
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const shared = require(path.join(root, 'packages/shared/dist'));
const { tournamentActor, courtesyDiet, defaultCourtesyDiet } = require('../dist/apps/api/src/modules/tournament/tournament-loadout');
const trees = require(path.join(root, 'skill_trees.json'));
const itemsJson = require(path.join(root, 'items.json'));
const items = (Array.isArray(itemsJson) ? itemsJson : Object.values(itemsJson)).flat();
const statuses = require(path.join(root, 'status_effects.json')).statusEffects;
const data = {
  getItems: () => itemsJson, getItemById: id => items.find(item => item?.id === id),
  getSkillsForWeapon: weapon => trees.trees[weapon] ?? [], getStatusEffects: () => statuses,
};

const fighter = (id, weapon, mastery, gambits) => ({
  id, name: id, kind: 'player', team: 'x', level: 50, locked: true, courtesy: [], gear: [{ id: id + '-w', slot: 'mainHand', itemId: weapon }],
  mastery, gambits,
});
const always = skillId => [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'use_skill', params: { skillId } }, enabled: true },
  { priority: 2, conditions: [{ id: 'foe_nearest' }], action: { id: 'attack' }, enabled: true }];

// Skills only from the equipped weapon.
const mage = tournamentActor(data, fighter('mage', 'equip_staff_t1', [
  { category: 'staff', level: 10, ranks: { fire_ball: 5, fire_blast: 1 } },
  { category: 'dagger', level: 2, ranks: { double_strike: 2 } },
], always('fire_blast')), 'seed:mage');
assert.ok(mage.snapshot.skillDefs.fire_blast && mage.snapshot.skillDefs.fire_ball);
assert.equal(mage.snapshot.skillDefs.double_strike, undefined, 'dagger skill without a dagger');

// Courtesy Diet: three foods at ★★★ for the whole fight.
assert.deepEqual(defaultCourtesyDiet(data), ['food_roast', 'food_stew', 'food_cheese']);
const diet = courtesyDiet(data, ['food_bread', 'food_honey', 'food_stew']);
assert.deepEqual(diet.foodBuffs.map(b => [b.hpRegenPerTenTicks, b.spRegenPerTenTicks]), [[7, 4], [7, 7], [9, 9]]);
assert.throws(() => courtesyDiet(data, ['food_bread', 'food_bread']));
assert.throws(() => courtesyDiet(data, ['pot_hp_large']));
assert.equal(mage.snapshot.foodBuffs.length, 3);

// Area: a mage and a greatsword user against three clones packed together.
const brute = tournamentActor(data, fighter('brute', 'equip_greatsword_t1', [
  { category: 'greatsword', level: 10, ranks: { [trees.trees.greatsword[0].id]: 5, heavy_swing: 1 } },
], always('heavy_swing')), 'seed:brute');
const dummy = id => {
  const actor = tournamentActor(data, fighter(id, 'equip_knife', [], []), 'seed:' + id);
  return { ...actor, snapshot: { ...actor.snapshot, hp: 1e6, maxHp: 1e6, moveSpeed: 0, canMove: false } };
};
const run = (hero, foes) => shared.simulateBattleV2({
  version: 2, tournamentRulesVersion: 1, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1,
  seed: 'area', tickDurationMs: 500, maxTicks: 120,
  actors: [{ ...hero, team: 'a', position: { row: 5, column: 4 }, snapshot: { ...hero.snapshot, sp: 5000, maxSp: 5000, accuracy: 999 } },
    ...foes.map((foe, index) => ({ ...foe, team: 'b', position: index === 0 ? { row: 5, column: 5 } : { row: 4 + index * 2 - 2, column: 5 } }))],
  definitions: { items: {}, statuses: Object.fromEntries(statuses.map(s => [s.id, s])) },
});
const hitBy = (result, skillId) => {
  const use = result.events.find(event => event.action === 'use_skill' && event.payload?.skillId === skillId);
  assert.ok(use, skillId + ' was used');
  const struck = new Set(result.events.filter(event => event.tick === use.tick && (event === use || event.action === 'splash'))
    .flatMap(event => (event.targetIds ?? []).flat()));
  return struck;
};
const foes = ['f1', 'f2', 'f3'].map(dummy);
assert.ok(hitBy(run(brute, foes), 'heavy_swing').size >= 2, 'Heavy Swing hits more than one clone');
assert.ok(hitBy(run(mage, foes), 'fire_blast').size >= 2, 'Fire Blast hits more than one clone');
console.log('tournament area skills, equipped skills and courtesy Diet passed');
