// Direct-execution Node test: `node apps/api/test/monster-fallback-line.test.js` (after building shared).
// The Brute's Rage is its line for "I cannot attack"; the Arcanist silences with Moonhush.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { simulateBattleV2 } = require(path.join(root, 'packages/shared/dist/battle-engine'));
const { selectGroupGambit } = require(path.join(root, 'packages/shared/dist/battle-engine/targeting'));
const { createActorStates } = require(path.join(root, 'packages/shared/dist/battle-engine/actors'));

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const catalogSkills = Object.fromEntries(read('skill_trees.json').monsterSkills.map((skill) => [skill.id, skill]));
const statuses = Object.fromEntries(read('status_effects.json').statusEffects.map((status) => [status.id, status]));
const monsters = Object.fromEntries(read('monsters.json').monsters.map((monster) => [monster.id, monster]));
const RAGE = 'monster_skill_rage', HUSH = 'monster_skill_moonhush';

const stats = (o = {}) => ({
  hp: 100000, maxHp: 100000, sp: 100, maxSp: 100, atk: 20, matk: 20, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 150, statusEffects: [], passiveSkills: [], skillDefs: {},
  masteryEquipment: [], equippedWeaponTypes: [], ...o,
});
const hero = (column, o = {}, gambits = { lines: [] }) => ({ id: 'c', kind: 'character', team: 'a', position: { row: 5, column }, snapshot: stats(o), gambits, inventory: {} });
const monster = (definitionId, column, o = {}, gambits = monsters[definitionId].gambit) => ({
  id: 'm', definitionId, kind: 'monster', team: 'b', position: { row: 5, column }, gambits, inventory: {}, attackIntervalTicks: 2,
  snapshot: stats({ sp: monsters[definitionId].maxSp, maxSp: monsters[definitionId].maxSp, ...o }),
});
const fight = (actors, { seed = 's', maxTicks = 40, defs = {}, extraSkills = {} } = {}) => simulateBattleV2({
  version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1,
  seed, tickDurationMs: 500, maxTicks, definitions: { skills: { ...catalogSkills, ...defs, ...extraSkills }, statuses }, actors,
});
const used = (result, skillId) => result.events.filter((e) => e.action === 'use_skill' && e.payload.skillId === skillId);
const casts = (result, skillId) => result.events.filter((e) => e.action === 'cast_start' && e.payload.skillId === skillId);
const status = (type) => ({ type, appliedAtTick: 0, expiresAtTick: 200 });

// ---- catalogue ------------------------------------------------------------------
const gambitOf = (id) => monsters[id].gambit.map((line) => [line.condition.type, line.condition.status, line.action.type, line.action.skillId]);
assert.deepEqual(gambitOf('mon_rootboundbrute'), [['always', undefined, 'attack', undefined], ['cannot_attack', undefined, 'use_skill', RAGE]]);
assert.deepEqual(gambitOf('mon_moonleafarcanist'), [['foe_missing_status', 'silence', 'use_skill', HUSH], ['always', undefined, 'attack', undefined]]);
const hush = catalogSkills[HUSH];
assert.deepEqual([hush.name, hush.spCost, hush.cooldownTicks, hush.baseCastTicks, hush.target, hush.ranged], ['Moonhush', 30, 40, 4, 'foe', true]);
assert.deepEqual(hush.effect, { type: 'apply_status', status: 'silence', statusChance: 0.5, durationTicks: 10 });
assert.ok(hush.description && hush.descriptionPt);

// ---- Brute ------------------------------------------------------------------------
const brute = (o, gambits, column = 5) => fight([hero(4), monster('mon_rootboundbrute', column, o, gambits)]);
{
  const result = brute({ statusEffects: [status('disarm')] });
  assert.equal(used(result, RAGE).length, 1, 'a disarmed Brute rages');
  assert.ok(!result.actorsAfter.m.statusEffects.some((s) => s.type === 'disarm'), 'Rage removes the disarm');
  assert.equal(result.actorsAfter.m.sp, monsters.mon_rootboundbrute.maxSp - 50);
  assert.equal(used(brute({}), RAGE).length, 0, 'a Brute that can attack keeps its Rage');
  const far = brute({}, undefined, 9);
  assert.equal(far.events.filter((e) => e.action === 'attack').length, 0);
  assert.equal(casts(far, RAGE).length, 0, 'out of range still counts as able to attack');
  assert.equal(casts(brute({ statusEffects: [status('disarm'), status('silence')] }), RAGE).length, 0, 'silenced: no Rage');
  assert.equal(casts(brute({ sp: 49, statusEffects: [status('disarm')] }), RAGE).length, 0, 'without 50 SP: no Rage');
  // The condition is about the attack queue, whatever emptied it.
  const picky = [{ condition: { type: 'foe_has_status', status: 'burn' }, action: { type: 'attack' } }, monsters.mon_rootboundbrute.gambit[1]];
  assert.equal(used(brute({}, picky), RAGE).length, 1, 'no attack line applies: it rages');
  // An attack line with this condition has nothing to ask and must not recurse.
  const loop = [{ condition: { type: 'cannot_attack' }, action: { type: 'attack' } }];
  assert.equal(brute({}, loop).events.filter((e) => e.action === 'attack').length, 0);
  // Every foe out of the candidates (nobody left to target).
  const actors = [hero(4, { hp: 0 }), monster('mon_rootboundbrute', 5, { skills: catalogSkills, skillDefs: catalogSkills })];
  const states = createActorStates(actors);
  const choice = (gauge) => selectGroupGambit(actors[1], states.m, [states.c, states.m], gauge, { skills: catalogSkills, statuses }, () => 0);
  assert.equal(choice('attack'), null);
  assert.equal(choice('cast')?.action.skillId, RAGE, 'no target at all: cannot attack');
}

