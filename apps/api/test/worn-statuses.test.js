const assert = require('node:assert/strict');
const path = require('node:path');
const { wornStatuses } = require(path.resolve(__dirname, '../../../packages/shared/dist'));
const { loadArenaLooks } = require(path.resolve(__dirname, '../dist/apps/api/src/modules/party/party-arena'));
const { TownRosterService } = require(path.resolve(__dirname, '../dist/apps/api/src/modules/presence/town-roster.service'));

const now = Date.now(), at = (s) => new Date(now + s * 1000).toISOString();
const stored = [
  { type: 'magic_barrier', expiresAt: at(300), absorb: 100 }, { id: 'poison', expiresAt: at(20) }, { type: 'poison', expiresAt: at(30) },
  { type: 'infused', element: 'fire', expiresAt: at(60) }, { type: 'necromastering' }, { type: 'rage', expiresAt: at(-1) }, { type: 'slow', expiresAtTick: 9 },
  { type: 'invisible', expiresAt: at(9) }, { type: 'servant', expiresAt: at(9) }, { type: 'bleed', expiresAt: 'nonsense' }, null, {},
];
const want = [
  { id: 'magic_barrier', stacks: 1, until: Date.parse(at(300)) }, { id: 'poison', stacks: 2, until: Date.parse(at(30)) },
  { id: 'infused', stacks: 1, until: Date.parse(at(60)), element: 'fire' }, { id: 'necromastering', stacks: 1, until: null },
];
(async () => {
  assert.deepEqual(wornStatuses(stored, now), want);
  for (const none of [null, undefined, {}, 'x']) assert.deepEqual(wornStatuses(none, now), []);
  const looks = await loadArenaLooks(async () => [{ id: 'a', appearance: {}, sex: 'male', heightCm: 180, statusEffects: stored }], ['a'], () => null);
  assert.deepEqual(looks.get('a').statuses, want, 'the party sees them on the walk');
  const roster = new TownRosterService({}, {}, { getTownScene: () => null, getItemById: () => null });
  const entry = roster.toEntry({ id: 'a', name: 'A', level: 1, appearance: null, lastSeenAt: new Date(now), statusEffects: stored }, { seed: 1, sleeping: null, wakeFrom: null }, true);
  assert.deepEqual(entry.statuses, want, 'the town sees them');
  assert.equal(JSON.stringify(entry).includes('absorb'), false, 'and nothing else about them');
  console.log('worn-statuses OK');
})().catch((error) => { console.error(error); process.exit(1); });
