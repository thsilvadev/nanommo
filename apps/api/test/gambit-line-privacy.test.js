const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { stripGambitLineIds, ownGambitDecisions, tournamentOwn } = require('../dist/apps/api/src/modules/battle/gambit-line-privacy');
const { partyBattleDetail } = require('../dist/apps/api/src/modules/battle/party-battle-history');

const events = [
  { tick: 1, actorId: 'me', action: 'attack', payload: { gambitLineId: 'L1', damage: 3 } },
  { tick: 2, actorId: 'ally', action: 'use_skill', payload: { gambitLineId: 'L2', skillId: 's' } },
  { tick: 3, actorId: 'monster:x', action: 'attack', payload: { damage: 1 } },
  { tick: 4, actorId: 'me', action: 'damage', payload: {} },
  { tick: 5, actorId: 'me', action: 'move', payload: { gambitLineId: 'L3' } },
];
const before = JSON.parse(JSON.stringify(events));
const mine = stripGambitLineIds(events, 'me');
assert.deepEqual(mine.map(e => e.payload.gambitLineId), ['L1', undefined, undefined, undefined, 'L3']);
assert.equal(mine[1].payload.skillId, 's', 'other payload fields survive');
assert.deepEqual(events, before, 'input is never mutated');
assert.ok(stripGambitLineIds(events, null).every(e => !('gambitLineId' in (e.payload ?? {}))));
assert.deepEqual(ownGambitDecisions(events, 'me'), [
  { tick: 1, action: 'attack', gambitLineId: 'L1' }, { tick: 5, action: 'move', gambitLineId: 'L3' }]);
assert.deepEqual(ownGambitDecisions(events, 'nobody'), []);

const actors = [{ id: 'me' }, { id: 'def' }];
const lines = [{ id: 'L1' }];
const fighters = [{ id: 'me', gambits: lines }, { id: 'def', gambits: [{ id: 'D' }] }, { id: 'out', gambits: [] }];
assert.deepEqual(tournamentOwn(actors, fighters, 'me', events), { actorId: 'me', lines, decisions: ownGambitDecisions(events, 'me') });
assert.deepEqual(tournamentOwn(actors, fighters, 'def', events).lines, [{ id: 'D' }], 'a defending fighter gets their own lines');
assert.equal(tournamentOwn(actors, fighters, 'out', events), undefined, 'a fighter not in the match gets nothing');
assert.equal(tournamentOwn(actors, fighters, 'spectator', events), undefined);
assert.match(fs.readFileSync(path.join(__dirname, '../src/modules/tournament/tournament.service.ts'), 'utf8'), /tournamentOwn\(match\.input\.actors, \[\.\.\.cup\.roster, \.\.\.\(cup\.defending/);

const row = {
  id: 'b', mapId: 'm', state: 'resolved', startAt: new Date(), endAt: new Date(),
  snapshot: { actors: [{ id: 'me', kind: 'character', name: 'Me' }, { id: 'ally', kind: 'character', name: 'Ally' }, { id: 'monster:x', kind: 'monster', definitionId: 'wolf' }] },
  log: { outcome: 'win', durationTicks: 10, events },
};
const data = { getMonsterById: () => ({ name: 'Wolf', level: 1 }), getMapById: () => ({ name: 'Map' }) };
const detail = partyBattleDetail(row, 'me', data).log.events;
assert.equal(detail.find(e => e.actorName === 'Ally').gambitLineId, undefined, 'an ally line id never reaches the viewer');
assert.equal(detail.find(e => e.tick === 1).gambitLineId, 'L1', 'the viewer keeps their own');
assert.deepEqual(detail.filter(e => e.gambitLineId).map(e => e.tick), [1, 5]);
assert.ok(!JSON.stringify(detail).includes('L2'));

const src = path.join(__dirname, '../src/modules');
const shared = fs.readFileSync(path.join(src, 'party/shared-battle.service.ts'), 'utf8');
assert.match(shared, /stripGambitLineIds\(row\.log\.events, characterId\)/);
const tournament = fs.readFileSync(path.join(src, 'tournament/tournament.service.ts'), 'utf8');
const fighterLiteral = tournament.slice(tournament.indexOf('const publicFighter'), tournament.indexOf('const now: Date'));
assert.ok(!/\bgambits\b/.test(fighterLiteral), 'publicFighter never exposes gambits');
assert.match(tournament, /events: stripGambitLineIds\(windowEvents, null\)/);
console.log('gambit line privacy passed');
