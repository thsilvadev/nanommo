// Travel progress must reach the client through Socket.IO (battle:queueUpdated carries
// characterAfter), not through a 1 s GET /characters poll that trips the per-route throttler.
// Publish on state the client cannot extrapolate (arrival, segment commit, cancel, encounter),
// never on the 1 s "segment-in-progress" self-reschedule.
const assert = require('node:assert/strict');
const { MapService } = require('../dist/apps/api/src/modules/map/map.service');
const { Character } = require('../dist/apps/api/src/database/entities/character.entity');

function harness(character, { publishFails = false } = {}) {
  const characters = { findOne: async () => character, save: async () => {} };
  const battles = { find: async () => [] };
  const service = Object.create(MapService.prototype);
  const published = [];
  const warnings = [];
  Object.assign(service, {
    characterRepo: { manager: { transaction: async fn => fn({ getRepository: entity => entity === Character ? characters : battles }) } },
    battleService: {
      withCharacterQueueLock: async (_id, fn) => fn(),
      publishQueueUpdated: async id => { if (publishFails) throw new Error('redis down'); published.push(id); },
    },
    dataService: { getMapById: id => id ? ({ id, type: id === 'town' ? 'town' : 'grind', coordinates: { x: 0, y: 0 } }) : null },
    mapPresenceService: { syncCharacter: async () => {} },
    logger: { log() {}, warn: message => warnings.push(String(message)) },
    enqueueTravelSchedule: async () => {},
  });
  return { service, published, warnings };
}

(async () => {
  const originalNow = Date.now;
  let now = 100_000;
  Date.now = () => now;
  try {
    const character = {
      id: 'traveler', currentMapId: 'field', savedTownMapId: 'town', status: 'grinding',
      travelIntent: {
        kind: 'saved-town-teleport', destinationMapId: 'town', generation: 1,
        segmentProgress: 0, lastAccruedAt: new Date(now).toISOString(), lastDurationSeconds: 10,
      },
    };
    const { service, published } = harness(character);
    await service.advanceTravel(character.id, 1);
    now += 5000;
    await service.advanceTravel(character.id, 1);
    assert.deepEqual(published, [], 'in-progress ticks are extrapolated by the client and must not publish');
    now += 5000;
    await service.advanceTravel(character.id, 1);
    assert.equal(character.currentMapId, 'town');
    assert.deepEqual(published, ['traveler'], 'arrival publishes the authoritative character snapshot exactly once');

    // A failed publication must never fail the travel job (Bull would retry an already-committed step).
    now = 200_000;
    const second = {
      id: 'traveler2', currentMapId: 'field', savedTownMapId: 'town', status: 'grinding',
      travelIntent: {
        kind: 'saved-town-teleport', destinationMapId: 'town', generation: 1,
        segmentProgress: 0.99, lastAccruedAt: new Date(now - 10_000).toISOString(), lastDurationSeconds: 10,
      },
    };
    const failing = harness(second, { publishFails: true });
    await failing.service.advanceTravel(second.id, 1);
    assert.equal(second.currentMapId, 'town');
    assert.ok(failing.warnings.some(w => w.includes('travel snapshot publication failed')), 'publication failure is logged, not thrown');
    console.log('travel arrival pushes the character snapshot over the socket');
  } finally {
    Date.now = originalNow;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