// ---- Moonhush -----------------------------------------------------------------------
const sure = { [HUSH]: { ...hush, effect: { ...hush.effect, statusChance: 1 } } };
const arcanist = (heroOptions, options = {}, heroGambits) => fight([hero(0, heroOptions, heroGambits), monster('mon_moonleafarcanist', 6)], options);
const own = (id, def) => ({ skills: { [id]: def }, skillDefs: { [id]: def } });
const lines = (skillId) => ({ lines: [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'use_skill', params: { skillId } } }] });
{
  const result = arcanist({}, { defs: sure, maxTicks: 20 });
  const [cast] = casts(result, HUSH);
  assert.equal(cast.payload.resolvesAtTick - cast.tick, 4, '2 s cast');
  const [landed] = result.events.filter((e) => e.action === 'status_apply' && e.payload.statusId === 'silence');
  assert.equal(landed.tick, cast.tick + 4);
  const silence = landed.actorStates.c.statusEffects.find((s) => s.type === 'silence');
  assert.equal(silence.expiresAtTick - silence.appliedAtTick, 10, '5 s');
  const [use] = used(result, HUSH);
  assert.deepEqual([use.payload.damage, use.payload.spSpent, use.payload.cooldown.durationTicks], [0, 30, 41]);
  assert.equal(casts(arcanist({ statusEffects: [status('silence')] }, { defs: sure, maxTicks: 20 }), HUSH).length, 0, 'not on a silenced foe');

  let landedCount = 0;
  for (let seed = 0; seed < 200; seed++) {
    const run = arcanist({}, { seed: `hush:${seed}`, maxTicks: 8 });
    assert.equal(used(run, HUSH).length, 1);
    landedCount += run.events.filter((e) => e.action === 'status_apply' && e.payload.statusId === 'silence').length;
  }
  assert.ok(Math.abs(landedCount / 200 - 0.5) < 0.1, `50%, got ${landedCount}/200`);
}
{
  // Stunned in the middle of the cast: nothing lands and nothing is spent.
  const bash = { target: 'foe', spCost: 0, cooldownTicks: 1000, baseCastTicks: 2, ranged: true, maxRange: 9, effect: { type: 'apply_status', status: 'stun', durationTicks: 4 } };
  const result = arcanist(own('bash', bash), { defs: sure, extraSkills: { bash }, maxTicks: 5 }, lines('bash'));
  const [cut] = result.events.filter((e) => e.action === 'cast_interrupted' && e.actorId === 'm');
  assert.deepEqual([cut.tick, cut.payload.skillId, cut.payload.cause], [2, HUSH, 'stun']);
  assert.equal(used(result, HUSH).length, 0);
  assert.equal(result.actorsAfter.c.statusEffects.length, 0);
  assert.equal(result.actorsAfter.m.sp, 80);
  assert.ok(!result.actorsAfter.m.cooldowns[`skill:${HUSH}`]);
}
{
  // The silence cuts the target's own pending cast.
  const slow = { target: 'foe', spCost: 10, cooldownTicks: 0, baseCastTicks: 20, ranged: true, maxRange: 9, damageType: 'magical', effect: { type: 'magic_damage' } };
  const result = arcanist(own('slow', slow), { defs: sure, extraSkills: { slow }, maxTicks: 10 }, lines('slow'));
  const [cut] = result.events.filter((e) => e.action === 'cast_interrupted' && e.actorId === 'c');
  assert.deepEqual([cut.tick, cut.payload.skillId, cut.payload.cause], [4, 'slow', 'silence']);
  assert.equal(result.actorsAfter.c.sp, 100);
}
console.log('monster-fallback-line: OK');
