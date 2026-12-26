// Direct-execution Node test: `node apps/api/test/quest-read-no-lock.test.js` (after building api).
// The quest window reads often: it locks the Character only when a quest is really past its deadline.
const assert = require('node:assert/strict');
const { QuestService } = require('../dist/apps/api/src/modules/quests/quest.service');
const { Character, QuestInstance } = require('../dist/apps/api/src/database/entities');
(async () => {
  const locks = [], rows = [];
  const due = () => rows.filter((row) => row.status === 'active' && row.expiresAt && row.expiresAt.getTime() <= Date.now());
  const instances = { exist: async ({ where }) => { assert.equal(where.characterId, 'me'); assert.equal(where.status, 'active'); return due().length > 0; }, find: async () => rows, save: async (row) => row };
  const manager = { getRepository: (entity) => entity === QuestInstance ? instances : { findOne: async ({ lock }) => { if (entity === Character && lock) locks.push(lock.mode); return {}; } } };
  instances.manager = { transaction: async (run) => run(manager) };
  const service = Object.assign(Object.create(QuestService.prototype), { instances, removeOwnedQuestItems: async () => {} });

  await service.withExpiry('me');
  rows.push({ status: 'active', expiresAt: null }, { status: 'active', expiresAt: new Date(Date.now() + 60_000) });
  await service.withExpiry('me');
  assert.deepEqual(locks, [], 'nothing expired: no lock');
  rows.push({ status: 'active', expiresAt: new Date(Date.now() - 1) });
  await service.withExpiry('me');
  assert.deepEqual(locks, ['pessimistic_write']);
  assert.deepEqual(rows.map((row) => row.status), ['active', 'active', 'expired']);
  await service.withExpiry('me');
  assert.equal(locks.length, 1, 'already expired: a plain read again');
  console.log('quest-read-no-lock: the Character is locked only to expire a quest');
})().catch((e) => { console.error(e); process.exitCode = 1; });
