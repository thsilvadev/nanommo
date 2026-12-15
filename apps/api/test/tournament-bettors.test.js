// Bettors listed per team in the wager window: biggest stake first, the house stake last.
// Run: pnpm --filter @nanommo/api build && node apps/api/test/tournament-bettors.test.js
const assert = require('node:assert/strict');
const { groupBettors } = require('../dist/apps/api/src/modules/tournament/tournament-settlement');

const grouped = groupBettors([
  { name: 'Ana', side: 'a', amount: '50' }, { name: 'Bo', side: 'a', amount: 200 }, { name: null, side: 'b', amount: 10 },
  { name: 'Cy', side: 'a', amount: 50 },
], ['b'], 100);
assert.deepEqual(grouped.a, [{ name: 'Bo', amount: 200 }, { name: 'Ana', amount: 50 }, { name: 'Cy', amount: 50 }]);
assert.deepEqual(grouped.b, [{ name: null, amount: 10 }, { name: null, amount: 100, house: true }]);
assert.deepEqual(groupBettors([], [], 100), { a: [], b: [] });
assert.deepEqual(groupBettors([], ['a', 'b'], 100), { a: [{ name: null, amount: 100, house: true }], b: [{ name: null, amount: 100, house: true }] });
console.log('tournament bettors passed');
