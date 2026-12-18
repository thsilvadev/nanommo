// Direct-execution Node test: `node apps/api/test/travel-same-town-rejoins-roster.test.js`
// (after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`).
// Starting a trip takes the character out of its town roster (`town:leave`). A trip that ends in
// the town it started from (the saved-town teleport asked from inside that town) changes no map,
// so the map presence sync is skipped: the town roster must still take the character back
// (`town:join`), or its scene never reopens and the town's animals stay paused until a reload.
const assert = require('node:assert/strict');
const { MapService } = require('../dist/apps/api/src/modules/map/map.service');
const { Character } = require('../dist/apps/api/src/database/entities/character.entity');

function harness(character) {
  const characters = { findOne: async () => character, save: async () => {} };
  const battles = { find: async () => [] };
  const service = Object.create(MapService.prototype);
  const rosterSyncs = [];
  const presenceSyncs = [];
  Object.assign(service, {
    characterRepo: { manager: { transaction: async fn => fn({ getRepository: entity => entity === Character ? characters : battles }) } },
    battleService: { withCharacterQueueLock: async (_id, fn) => fn(), publishQueueUpdated: async () => {} },
    dataService: { getMapById: id => id ? ({ id, type: id === 'town' ? 'town' : 'grind', coordinates: { x: 0, y: 0 } }) : null },
    mapPresenceService: { syncCharacter: async (id, prev) => { presenceSyncs.push([id, prev]); } },
    townRoster: { syncCharacter: async (id, prev) => { rosterSyncs.push([id, prev]); } },
    logger: { log() {}, warn() {}, debug() {} },
    enqueueTravelSchedule: async () => {},
  });
  return { service, rosterSyncs, presenceSyncs };
}

(async () => {
  const originalNow = Date.now;
  let now = 100_000;
  Date.now = () => now;
  try {
    // Teleport to the saved town asked from inside it: same map at both ends.
    const homebound = {
      id: 'home', currentMapId: 'town', savedTownMapId: 'town', status: 'town',
      travelIntent: {
        kind: 'saved-town-teleport', destinationMapId: 'town', generation: 1,
        segmentProgress: 0.99, lastAccruedAt: new Date(now - 10_000).toISOString(), lastDurationSeconds: 10,
      },
    };
    const a = harness(homebound);
    await a.service.advanceTravel(homebound.id, 1);
    assert.equal(homebound.travelIntent, null, 'the trip ended');
    assert.equal(homebound.currentMapId, 'town');
    assert.deepEqual(a.presenceSyncs, [], 'no map changed: no map presence sync');
    assert.deepEqual(a.rosterSyncs, [['home', null]], 'the town roster takes the character back');

    // An arrival from another map still goes through the map presence sync (which syncs the roster itself).
    now = 200_000;
    const traveller = {
      id: 'away', currentMapId: 'field', savedTownMapId: 'town', status: 'grinding',
      travelIntent: {
        kind: 'saved-town-teleport', destinationMapId: 'town', generation: 1,
        segmentProgress: 0.99, lastAccruedAt: new Date(now - 10_000).toISOString(), lastDurationSeconds: 10,
      },
    };
    const b = harness(traveller);
    await b.service.advanceTravel(traveller.id, 1);
    assert.equal(traveller.currentMapId, 'town');
    assert.deepEqual(b.presenceSyncs, [['away', 'field']]);
    assert.deepEqual(b.rosterSyncs, [], 'no second roster sync on a map change');
    console.log('travel-same-town-rejoins-roster: OK');
  } finally {
    Date.now = originalNow;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
