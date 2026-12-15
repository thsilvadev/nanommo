const assert = require('node:assert/strict');
const { settlePool, HOUSE_BET_ST } = require('../dist/apps/api/src/modules/tournament/tournament-settlement');
const bets = [{id:'a',team:'a',amount:100},{id:'b',team:'a',amount:200},{id:'c',team:'b',amount:300}];
const settled = settlePool(bets, 'a', 200);
assert.equal(settled.rake, 12);
assert.deepEqual(settled.payouts, [{betId:'a',amount:196},{betId:'b',amount:392},{betId:'c',amount:0}]);
assert.equal(settled.payouts.reduce((sum, x) => sum+x.amount, 0)+settled.rake, 600);
assert.deepEqual(settlePool(bets, 'b', 0).payouts.map(x => x.amount), [0,0,600]);
// House off (0): a single-sided pool is refunded as before.
assert.deepEqual(settlePool([{id:'a',team:'a',amount:7}], 'a', 200, 0).payouts, [{betId:'a',amount:7}]);
assert.deepEqual(settlePool([{id:'a',team:'a',amount:7}], 'b', 200, 0).payouts, [{betId:'a',amount:7}]);
assert.equal(settled.houseLoss + settled.houseGain, 0);
assert.deepEqual(settled.houseSides, []);
const rounding = settlePool([{id:'x',team:'a',amount:1},{id:'y',team:'a',amount:1},{id:'z',team:'b',amount:1}], 'a', 0);
assert.equal(rounding.payouts.reduce((s,p)=>s+p.amount,0),3);
assert.deepEqual(rounding.payouts.map(p=>p.amount),[2,1,0]);
assert.throws(() => settlePool([{id:'x',team:'a',amount:-1}], 'a', 200));
// House bet.
assert.equal(HOUSE_BET_ST, 20);
{
  // Lone bettor below the minimum wins: stake back only.
  const small = settlePool([{id:'a',team:'a',amount:7}], 'a', 200);
  assert.deepEqual(small.payouts, [{betId:'a',amount:7}]);
  assert.deepEqual(small.houseSides, ['b']);
  assert.equal(small.houseLoss, 0);
  // Lone bettor loses to the house: stake destroyed, no rake.
  const lost = settlePool([{id:'a',team:'a',amount:7}], 'b', 200);
  assert.deepEqual(lost.payouts, [{betId:'a',amount:0}]);
  assert.equal(lost.houseGain, 7); assert.equal(lost.rake, 0);
  // Eligible winners split the house's 20 by stake; a small bet only gets its stake back.
  const split = settlePool([{id:'a',team:'b',amount:20},{id:'b',team:'b',amount:60},{id:'c',team:'b',amount:5}], 'b', 200);
  assert.deepEqual(split.payouts.map(p => p.amount), [25, 75, 5]);
  assert.equal(split.houseLoss, 20); assert.deepEqual(split.houseSides, ['a']);
  // More than 20 eligible winners: everyone still gets at least 1, the house covers the difference.
  const crowd = Array.from({length: 25}, (_, i) => ({id: `w${String(i).padStart(2,'0')}`, team: 'a', amount: 20}));
  const many = settlePool(crowd, 'a', 200);
  assert.ok(many.payouts.every(p => p.amount >= 21));
  assert.equal(many.houseLoss, 25);
  // Uneven stakes: the floor share of 0 becomes 1.
  const tiny = settlePool([{id:'a',team:'a',amount:1000},{id:'b',team:'a',amount:20}], 'a', 0);
  assert.deepEqual(tiny.payouts.map(p => p.amount), [1019, 21]);
  assert.equal(tiny.houseLoss, 20);
  // No bets at all: house against house, nothing moves.
  const none = settlePool([], 'a', 200);
  assert.deepEqual(none.payouts, []); assert.equal(none.houseLoss + none.houseGain, 0);
}
console.log('tournament settlement passed');
