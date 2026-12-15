const assert = require('node:assert/strict');
const { tournamentAttributes } = require('../dist/apps/api/src/modules/tournament/tournament-attributes');
const a = tournamentAttributes({ str: 10, agi: 7, dex: 8 }, 'seed');
assert.equal(Object.values(a).reduce((sum, value) => sum + value, 0), 520);
assert.ok(a.str >= 15 && a.agi >= 12 && a.dex >= 13);
assert.deepEqual(a, tournamentAttributes({str:10,agi:7,dex:8},'seed'));
const capped = tournamentAttributes({str:1000,agi:1000}, 'seed');
assert.equal(Object.values(capped).reduce((sum, value) => sum + value, 0), 520);
assert.ok(Object.values(capped).every(value => value >= 5));
assert.throws(() => tournamentAttributes({ str: -1 }, 'seed'));
console.log('tournament attributes passed');

// Unbiased spread: every composition of the free points is equally likely, so builds vary a lot.
{
  let extreme = 0, lowest = Infinity, spreads = 0;
  const runs = 4000;
  for (let i = 0; i < runs; i++) {
    const roll = tournamentAttributes({}, `spread:${i}`);
    const values = Object.values(roll);
    assert.equal(values.reduce((sum, value) => sum + value, 0), 520);
    lowest = Math.min(lowest, ...values);
    if (Math.max(...values) >= 305) extreme++;
    if (Math.max(...values) - Math.min(...values) > 150) spreads++;
  }
  assert.ok(lowest >= 5, 'no attribute below the base 5');
  // P(max share >= 300 of 490) = 6 * (190/490)^5 ≈ 5.2%
  assert.ok(extreme / runs > 0.025 && extreme / runs < 0.09, `extreme rate ${extreme / runs}`);
  assert.ok(spreads / runs > 0.5, `wide spreads ${spreads / runs}`);
  // Guarantees still reserved under the new spread.
  const kept = tournamentAttributes({ vit: 40 }, 'guarantee');
  assert.ok(kept.vit >= 45);
}
console.log('tournament attributes spread passed');
