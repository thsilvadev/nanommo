const assert = require('node:assert/strict');
const { PIX_PACKAGES, findPixPackage } = require('../../../packages/shared/dist');
assert.deepEqual(PIX_PACKAGES.map(p => [p.id, p.amountCents, p.soulTokens, p.bonusPercent]), [
  ['brl_5', 500, 5000, 0], ['brl_10', 1000, 11000, 10], ['brl_25', 2500, 30000, 20],
  ['brl_50', 5000, 61500, 23], ['brl_100', 10000, 125000, 25], ['brl_500', 50000, 700000, 40],
]);
assert.equal(findPixPackage('brl_25').soulTokens, 30000);
for (const bad of ['brl_1', '', null, undefined, 5, { id: 'brl_5' }, '__proto__']) assert.equal(findPixPackage(bad), null);
assert.ok(Object.isFrozen(PIX_PACKAGES));
console.log('pix-packages: passed');
