const assert = require('node:assert/strict');
const { PartyService } = require('../dist/apps/api/src/modules/party/party.service');
const svc = Object.create(PartyService.prototype);
svc.data = { getMapById: id => ({ type: id === 'town' ? 'town' : 'grind' }) };
assert.equal(svc.canUseAutoParty({ currentMapId: 'town' }), false);
assert.equal(svc.canUseAutoParty({ currentMapId: 'field', travelIntent: {} }), false);
assert.equal(svc.canUseAutoParty({ currentMapId: 'field', pendingMapTransition: {} }), false);
assert.equal(svc.canUseAutoParty({ currentMapId: 'field' }), true);
(async () => {
  const queries = [];
  svc.changed = async () => {};
  const members = ['a', 'b', 'c'].map((characterId, orderIndex) => ({ characterId, orderIndex, partyId: 'p' }));
  const ctx = { party: { id: 'p', kind: 'auto', leaderCharacterId: 'a', revision: 1, activity: null }, members, characters: members.map(m => ({ id: m.characterId })), now: 0, manager: { query: async (sql, args) => { queries.push([sql, args]); return []; } } };
  await svc.remove(ctx, 'a', 'map');
  assert.ok(ctx.party, 'remaining auto party survives leader map departure');
  assert.ok(['b', 'c'].includes(ctx.party.leaderCharacterId));
  assert.ok(!queries.some(([sql]) => sql.startsWith('DELETE FROM parties')));
  console.log('party-auto-town: passed');
})().catch(e => { console.error(e); process.exitCode = 1; });
