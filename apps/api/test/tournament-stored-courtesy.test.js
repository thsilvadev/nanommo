// Picks saved while the Antidote was a potion may now hold two tonics: they still load, without the Antidote.
// Run: pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build && node apps/api/test/tournament-stored-courtesy.test.js
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { TournamentService } = require('../dist/apps/api/src/modules/tournament/tournament.service');
const { storedCourtesy } = require('../dist/apps/api/src/modules/tournament/tournament-loadout');
const itemsJson = require(path.join(root, 'items.json'));
const items = Object.values(itemsJson).flat();
const data = {
  getItems: () => itemsJson, getItemById: id => items.find(item => item?.id === id),
  getSkillsForWeapon: () => [], getStatusEffects: () => require(path.join(root, 'status_effects.json')).statusEffects,
};

const old = ['pot_hp_large', 'antidote', 'tonic_capo'];
assert.deepEqual(storedCourtesy(data, old), ['pot_hp_large', 'tonic_capo']);
for (const kept of [['antidote'], ['pot_hp_large', 'antidote'], ['pot_hp_large', 'tonic_capo'], []]) assert.equal(storedCourtesy(data, kept), kept);
assert.deepEqual(storedCourtesy(data, ['antidote', 'antidote']), ['antidote'], 'two saved Antidotes keep one');

// The Sapupema Leaf Tea left the tournament: dropped from saved picks, refused in a new one.
const { courtesyInventory } = require('../dist/apps/api/src/modules/tournament/tournament-loadout');
assert.deepEqual(storedCourtesy(data, ['pot_hp_large', 'super_tonic_sapupema_tea']), ['pot_hp_large']);
for (const id of ['super_tonic_sapupema_tea', 'fairy_in_a_bottle']) assert.throws(() => courtesyInventory(data, [id]), /unavailable in tournament/);

/** A service over one preparation cup and one saved setup; no database. */
function fixture(courtesy, deadline) {
  const fighter = { id: 'hero', name: 'Hero', kind: 'player', team: 'yellow', level: 10, locked: false, configured: true, courtesy: [...courtesy], diet: [], gear: [], mastery: [], gambits: [] };
  const cup = { id: 'cup', seed: 'seed', phase: 'preparation', deadline, roster: [fighter] };
  const writes = [];
  const manager = {
    query: async (sql, params) => {
      if (sql.includes('pg_try_advisory_xact_lock')) return [{ locked: true }];
      if (sql.includes('clock_timestamp() AS now')) return [{ now: new Date(1000) }];
      if (sql.includes('FROM tournament_setups')) return [{ gear: [], courtesy: [...courtesy], diet: [] }];
      if (sql.startsWith('SELECT level')) return [{ level: 10 }];
      if (/^\s*(INSERT|UPDATE)/.test(sql)) { writes.push({ sql, params }); return []; }
      return [cup];
    },
  };
  const service = Object.create(TournamentService.prototype);
  service.data = data;
  service.db = { transaction: async (...args) => args.at(-1)(manager) };
  service.gearOptions = async () => [];
  service.equipped = async () => [];
  service.gambitPage = async () => null;
  service.proficiencies = async () => [];
  service.openMatch = async () => {};
  return { service, manager, fighter, writes };
}

(async () => {
  // Preparation deadline: the fighter locks and gets an actor.
  const lock = fixture(old, new Date(0));
  await lock.service.advance(lock.manager);
  assert.deepEqual(lock.fighter.actor.inventory, { pot_hp_large: 4, tonic_capo: 1 });
  assert.deepEqual(lock.fighter.courtesy, old, 'the stored list is not rewritten');

  // Setup screen, with and without an open preparation.
  for (const deadline of [new Date(60_000), new Date(0)]) {
    const screen = fixture(old, deadline);
    const setup = await screen.service.getSetup('hero');
    assert.deepEqual(setup.courtesy, ['pot_hp_large', 'tonic_capo']);
    assert.equal(screen.writes.length, 0);
  }
  const alone = fixture(['pot_hp_large', 'antidote'], new Date(60_000));
  assert.deepEqual((await alone.service.getSetup('hero')).courtesy, ['pot_hp_large', 'antidote']);

  // Saving something else keeps working; a new over-limit choice is still refused.
  await fixture(old, new Date(60_000)).service.saveSetup('hero', { diet: [] });
  const strict = fixture(old, new Date(60_000));
  await assert.rejects(() => strict.service.saveSetup('hero', { courtesy: old }), /Courtesy limit exceeded/);
  assert.equal(strict.writes.length, 0);
  console.log('tournament stored courtesy passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
