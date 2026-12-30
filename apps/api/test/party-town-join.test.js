const assert = require('node:assert/strict');
const { PartyService } = require('../dist/apps/api/src/modules/party/party.service');

async function check({ map, clockMap, solo = false, shared = false, joins }) {
  const characters = ['a', 'b'].map((id) => ({ id, currentMapId: map, appearance: { v: 1 } }));
  const invite = { id: 'invite', inviterId: 'a', candidateId: 'b', status: 'accepted', mode: 'manual', cursorCreatedAt: '2026-12-01' };
  const clock = clockMap ? { mapId: clockMap, status: 'searching' } : null;
  const members = [];
  const query = async (sql, args = []) => {
    if (sql.includes('cursorCreatedAt')) return invite.status === 'accepted' ? [invite] : [];
    if (sql.startsWith('SELECT * FROM party_invites')) return [invite];
    if (sql.startsWith('SELECT * FROM party_members')) return [];
    if (sql.startsWith('SELECT 1 FROM active_battle_participants')) return shared ? [{}] : [];
    if (sql.startsWith('SELECT 1 FROM battle_queue_entries')) return solo ? [{}] : [];
    if (sql.startsWith('UPDATE encounter_clocks clock')) {
      // Emulate PostgreSQL's WHERE predicate; integration test runs the same cases against SQL.
      if (clock && (clock.mapId !== map || args[1].includes('b'))) clock.status = 'cancelled';
      return [];
    }
    if (sql.startsWith('SELECT 1 FROM encounter_clocks')) return clock?.status === 'searching' ? [{}] : [];
    if (sql.includes('INSERT INTO party_deadline_checks')) {
      assert.notEqual(clock?.status, 'searching', 'obsolete deadline must be cancelled before commit guard');
      return [];
    }
    if (sql.startsWith('INSERT INTO party_members')) members.push(args[1]);
    if (sql.startsWith("UPDATE party_invites SET status='joined'")) invite.status = 'joined';
    return [];
  };
  const service = Object.create(PartyService.prototype);
  service.social = { blockedPairs: async () => new Set() };
  Object.assign(service, {
    db: { query, transaction: async (op) => op({ query }) },
    data: { getMapById: (id) => ({ type: id === 'map_town' ? 'town' : 'grind' }) },
    serialized: async (_ids, op) => op({ manager: { query }, characters, party: null, members: [], now: Date.now() }),
    reserveClock: async () => {},
  });
  await service.tryAccepted();
  assert.equal(invite.status, joins ? 'joined' : 'accepted', `map=${map}, clock=${clockMap}, solo=${solo}, shared=${shared}`);
  assert.deepEqual(members, joins ? ['a', 'b'] : []);
}
(async () => {
  await check({ map: 'map_town', clockMap: 'field', joins: true });
  await check({ map: 'map_town', clockMap: 'map_town', joins: true });
  await check({ map: 'field2', clockMap: 'field', joins: true });
  await check({ map: 'field', clockMap: 'field', joins: false });
  await check({ map: 'field', solo: true, joins: false });
  await check({ map: 'field', shared: true, joins: false });
  console.log('party-town-join: stale searches clear; real battles and deadlines still block');
})().catch((error) => { console.error(error); process.exitCode = 1; });
