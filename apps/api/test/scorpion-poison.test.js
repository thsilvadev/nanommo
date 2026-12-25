// Direct-execution Node test: `node apps/api/test/scorpion-poison.test.js` (after building shared).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { BattleEngine, simulateBattleV2Solo, persistStatusEffectsAtCheckpoint, statusEffectsForBattle, projectStatusTimeline } = require(path.join(root, 'packages/shared/dist/battle-engine'));

const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const monsterSkillDefs = Object.fromEntries(read('skill_trees.json').monsterSkills.map((skill) => [skill.id, skill]));
const statusEffectDefs = Object.fromEntries(read('status_effects.json').statusEffects.map((status) => [status.id, status]));
const monsters = Object.fromEntries(read('monsters.json').monsters.map((monster) => [monster.id, monster]));
// The viper only stings once hurt and this target never attacks: let it sting outright.
monsters.mon_venomviper.gambit = [{ priority: 1, condition: { type: 'always' }, action: { type: 'use_skill', skillId: 'monster_skill_poison_sting' } }];

// A target that never acts: 0 MDEF, neutral, no LUK to shake the poison off.
function target(overrides = {}) {
  const derived = BattleEngine.calculateDerivedStats(10, { str: 1, agi: 1, dex: 1, vit: 1, int: 1, luk: 0 }, {});
  return {
    elementalRulesVersion: 1, ...derived, hp: 100000, maxHp: 100000, sp: 0, maxSp: 0, mdefPercent: 0, luk: 0, characterId: 'c', characterName: 'c',
    moveSpeed: 0, moveSpeedBase: 0, canMove: false, basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee',
    statusEffects: [], skills: {}, skillDefs: {}, masteryEquipment: [], equippedWeaponTypes: [], ...overrides,
  };
}
const fight = (monsterId, seed, overrides) => simulateBattleV2Solo(
  target(overrides), monsters[monsterId], { lines: [] }, seed, { monsterSkillDefs, statusEffectDefs, stopAfterTick: 400 },
).v2Result.events;

/** The first poisoning from application to expiry. */
function firstPoison(monsterId, overrides) {
  for (let seed = 0; seed < 50; seed++) {
    const events = fight(monsterId, `${monsterId}:${seed}`, overrides);
    const from = events.findIndex((e) => e.action === 'status_apply' && e.payload.statusId === 'poison');
    if (from < 0) continue;
    const to = events.findIndex((e, i) => i > from && e.action === 'status_expire' && e.payload.statusId === 'poison');
    assert.ok(to > from, 'the poison expires');
    const window = events.slice(from, to + 1);
    return { events, applied: events[from].tick, expired: events[to].tick, ticks: window.filter((e) => e.action === 'status_tick'), window };
  }
  throw new Error(`${monsterId} never poisoned`);
}

const sting = 'monster_skill_scorpion_sting';
const plain = firstPoison('mon_sandscorpion');
assert.equal(plain.expired - plain.applied, 60, 'lasts 30 s');
assert.deepEqual(plain.ticks.map((e) => e.tick - plain.applied), [10, 20, 30, 40, 50, 60], 'one hit every 5 s');
assert.deepEqual(plain.ticks.map((e) => e.payload.damage), [55, 55, 55, 55, 55, 55]);
assert.equal(plain.ticks.reduce((sum, e) => sum + e.payload.damage, 0), 330);

const warded = firstPoison('mon_sandscorpion', { mdefPercent: 50 });
assert.ok(warded.ticks.length && warded.ticks.every((e) => e.payload.damage === 27), 'magic defence halves each hit');

const viper = firstPoison('mon_venomviper');
assert.deepEqual(viper.ticks.map((e) => [e.tick - viper.applied, e.payload.damage]), [[10, 30], [20, 30], [30, 30], [40, 30]], 'Venom Viper keeps floor(MATK x 0.5) and its four hits');
assert.ok(!JSON.stringify(viper.events).includes('hitsOnExpiry'), 'no marker without damagePerTick');

