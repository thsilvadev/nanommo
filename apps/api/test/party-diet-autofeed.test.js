// A party battle in which a food finishes digesting must keep that food in the Diet, as a solo
// battle does: Auto Feed only re-eats foods listed in the Diet, so dropping the finished food made
// the next party boundary find the member hungry (20 breads in the bag) and send them to Town
// (2026-12-18). Run after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`.
const assert = require('node:assert/strict');
const { dietAfterSharedBattle } = require('../dist/apps/api/src/modules/party/party-diet');
const { BattleService } = require('../dist/apps/api/src/modules/battle/battle.service');

(async () => {
  const at = Date.parse('2026-12-18T20:00:00.000Z');
  const iso = (ms) => new Date(ms).toISOString();
  const bread = { id: 'food_bread', type: 'food', effect: { type: 'food_buff', durationSeconds: 1800, hpRegenPerTenTicks: 4, spRegenPerTenTicks: 1 } };
  const fish = { id: 'food_fish', type: 'food', effect: { type: 'food_buff', durationSeconds: 1800, hpRegenPerTenTicks: 2, spRegenPerTenTicks: 2 } };

  // Bread ran out during the battle; fish still digests for 100 ticks.
  const before = {
    diet: [
      { itemId: 'food_bread', consumedAt: iso(at - 1_800_000), digestUntil: iso(at - 2_000), dietLevel: 2 },
      { itemId: 'food_fish', consumedAt: iso(at - 1_000_000), digestUntil: iso(at + 50_000), dietLevel: 1 },
    ],
    dietLevels: { food_bread: { level: 2, lastDigestUntil: iso(at - 2_000) }, food_fish: { level: 1, lastDigestUntil: iso(at + 50_000) } },
  };
  const after = {
    foodBuffs: [{ itemId: 'food_fish', hpRegenPerTenTicks: 2, spRegenPerTenTicks: 2, remainingTicks: 100 }],
    dietLevelByFood: { food_bread: 2, food_fish: 1 },
    foodDigestRemainingTicksByItem: { food_bread: 0, food_fish: 100 },
  };
  const result = dietAfterSharedBattle(before, after, at);
  const breadRow = result.diet.find((e) => e.itemId === 'food_bread');
  const fishRow = result.diet.find((e) => e.itemId === 'food_fish');
  assert(breadRow, 'a food that finished digesting stays in the Diet (Auto Feed re-eats from it)');
  assert(Date.parse(breadRow.digestUntil) <= at, 'the finished food is no longer digesting');
  assert.equal(breadRow.dietLevel, 2, 'its Diet level is kept');
  assert.equal(breadRow.consumedAt, before.diet[0].consumedAt, 'FIFO order (consumedAt) is not reset by the battle');
  assert.equal(fishRow.digestUntil, iso(at + 100 * 500), 'a food still digesting ends when the battle says');
  assert.equal(result.dietLevels.food_bread.level, 2);

  // The next party boundary: Auto Feed finds the bread in the Diet and eats one.
  const character = { id: 'c1', autoFeed: true, pendingMapTransition: null, diet: result.diet, dietLevels: result.dietLevels, activeFoodBuff: null };
  // Keep fish expired too, so the member is hungry unless Auto Feed eats.
  character.diet = character.diet.map((e) => (e.itemId === 'food_fish' ? { ...e, digestUntil: iso(at - 1) } : e));
  character.dietLevels = { ...character.dietLevels, food_fish: { level: 1, lastDigestUntil: iso(at - 1) } };
  const eaten = [];
  const service = Object.create(BattleService.prototype);
  Object.assign(service, {
    dataService: { getItemById: (id) => ({ food_bread: bread, food_fish: fish })[id] },
    inventoryService: {
      getItemCount: async (_c, id) => (id === 'food_bread' ? 20 : 0),
      consumeFood: async (_c, id, _m, _a, _b, now) => {
        eaten.push(id);
        const digestUntil = iso(now + 1_800_000);
        return { diet: [...character.diet.filter((e) => e.itemId !== id), { itemId: id, consumedAt: iso(now), digestUntil, dietLevel: 2 }], dietLevels: { ...character.dietLevels, [id]: { level: 2, lastDigestUntil: digestUntil } } };
      },
    },
  });
  const manager = { getRepository: () => ({ save: async () => {} }) };
  assert.equal(await service.preparePartyFood(character, at, manager), true, 'Auto Feed feeds the member: not hungry');
  assert.deepEqual(eaten, ['food_bread']);
  console.log('party-diet-autofeed: a food finished in a party battle stays in the Diet and Auto Feed re-eats it');
})().catch((e) => { console.error(e); process.exitCode = 1; });
