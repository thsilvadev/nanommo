/**
 * Regression: dropped equipment rolled stats must vary per character and per
 * battle, not per (monsterId, perMonsterKillCount) alone.
 *
 * Before the fix the drop stream ignored the battle seed. perMonsterKillCount is
 * reset by resetEncounterSequence() on every map exit/death, so every character
 * replayed the same low kill counts and kept getting the same item with the same
 * rolled stat (e.g. many "Max HP +49" pieces and never +47/+46).
 *
 * Run: pnpm --filter @nanommo/shared build && node apps/api/test/drop-roll-per-character-stream.test.js
 */
const assert = require('assert');
const { resolveRewards, resolveDrops } = require('../../../packages/shared/dist');
const items = require('../../../items.json');
const monstersData = require('../../../monsters.json');

const monster = monstersData.monsters.find((m) => m.id === 'mon_thornsprout');
assert.ok(monster, 'mon_thornsprout exists');

const rollRewards = (seed, killIndex) => resolveRewards({
  monster, mapId: monster.map, outcome: 'win', items, killIndex, seed, characterLevel: monster.level, globalItemDrops: [],
});

// 1. The same per-monster kill count no longer yields the same drop for every
//    character/epoch: across many seeds at one kill index the rolls differ.
const atKill34 = new Set();
for (let c = 0; c < 4000; c++) {
  for (const d of rollRewards(`char_${c}:${monster.map}:${monster.id}:0:${c % 7}:34`, 34).drops) {
    if (d.instanceData) atKill34.add(`${d.itemId}:${d.instanceData.rolledStat}:${d.instanceData.rolledStatValue}`);
  }
}
assert.ok(atKill34.size > 1, `kill #34 should not always yield one fixed equipment roll (got ${[...atKill34].join(', ')})`);

// 2. Deterministic: same seed + kill index -> same rewards.
const seed = `char_x:${monster.map}:${monster.id}:0:3:12`;
assert.deepStrictEqual(rollRewards(seed, 12), rollRewards(seed, 12));

// 3. Rolled stat key and value are spread across the whole range, and the
//    equipment drop rate is preserved (~declared chance).
const valuesByItemStat = new Map();
let equipmentDrops = 0;
const equipmentChance = monster.drops
  .filter((d) => (items.equipment ?? []).some((e) => e.id === d.itemId && e.randomRollOnDrop?.enabled))
  .reduce((sum, d) => sum + Number(d.chance), 0);
const N = 400000;
for (let i = 0; i < N; i++) {
  const s = `char_${i % 97}:${monster.map}:${monster.id}:0:${Math.floor(i / 97)}:${i % 50}`;
  for (const d of rollRewards(s, i % 50).drops) {
    if (!d.instanceData?.rolledStat) continue;
    equipmentDrops++;
    const key = `${d.itemId}:${d.instanceData.rolledStat}`;
    if (!valuesByItemStat.has(key)) valuesByItemStat.set(key, new Set());
    valuesByItemStat.get(key).add(d.instanceData.rolledStatValue);
  }
}
const expected = N * equipmentChance;
assert.ok(Math.abs(equipmentDrops - expected) < expected * 0.15, `equipment drop count ${equipmentDrops} ~ expected ${expected}`);
const hpKeys = [...valuesByItemStat.keys()].filter((k) => k.endsWith(':hp'));
assert.ok(hpKeys.length > 0, 'some hp rolls observed');
for (const key of hpKeys) {
  const [itemId] = key.split(':');
  const range = items.equipment.find((e) => e.id === itemId).randomRollOnDrop.rolls.hp;
  const span = range.max - range.min + 1;
  assert.ok(valuesByItemStat.get(key).size >= Math.min(span, 10), `${key} rolled ${valuesByItemStat.get(key).size} distinct values of ${span}`);
}
const statsSeen = new Set([...valuesByItemStat.keys()].map((k) => k.split(':')[1]));
assert.ok(statsSeen.size >= 3, `rolled stat key varies (${[...statsSeen].join(', ')})`);

// 4. Legacy callers without a seed keep the old key (catalog parity tests rely on it).
assert.deepStrictEqual(resolveDrops(monster, monster.map, items, 34), resolveDrops(monster, monster.map, items, 34, ''));

console.log('drop-roll-per-character-stream: ok', { atKill34: atKill34.size, equipmentDrops, expected, statsSeen: [...statsSeen] });
