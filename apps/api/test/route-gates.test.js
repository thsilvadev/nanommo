const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const read = file => readFileSync(resolve(__dirname, '../../..', file), 'utf8');
const text = read('maps.json');
const maps = JSON.parse(text).maps;
const byId = new Map(maps.map(map => [map.id, map]));
assert.equal(read('apps/frontend/public/data/maps.json'), text, 'frontend mirrors maps.json');

// The zig-zag route (2026-12-25): map, recommended level and who appears, in percent.
const route = {
  map_gods_bridge: [18, { mudflatcrocodile: 60, bandit: 40 }],
  map_ipora_beach_0: [25, { sandscorpion: 35, saltfangcrab: 35, mudflatcrocodile: 30 }],
  map_ipora_beach_1: [25, { saltfangcrab: 55, mudflatcrocodile: 25, sandscorpion: 20 }],
  map_wastelands_0: [21, { ridgebreaker: 50, needlebackstalker: 50 }],
  map_wastelands_1: [25, { needlebackstalker: 40, venomviper: 35, ridgebreaker: 25 }],
  map_wastelands_2: [25, { venomviper: 55, needlebackstalker: 25, bandit: 20 }],
  map_kwaioua_forest_0: [27, { giantmosquito: 45, giantspider: 35, venomviper: 20 }],
  map_kwaioua_forest_1: [33, { rootboundbrute: 40, kwaiouaranger: 25, giantmosquito: 20, venomviper: 15 }],
  map_kwaioua_forest_2: [29, { rootboundbrute: 40, giantmosquito: 30, giantspider: 30 }],
  map_kwaioua_forest_3: [45, { flamingtreant: 30, arcanewisp: 22.4, kwaiouaranger: 22.4, venomviper: 11.2, rootboundbrute: 14 }],
  map_kwaioua_forest_5: [36, { rootboundbrute: 35, kwaiouaranger: 35, giantmantis: 30 }],
  map_kwaioua_forest_6: [45, { flamingtreant: 35, arcanewisp: 22.1, kwaiouaranger: 16.9, venomviper: 13, rootboundbrute: 13 }],
  map_ipora_beach_3: [38, { flamingtreant: 35, kwaiouaranger: 35, rootboundbrute: 30 }],
  map_caete_3: [41, { moonleafarcanist: 40, flamingtreant: 35, kwaiouaranger: 25 }],
};
for (const [mapId, [level, roster]] of Object.entries(route)) {
  const map = byId.get(mapId);
  assert.equal(map.recommendedLevel, level, `${mapId} recommended level`);
  assert.deepEqual(Object.fromEntries(map.monsters.map(entry => [entry.monsterId.replace(/^mon_/, ''), entry.presenceRate])), roster, `${mapId} roster`);
  assert.ok(Math.abs(map.monsters.reduce((sum, entry) => sum + entry.presenceRate, 0) - 100) < 0.001, `${mapId} weights total 100`);
  // Every row lists the map's own monsters as raid candidates; only an actual raid has odds.
  for (const entry of map.monsters) {
    const candidates = entry.raid.candidates.map(candidate => candidate.monsterId);
    for (const other of map.monsters) assert.ok(candidates.includes(other.monsterId), `${mapId}/${entry.monsterId} candidates include ${other.monsterId}`);
    for (const candidate of entry.raid.candidates) {
      if (!map.monsters.some(other => other.monsterId === candidate.monsterId)) assert.equal(candidate.chance, 5, `${mapId}/${entry.monsterId}: ${candidate.monsterId} is only listed as a raider`);
    }
  }
}

// The recommended level of every map is its strongest monster's: nobody picks the number.
const levels = new Map(JSON.parse(read('monsters.json')).monsters.map(row => [row.id, row.level]));
for (const map of maps.filter(map => map.type === 'grind')) assert.equal(map.recommendedLevel, Math.max(...map.monsters.map(entry => levels.get(entry.monsterId))), `${map.id} recommended level is its strongest monster's`);
// North, south, north: each bounce of the zig-zag is higher than the last.
const zigzag = ['menace_hills_3', 'gods_bridge', 'wastelands_0', 'ipora_beach_0', 'kwaioua_forest_0', 'kwaioua_forest_2', 'kwaioua_forest_1'].map(id => byId.get(`map_${id}`).recommendedLevel);
assert.deepEqual(zigzag, [14, 18, 21, 25, 27, 29, 33]);
assert.deepEqual([levels.get('mon_bandit'), levels.get('mon_saltfangcrab')], [18, 25]);

