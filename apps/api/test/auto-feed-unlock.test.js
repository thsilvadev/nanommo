// Auto Feed is earned by cooking: switching it on needs cookingXp > 0. A character that already has
// it on keeps it, and switching it off is always allowed. Run after
// `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`.
const assert = require('node:assert/strict');
const { CharacterService } = require('../dist/apps/api/src/modules/character/character.service');

async function toggle(enabled, row) {
  const character = { id: 'c1', ...row };
  const saved = [];
  const service = {
    getCharacterById: async () => character,
    characterRepository: { save: async (value) => saved.push(value.autoFeed) },
    toDto: async (value) => ({ autoFeed: value.autoFeed }),
  };
  const run = () => CharacterService.prototype.setAutoFeed.call(service, 'c1', enabled);
  return { run, saved, character };
}

(async () => {
  // Never cooked and off: refused, nothing saved.
  for (const cookingXp of [0, undefined, null]) {
    const locked = await toggle(true, { cookingXp, autoFeed: false });
    await assert.rejects(locked.run, (error) => {
      assert.equal(error.getStatus(), 403);
      assert.equal(error.getResponse().code, 'AUTO_FEED_LOCKED');
      return true;
    });
    assert.deepEqual(locked.saved, []);
    assert.equal(locked.character.autoFeed, false);
  }

  const cooked = await toggle(true, { cookingXp: 5, autoFeed: false });
  assert.equal((await cooked.run()).autoFeed, true);
  assert.deepEqual(cooked.saved, [true]);

  const veteran = await toggle(true, { cookingXp: 0, autoFeed: true });
  assert.equal((await veteran.run()).autoFeed, true);
  assert.equal(veteran.character.autoFeed, true);

  for (const row of [{ cookingXp: 0, autoFeed: true }, { cookingXp: 0, autoFeed: false }, { cookingXp: 5, autoFeed: true }]) {
    const off = await toggle(false, row);
    assert.equal((await off.run()).autoFeed, false);
    assert.deepEqual(off.saved, [false]);
  }

  console.log('auto-feed-unlock: OK');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
