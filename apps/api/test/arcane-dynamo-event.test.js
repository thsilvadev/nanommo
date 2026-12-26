// Direct-execution Node test: `node apps/api/test/arcane-dynamo-event.test.js` (after building shared).
// Arcane Dynamo gives SP back on basic attacks too, and says so: the arena draws and plays it from that event.
const assert = require('node:assert/strict');
const path = require('node:path');
const { simulateBattleV2 } = require(path.resolve(__dirname, '../../../packages/shared/dist'));
const statuses = Object.fromEntries(require('../../../status_effects.json').statusEffects.map((s) => [s.id, s]));
const run = (rank, sp) => simulateBattleV2({ version: 2, balanceRulesVersion: 1, elementalRulesVersion: 1, movementRulesVersion: 1, itemRulesVersion: 1, skillRulesVersion: 1, seed: 's', tickDurationMs: 500, maxTicks: 60, definitions: { items: {}, skills: {}, statuses },
  actors: ['c', 'm'].map((id) => ({ id, kind: id === 'c' ? 'character' : 'monster', definitionId: 'mon_slime', team: id === 'c' ? 'a' : 'b', position: { row: 5, column: id === 'c' ? 4 : 5 }, inventory: {}, attackIntervalTicks: 9999,
    gambits: { lines: id === 'c' ? [{ id: 'l', priority: 1, conditions: [{ id: 'always' }], action: { id: 'attack' } }] : [] },
    snapshot: { hp: 1e6, maxHp: 1e6, sp, maxSp: 100, atk: 20, matk: 0, def: 0, mdefPercent: 0, accuracy: 10000, evasion: 0, critChance: 0, luk: 0, agi: 10, dex: 0, vit: 10, int: 10, str: 10, hpRegenPerTenTicks: 0, spRegenPerTenTicks: 0, moveSpeed: 0, moveSpeedBase: 0, canMove: false,
      castTimeReduction: 0, basicAttackDamageType: 'melee', basicAttackRange: 0, combatStyle: 'melee', attackSpeed: 400, passiveSkills: [], statusEffects: [], masteryEquipment: [], equippedWeaponTypes: [], skillDefs: rank ? { arcane_dynamo: { id: 'arcane_dynamo', kind: 'passive', masteryRank: rank } } : {} } })) }).events;
const count = (events, action) => events.filter((e) => e.action === action).length;

const events = run(5, 0), refunds = events.filter((e) => e.action === 'sp_refund');
assert.ok(count(events, 'attack') >= 4 && refunds.length >= 4);
assert.equal(refunds.length, count(events, 'attack'), 'one per landed blow');
assert.deepEqual(refunds.map((e) => e.payload.spGain), refunds.map(() => 10), '2 SP per rank');
assert.deepEqual(refunds.map((e) => e.actorId), refunds.map(() => 'c'));
assert.equal(run(5, 95).find((e) => e.action === 'sp_refund').payload.spGain, 5, 'only what fits');
assert.equal(count(run(5, 100), 'sp_refund'), 0, 'full: nothing came back, nothing to show');
assert.equal(count(run(0, 0), 'sp_refund'), 0, 'not learned');
console.log('arcane-dynamo-event: basic attacks say the SP they gave back');