// The two monsters that got harder on the route pay more than the standard curve, so levels 30 to 45 keep their pace.
const monster = id => JSON.parse(read('monsters.json')).monsters.find(row => row.id === id);
assert.equal(monster('mon_rootboundbrute').xpReward, 750);
assert.equal(monster('mon_flamingtreant').xpReward, 975);
assert.equal(read('apps/frontend/public/data/monsters.json'), read('monsters.json'), 'frontend mirrors monsters.json');

const raids = maps.flatMap(map => map.monsters.flatMap(entry => entry.raid.candidates.filter(candidate => candidate.chance !== 0)
  .map(candidate => `${map.id}: ${entry.monsterId} + ${candidate.monsterId} ${candidate.chance}%`)));
assert.deepEqual(raids.sort(), [
  'map_caete_0: mon_moonleafarcanist + mon_giantspider 5%',
  'map_caete_1: mon_aramaianwarden + mon_kwaiouaranger 5%',
  'map_caete_1: mon_sacredforestguardian + mon_rootboundbrute 5%',
  'map_forest_ruins_3: mon_brokensentinel + mon_arcanewisp 5%',
  'map_kwaioua_forest_6: mon_kwaiouaranger + mon_venomviper 5%',
  'map_menace_hills_3: mon_direwolf + mon_direwolf 5%',
  'map_wastelands_1: mon_ridgebreaker + mon_sandscorpion 5%',
  'map_wastelands_2: mon_bandit + mon_direwolf 5%',
]);

const onSomeMap = new Set(maps.flatMap(map => map.monsters.filter(entry => entry.presenceRate > 0).map(entry => entry.monsterId)));
const missing = JSON.parse(read('monsters.json')).monsters.map(monster => monster.id).filter(id => !onSomeMap.has(id));
// Cinder Golem, Dune Raider and Mirage Stalker had no map before this change either.
assert.deepEqual(missing.sort(), ['mon_cindergolem', 'mon_duneraider', 'mon_mirageStalker'], 'no monster lost its last map');

// Gathering is untouched: each block is byte for byte what it was at f353aa62, but for the Cooking Oil that
// Iporá Beach 2, 3 and 4 got on 2026-12-29 (map-renames.test.js).
const gathering = {
  map_green_grounds_0: 'f856ec820da67eb5',
  map_green_grounds_1: '92ee2c0e9cc4afc6',
  map_green_grounds_2: '7f2ad097b8af3a9d',
  map_green_grounds_3: 'dc13bdf4cc4d671b',
  map_green_grounds_4: 'd5351dfad6319e21',
  map_green_grounds_5: 'c776d38b60ebb523',
  map_ipora_beach_0: '10c73f46b5ae17c0',
  map_ipora_beach_1: 'ae4a84b5ac87293d',
  map_kwaioua_forest_0: 'ef06c49f07507e62',
  map_kwaioua_forest_1: 'c953211c98eab031',
  map_kwaioua_forest_2: 'fe1a319ed40039ee',
  map_ipora_beach_2: '195bc413c86f9281',
  map_kwaioua_forest_5: 'cfe33e64dd7cab6f',
  map_kwaioua_forest_6: 'b92971550886d205',
  map_kwaioua_forest_3: '3ecde6dccd4b9a20',
  map_kwaioua_forest_4: '706711850d7ed838',
  map_caete_0: '5cce1fe3f9932140',
  map_caete_1: '19bba37456bd6dfa',
  map_caete_2: '75a6c6ae67c5e3fc',
  map_caete_3: 'c24733dcf2f40c10',
  map_caete_4: '0db4388922f92b8e',
  map_ipora_beach_3: 'cf31773bdfb04a7b',
  map_caete_5: '13f07f1d17eef9ce',
  map_ipora_beach_4: '796768370079f0a5',
  map_forest_ruins_0: 'ea405772f042a9a7',
  map_forest_ruins_1: 'c1f6b7859a89b744',
  map_forest_ruins_2: '754a3f25017c30d9',
  map_forest_ruins_3: '99e90c2d3b7820c3',
  map_menace_hills_0: '97ac38022f8612b8',
  map_menace_hills_1: 'b44f0877e4a2e87b',
  map_menace_hills_2: '2bc25ada19a1dbb4',
  map_menace_hills_3: '97ac38022f8612b8',
  map_wastelands_0: 'b44f0877e4a2e87b',
  map_wastelands_1: 'a349143f6d7d77aa',
  map_wastelands_2: 'dec5b1bc5372528e',
};
const actual = {};
for (const block of text.split(/\n(?=    \{\n)/)) {
  const id = block.match(/"id": "([^"]+)"/)?.[1];
  const pool = block.match(/"gatheringPool": \[[\s\S]*?\]/)?.[0];
  if (id && pool) actual[id] = createHash('sha256').update(pool).digest('hex').slice(0, 16);
}
assert.deepEqual(actual, gathering, 'gathering blocks unchanged');

console.log('route-gates: OK');
