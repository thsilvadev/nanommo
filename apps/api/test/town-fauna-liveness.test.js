// Direct-execution Node test: `node apps/api/test/town-fauna-liveness.test.js`
// (after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`).
// Every town animal of the real catalogue keeps living: simulated for 2 hours (alone, and with a
// player standing near its home), it never goes more than MAX_GAP_MS without a new leg.
// Regression: a decision that found no target waited 2 s and retried with the SAME seed (the rng is
// seeded by `decision`, which only grew with a new leg), so it failed the same way forever: Aramaia's
// monkey froze for good 3 minutes in, after a column trip.
const assert = require('node:assert/strict');
const path = require('node:path');
const { TownNav, Mulberry32 } = require('../../../packages/shared/dist');
const { FAUNA_BRAINS } = require('../dist/apps/api/src/modules/town-fauna/town-fauna.service');
const { initialFaunaState } = require('../dist/apps/api/src/modules/town-fauna/brains/brain.types');

const towns = require(path.join(__dirname, '../../..', 'town_scenes.json')).towns;
/** Longest leg any brain makes on purpose is the dog lying down (≤ 60 s); a little slack on top. */
const MAX_GAP_MS = 75_000;
const T0 = 1_800_000_000_000;
let checked = 0;
for (const def of towns) {
  const nav = new TownNav(def);
  for (const animal of def.fauna ?? []) {
    const brain = FAUNA_BRAINS[animal.species];
    assert.ok(brain, `${animal.id}: a brain for ${animal.species}`);
    const near = nav.nearestReachable(animal.home.x + 3, animal.home.z + 2, def.spawn.x, def.spawn.z);
    for (const players of [[], near ? [{ id: 'p1', x: near[0], z: near[1] }] : []]) {
      let state = initialFaunaState();
      let lastLegAt = T0;
      let worst = 0;
      let legs = 0;
      for (let t = T0; t <= T0 + 2 * 3_600_000; t += 500) {
        const next = brain(state, { now: t, def, nav, animal, players, holderId: null, rng: new Mulberry32(`${animal.id}:${state.decision}`) });
        if (next.leg && next.leg !== state.leg) {
          worst = Math.max(worst, t - lastLegAt);
          lastLegAt = t;
          legs++;
        }
        state = next;
      }
      worst = Math.max(worst, T0 + 2 * 3_600_000 - lastLegAt);
      const label = `${def.mapId}/${animal.id} ${players.length ? 'with a player near' : 'alone'}`;
      assert.ok(worst <= MAX_GAP_MS, `${label}: ${(worst / 1000).toFixed(0)} s without a new leg (${legs} legs in 2 h)`);
      checked++;
    }
  }
}
assert.ok(checked >= 10, `checked ${checked} animal runs`);
console.log(`town-fauna-liveness: OK (${checked} runs)`);
