// Three coast maps became Iporá Beach 2, 3 and 4 (2026-12-29), and Kwaiouá Forest and Caetê closed the holes in their
// numbering. Only ids, names and three gathering pools changed: `before` is the catalogue as it was, by the old id.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const read = file => JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../..', file), 'utf8'));

const renamed = {
  map_kwaioua_forest_3: 'map_ipora_beach_2', map_caete_5: 'map_ipora_beach_3', map_caete_7: 'map_ipora_beach_4',
  map_kwaioua_forest_4: 'map_kwaioua_forest_3', map_kwaioua_forest_5: 'map_kwaioua_forest_4',
  map_kwaioua_forest_6: 'map_kwaioua_forest_5', map_kwaioua_forest_7: 'map_kwaioua_forest_6', map_caete_6: 'map_caete_5',
};
// Everything but id, name (in any language) and gathering pool.
const photo = ({ id, name, locales, gatheringPool, ...rest }) => createHash('sha256').update(JSON.stringify(rest)).digest('hex').slice(0, 16);
const before = {
  map_town: '42529701307a6813',
  map_green_grounds_0: '3cf323823bf2c900',
  map_green_grounds_1: '04ed10054b6396f4',
  map_green_grounds_2: '3f62b092d64a0df6',
  map_green_grounds_3: '3a03ba853b2f6ec3',
  map_green_grounds_4: 'ae4b2a1e8fdeca88',
  map_green_grounds_5: 'd4c5e1ab05e14376',
  map_outpost: '041af655f75a83ea',
  map_gods_bridge: 'c07081b0a0078599',
  map_ipora_beach_0: 'b46d543f44da967a',
  map_ipora_beach_1: '92e0569666d33e4d',
  map_kwaioua_forest_0: '563b82a6c5353b99',
  map_kwaioua_forest_1: '3c3736b27aa7d78e',
  map_kwaioua_forest_2: '89b2ab75c5c4e042',
  map_kwaioua_forest_3: 'fc381eef15b137c7',
  map_kwaioua_forest_6: 'fc4c8f1d67a1f0d2',
  map_kwaioua_forest_7: 'a16fce6ab2beb891',
  map_kwaioua_forest_4: '2a128aa0883e3f5d',
  map_kwaioua_forest_5: 'e967c81df1fa44b1',
  map_kwaioua_taba: '2ac49dd574b7cb83',
  map_caete_0: '9b22681c0165bf5f',
  map_caete_1: '8830a4415650850a',
  map_caete_2: '38d9fc39776a449a',
  map_caete_3: '3498f517d87e04bf',
  map_caete_4: '539e6ff9f2026536',
  map_caete_5: '6f332a3685e048ed',
  map_caete_6: 'd61e61149d45be26',
  map_caete_7: '39232a431c9cacff',
  map_aramaia_city: 'ed2c1252f23f707b',
  map_forest_ruins_0: '24cb2b5ebfd94775',
  map_forest_ruins_1: '4dbb18ed4701da41',
  map_forest_ruins_2: '7fdcbf328633a695',
  map_forest_ruins_3: '408798b9f7399952',
  map_menace_hills_0: '7d42d87d58d65728',
  map_menace_hills_1: '87ddd2e29c05c514',
  map_menace_hills_2: '73fc85f9ba4f4599',
  map_menace_hills_3: '20a24338840e0ef5',
  map_wastelands_0: '2c53484834183b48',
  map_wastelands_1: '9c1ab9627d87bb27',
  map_wastelands_2: '8d63a62705167330',
  map_emperial_capital_caelum: 'a95a12b4b62078b0',
};

const { maps } = read('maps.json');
assert.equal(maps.length, 41);
assert.deepEqual(Object.fromEntries(maps.map(map => [map.id, photo(map)])),
  Object.fromEntries(Object.entries(before).map(([id, hash]) => [renamed[id] ?? id, hash])), 'only ids changed');

const names = { green_grounds: 'Green Grounds', menace_hills: 'Menace Hills', wastelands: 'Wastelands', ipora_beach: 'Iporá Beach', kwaioua_forest: 'Kwaiouá Forest', caete: 'Caetê', forest_ruins: 'Forest Ruins' };
const regions = {};
for (const map of maps) {
  const [, region, number] = map.id.match(/^map_(.+)_(\d+)$/) ?? [];
  if (!names[region]) continue;
  assert.equal(map.name, `${names[region]} ${number}`, map.id);
  (regions[region] ??= []).push(Number(number));
}
for (const [region, numbers] of Object.entries(regions)) assert.deepEqual(numbers.sort((a, b) => a - b), numbers.map((_, i) => i), `${region} has no holes`);
assert.deepEqual([regions.ipora_beach.length, regions.kwaioua_forest.length, regions.caete.length], [5, 7, 6]);

const byId = new Map(maps.map(map => [map.id, map]));
const pool = id => Object.fromEntries(byId.get(id).gatheringPool.map(entry => [entry.itemId, entry.weight]));
assert.deepEqual(pool('map_ipora_beach_2'), { mat_herbs: 64, mat_ironshroom: 11, mat_cooking_oil: 25 });
assert.deepEqual(pool('map_ipora_beach_3'), { mat_herbs: 75, mat_cooking_oil: 25 });
assert.deepEqual(pool('map_ipora_beach_4'), { mat_herbs: 67, mat_sapupema_leaf: 8, mat_cooking_oil: 25 });

const items = Object.values(read('items.json')).flat();
// `map_lv_*` are the old level bands, not maps.
const pools = items.flatMap(item => (item?.dropPool ?? []).filter(id => !id.startsWith('map_lv_')));
assert.deepEqual(pools, ['map_kwaioua_forest_5', 'map_kwaioua_forest_6', 'map_kwaioua_forest_5', 'map_kwaioua_forest_6']);
for (const id of pools) assert.ok(byId.has(id), id);
assert.doesNotMatch(JSON.stringify(items), /Caetê [67]|Kwaiouá Forest 7/, 'item texts name maps that exist');

for (const name of ['maps.json', 'items.json']) assert.deepEqual(read(`apps/frontend/public/data/${name}`), read(name), `${name} mirror`);
console.log('map-renames: OK');
