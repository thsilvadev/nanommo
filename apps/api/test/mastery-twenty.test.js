const assert = require('node:assert/strict');
const { BattleService } = require('../dist/apps/api/src/modules/battle/battle.service');
const { MASTERY_LEVEL_CAP, MASTERY_LEVEL_XP_THRESHOLDS, masteryLevelForXp, masteryProgressForXp,
  availableMasterySkillPoints, addMasteryXp, rebaseMasteryXp } = require('../../../packages/shared/dist');

assert.equal(MASTERY_LEVEL_CAP, 20);
assert.deepEqual(MASTERY_LEVEL_XP_THRESHOLDS, [0, 50, 200, 500, 1025, 1887, 2787, 3837, 5037, 6437, 8037,
  9887, 11937, 14237, 16787, 19587, 22637, 25987, 29637, 33637, 37987]);
assert.equal(masteryLevelForXp(37986), 19);
assert.equal(masteryLevelForXp(37987), 20);
assert.equal(masteryLevelForXp(1e9), 20);
assert.equal(availableMasterySkillPoints(99, 6), 14);
assert.deepEqual(masteryProgressForXp(8037), { totalXp: 8037, level: 10, xpIntoLevel: 0, xpToNextLevel: 1850, nextLevelAtXp: 9887 });
assert.deepEqual(masteryProgressForXp(37987), { totalXp: 37987, level: 20, xpIntoLevel: 0, xpToNextLevel: 0, nextLevelAtXp: null });

assert.equal(addMasteryXp(100, 5), 105);
assert.equal(addMasteryXp('100', 5), 105, 'the bigint column may arrive as a string');
assert.equal(addMasteryXp(37980, 50), 37987); // stops at the cap
assert.equal(addMasteryXp(37987, 50), 37987);

// The stored XP of today keeps its level and its place inside the level.
const OLD = [0, 50, 200, 500, 1025, 1887, 3255, 5382, 8647, 13619, 21152];
assert.equal(masteryLevelForXp(rebaseMasteryXp(21152)), 10);
assert.equal(rebaseMasteryXp(21152), 8037);
assert.equal(rebaseMasteryXp(40164), 8037); // XP piled up above the old cap is dropped
let level = 0;
for (let xp = 0; xp <= 21152; xp++) {
  while (level < 10 && xp >= OLD[level + 1]) level++;
  const rebased = rebaseMasteryXp(xp);
  assert.equal(masteryLevelForXp(rebased), level, `old XP ${xp} keeps level ${level}`);
  if (level === 10) continue;
  const before = (xp - OLD[level]) / (OLD[level + 1] - OLD[level]);
  const { xpIntoLevel, xpToNextLevel } = masteryProgressForXp(rebased);
  // Levels 0 to 4 are unchanged (the first spans are too short for a one point tolerance to mean anything).
  if (level < 5) assert.equal(rebased, xp);
  else assert.ok(Math.abs(xpIntoLevel / xpToNextLevel - before) < 0.01, `old XP ${xp} keeps its progress`);
}

// The solo reward writer stops at the cap.
(async () => {
  const row = { characterId: 'c', weaponType: 'sword', level: 19, xp: '37986' };
  const manager = { getRepository: () => ({ findOne: async () => row, save: async () => row }) };
  const log = { header: { characterSnapshot: { masteryEquipment: [{ slot: 'mainHand', category: 'sword', twoHanded: false }] } },
    events: Array.from({ length: 5 }, () => ({ actor: 'character', target: 'monster', action: 'attack', hit: true })) };
  await BattleService.prototype.applyMasteryRewards.call({}, { characterId: 'c', log }, manager);
  assert.equal(row.xp, 37987);
  assert.equal(row.level, 20);
  console.log('mastery-twenty: passed (curve, cap, rebase and capped reward)');
})().catch((error) => { console.error(error); process.exitCode = 1; });
