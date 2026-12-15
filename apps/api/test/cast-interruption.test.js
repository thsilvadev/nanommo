// Casts are interruptible (skillRulesVersion 1): being stunned, silenced or pushed while casting cancels the cast;
// no SP or cooldown is spent and the caster may start it again. Inputs without the flag replay exactly as before.
// Run: pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node apps/api/test/cast-interruption.test.js
const assert = require('node:assert/strict');
const path = require('node:path');
const shared = require(path.resolve(__dirname, '../../../packages/shared/dist'));
const { interruptScenario, battle, unit, skill, line, strip } = require('./support/skill-rules-scenarios');
const legacy = require('./fixtures/skill-rules-legacy.json');

const run = kind => shared.simulateBattleV2(interruptScenario(kind, { skillRulesVersion: 1 }));
const of = (result, actorId, action) => result.events.filter(e => e.actorId === actorId && e.action === action);

for (const [kind, cause, interruptTick] of [['stun', 'stun', 2], ['silence', 'silence', 2], ['push', 'displaced', 4]]) {
  const result = run(kind);
  const interrupted = of(result, 'mage', 'cast_interrupted');
  assert.equal(interrupted.length >= 1, true, `${kind}: interrupted`);
  assert.deepEqual(interrupted[0].payload, { type: 'cast_interrupted', skillId: 'fire_blast', cause }, kind);
  assert.equal(interrupted[0].tick, interruptTick, `${kind}: tick`);
  assert.deepEqual(interrupted[0].targetIds, ['mage']);
  assert.equal(interrupted[0].actorStates.mage.sp, 500, `${kind}: no SP spent`);
  // The interrupted cast never resolves at its original tick.
  assert.equal(of(result, 'mage', 'use_skill').some(e => e.tick === 16), false, `${kind}: no resolution at 16`);
  // The mage starts Fire Blast again afterwards (no cooldown was set by the interrupted cast).
  const restarts = of(result, 'mage', 'cast_start').filter(e => e.tick > interruptTick);
  assert.ok(restarts.length >= 1, `${kind}: recast`);
  if (kind === 'stun') assert.ok(restarts[0].tick >= 8, 'stunned 6 ticks from 2: no recast before 8');
  if (kind === 'silence') assert.ok(restarts[0].tick >= 8, 'silenced 6 ticks from 2: no recast before 8');
}

// A push that cannot move the caster (east edge) is not a displacement.
const blocked = run('blocked-push');
assert.equal(of(blocked, 'mage', 'cast_interrupted').length, 0);
assert.ok(of(blocked, 'mage', 'use_skill').some(e => e.tick === 16 && e.payload.skillId === 'fire_blast'));

// Stun on a unit that is not casting: nothing to interrupt.
const stunSkill = { id: 'test_stun', kind: 'active', target: 'foe', spCost: 0, cooldownTicks: 200, baseCastTicks: 0, maxRange: 10, ranged: true, masteryRank: 1,
  effect: { type: 'apply_status', status: 'stun', durationTicks: 6 } };
const idle = shared.simulateBattleV2(battle([unit('idle', 'a', 5, 5), unit('foe', 'b', 5, 2, { skills: { test_stun: stunSkill }, gambits: [line('test_stun')] })], { skillRulesVersion: 1, maxTicks: 10 }));
assert.equal(idle.events.filter(e => e.action === 'cast_interrupted').length, 0);
assert.ok(idle.events.some(e => e.action === 'status_apply' && e.payload.statusId === 'stun'));

// Monsters are interrupted the same way.
const monster = interruptScenario('stun', { skillRulesVersion: 1 });
monster.actors[0] = { ...monster.actors[0], kind: 'monster', definitionId: 'mon_test_caster' };
const monsterRun = shared.simulateBattleV2(monster);
assert.equal(of(monsterRun, 'mage', 'cast_interrupted')[0]?.payload.cause, 'stun');

// No flag → byte-identical legacy timelines.
for (const kind of ['stun', 'silence', 'push', 'blocked-push']) {
  assert.deepEqual(strip(shared.simulateBattleV2(interruptScenario(kind))), legacy.interrupt[kind], `legacy ${kind}`);
}
console.log('cast interruption passed');
