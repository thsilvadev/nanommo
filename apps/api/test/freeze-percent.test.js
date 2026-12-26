// Direct-execution Node test: `node apps/api/test/freeze-percent.test.js` (after building shared).
// Freeze takes 10% of Move Speed and 10% of Attack Speed per stack, from characters and monsters alike.
const assert = require('node:assert/strict');
const path = require('node:path');
const shared = require(path.resolve(__dirname, '../../../packages/shared/dist'));
const statuses = Object.fromEntries(require('../../../status_effects.json').statusEffects.map((s) => [s.id, s]));
const { BattleEngine, statusSpeedMultiplier, carriedMoveSpeed, slowedMoveSpeed } = shared;
const freeze = (n) => Array.from({ length: n }, () => ({ type: 'freeze', appliedAtTick: 0, expiresAtTick: 100000 }));
const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-9, `${message}: ${a}, expected ${b}`);

for (const [stacks, left] of [[0, 1], [1, 0.9], [2, 0.8], [3, 0.7]]) {
  near(statusSpeedMultiplier('move', freeze(stacks), statuses), left, `move, ${stacks}`);
  near(statusSpeedMultiplier('attack', freeze(stacks), statuses), left, `attack, ${stacks}`);
  near(slowedMoveSpeed(100, freeze(stacks), statuses), 100 * left, `speed 100, ${stacks}`);
}
near(slowedMoveSpeed(100, freeze(3), statuses, 0.5), 85, 'the essence that halves slows halves this one');
near(carriedMoveSpeed(100, [...freeze(1), { type: 'slow', moveSpeedPenalty: 50 }], statuses), 45, 'points first, then the percentage');
near(statusSpeedMultiplier('move', freeze(30), statuses), 0, 'never below nothing');

near(BattleEngine.slowedAttackSpeed(300, 0.9), 270, 'a character');
near(BattleEngine.slowedAttackSpeed(1000, 0.9), 720, 'what is above the cap does not hide the slow');
near(BattleEngine.slowedAttackInterval(12, 0.9), 12.4, 'a monster of 12 ticks has the preparation of rating 200, so it loses 20');
near(BattleEngine.slowedAttackInterval(12, 1), 12, 'nothing without Freeze');
near(BattleEngine.slowedAttackInterval(18, 0.7), 18, 'slower than rating 0: nothing to take');

// In a real fight: the same walk and the same blows, slower.
const unit = (id, kind, team, column, o = {}, statusEffects = []) => ({ id, definitionId: kind === 'monster' ? 'mon_slime' : undefined, kind, team, position: { row: 5, column }, inventory: {}, attackIntervalTicks: 8,
  gambits: { lines: [{ id: `${id}1`, priority: 1, conditions: [{ id: 'always' }], action: { id: 'attack' } }] },
  snapshot: { hp: 1e6, maxHp: 1e6, sp: 0, maxSp: 0, atk: 20, matk: 0, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0, agi: 10, dex: 0, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0,
    moveSpeed: 100, moveSpeedBase: 100, canMove: true, castTimeReduction: 0, basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 400, passiveSkills: [], skillDefs: {}, masteryEquipment: [], equippedWeaponTypes: [], ...o, statusEffects } });
const fight = (heroColumn, hero, foe) => shared.simulateBattleV2({ version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1, seed: 's', tickDurationMs: 500, maxTicks: 200,
  definitions: { items: {}, skills: {}, statuses }, actors: [unit('c', 'character', 'a', heroColumn, {}, hero), unit('m', 'monster', 'b', 5, { canMove: false }, foe)] });
const blows = (result, id) => result.events.filter((e) => e.action === 'attack' && e.actorId === id).length;
const plain = fight(4, [], []), frozenHero = fight(4, freeze(3), []), frozenFoe = fight(4, [], freeze(3));
assert.ok(blows(frozenHero, 'c') < blows(plain, 'c'), 'a frozen character strikes less');
assert.equal(blows(frozenHero, 'm'), blows(plain, 'm'), 'and its foe as often');
assert.ok(blows(frozenFoe, 'm') < blows(plain, 'm'), 'a frozen monster strikes less');
const arrival = (statusEffects) => fight(0, statusEffects, []).events.filter((e) => e.action === 'move' && e.actorId === 'c').at(-1).tick;
assert.ok(arrival(freeze(3)) > arrival([]), 'a frozen character arrives later');
near(fight(0, freeze(1), []).actorsAfter.c.moveSpeed, 90, 'one stack leaves 90 of 100');
console.log('freeze-percent: 10% of each speed per stack, for characters and monsters');
