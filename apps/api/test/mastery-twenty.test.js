const assert = require('node:assert/strict');
const { BattleService } = require('../dist/apps/api/src/modules/battle/battle.service');
const { SharedBattleService } = require('../dist/apps/api/src/modules/party/shared-battle.service');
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

  // So does the party's: the member at 20 gains nothing, the one below it still does.
  const rows = { a: { characterId: 'a', weaponType: 'sword', level: 20, xp: '37987' }, b: { characterId: 'b', weaponType: 'sword', level: 1, xp: '100' } };
  const players = ['a', 'b'].map((id) => ({ id, kind: 'character', team: 'a', inventory: {}, snapshot: { level: 1, maxHp: 100, maxSp: 50, masteryEquipment: [{ slot: 'mainHand', category: 'sword', twoHanded: false }] } }));
  const battle = { id: 'battle', state: 'started', mapId: 'map_green_grounds_0', seed: 's', revision: 1, startAt: new Date(0), endAt: new Date(1000),
    snapshot: { balanceRulesVersion: 1, rewardSnapshot: { monsters: {}, items: {}, globalItemDrops: [] }, actors: [...players, { id: 'monster:a:0', kind: 'monster', team: 'b', definitionId: 'mon_slime' }] },
    log: { outcome: 'win', durationTicks: 20, escapedActorIds: [],
      events: players.flatMap(({ id }) => Array.from({ length: 5 }, () => ({ actorId: id, targetIds: ['monster:a:0'], action: 'attack', payload: { type: 'action', hit: true } }))),
      actorsAfter: Object.fromEntries(players.map(({ id }) => [id, { hp: 100, sp: 50, inventory: {}, statusEffects: [], cooldowns: {}, foodBuffs: [] }])) },
    result: { roster: [{ characterId: 'a', killIndex: 0 }] } };
  const shared = { getRepository: () => ({ save: async (x) => x, findOneBy: async ({ characterId }) => rows[characterId] }),
    query: async (sql) => sql.startsWith('SELECT * FROM shared_battles') ? [battle] : [] };
  const service = Object.create(SharedBattleService.prototype);
  Object.assign(service, { data: { getMonsterById: () => ({ id: 'mon_slime', xp: 0, drops: [] }), getItems: () => ({}), getItemById: () => undefined, getGlobalItemDrops: () => ({ drops: [] }), getXpToNextLevel: () => 1000 },
    inventory: {}, quests: { recordBattleVictory: async () => {} }, battle: {}, event: async () => {} });
  await service.resolve({ characters: players.map(({ id }) => ({ id, level: 1, xp: 0, unspentAttributePoints: 0, dietLevels: {}, knownItemIds: [] })), manager: shared, now: 500 }, battle, async () => {}, false);
  assert.equal(Number(rows.a.xp), 37987);
  assert.equal(rows.a.level, 20);
  assert.ok(Number(rows.b.xp) > 100, 'the fight itself gives mastery XP');
  console.log('mastery-twenty: passed (curve, cap, rebase and capped rewards, solo and party)');
})().catch((error) => { console.error(error); process.exitCode = 1; });
