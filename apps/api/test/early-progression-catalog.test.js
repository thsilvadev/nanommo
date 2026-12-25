// Early progression (plan 1, task 2): faster levels 1-14 and a calmer start.
const assert = require('node:assert/strict');
const path = require('node:path');
const { DataService } = require('../dist/apps/api/src/modules/data/data.service');
const root = path.join(__dirname, '../../..');
const read = (name) => require(path.join(root, name));

const curve = read('char_xp_curve.json');
const monsters = read('monsters.json').monsters;
const monster = (id) => monsters.find((row) => row.id === id);
const drop = (id, itemId) => monster(id).drops.find((row) => row.itemId === itemId);

assert.deepEqual(curve.slice(0, 14).map(r => r.xpToNext), [45, 95, 145, 195, 470, 725, 915, 1075, 1445, 1700, 1950, 2350, 3100, 3900]);
assert.deepEqual(curve.slice(14, 20).map(r => r.xpToNext), [9713, 10090, 10482, 10890, 11313, 11752]);
let sum = 0; for (const row of curve) { sum += row.xpToNext; assert.equal(row.cumulativeXp, sum); }
assert.equal(monster('mon_thornsprout').xpReward, 110);
assert.equal(drop('mon_slime', 'part_slime_rare').chance, 0.002);
assert.equal(monster('mon_fieldbat').isAggressive, false);
assert.equal(monster('mon_mutantbee').isAggressive, false);

// The API refuses to boot on an aggression value it does not expect.
process.chdir(path.join(root, 'apps/api'));
const data = new DataService();
assert.doesNotThrow(() => data.onModuleInit());

for (const name of ['char_xp_curve.json', 'monsters.json']) assert.deepEqual(read(`apps/frontend/public/data/${name}`), read(name), `${name} frontend mirror`);
console.log('early-progression-catalog tests passed');