// The sixth hit lands before the poison ends, on the same tick.
assert.deepEqual(plain.window.slice(-8).filter((e) => e.action.startsWith('status_')).slice(-2).map((e) => [e.action, e.tick - plain.applied]), [['status_tick', 60], ['status_expire', 60]]);

// Poison carried into a fight, against a monster that can never reach the target.
const dummy = { id: 'dummy', name: 'dummy', level: 1, hp: 1000, atk: 1, def: 0, moveSpd: 0, moveSpeedBase: 0, atkSpeedTicks: 10, gambit: [{ condition: { type: 'always' }, action: { type: 'attack' } }] };
const carried = (statusEffects, hp = 1000) => simulateBattleV2Solo(
  target({ statusEffects, hp }), dummy, { lines: [] }, 'carried', { statusEffectDefs, stopAfterTick: 100 },
);
const poison = { type: 'poison', appliedAtTick: 0, expiresAtTick: 60, nextDamageAtTick: 10, damageIntervalTicks: 10, damagePerTick: 55, damageType: 'magic', hitsOnExpiry: true };
const hits = (result) => result.v2Result.events.filter((e) => e.action === 'status_tick').map((e) => e.tick);

// A kill by the last hit follows the usual poison death, then the poison ends.
const lethal = carried([poison], 300); // 1 HP of regen every 20 ticks: only the sixth hit kills
assert.deepEqual(lethal.v2Result.events.filter((e) => e.tick === 60).map((e) => e.action), ['status_tick', 'ko', 'status_expire']);
assert.equal(lethal.outcome, 'loss');
assert.equal(lethal.hpAfter, 0);

const timeline = (tick) => projectStatusTimeline([poison], carried([poison]).log.events, 'character', tick).has('poison');
assert.equal(timeline(59), true);
assert.equal(timeline(60), false);

// Carried between fights: the remaining hits land, none twice.
const start = Date.parse('2026-01-01T00:00:00.000Z');
for (const checkpoint of [5, 20, 25, 50]) {
  const before = carried([poison]).v2Result.events.filter((e) => e.action === 'status_tick' && e.tick <= checkpoint).length;
  const atCheckpoint = simulateBattleV2Solo(target({ statusEffects: [poison], hp: 1000 }), dummy, { lines: [] }, 'carried', { statusEffectDefs, stopAfterTick: checkpoint });
  const next = start + (checkpoint + 1) * 500;
  const saved = persistStatusEffectsAtCheckpoint(atCheckpoint.v2Result.actorsAfter.c.statusEffects, checkpoint, next, 500, start);
  assert.equal(saved[0].hitsOnExpiry, true);
  const after = carried(statusEffectsForBattle(saved, next, 500));
  assert.equal(before + hits(after).length, 6, `checkpoint ${checkpoint}`);
}

// Over many fights the scorpion only stings a target that is not poisoned.
let casts = 0;
for (let seed = 0; seed < 50; seed++) {
  let poisonedAt = null;
  for (const e of fight('mon_sandscorpion', `cast:${seed}`)) {
    if (e.action === 'status_apply' && e.payload.statusId === 'poison') poisonedAt = e.tick;
    else if (e.action === 'status_expire' && e.payload.statusId === 'poison') poisonedAt = null;
    else if ((e.action === 'use_skill' || e.action === 'cast_start') && e.payload.skillId === sting) {
      casts++;
      // The sting that poisons logs its status just before its own use_skill, on the same tick.
      assert.ok(poisonedAt === null || (e.action === 'use_skill' && poisonedAt === e.tick), `seed ${seed} tick ${e.tick}: cast on a poisoned target`);
    }
  }
}
assert.ok(casts > 0, 'the scorpion casts Scorpion Sting');
console.log('scorpion-poison: passed');
