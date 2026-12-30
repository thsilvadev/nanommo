// movementRulesVersion 3: the body of the fallen keeps its cell. Walkers go around it, and cross it only when
// there is no other way, so nobody is ever walled in (how: battle-barriers.test.js). Also: where a fight starts from follows the first line aimed at a foe.
// Run: pnpm --filter @nanommo/shared build && node apps/api/test/fallen-bodies.test.js
const assert = require('node:assert/strict');
const shared = require('../../../packages/shared/dist');
const base = {
  level: 10, hp: 500, maxHp: 500, sp: 0, maxSp: 0, atk: 40, matk: 1, def: 0, mdefPercent: 0, accuracy: 1000, evasion: 0, critChance: 0,
  hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, agi: 1, dex: 1, attackSpeed: 300, moveSpeed: 200, moveSpeedBase: 200,
  basicAttackDamageType: 'melee', basicAttackRange: 0, statusEffects: [], passiveSkills: [], skills: {}, skillDefs: {},
};
const always = (action, priority = 1) => ({ priority, conditions: [{ id: 'always' }], action });
const attack = [always({ id: 'attack' })];
const actor = (id, team, row, column, o = {}, gambits = attack) => ({ id, kind: team === 'a' ? 'character' : 'monster', team, name: id,
  position: { row, column }, gambits, inventory: {}, attackIntervalTicks: 4, snapshot: { ...base, ...o } });
const still = { moveSpeed: 0, moveSpeedBase: 0, canMove: false, atk: 0 };
const fight = (actors, version = 3, extra = {}) => shared.simulateBattleV2({ version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1,
  movementRulesVersion: version, itemRulesVersion: 1, skillRulesVersion: 1, seed: 'bodies', tickDurationMs: 500, maxTicks: 400, definitions: {}, ...extra, actors });
const cell = (p) => `${p.row}:${p.column}`;
const steps = (result, id) => result.events.filter((e) => e.action === 'move' && e.actorId === id).map((e) => cell(e.payload.to));
const hurt = (result, id) => result.events.some((e) => e.targetIds[0] === id && Number(e.payload.damage) > 0);

// The archer drops the frail monster at 5:5, on the straight way of the swordsman to the far one.
const archer = () => actor('archer', 'a', 0, 0, { ...still, atk: 900, basicAttackDamageType: 'ranged', basicAttackRange: 20, attackSpeed: 400 },
  [{ priority: 1, conditions: [{ id: 'foe_lowest_hp' }], action: { id: 'attack' } }]);
const road = () => [archer(), actor('walker', 'a', 5, 0, { moveSpeed: 60, moveSpeedBase: 60 }, attack),
  actor('frail', 'b', 5, 5, { ...still, hp: 1, maxHp: 1 }, []), actor('far', 'b', 5, 9, { ...still, hp: 9000, maxHp: 9000 }, [])];
{
  const now = fight(road()); const before = fight(road(), 2);
  assert(now.events.some((e) => e.action === 'ko' && e.actorId === 'frail'));
  assert(!steps(now, 'walker').includes('5:5'), `goes around the body: ${steps(now, 'walker')}`);
  assert(steps(before, 'walker').includes('5:5'), 'stored inputs replay with their old rule');
  assert(hurt(now, 'far'), 'and still gets to the far one');
}
// A target in the corner behind three bodies is reached all the same.
{
  const sealed = [archer(), actor('walker', 'a', 5, 0),
    ...[[8, 9], [8, 8], [9, 8]].map(([r, c], i) => actor(`frail${i}`, 'b', r, c, { ...still, hp: 1, maxHp: 1 }, [])),
    actor('corner', 'b', 9, 9, { ...still, hp: 5000, maxHp: 5000 }, [])];
  sealed[0].snapshot.atk = 5;
  const result = fight(sealed, 3, { maxTicks: 1500 });
  assert(result.events.some((e) => e.actorId === 'walker' && e.targetIds[0] === 'corner' && Number(e.payload.damage) > 0), 'the sealed corner is reached');
  assert.equal(result.outcome, 'win');
}
// Who got away leaves nothing.
{
  const self = { ...base, id: 'x', position: { row: 0, column: 0 }, hp: 0 };
  assert.equal(shared.holdsCell(self), false); assert.equal(shared.holdsCell({ ...self, body: true }), true); assert.equal(shared.holdsCell({ ...self, hp: 1 }), true);
}
// First reach.
{
  const skillDefs = { fire_ball: { id: 'fire_ball', ranged: true, maxRange: 9, target: 'foe', masteryRank: 1, effect: { type: 'magic_damage' } },
    heal: { id: 'heal', ranged: true, maxRange: 8, target: 'any', masteryRank: 1, effect: { type: 'self_heal' } } };
  const style = (gambits, o = {}) => shared.firstHostileStyle(actor('p', 'a', 5, 0, { ...o, sp: 100, maxSp: 100, skillDefs, skills: skillDefs }, gambits));
  const cast = (skillId, priority, condition = 'always') => ({ priority, conditions: [{ id: condition }], action: { id: 'use_skill', params: { skillId } } });
  assert.equal(style([always({ id: 'attack' }, 1), cast('fire_ball', 2)]), 'melee', 'attack first');
  assert.equal(style([cast('fire_ball', 1), always({ id: 'attack' }, 2)]), 'ranged', 'spell first');
  assert.equal(style([cast('heal', 1), always({ id: 'attack' }, 2)]), 'melee', 'a heal on oneself says nothing');
  assert.equal(style([cast('heal', 1, 'foe_nearest'), always({ id: 'attack' }, 2)]), 'ranged', 'the same skill on a foe');
  assert.equal(style([always({ id: 'attack' })], { basicAttackDamageType: 'ranged', basicAttackRange: 8 }), 'ranged', 'a bow');
}
console.log('fallen-bodies: ok');
