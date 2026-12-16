// Gear influence: rolled attributes of each piece become guaranteed points in the 490 pool, shared by the actor and the
// public view; showcase gear goes to opponents during preparation.
// Run: pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node apps/api/test/tournament-gear-influence.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { gearInfluence } = require('../dist/apps/api/src/modules/tournament/tournament-loadout');
const { tournamentAttributes, reservedAttributePoints } = require('../dist/apps/api/src/modules/tournament/tournament-attributes');

assert.deepEqual(gearInfluence([
  { id: 'a', itemId: 'x', slot: 'body', instanceData: { rolledAttribute: 'STR', rolledValue: 12 } },
  { id: 'b', itemId: 'y', slot: 'head', instanceData: { rolledAttribute: 'dex', rolledValue: 4 } },
]), { str: 12, dex: 4 });
assert.deepEqual(gearInfluence([
  { id: 'a', itemId: 'x', slot: 'body', instanceData: { rolledAttribute: 'str', rolledValue: 5 } },
  { id: 'b', itemId: 'y', slot: 'head', instanceData: { rolledAttribute: 'STR', rolledValue: 7 } },
  { id: 'c', itemId: 'z', slot: 'feet', instanceData: { rolledAttribute: 'mdef', rolledValue: 9 } },
  { id: 'd', itemId: 'w', slot: 'legs', instanceData: { rolledAttribute: 'vit', rolledValue: -3 } },
]), { str: 12 });
assert.deepEqual(gearInfluence([{ id: 'a', itemId: 'x', slot: 'body' }]), {});
// A bad row never throws: fractions are floored, NaN / Infinity / text count 0.
assert.deepEqual(gearInfluence([
  { id: 'a', itemId: 'x', slot: 'body', instanceData: { rolledAttribute: 'str', rolledValue: 4.7 } },
  { id: 'b', itemId: 'y', slot: 'head', instanceData: { rolledAttribute: 'agi', rolledValue: Number.NaN } },
  { id: 'c', itemId: 'z', slot: 'feet', instanceData: { rolledAttribute: 'dex', rolledValue: Infinity } },
  { id: 'd', itemId: 'w', slot: 'legs', instanceData: { rolledAttribute: 'int', rolledValue: 'abc' } },
  { id: 'e', itemId: 'v', slot: 'hands', instanceData: { rolledAttribute: 'luk', rolledValue: '3' } },
]), { str: 4, luk: 3 });
assert.deepEqual(gearInfluence([]), {});

// Over 490: the same proportional cut as the pool.
const capped = gearInfluence([
  { id: 'a', itemId: 'x', slot: 'body', instanceData: { rolledAttribute: 'str', rolledValue: 490 } },
  { id: 'b', itemId: 'y', slot: 'head', instanceData: { rolledAttribute: 'agi', rolledValue: 490 } },
]);
assert.equal(Object.values(capped).reduce((sum, value) => sum + value, 0), 490);
assert.deepEqual(capped, { str: 245, agi: 245 });
assert.deepEqual(reservedAttributePoints({ str: 10, int: 3 }), { str: 10, agi: 0, dex: 0, vit: 0, int: 3, luk: 0 });
assert.equal(Object.values(reservedAttributePoints({ str: 600, agi: 380, int: 3 })).reduce((s, v) => s + v, 0), 490);

// Refactor pin: values recorded from the version before reservedAttributePoints existed.
assert.deepEqual(tournamentAttributes({ str: 12, dex: 4 }, 'pin:1'), { str: 139, agi: 124, dex: 35, vit: 45, int: 96, luk: 81 });
assert.deepEqual(tournamentAttributes({ str: 600, agi: 380, int: 3 }, 'pin:2'), { str: 304, agi: 194, dex: 5, vit: 5, int: 7, luk: 5 });
assert.deepEqual(tournamentAttributes({}, 'pin:3'), { str: 25, agi: 27, dex: 52, vit: 77, int: 176, luk: 163 });

// Public view: gearInfluence travels with gear (visibleBuild); showcaseGear only to opponents during preparation.
const service = fs.readFileSync(path.join(root, 'apps/api/src/modules/tournament/tournament.service.ts'), 'utf8');
const view = service.slice(service.indexOf('const publicFighter'), service.indexOf('const now: Date', service.indexOf('const publicFighter')));
assert.match(view, /visibleBuild \? \{ gear: fighter\.gear, gearInfluence: gearInfluence\(fighter\.gear\)/);
assert.match(view, /prep && !visibleBuild && fighter\.showcaseGear \? \{ showcaseGear: fighter\.showcaseGear \}/);
const loadout = fs.readFileSync(path.join(root, 'apps/api/src/modules/tournament/tournament-loadout.ts'), 'utf8');
assert.match(loadout, /tournamentAttributes\(gearInfluence\(fighter\.gear\), seed\)/, 'the actor uses the same influence');
console.log('tournament gear influence passed');
