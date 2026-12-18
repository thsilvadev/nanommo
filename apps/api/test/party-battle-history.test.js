// Party battles must show in Battle Logs: they live in shared_battles (one participant row per
// character), not in the solo battle queue the history read alone (2026-12-18).
// Run after `pnpm --filter @nanommo/shared build && pnpm --filter @nanommo/api build`.
const assert = require('node:assert/strict');
const { partyHistoryEntry, partyBattleDetail } = require('../dist/apps/api/src/modules/battle/party-battle-history');
const { BattleService } = require('../dist/apps/api/src/modules/battle/battle.service');

(async () => {
  const data = {
    getMonsterById: (id) => ({ mon_wolf: { name: 'Wolf', level: 12 }, mon_boar: { name: 'Boar', level: 15 } })[id],
    getMapById: (id) => ({ id, name: 'Wastelands 2' }),
  };
  const row = {
    id: 'sb1', mapId: 'map_wastelands_2', state: 'resolved',
    startAt: new Date('2026-12-18T22:00:00Z'), endAt: new Date('2026-12-18T22:00:20Z'), result: null,
    snapshot: { actors: [
      { id: 'me', name: 'thiagoarcher', kind: 'character', snapshot: { hp: 300 } },
      { id: 'ally', name: 'CuiabamaN', kind: 'character', snapshot: { hp: 500 } },
      { id: 'monster:me:0', name: 'Wolf', definitionId: 'mon_wolf', kind: 'monster', snapshot: { hp: 80 } },
      { id: 'monster:me:1', name: 'Wolf', definitionId: 'mon_wolf', kind: 'monster', snapshot: { hp: 80 } },
      { id: 'monster:ally:0', name: 'Boar', definitionId: 'mon_boar', kind: 'monster', snapshot: { hp: 120 } },
    ] },
    log: { version: 2, outcome: 'win', durationTicks: 40, events: [
      { tick: 2, actorId: 'me', targetIds: ['monster:me:0'], action: 'attack', payload: { damage: 30, hit: true } },
      { tick: 3, actorId: 'monster:ally:0', targetIds: ['ally'], action: 'attack', payload: { damage: 9, hit: true } },
      { tick: 4, actorId: 'monster:me:1', targetIds: ['me'], action: 'status_apply', payload: { statusId: 'poison' } },
    ] },
    participantResult: { xp: 45, drops: [{ itemId: 'part_wolf', quantity: 1 }], hp: 280, sp: 10 },
  };

  const entry = partyHistoryEntry(row, 'me', data);
  assert.equal(entry.id, 'sb1');
  assert.equal(entry.outcome, 'win');
  assert.equal(entry.party, true);
  assert.equal(entry.monsterName, 'Wolf ×2, Boar', 'every foe of the encounter, grouped');
  assert.equal(entry.monsterLevel, 15, 'the strongest foe sets the level');
  assert.equal(entry.mapName, 'Wastelands 2');
  assert.equal(entry.xpGain, 45, 'my own share of the XP');
  assert.deepEqual(entry.allies, ['CuiabamaN']);

  const fled = partyHistoryEntry({ ...row, state: 'fled', result: { fledAt: '2026-12-18T22:00:08.000Z' } }, 'me', data);
  assert.equal(fled.cancellationReason, 'flee', 'a fled party battle reads FLED, like a solo flee');
  assert.equal(new Date(fled.endAt).toISOString(), '2026-12-18T22:00:08.000Z');

  const detail = partyBattleDetail(row, 'me', data);
  assert.deepEqual(detail.drops, row.participantResult.drops);
  assert.equal(detail.hpAfter, 280);
  assert.equal(detail.log.header.characterSnapshot.hp, 300);
  assert.equal(detail.log.header.characterSnapshot.characterName, 'thiagoarcher');
  assert.equal(detail.log.header.monsterSnapshot.hp, 280, 'enemy HP: every foe at the start');
  assert.equal(detail.log.durationTicks, 40);
  const [mine, allyHit, poison] = detail.log.events;
  assert.equal(mine.actor, 'character'); assert.equal(mine.target, 'monster');
  assert.equal(mine.actorName, 'thiagoarcher'); assert.equal(mine.targetName, 'Wolf 1', 'two Wolves are told apart');
  assert.equal(mine.damage, 30);
  assert.equal(allyHit.actor, 'monster'); assert.equal(allyHit.target, 'ally'); assert.equal(allyHit.targetName, 'CuiabamaN');
  assert.equal(poison.action, 'status_applied', 'V2 actions are spelled as the solo log does');
  assert.equal(poison.status, 'poison');

  // The service merges solo and party battles, newest first, and reads a party detail only for its participant.
  const solo = { id: 'solo1', characterId: 'me', resolved: true, outcome: 'loss', monsterId: 'mon_boar', mapId: 'map_wastelands_2', startAt: new Date('2026-12-18T21:00:00Z'), endAt: new Date('2026-12-18T21:00:30Z'), xpGain: 0, goldGain: 0 };
  const service = Object.create(BattleService.prototype);
  const queries = [];
  Object.assign(service, {
    dataService: data,
    battleQueueRepo: {
      find: async () => [solo],
      findOne: async () => null,
      manager: { query: async (sql, params) => { queries.push({ sql, params }); return sql.includes('"battleId"=$2') ? (params[0] === 'me' && params[1] === 'sb1' ? [row] : []) : [row]; } },
    },
  });
  const history = await service.getResolvedBattleHistory('me');
  assert.deepEqual(history.map((h) => h.id), ['sb1', 'solo1'], 'party battles join the solo ones, newest first');
  assert(queries.every((q) => q.params[0] === 'me'), 'only my own participant rows are read');
  assert.equal((await service.getResolvedBattleDetail('me', 'sb1')).id, 'sb1');
  assert.equal(await service.getResolvedBattleDetail('someone-else', 'sb1'), null, 'not a participant: not found');
  console.log('party-battle-history: party battles appear in Battle Logs with every foe, my share and a readable log');
})().catch((e) => { console.error(e); process.exitCode = 1; });
