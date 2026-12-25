// Direct-execution Node test: `node apps/api/test/endless-fight.test.js` (after building shared and api).
// A grind fight nobody can finish ends at 15 minutes: the living monsters run away and the player goes on.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const shared = require('@nanommo/shared');
const { simulateBattleV2, replayBattleV2, simulateBattleV2Solo, ENDLESS_FIGHT_TICKS } = shared;

const stats = (o = {}) => ({
  hp: 1e9, maxHp: 1e9, sp: 100, maxSp: 100, atk: 1, matk: 1, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0,
  agi: 10, dex: 10, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 100, moveSpeedBase: 100, canMove: false, castTimeReduction: 0,
  basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 150, statusEffects: [], passiveSkills: [], skillDefs: {}, masteryEquipment: [], equippedWeaponTypes: [], ...o,
});
const attack = { lines: [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'attack' } }] };
const hero = (o = {}, id = 'c', row = 5) => ({ id, kind: 'character', team: 'a', position: { row, column: 4 }, snapshot: stats(o), gambits: attack, inventory: {} });
const foe = (o = {}, id = 'm', row = 5) => ({ id, definitionId: 'mon_x', kind: 'monster', team: 'b', position: { row, column: 5 }, gambits: attack, inventory: {}, attackIntervalTicks: 10, snapshot: stats(o) });
const input = (actors, o = {}) => ({ version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1, foesFleeAtTick: 20, seed: 's', tickDurationMs: 500, definitions: { skills: {}, statuses: {} }, actors, ...o });
const got = (result) => result.events.filter((e) => e.action === 'flee_success').map((e) => e.actorId);

test('15 minutes is 1,800 ticks', () => assert.equal(ENDLESS_FIGHT_TICKS, 1800));

test('every living monster gets away, for sure, and the fight is won with nothing killed', () => {
  // Rooted, stunned and slower than the hero: nothing holds them.
  const stuck = { moveSpeed: 1, moveSpeedBase: 1, statusEffects: [{ type: 'stun', appliedAtTick: 0, expiresAtTick: 9999 }] };
  for (let seed = 0; seed < 20; seed++) {
    const result = simulateBattleV2(input([hero(), hero({}, 'd', 6), foe(stuck), foe({}, 'n', 6)], { seed: `s${seed}` }));
    assert.deepEqual([result.outcome, result.termination, result.ended, result.durationTicks], ['win', 'victory', true, 20]);
    assert.deepEqual([...result.escapedActorIds].sort(), ['m', 'n']); assert.deepEqual(got(result).sort(), ['m', 'n']);
  }
});

test('one killed before is still a kill; a fight decided earlier is untouched', () => {
  const mixed = simulateBattleV2(input([hero({ atk: 1000 }), foe({ hp: 1, maxHp: 1 }), foe({}, 'n', 6)]));
  assert.deepEqual([mixed.outcome, mixed.escapedActorIds], ['win', ['n']]);
  const quick = [hero({ atk: 1000 }), foe({ hp: 1, maxHp: 1 })];
  assert.deepEqual(simulateBattleV2(input(quick)), simulateBattleV2(input(quick, { foesFleeAtTick: undefined })));
  const lost = simulateBattleV2(input([hero({ hp: 1, maxHp: 1 }), foe({ atk: 1000 })]));
  assert.deepEqual([lost.outcome, lost.escapedActorIds], ['loss', undefined]);
});

test('the thief keeps what it stole from a monster that ran', () => {
  const steal = { id: 'steal', target: 'foe', spCost: 0, cooldownTicks: 180, baseCastTicks: 0, currentRank: 1, effect: { type: 'steal', chanceByRank: [1], moveSpeedPerBonus: 20, bonusChance: 0, maxChance: 1 } };
  const thief = hero({ skills: { steal }, skillDefs: { steal } }); thief.gambits = { lines: [{ priority: 1, conditions: [{ id: 'always' }], action: { id: 'use_skill', params: { skillId: 'steal' } } }] };
  const result = simulateBattleV2(input([thief, { ...foe(), stealTable: [{ itemId: 'part_x', weight: 1 }] }]));
  assert.deepEqual([result.escapedActorIds, result.actorsAfter.c.stolenItems], [['m'], ['part_x']]);
});

test('a fight frozen before has no limit, and a replay sees the monsters leave at the same tick', () => {
  const old = simulateBattleV2(input([hero(), foe()], { foesFleeAtTick: undefined, maxTicks: 60 }));
  assert.deepEqual([old.termination, old.durationTicks, got(old)], ['limit', 60, []]);
  assert.deepEqual(got(replayBattleV2(input([hero(), foe()]), 18)), []);
  assert.deepEqual(got(replayBattleV2(input([hero(), foe()]), 19)), ['m']);
  for (const bad of [0, -1, 1.5]) assert.throws(() => simulateBattleV2(input([hero(), foe()], { foesFleeAtTick: bad })), /flee/i);
});

test('new solo fights carry the limit; a stored one replays from its own input', () => {
  const monster = { id: 'mon_x', name: 'X', hp: 1e9, atk: 1, matk: 0, def: 0, mdefPercent: 0, accuracy: 1000, evasion: 0, critChance: 0, atkSpeedTicks: 20, moveSpd: 50, gambit: attack.lines, damageTakenMultiplier: { melee: 1, ranged: 1, magic: 1 } };
  const run = (options) => simulateBattleV2Solo(stats({ characterId: 'c' }), monster, attack, 's', options);
  const fresh = run({});
  assert.equal(fresh.v2Input.foesFleeAtTick, ENDLESS_FIGHT_TICKS);
  assert.deepEqual([fresh.outcome, fresh.durationTicks, fresh.log.header.escaped], ['win', ENDLESS_FIGHT_TICKS, ['monster']]);
  const { foesFleeAtTick, ...stored } = fresh.v2Input;
  assert.throws(() => run({ persistedInput: { ...stored, maxTicks: 2000 } }), /execution limit/);
});
