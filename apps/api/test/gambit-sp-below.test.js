const assert = require('node:assert/strict');
const { GambitEvaluator, normalizeLegacyGambitLines } = require('@nanommo/shared');
const self = { hp: 80, maxHp: 100, sp: 24, maxSp: 80, statusEffects: [], cooldowns: {} };
const foe = { hp: 100, maxHp: 100, statusEffects: [], cooldowns: {} };
// Retired ids reach the evaluator only through the translation applied when a saved page is read.
const holds = (condition) => GambitEvaluator.evaluateCondition(normalizeLegacyGambitLines([{ conditions: [condition] }])[0].conditions[0], self, foe);
assert.equal(holds({ id: 'self_sp_below_percent', params: { value: 31 } }), true);
assert.equal(holds({ id: 'self_sp_below_percent', value: 31 }), true);
assert.equal(holds({ id: 'self_sp_below_percent', params: { value: 30 } }), false);
assert.equal(holds({ id: 'self_hp_below_percent', params: { value: 30 } }), false);
console.log('Gambit HP/SP percentage conditions passed.');
