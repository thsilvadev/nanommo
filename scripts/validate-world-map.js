const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
// The map view loads the whole map and, up close, one picture per square: tools/map-art/tiles.mjs makes both.
const mapArt = fs.readFileSync(path.join(__dirname, '../apps/frontend/assets/maps/map-background.webp'));
assert.ok(mapArt.subarray(0, 4).toString() === 'RIFF' && mapArt.subarray(8, 12).toString() === 'WEBP', 'map-background.webp is a WebP');
assert.ok(mapArt.length <= 1_200_000, 'map-background.webp stays under 1.2 MB');
const webpSize = (file) => {
  const data = fs.readFileSync(file), kind = data.subarray(12, 16).toString();
  if (kind === 'VP8 ') return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff, data.length];
  if (kind === 'VP8X') return [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1, data.length];
  return [0, 0, data.length];
};
const tileFolder = path.join(__dirname, '../apps/frontend/public/assets/maps/tiles');
assert.equal(fs.readdirSync(tileFolder).length, 15 * 13, 'one picture per square of the map, and nothing else');
for (let col = 0; col < 15; col++) for (let row = 0; row < 13; row++) {
  const [width, height, bytes] = webpSize(path.join(tileFolder, `${col}-${row}.webp`));
  assert.deepEqual([width, height], [918, 918], `tile ${col}-${row} is 918×918`);
  assert.ok(bytes <= 200_000, `tile ${col}-${row} stays under 200 KB`);
}
const root = JSON.parse(fs.readFileSync(path.join(__dirname, '../maps.json'), 'utf8')).maps;
const frontPath = path.join(__dirname, '../apps/frontend/public/data/maps.json');
assert.deepEqual(JSON.parse(fs.readFileSync(frontPath, 'utf8')).maps, root, 'frontend map catalogue mirrors canonical root');
const monsters = new Set(JSON.parse(fs.readFileSync(path.join(__dirname, '../monsters.json'), 'utf8')).monsters.map(m => m.id));
assert.equal(root.length, 41, 'exactly 41 locations');
assert.equal(new Set(root.map(m => m.id)).size, 41, 'unique IDs');
assert.equal(new Set(root.map(m => `${m.coordinates.x},${m.coordinates.y}`)).size, 41, 'unique coordinates');
assert.equal(root.filter(m => m.type === 'town').length, 5, 'five Towns');
assert.equal(root.filter(m => m.type === 'grind').length, 36, '36 grind maps');
// The route (2026-12-25): map, recommended level and who appears, in percent.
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
  const map = root.find(m => m.id === mapId);
  assert.equal(map.recommendedLevel, level, `${mapId} recommended level`);
  assert.deepEqual(Object.fromEntries(map.monsters.map(e => [e.monsterId.replace(/^mon_/, ''), e.presenceRate])), roster, `${mapId} route roster`);
}
const gatherableByMap = new Map([
  ['map_green_grounds_0', ['mat_wheat','mat_milk']], ['map_green_grounds_1', ['mat_cabbage','mat_carrot','mat_honeycomb']],
  ['map_green_grounds_2', ['mat_cabbage','mat_carrot']], ['map_green_grounds_3', ['mat_wheat']], ['map_green_grounds_4', ['mat_sugar','mat_honeycomb']], ['map_green_grounds_5', ['mat_sugar']],
  ['map_menace_hills_1', ['mat_wild_blueberries']], ['map_menace_hills_3', ['mat_wild_blueberries']],
  ['map_ipora_beach_0', ['mat_cooking_oil']], ['map_ipora_beach_1', ['mat_cooking_oil']],
]);
for (const m of root) if (/^map_kwaioua_forest_[0-7]$/.test(m.id) || /^map_forest_ruins_[0-3]$/.test(m.id) || /^map_caete_[0-7]$/.test(m.id)) gatherableByMap.set(m.id, ['mat_herbs']);
assert.equal(root.filter(m => m.type === 'grind' && Array.isArray(m.gatheringPool) && m.gatheringPool.length).length, gatherableByMap.size, 'only explicitly assigned Grind maps have pools');
for (const m of root) {
  assert.equal(Number.isInteger(m.coordinates.x) && Number.isInteger(m.coordinates.y), true, `${m.id} integer coordinates`);
  assert.ok(m.coordinates.x + 8 >= 1 && m.coordinates.x + 8 <= 15 && 7 - m.coordinates.y >= 1 && 7 - m.coordinates.y <= 13, `${m.id} within 15x13 grid`);
  assert.equal(m.isClickable, true, `${m.id} clickable`);
  assert.equal(m.unlockLevel, 0, `${m.id} has no level gate`);
  if (m.type === 'town') { assert.deepEqual(m.monsters, [], `${m.id} peaceful`); assert.ok(m.npcIds.includes('storage'), `${m.id} has Storage`); assert.equal(m.gatheringPool, undefined, `${m.id} Town has no gathering pool`); }
  else {
    assert.ok(m.monsters.length, `${m.id} roster exists`);
    assert.ok(Math.abs(m.monsters.reduce((s, e) => s + e.presenceRate, 0) - 100) < .02, `${m.id} weights total 100`);
    const allowed = gatherableByMap.get(m.id);
    if (!allowed) assert.equal(m.gatheringPool, undefined, `${m.id} has no gathering pool without an assignment`);
    else {
      assert.ok(Array.isArray(m.gatheringPool) && m.gatheringPool.length > 0, `${m.id} has gathering pool`);
      assert.ok(Math.abs(m.gatheringPool.reduce((s, e) => s + e.weight, 0) - 100) < .001, `${m.id} gathering weights total 100`);
      assert.ok(m.gatheringPool.every(e => allowed.includes(e.itemId) && Number.isFinite(Number(e.weight)) && e.weight >= 0), `${m.id} exact allow-list and non-negative weights`);
      assert.ok(!m.gatheringPool.some(e => e.itemId === 'mat_meat'), `${m.id} never gathers Meat`);
    }
  }
  for (const entry of m.monsters) assert.ok(monsters.has(entry.monsterId), `${m.id} references ${entry.monsterId}`);
}
assert.deepEqual(fs.readFileSync(path.join(__dirname, '../project/pinpoint.png')), fs.readFileSync(path.join(__dirname, '../apps/frontend/assets/maps/pinpoint.png')), 'pinpoint.png asset mirror');
console.log(`Validated ${root.length} world locations, zero level gates, 5 Towns, 36 grind rosters, ${gatherableByMap.size} assigned gathering pools (empty pools allowed), coordinate bounds, catalogue parity and art asset integrity.`);
