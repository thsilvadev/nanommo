// The essence glow leaves the server as colours per visible slot, never as the essence's id.
// Run: pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node apps/api/test/essence-glow-projection.test.js
const assert = require('node:assert/strict');
const path = require('node:path');
const repo = path.join(__dirname, '../../..');
const shared = require(path.join(repo, 'packages/shared/dist'));
const { loadArenaLooks } = require('../dist/apps/api/src/modules/party/party-arena');
const { TownRosterService } = require('../dist/apps/api/src/modules/presence/town-roster.service');

const items = new Map(Object.values(require(path.join(repo, 'items.json')).items ?? require(path.join(repo, 'items.json'))).flat().map((item) => [item.id, item]));
const item = (id) => items.get(id);
const essence = [...items.keys()].find((id) => /essence/.test(id));
assert.ok(essence, 'an essence in the catalogue');
assert.equal(item('equip_body_phys_t3').tier, 3);

// The shared rule: the colour of each essence in a visible piece, in the order they went in.
const color = item(essence).essence.color, other = [...items.values()].find((row) => row.essence && row.essence.color !== color);
assert.match(color, /^#[0-9a-f]{6}$/);
assert.deepEqual(shared.essenceColors({ essences: [essence] }, item), [color]);
assert.deepEqual(shared.essenceColors({ essences: [other.id, essence] }, item), [other.essence.color, color]);
for (const none of [{ essences: [] }, { refinementLevel: 12 }, null, { essences: ['essence_unknown'] }]) assert.deepEqual(shared.essenceColors(none, item), []);
// The shimmer: three steps from +10; its tier is in the id of every piece.
assert.deepEqual([undefined, 9, 10, 11, 12, 15].map((level) => shared.refineGlint(level)), [0, 0, 1, 2, 3, 3]);
for (const row of items.values()) if (row.type === 'equipment') assert.equal(shared.equipmentTierOf(row.id), row.tier, row.id);

const worn = { mainHand: 'equip_bow_t2', body: 'equip_body_phys_t3', head: 'equip_body_phys_t3' };
const held = { mainHand: [essence], body: [essence], ring: [essence] };
const expected = { body: [color], mainHand: [color] };
const appearance = { v: 1 };

(async () => {
  // Arena (party and raid).
  let sql = '';
  const looks = await loadArenaLooks(async (text) => {
    sql = text;
    return [
      { id: 'a', appearance, sex: 'male', heightCm: 180, dominantHand: 'right', equipment: worn, refinement: { body: 12 }, essences: held },
      { id: 'b', appearance, sex: 'male', heightCm: 180, dominantHand: 'right', equipment: worn, refinement: null, essences: null },
    ];
  }, ['a', 'b'], item);
  assert.match(sql, /e\."instanceData"->'essences'/);
  assert.deepEqual(looks.get('a').essence, expected);
  assert.deepEqual(looks.get('a').refinement, { body: 12 });
  assert.equal(looks.get('b').essence, null);
  assert.ok(!JSON.stringify([...looks.values()]).includes(essence), 'no essence id in the arena');

  // Town.
  const town = Object.create(TownRosterService.prototype);
  town.dataService = { getItemById: item };
  const base = { id: 'a', name: 'A', level: 30, lastSeenAt: new Date(), appearance, sex: 'male', heightCm: 180 };
  const entry = town.toEntry({ ...base, equipment: worn, refinement: { body: 12 }, essences: held }, null, true);
  assert.deepEqual(entry.essence, expected);
  assert.ok(!JSON.stringify(entry).includes(essence), 'no essence id in town');
  assert.deepEqual(town.toEntry({ ...base, equipment: worn }, null, true).essence, {});

  // rowOf(): the live entry after a gear change reads the essences too.
  town.characterRepo = { query: async (text) => (/FROM equipped_items/.test(text) ? (assert.match(text, /"instanceData"->'essences' AS "essences"/), [{ slot: 'body', itemId: worn.body, essences: [essence] }]) : []) };
  assert.deepEqual(town.toEntry(await town.rowOf(base), null, true).essence, { body: [color] });
  console.log('essence glow projection passed');
})().catch((error) => { console.error(error); process.exit(1); });
